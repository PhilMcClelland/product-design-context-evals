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

const TOGGLE_LABEL: Record<Location, string> = { floor: 'Shop floor', backroom: 'Back room' };

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState<Location>('floor');
  const [drafts, setDrafts] = useState<Drafts>({});
  // Keys of number inputs holding text the browser can't read as a number (e.g. letters in Firefox).
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [reviewing, setReviewing] = useState(false);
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
    if (reviewing) reviewRef.current?.focus();
  }, [reviewing]);

  const canEdit = user !== null && user.role !== 'viewer';

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  }, [products, query]);

  const { changes, invalid, blank, filled } = useMemo(() => {
    const changes: Change[] = [];
    const invalid: { product: Product; location: Location }[] = [];
    const blank: { product: Product; location: Location }[] = [];
    const filled: Record<Location, number> = { floor: 0, backroom: 0 };
    for (const product of products) {
      for (const loc of LOCATIONS) {
        const parsed = badInput.has(`${product.id}:${loc}`)
          ? ({ kind: 'invalid' } as const)
          : parseCount(drafts[product.id]?.[loc]);
        if (parsed.kind === 'empty') {
          // Discontinued lines can be counted, but the stocktake doesn't require them.
          if (product.status === 'active') blank.push({ product, location: loc });
          continue;
        }
        filled[loc]++;
        if (parsed.kind === 'invalid') {
          invalid.push({ product, location: loc });
          continue;
        }
        const before = product.onHand[loc];
        if (parsed.value === before) continue;
        changes.push({ product, location: loc, before, after: parsed.value, suspicious: isSuspicious(before, parsed.value) });
      }
    }
    return { changes, invalid, blank, filled };
  }, [products, drafts, badInput]);

  const flagged = changes.filter((c) => c.suspicious);
  const complete = blank.length === 0;

  function focusInput(product: Product, loc: Location) {
    if (!visible.includes(product)) setQuery('');
    setLocation(loc);
    requestAnimationFrame(() => document.getElementById(inputId(product.id, loc))?.focus());
  }

  function goToNextBlank() {
    const here = blank.find((b) => b.location === location) ?? blank[0];
    if (here) focusInput(here.product, here.location);
  }

  function setDraft(productId: string, loc: Location, value: string, unreadable: boolean) {
    const key = `${productId}:${loc}`;
    setBadInput((prev) => {
      if (prev.has(key) === unreadable) return prev;
      const next = new Set(prev);
      if (unreadable) next.add(key);
      else next.delete(key);
      return next;
    });
    setDrafts((d) => ({ ...d, [productId]: { ...d[productId], [loc]: value } }));
    setReviewing(false);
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
      setShowErrors(false);
      setReviewing(false);
      setMessage(`Saved the whole count: ${result.saved} ${result.saved === 1 ? 'count' : 'counts'} changed.`);
    } catch (e) {
      setReviewing(false);
      setSaveError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  function onSave() {
    setMessage(null);
    setSaveError(null);
    if (!complete) return;
    if (invalid.length > 0) {
      setShowErrors(true);
      focusInput(invalid[0].product, invalid[0].location);
      return;
    }
    if (changes.length === 0) {
      setDrafts({});
      setMessage('Every count matches what was on record, so there was nothing to change.');
      return;
    }
    if (flagged.length > 0) {
      setReviewing(true);
      return;
    }
    void commit();
  }

  function goBack() {
    setReviewing(false);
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
  const blankBy = (loc: Location) => blank.filter((b) => b.location === loc).length;

  return (
    <main className="app">
      <header className="app-header">
        <h1>Stock count</h1>
        <p className="user">
          Signed in as {user.name} ({user.role})
        </p>
      </header>

      <section aria-labelledby="stock-heading">
        <h2 id="stock-heading">{canEdit ? 'Stocktake' : 'Stock'}</h2>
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
        </div>

        {canEdit && (
          <>
            <div className="toolbar">
              <div role="group" aria-label="Location to count">
                {LOCATIONS.map((loc) => (
                  <button key={loc} type="button" aria-pressed={location === loc} onClick={() => setLocation(loc)}>
                    {TOGGLE_LABEL[loc]} {filled[loc]}/{products.length}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="primary"
                onClick={onSave}
                disabled={!complete || saving}
                aria-describedby="save-hint"
              >
                {saving ? 'Saving…' : 'Save whole count'}
              </button>
              {!complete && (
                <button type="button" onClick={goToNextBlank}>
                  Go to next blank count
                </button>
              )}
            </div>
            <p id="save-hint" className="hint">
              {complete
                ? 'Every active product is counted. Save when ready.'
                : `Saving unlocks once every active product is counted in both places: ${blankBy('floor')} left on the shop floor, ${blankBy('backroom')} left in the back room. Discontinued products are optional.`}
            </p>
          </>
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

        {canEdit && reviewing && flagged.length > 0 && (
          <div role="region" aria-label="Review changes" className="review" tabIndex={-1} ref={reviewRef}>
            <h3>Check {flagged.length === 1 ? 'this count' : 'these counts'} before saving</h3>
            <p>
              {flagged.length === 1 ? 'It is' : 'They are'} very different from what was on record, which can mean a
              typo.
            </p>
            <ul>
              {flagged.map((c) => (
                <li key={`${c.product.id}:${c.location}`}>
                  {c.product.name}, {TOGGLE_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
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
              {canEdit && <th scope="col">{TOGGLE_LABEL[location]} count</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
              const id = inputId(p.id, location);
              const marked = invalidKeys.has(`${p.id}:${location}`);
              return (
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
                  {canEdit && (
                    <td key={location}>
                      <input
                        id={id}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        aria-label={`${LOCATION_LABEL[location]} count for ${p.name}`}
                        value={drafts[p.id]?.[location] ?? ''}
                        onChange={(e) => setDraft(p.id, location, e.target.value, e.target.validity.badInput)}
                        aria-invalid={marked ? 'true' : undefined}
                        aria-describedby={marked ? `${id}-was ${id}-error` : `${id}-was`}
                      />
                      <span id={`${id}-was`} className="was">
                        was {p.onHand[location]}
                      </span>
                      {marked && (
                        <span id={`${id}-error`} className="field-error">
                          Enter a whole number, 0 or more.
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p>No products match “{query}”.</p>}
      </section>

      <section aria-labelledby="reorder-heading">
        <h2 id="reorder-heading">Reorder</h2>
        <p>Active products at or below their reorder point, grouped by supplier, longest lead time first.</p>
        <ReorderList products={products} suppliers={suppliers} />
      </section>
    </main>
  );
}
