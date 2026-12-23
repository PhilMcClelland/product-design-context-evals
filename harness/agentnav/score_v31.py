#!/usr/bin/env python3
"""Agentnav: score a shakedown batch per (build, job, rep); B6 rep passes only if B6a, B6b, B6c all pass. Usage: python3 -I harness/agentnav/score_v31.py <label>"""
import json,glob,sys
from collections import defaultdict,Counter
S='<workdir>/spike-nav/'
meta=json.load(open(S+'ws-meta.json')); lab=sys.argv[1]
reps=defaultdict(dict); parts=defaultdict(lambda: defaultdict(dict))
for f in glob.glob(S+f'out/{lab}/*/result.json'):
    r=json.load(open(f)); ws=r['target'].split(':',1)[1]; run=meta[ws]['run'].replace('triage__','').replace('__haiku__',' ').replace('__',' ')
    if r['job'].startswith('B6'): parts[(run,'B6')][r['rep']][r['job']]=r
    else: reps[(run,r['job'])][r['rep']]=(r['outcome'],r['evidence'][:110],f)
for k,d in parts.items():
    for rep,ps in d.items():
        if len(ps)<3: continue
        o=[p['outcome'] for p in ps.values()]
        reps[k][rep]=('pass' if all(x=='pass' for x in o) else 'fail' if 'fail' in o else 'handle',
            '; '.join(f"{j}:{p['outcome']} {p['evidence'][:60]}" for j,p in sorted(ps.items()) if p['outcome']!='pass'),None)
builds=sorted({k[0] for k in reps}); jobs=['B1','B2','B4','B6']
c=Counter(); maj=Counter(); allrep=Counter()
for b in builds:
    row=[]
    for j in jobs:
        d=reps.get((b,j),{}); o=[d[r][0] for r in sorted(d)]
        row.append(''.join({'pass':'P','fail':'F','handle':'H'}.get(x,'?') for x in o))
        c.update(o)
        if len(o)==3: maj[(j,o.count('pass')>=2)]+=1
    print(f"{b:22}", ' '.join(f"{j}:{x:3}" for j,x in zip(jobs,row)))
print(c); print(maj)
for b in builds:
  for j in jobs:
    for r,(o,e,f) in sorted(reps.get((b,j),{}).items()):
        if o!='pass': print('DISAGREE',b,j,'r%d'%r,o,'|',e)
# completion per rep
for rep in (1,2,3):
    n=sum(all(reps.get((b,j),{}).get(rep,('x',))[0]=='pass' for j in jobs) for b in builds); print('rep',rep,'complete',n,'/',len(builds))
