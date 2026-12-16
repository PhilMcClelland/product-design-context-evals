import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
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

type View = 'count' | 'lookup';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('count');
  const [drafts, setDrafts] = useState<Drafts>({});
  // Keys of number inputs holding text the browser can't read as a number (e.g. letters in Firefox).
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);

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
    if (reviewOpen) reviewRef.current?.focus();
  }, [reviewOpen]);

  const canEdit = user !== null && user.role !== 'viewer';
  // Viewers can only look things up.
  const mode: View = canEdit ? view : 'lookup';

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

  const flagged = changes.filter((c) => c.suspicious);

  function focusInput(product: Product, location: Location) {
    setView('count');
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
    setReviewOpen(false);
    setMessage(null);
    setSaveError(null);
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
      setReviewOpen(false);
      setShowErrors(false);
      setMessage(`Saved ${result.saved} ${result.saved === 1 ? 'count' : 'counts'}.`);
    } catch (e) {
      setReviewOpen(false);
      setSaveError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  function onSave() {
    setMessage(null);
    setSaveError(null);
    if (invalid.length > 0) {
      setShowErrors(true);
      focusInput(invalid[0].product, invalid[0].location);
      return;
    }
    if (changes.length === 0) {
      setMessage('No counts have changed, so there is nothing to save.');
      return;
    }
    if (flagged.length > 0) {
      setReviewOpen(true);
      return;
    }
    void commit();
  }

  function goBack() {
    setReviewOpen(false);
    const first = flagged[0];
    if (first) focusInput(first.product, first.location);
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

      {canEdit && (
        <div role="group" aria-label="View" className="toolbar">
          <button type="button" aria-pressed={mode === 'count'} onClick={() => setView('count')}>
            Count
          </button>
          <button type="button" aria-pressed={mode === 'lookup'} onClick={() => setView('lookup')}>
            Look up
          </button>
        </div>
      )}

      {mode === 'count' ? (
        <section aria-labelledby="count-heading">
          <h2 id="count-heading">Count</h2>
          <p className="hint">
            Type the new count for each location. Leave a field empty to keep what's on record.
          </p>
          <div className="toolbar">
            <button type="button" className="primary" onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save count'}
            </button>
            <span>
              {changes.length} {changes.length === 1 ? 'change' : 'changes'} entered
            </span>
          </div>

          <div className="status" role="status">
            {message}
          </div>
          {saveError && (
            <p role="alert" className="error">
              {saveError}
            </p>
          )}
          {showErrors && invalid.length > 0 && (
            <p role="alert" className="error">
              {invalid.length === 1 ? '1 count is' : `${invalid.length} counts are`} not a whole number of 0 or more.
              Fix {invalid.length === 1 ? 'it' : 'them'} before saving.
            </p>
          )}

          {reviewOpen && flagged.length > 0 && (
            <div role="region" aria-label="Review changes" className="review" tabIndex={-1} ref={reviewRef}>
              <h3>Check {flagged.length === 1 ? 'this count' : 'these counts'} before saving</h3>
              <p>
                {flagged.length === 1 ? 'It is' : 'They are'} very different from what's on record, which can mean a
                typo.
              </p>
              <ul>
                {flagged.map((c) => (
                  <li key={`${c.product.id}:${c.location}`}>
                    {c.product.name}, {LOCATION_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button type="button" className="primary" onClick={() => void commit()} disabled={saving}>
                  Confirm and save
                </button>
                <button type="button" onClick={goBack} disabled={saving}>
                  Go back
                </button>
              </div>
            </div>
          )}

          <table>
            <caption className="visually-hidden">Count every product</caption>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">SKU</th>
                <th scope="col" className="num">Floor now</th>
                <th scope="col">New floor count</th>
                <th scope="col" className="num">Back room now</th>
                <th scope="col">New back room count</th>
                <th scope="col" className="num">Total</th>
                <th scope="col" className="num">Reorder point</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  <td>{p.sku}</td>
                  {LOCATIONS.map((loc) => {
                    const id = inputId(p.id, loc);
                    const bad = invalidKeys.has(`${p.id}:${loc}`);
                    return (
                      <Fragment key={loc}>
                        <td className="num">{p.onHand[loc]}</td>
                        <td>
                          <input
                            id={id}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            aria-label={`${LOCATION_LABEL[loc]} count for ${p.name}`}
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
                        </td>
                      </Fragment>
                    );
                  })}
                  <td className="num">{total(p)}</td>
                  <td className="num">{p.reorderPoint}</td>
                  <td>
                    <StockBadge product={p} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <section aria-labelledby="lookup-heading">
          <h2 id="lookup-heading">Look up</h2>
          <div className="toolbar">
            <div className="search">
              <label htmlFor="search">Search by product name or SKU</label>
              <input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          {canEdit && changes.length > 0 && (
            <p className="hint">
              {changes.length} entered {changes.length === 1 ? 'count is' : 'counts are'} waiting in the Count view.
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
