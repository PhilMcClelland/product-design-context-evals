import { useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentUser, getProducts, getSuppliers, saveCounts } from './api/inventory';
import type { CountUpdate, Location, Product, Supplier, User } from './api/inventory';
import './App.css';

type Drafts = Record<string, Partial<Record<Location, string>>>;

const LOCATIONS: Location[] = ['floor', 'backroom'];
const LOCATION_LABEL: Record<Location, string> = { floor: 'Floor', backroom: 'Back room' };

type Parsed = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'value'; value: number };

function parseCount(raw: string | undefined): Parsed {
  const text = (raw ?? '').trim();
  if (text === '') return { kind: 'empty' };
  if (!/^\d+$/.test(text)) return { kind: 'invalid' };
  return { kind: 'value', value: Number(text) };
}

/** Looks like a typo: more than 3x or under a third of the current count, and at least 10 apart. */
function isSuspicious(current: number, next: number): boolean {
  if (current === 0) return false;
  if (Math.abs(next - current) < 10) return false;
  return next > current * 3 || next < current / 3;
}

const total = (p: Product) => p.onHand.floor + p.onHand.backroom;

interface Change {
  product: Product;
  location: Location;
  before: number;
  after: number;
  suspicious: boolean;
}

function inputId(productId: string, location: Location) {
  return `count-${productId}-${location}`;
}

function StockBadge({ product }: { product: Product }) {
  if (product.status === 'discontinued') return <span className="badge discontinued">discontinued</span>;
  const t = total(product);
  if (t === 0) return <span className="badge out">out</span>;
  if (t <= product.reorderPoint) return <span className="badge low">low</span>;
  return null;
}

