// Spike (2026-12-22): serve a built app for the agent navigator, and record what it did.
// Usage: node serve.mjs <distDir> <port> <outJson> <clockISO>
// Serves <distDir> (SPA fallback to index.html) and injects one script into index.html that
//  1. sets the page clock to <clockISO> (set, not frozen: it keeps advancing, as page.clock.setSystemTime does), and
//  2. reports window.__mockLog (the mock API's call log) and the page's visible text to POST /__dme/log, per page load.
// The navigator never sees this: it reads the accessibility snapshot, and has no network or console tools.
// On SIGTERM (or GET /__dme/dump) it writes every page load's last log and its distinct text snapshots to <outJson>.
import http from 'node:http'
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'

const [dist, port, outJson, clockISO] = process.argv.slice(2)
const CLOCK = Date.parse(clockISO)
const loads = new Map()  // id -> { id, url, firstAt, log, seen, texts: [{t, n, text}] }
const SHIM = `<script>(()=>{const R=Date,off=${CLOCK}-R.now();class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)}static now(){return R.now()+off}}D.parse=R.parse;D.UTC=R.UTC;window.Date=D;
const id=R.now().toString(36)+Math.random().toString(36).slice(2,8),seen=[];let lastText=null,lastN=-1;
const tick=()=>{const L=window.__mockLog||[];while(seen.length<L.length)seen.push(R.now())};setInterval(tick,100);
const snap=(fin)=>{tick();const L=window.__mockLog||[],text=document.body?document.body.innerText.slice(0,300000):'';if(!fin&&text===lastText&&L.length===lastN)return;lastText=text;lastN=L.length;
const body=JSON.stringify({id,url:location.href,t:R.now(),log:L,seen,text});if(fin)navigator.sendBeacon('/__dme/log',body);else fetch('/__dme/log',{method:'POST',body,keepalive:body.length<60000}).catch(()=>{})};
setInterval(()=>snap(false),700);addEventListener('pagehide',()=>snap(true));})()</script>`
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon', '.ttf': 'font/ttf' }
const dump = () => writeFileSync(outJson, JSON.stringify({ clock: clockISO, loads: [...loads.values()] }, null, 1))
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (req.method === 'POST' && u.pathname === '/__dme/log') {
    let b = ''
    req.on('data', (c) => (b += c)); req.on('end', () => {
      try {
        const m = JSON.parse(b)
        const L = loads.get(m.id) ?? { id: m.id, url: m.url, urls: [], firstAt: m.t, log: [], seen: [], texts: [] }
        if (!L.urls.includes(m.url)) L.urls.push(m.url)
        L.url = m.url; L.log = m.log; L.seen = m.seen
        if (L.texts.at(-1)?.text !== m.text) L.texts.push({ t: m.t, n: m.log.length, text: m.text })
        loads.set(m.id, L)
      } catch {}
      res.end('ok')
    })
    return
  }
  if (u.pathname === '/__dme/dump') { dump(); res.end('ok'); return }
  let f = path.join(dist, decodeURIComponent(u.pathname))
  if (!f.startsWith(path.resolve(dist)) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(dist, 'index.html')
  const ext = path.extname(f)
  let body = readFileSync(f)
  if (ext === '.html') body = body.toString().replace(/<head[^>]*>/i, (h) => h + SHIM)
  res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  res.end(body)
})
srv.listen(Number(port), '127.0.0.1')
process.on('SIGTERM', () => { dump(); process.exit(0) })
process.on('SIGINT', () => { dump(); process.exit(0) })
