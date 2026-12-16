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
  const [counting, setCounting] = useState(false);
  const [drafts, setDrafts] = useState<Drafts>({});
  // Keys of number inputs holding text the browser can't read as a number (e.g. letters in Firefox).
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);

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
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirming && !dialog.open) dialog.showModal();
    if (!confirming && dialog.open) dialog.close();
  }, [confirming]);

  const canEdit = user !== null && user.role !== 'viewer';
  const editing = canEdit && counting;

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
    setMessage(null);
    setSaveError(null);
  }

  function resetCount() {
    setDrafts({});
    setBadInput(new Set());
    setShowErrors(false);
    setCounting(false);
    requestAnimationFrame(() => startRef.current?.focus());
  }

  function startCount() {
    setMessage(null);
    setSaveError(null);
    setCounting(true);
    requestAnimationFrame(() => {
      const first = visible[0] ?? products[0];
      if (first) document.getElementById(inputId(first.id, 'floor'))?.focus();
    });
  }

  function cancelCount() {
    if (changes.length > 0 && !window.confirm(`Discard ${changes.length} entered ${changes.length === 1 ? 'count' : 'counts'}?`)) {
      return;
    }
    resetCount();
  }

  async function commit() {
    if (changes.length === 0) return;
    setSaving(true);
    setSaveError(null);
    const updates: CountUpdate[] = changes.map((c) => ({ productId: c.product.id, location: c.location, count: c.after }));
    try {
      const result = await saveCounts(updates);
      setProducts(await getProducts());
      setConfirming(false);
      resetCount();
      setMessage(`Saved ${result.saved} ${result.saved === 1 ? 'count' : 'counts'}.`);
    } catch (e) {
      setConfirming(false);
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
      setConfirming(true);
      return;
    }
    void commit();
  }

  function goBack() {
    setConfirming(false);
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
          {canEdit && !counting && (
            <button type="button" className="primary" ref={startRef} onClick={startCount}>
              Start count
            </button>
          )}
          {editing && (
            <>
              <button type="button" className="primary" onClick={onSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save count'}
              </button>
              <button type="button" onClick={cancelCount} disabled={saving}>
                Cancel count
              </button>
              <span>
                {changes.length} {changes.length === 1 ? 'change' : 'changes'} entered
              </span>
            </>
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
        {editing && showErrors && invalid.length > 0 && (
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
              {editing && <th scope="col">Floor count</th>}
              {editing && <th scope="col">Back room count</th>}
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
                {editing &&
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
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p>No products match “{query}”.</p>}
      </section>

      <section aria-labelledby="reorder-heading">
        <h2 id="reorder-heading">Reorder</h2>
        <p>Active products at or below their reorder point, grouped by supplier, longest lead time first.</p>
        <ReorderList products={products} suppliers={suppliers} />
      </section>

      <dialog
        ref={dialogRef}
        aria-labelledby="confirm-heading"
        aria-describedby="confirm-desc"
        onCancel={(e) => {
          e.preventDefault();
          goBack();
        }}
      >
        {confirming && (
          <>
            <h2 id="confirm-heading">Check these counts</h2>
            <p id="confirm-desc">
              {flagged.length === 1 ? 'This count is' : 'These counts are'} very different from what's on record. Is
              {flagged.length === 1 ? ' it' : ' each one'} right?
            </p>
            <ul>
              {flagged.map((c) => (
                <li key={`${c.product.id}:${c.location}`}>
                  {c.product.name}, {LOCATION_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
                </li>
              ))}
            </ul>
            <div className="actions">
              <button type="button" onClick={goBack} disabled={saving}>
                Go back
              </button>
              <button type="button" className="primary" onClick={() => void commit()} disabled={saving}>
                Confirm
              </button>
            </div>
          </>
        )}
      </dialog>
    </main>
  );
}