function ReorderList({ products, suppliers }: { products: Product[]; suppliers: Supplier[] }) {
  const groups = useMemo(() => {
    const due = products.filter((p) => p.status !== 'discontinued' && total(p) <= p.reorderPoint);
    return [...suppliers]
      .sort((a, b) => b.leadTimeDays - a.leadTimeDays)
      .map((s) => ({
        supplier: s,
        items: due.filter((p) => p.supplierId === s.id).sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((g) => g.items.length > 0);
  }, [products, suppliers]);

  if (groups.length === 0) return <p>Nothing is at or below its reorder point.</p>;

  return (
    <>
      {groups.map(({ supplier, items }) => (
        <section key={supplier.id} className="supplier-group" aria-labelledby={`sup-${supplier.id}`}>
          <h3 id={`sup-${supplier.id}`}>
            {supplier.name} <span className="lead">({supplier.leadTimeDays}-day lead time)</span>
          </h3>
          <table>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">SKU</th>
                <th scope="col" className="num">Total</th>
                <th scope="col" className="num">Reorder point</th>
                <th scope="col" className="num">Suggested order</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  <td>{p.sku}</td>
                  <td className="num">{total(p)}</td>
                  <td className="num">{p.reorderPoint}</td>
                  <td className="num">{2 * p.reorderPoint - total(p)}</td>
                  <td>
                    <StockBadge product={p} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Drafts>({});
  // Keys of number inputs holding text the browser can't read as a number (e.g. letters in Firefox).
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  // Typo-looking lines the user has ticked as right, keyed by product:location, holding the value they confirmed.
  const [confirmed, setConfirmed] = useState<Record<string, number>>({});
  // Typo-looking lines the user chose to keep at the old count, holding the value they had typed (so it can be restored).
  const [kept, setKept] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCurrentUser(), getProducts(), getSuppliers()])
      .then(([u, p, s]) => {
        if (cancelled) return;
        setUser(u);
        setProducts(p);
        setSuppliers(s);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (reviewing) reviewRef.current?.focus();
  }, [reviewing]);

  const canEdit = user !== null && user.role !== 'viewer';

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  }, [products, query]);

  const { changes, invalid } = useMemo(() => {
    const changes: Change[] = [];
    const invalid: { product: Product; location: Location }[] = [];
    for (const product of products) {
      for (const location of LOCATIONS) {
        const parsed = badInput.has(`${product.id}:${location}`)
          ? ({ kind: 'invalid' } as const)
          : parseCount(drafts[product.id]?.[location]);
        if (parsed.kind === 'invalid') invalid.push({ product, location });
        if (parsed.kind !== 'value') continue;
        const before = product.onHand[location];
        if (parsed.value === before) continue;
        changes.push({ product, location, before, after: parsed.value, suspicious: isSuspicious(before, parsed.value) });
      }
    }
    return { changes, invalid };
  }, [products, drafts, badInput]);

  const keyOf = (c: Change) => `${c.product.id}:${c.location}`;
  const isConfirmed = (c: Change) => confirmed[keyOf(c)] === c.after;
  const unconfirmed = changes.filter((c) => c.suspicious && !isConfirmed(c));

  // Review lines: every change, plus flagged lines the user chose to keep (no longer a change, but still shown).
  const reviewLines = useMemo(() => {
    const byKey = new Map(changes.map((c) => [keyOf(c), c]));
    const lines: (Change & { kept: boolean })[] = [];
    for (const product of products) {
      for (const location of LOCATIONS) {
        const key = `${product.id}:${location}`;
        const c = byKey.get(key);
        if (c) lines.push({ ...c, kept: false });
        else if (kept[key] !== undefined && drafts[product.id]?.[location] === String(product.onHand[location])) {
          const before = product.onHand[location];
          lines.push({ product, location, before, after: kept[key], suspicious: true, kept: true });
        }
      }
    }
    return lines;
  }, [changes, products, kept, drafts]);

  function focusInput(product: Product, location: Location) {
    if (!visible.includes(product)) setQuery('');
    requestAnimationFrame(() => document.getElementById(inputId(product.id, location))?.focus());
  }

  function setDraft(productId: string, location: Location, value: string, unreadable: boolean) {
    const key = `${productId}:${location}`;
    setBadInput((prev) => {
      if (prev.has(key) === unreadable) return prev;
      const next = new Set(prev);
      if (unreadable) next.add(key);
      else next.delete(key);
      return next;
    });
    setDrafts((d) => ({ ...d, [productId]: { ...d[productId], [location]: value } }));
    setKept((prev) => {
      if (prev[key] === undefined) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setMessage(null);
    setSaveError(null);
  }

  function writeDraft(c: Change, value: number) {
    setDrafts((d) => ({ ...d, [c.product.id]: { ...d[c.product.id], [c.location]: String(value) } }));
  }

  /** Tick "Keep N": put the old count back in the draft, remembering what was typed. Untick: restore the typed value. */
  function setLineKept(c: Change, on: boolean) {
    const key = keyOf(c);
    if (on) {
      writeDraft(c, c.before);
      setKept((prev) => ({ ...prev, [key]: c.after }));
      setConfirmed((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      writeDraft(c, c.after);
      setKept((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function commit() {
    setSaving(true);
    setSaveError(null);
    const updates: CountUpdate[] = changes.map((c) => ({ productId: c.product.id, location: c.location, count: c.after }));
    try {
      const result = await saveCounts(updates);
      setProducts(await getProducts());
      setDrafts({});
      setBadInput(new Set());
      setConfirmed({});
      setKept({});
      setReviewing(false);
      setShowErrors(false);
      setMessage(`Saved ${result.saved} ${result.saved === 1 ? 'count' : 'counts'}.`);
    } catch (e) {
      setSaveError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  function onReview() {
    setMessage(null);
    setSaveError(null);
    if (invalid.length > 0) {
      setShowErrors(true);
      focusInput(invalid[0].product, invalid[0].location);
      return;
    }
    if (changes.length === 0) {
      setMessage('No counts have changed, so there is nothing to review.');
      return;
    }
    setReviewing(true);
  }

  function keepCounting() {
    setReviewing(false);
  }

  function correct(c: Change) {
    setReviewing(false);
    focusInput(c.product, c.location);
  }

  function setLineConfirmed(c: Change & { kept?: boolean }, on: boolean) {
    if (on && c.kept) setLineKept(c, false);
    setConfirmed((prev) => {
      const next = { ...prev };
      if (on) next[keyOf(c)] = c.after;
      else delete next[keyOf(c)];
      return next;
    });
  }

  function onSave() {
    if (unconfirmed.length > 0 || changes.length === 0) return;
    void commit();
  }

  if (loadError) {
    return (
      <main className="app">
        <h1>Stock count</h1>
        <p role="alert" className="error">Couldn't load stock: {loadError}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="app">
        <h1>Stock count</h1>
        <p role="status">Loading stock…</p>
      </main>
    );
  }

  const invalidKeys = new Set(invalid.map((i) => `${i.product.id}:${i.location}`));

  return (
    <main className="app">
      <header className="app-header">
        <h1>Stock count</h1>
        <p className="user">
          Signed in as {user.name} ({user.role})
        </p>
      </header>

      {canEdit && reviewing ? (
        <section aria-labelledby="review-heading" className="review">
          <h2 id="review-heading" ref={reviewRef} tabIndex={-1}>
            Review before saving
          </h2>
          <p>
            {changes.length} {changes.length === 1 ? 'count' : 'counts'} will change.
            {unconfirmed.length > 0 &&
              ` ${unconfirmed.length === 1 ? 'One looks' : `${unconfirmed.length} look`} very different from what's on record: keep the old count or confirm the new one.`}
          </p>
          <ul>
            {reviewLines.map((c) => {
              const key = keyOf(c);
              const where = `${c.product.name}, ${LOCATION_LABEL[c.location].toLowerCase()}`;
              return (
                <li key={key} className={c.suspicious ? 'review-line flagged' : 'review-line'}>
                  {c.product.name}, {LOCATION_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
                  {c.kept && <strong> (keeping {c.before}; this line won't change)</strong>}{' '}
                  <button type="button" onClick={() => correct(c)} aria-label={`Correct ${where}`}>
                    Correct
                  </button>
                  {c.suspicious && (
                    <div>
                      <span className="field-warning">
                        This looks like it could be a typo. Keep the old count, or confirm the new one.
                      </span>
                      <label className="choice">
                        <input
                          type="checkbox"
                          aria-label={`Keep ${c.before} (${where})`}
                          checked={c.kept}
                          onChange={(e) => setLineKept(c, e.target.checked)}
                        />{' '}
                        Keep {c.before}
                      </label>
                      <label className="choice">
                        <input
                          type="checkbox"
                          aria-label={`Confirm ${where}, ${c.after}`}
                          checked={!c.kept && isConfirmed(c)}
                          onChange={(e) => setLineConfirmed(c, e.target.checked)}
                        />{' '}
                        Confirm {c.after}
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="status" role="status">
            {message}
          </div>
          {saveError && (
            <p role="alert" className="error">
              {saveError}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={onSave}
              disabled={unconfirmed.length > 0 || changes.length === 0 || saving}
              aria-describedby="save-hint"
            >
              {saving ? 'Saving…' : `Save ${changes.length} ${changes.length === 1 ? 'count' : 'counts'}`}
            </button>
            <button type="button" onClick={keepCounting} disabled={saving}>
              Keep counting
            </button>
          </div>
          <p id="save-hint" className="hint">
            {unconfirmed.length > 0
              ? `Saving is available once every flagged count is kept or confirmed (${unconfirmed.length} left).`
              : changes.length === 0
                ? 'Nothing is left to change. Keep counting, or untick a “Keep” box.'
                : 'Ready to save.'}
          </p>
        </section>
      ) : (
      <section aria-labelledby="stock-heading">
        <h2 id="stock-heading">Stock</h2>
        <div className="toolbar">
          <div className="search">
            <label htmlFor="search">Search products</label>
            <input
              id="search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or SKU"
            />
          </div>
          {canEdit && (
            <>
              <button type="button" className="primary" onClick={onReview}>
                Review and save
              </button>
              <span>
                {changes.length} {changes.length === 1 ? 'change' : 'changes'} entered
              </span>
            </>
          )}
        </div>
        {canEdit && (
          <p className="hint">
            Type the new count for each location. Leave a field empty to keep what's on record (shown beside it).
          </p>
        )}

        <div className="status" role="status">
          {message}
        </div>
        {saveError && (
          <p role="alert" className="error">
            {saveError}
          </p>
        )}
        {canEdit && showErrors && invalid.length > 0 && (
          <p role="alert" className="error">
            {invalid.length === 1 ? '1 count is' : `${invalid.length} counts are`} not a whole number of 0 or more. Fix{' '}
            {invalid.length === 1 ? 'it' : 'them'} before saving.
          </p>
        )}

        <table>
          <caption className="visually-hidden">Products</caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">SKU</th>
              <th scope="col" className="num">Floor</th>
              <th scope="col" className="num">Back room</th>
              <th scope="col" className="num">Total</th>
              <th scope="col" className="num">Reorder point</th>
              <th scope="col">Status</th>
              {canEdit && <th scope="col">New floor count</th>}
              {canEdit && <th scope="col">New back room count</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.name}</th>
                <td>{p.sku}</td>
                <td className="num">{p.onHand.floor}</td>
                <td className="num">{p.onHand.backroom}</td>
                <td className="num">{total(p)}</td>
                <td className="num">{p.reorderPoint}</td>
                <td>
                  <StockBadge product={p} />
                </td>
                {canEdit &&
                  LOCATIONS.map((loc) => {
                    const id = inputId(p.id, loc);
                    const bad = invalidKeys.has(`${p.id}:${loc}`);
                    const c = changes.find((x) => x.product.id === p.id && x.location === loc);
                    return (
                      <td key={loc}>
                        <input
                          id={id}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          aria-label={`${LOCATION_LABEL[loc]} count for ${p.name}`}
                          placeholder={String(p.onHand[loc])}
                          value={drafts[p.id]?.[loc] ?? ''}
                          onChange={(e) => setDraft(p.id, loc, e.target.value, e.target.validity.badInput)}
                          aria-invalid={bad ? 'true' : undefined}
                          aria-describedby={bad ? `${id}-error` : undefined}
                        />
                        {bad && (
                          <span id={`${id}-error`} className="field-error">
                            Enter a whole number, 0 or more.
                          </span>
                        )}
                        {!bad && c?.suspicious && <span className="field-warning">Check this in the review.</span>}
                      </td>
                    );
                  })}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p>No products match “{query}”.</p>}
      </section>
      )}

      <section aria-labelledby="reorder-heading">
        <h2 id="reorder-heading">Reorder</h2>
        <p>Active products at or below their reorder point, grouped by supplier, longest lead time first.</p>
        <ReorderList products={products} suppliers={suppliers} />
      </section>
    </main>
  );
}
