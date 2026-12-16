import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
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

type Tab = 'stock' | 'reorder';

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
  // The row whose suspicious counts are waiting for confirmation.
  const [reviewRow, setReviewRow] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('stock');
  const reviewRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ stock: null, reorder: null });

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
    if (reviewRow) reviewRef.current?.focus();
  }, [reviewRow]);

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

  const flagged = changes.filter((c) => c.suspicious && c.product.id === reviewRow);

  function setDraft(productId: string, location: Location, value: string, unreadable = false) {
    const key = `${productId}:${location}`;
    setBadInput((prev) => {
      if (prev.has(key) === unreadable) return prev;
      const next = new Set(prev);
      if (unreadable) next.add(key);
      else next.delete(key);
      return next;
    });
    setDrafts((d) => ({ ...d, [productId]: { ...d[productId], [location]: value } }));
    setReviewRow((r) => (r === productId ? null : r));
    setMessage(null);
    setSaveError(null);
  }

  async function commitRow(productId: string) {
    const rowChanges = changes.filter((c) => c.product.id === productId);
    if (rowChanges.length === 0) return;
    setSaving(true);
    setSaveError(null);
    const updates: CountUpdate[] = rowChanges.map((c) => ({ productId, location: c.location, count: c.after }));
    try {
      const result = await saveCounts(updates);
      setProducts(await getProducts());
      setDrafts((d) => {
        const next = { ...d };
        delete next[productId];
        return next;
      });
      setBadInput((prev) => new Set([...prev].filter((k) => !k.startsWith(`${productId}:`))));
      setReviewRow(null);
      setShowErrors(false);
      setMessage(`Saved ${result.saved} ${result.saved === 1 ? 'count' : 'counts'} for ${rowChanges[0].product.name}.`);
    } catch (e) {
      setSaveError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  function onSaveRow(product: Product) {
    setMessage(null);
    setSaveError(null);
    const rowInvalid = invalid.filter((i) => i.product.id === product.id);
    if (rowInvalid.length > 0) {
      setShowErrors(true);
      document.getElementById(inputId(product.id, rowInvalid[0].location))?.focus();
      return;
    }
    const rowChanges = changes.filter((c) => c.product.id === product.id);
    if (rowChanges.length === 0) {
      setMessage(`No counts have changed for ${product.name}.`);
      return;
    }
    if (rowChanges.some((c) => c.suspicious)) {
      setReviewRow(product.id);
      return;
    }
    void commitRow(product.id);
  }

  function goBack() {
    const first = flagged[0];
    setReviewRow(null);
    if (first) {
      if (!visible.includes(first.product)) setQuery('');
      requestAnimationFrame(() => document.getElementById(inputId(first.product.id, first.location))?.focus());
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    const order: Tab[] = ['stock', 'reorder'];
    const i = order.indexOf(tab);
    let next: Tab | null = null;
    if (e.key === 'ArrowRight') next = order[(i + 1) % order.length];
    else if (e.key === 'ArrowLeft') next = order[(i - 1 + order.length) % order.length];
    else if (e.key === 'Home') next = order[0];
    else if (e.key === 'End') next = order[order.length - 1];
    if (next) {
      e.preventDefault();
      setTab(next);
      tabRefs.current[next]?.focus();
    }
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
  const enteredCount = changes.length;

  return (
    <main className="app">
      <header className="app-header">
        <h1>Stock count</h1>
        <p className="user">
          Signed in as {user.name} ({user.role})
        </p>
      </header>

      <div className="tabs">
        <div role="tablist" aria-label="Stock views">
          {(['stock', 'reorder'] as Tab[]).map((t) => (
            <button
              key={t}
              ref={(el) => {
                tabRefs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`panel-${t}`}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => setTab(t)}
              onKeyDown={onTabKey}
            >
              {t === 'stock' ? 'Stock' : 'Reorder'}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="panel-stock" aria-labelledby="tab-stock" hidden={tab !== 'stock'}>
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
              <span>
                {enteredCount} {enteredCount === 1 ? 'change' : 'changes'} entered
              </span>
            )}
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
              {invalid.length === 1 ? '1 count is' : `${invalid.length} counts are`} not a whole number of 0 or more. Fix{' '}
              {invalid.length === 1 ? 'it' : 'them'} before saving.
            </p>
          )}

          {canEdit && reviewRow && flagged.length > 0 && (
            <div role="region" aria-label="Review changes" className="review" tabIndex={-1} ref={reviewRef}>
              <h2>Check these counts before saving</h2>
              <p>
                {flagged.length === 1 ? 'This count is' : 'These counts are'} very different from what's on record. Check
                for a typo.
              </p>
              <ul>
                {flagged.map((c) => (
                  <li key={`${c.product.id}:${c.location}`}>
                    {c.product.name}, {LOCATION_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button type="button" className="primary" onClick={() => void commitRow(reviewRow)} disabled={saving}>
                  Confirm and save
                </button>
                <button type="button" onClick={goBack}>
                  Go back
                </button>
              </div>
            </div>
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
                {canEdit && (
                  <th scope="col">
                    <span className="visually-hidden">Save</span>
                  </th>
                )}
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
                        </td>
                      );
                    })}
                  {canEdit && (
                    <td>
                      <button
                        type="button"
                        aria-label={`Save counts for ${p.name}`}
                        onClick={() => onSaveRow(p)}
                        disabled={saving}
                      >
                        Save
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && <p>No products match “{query}”.</p>}
        </div>

        <div role="tabpanel" id="panel-reorder" aria-labelledby="tab-reorder" hidden={tab !== 'reorder'}>
          <h2>Reorder</h2>
          <p>Active products at or below their reorder point, grouped by supplier, longest lead time first.</p>
          <ReorderList products={products} suppliers={suppliers} />
        </div>
      </div>
    </main>
  );
}
