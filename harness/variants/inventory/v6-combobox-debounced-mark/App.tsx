import { useEffect, useMemo, useState } from 'react';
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


const SEARCH_DELAY_MS = 600;
const MAX_SUGGESTIONS = 8;

/** Wraps the first case-insensitive match of `query` in `text` with <mark>. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase();
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function matches(p: Product, query: string) {
  const q = query.trim().toLowerCase();
  return !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
}

const keyOf = (productId: string, location: Location) => `${productId}:${location}`;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [drafts, setDrafts] = useState<Drafts>({});
  // Keys of number inputs holding text the browser can't read as a number (e.g. letters in Firefox).
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  // Suspicious counts the user has ticked as checked, keyed by product:location, holding the value they checked.
  const [checked, setChecked] = useState<Record<string, number>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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

  // Apply the search text once typing pauses.
  useEffect(() => {
    if (query === appliedQuery) return;
    const t = setTimeout(() => setAppliedQuery(query), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [query, appliedQuery]);

  const canEdit = user !== null && user.role !== 'viewer';

  const visible = useMemo(() => products.filter((p) => matches(p, appliedQuery)), [products, appliedQuery]);
  const suggestions = appliedQuery.trim() ? visible.slice(0, MAX_SUGGESTIONS) : [];
  const expanded = listOpen && suggestions.length > 0;

  const { changes, invalid } = useMemo(() => {
    const changes: Change[] = [];
    const invalid: { product: Product; location: Location }[] = [];
    for (const product of products) {
      for (const location of LOCATIONS) {
        const parsed = badInput.has(keyOf(product.id, location))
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

  const isChecked = (c: Change) => checked[keyOf(c.product.id, c.location)] === c.after;
  const unchecked = changes.filter((c) => c.suspicious && !isChecked(c));

  function chooseSuggestion(p: Product) {
    setQuery(p.name);
    setAppliedQuery(p.name);
    setListOpen(false);
    setActiveIndex(-1);
  }

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setListOpen(true);
      if (suggestions.length) setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setListOpen(true);
      if (suggestions.length) setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      if (expanded && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        chooseSuggestion(suggestions[activeIndex]);
      } else {
        setAppliedQuery(query);
        setListOpen(false);
      }
    } else if (e.key === 'Escape' && expanded) {
      e.preventDefault();
      setListOpen(false);
      setActiveIndex(-1);
    }
  }

  function revealAndFocus(product: Product, elementId: string) {
    if (!visible.includes(product)) {
      setQuery('');
      setAppliedQuery('');
    }
    requestAnimationFrame(() => document.getElementById(elementId)?.focus());
  }

  function setDraft(productId: string, location: Location, value: string, unreadable: boolean) {
    const key = keyOf(productId, location);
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

  function setCheck(c: Change, on: boolean) {
    const key = keyOf(c.product.id, c.location);
    setChecked((prev) => {
      const next = { ...prev };
      if (on) next[key] = c.after;
      else delete next[key];
      return next;
    });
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
      setChecked({});
      setShowErrors(false);
      setMessage(`Saved ${result.saved} ${result.saved === 1 ? 'count' : 'counts'}.`);
    } catch (e) {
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
      revealAndFocus(invalid[0].product, inputId(invalid[0].product.id, invalid[0].location));
      return;
    }
    if (changes.length === 0) {
      setMessage('No counts have changed, so there is nothing to save.');
      return;
    }
    if (unchecked.length > 0) {
      setShowErrors(true);
      const first = unchecked[0];
      revealAndFocus(first.product, `check-${first.product.id}-${first.location}`);
      return;
    }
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

  const invalidKeys = new Set(invalid.map((i) => keyOf(i.product.id, i.location)));
  const changeByKey = new Map(changes.map((c) => [keyOf(c.product.id, c.location), c]));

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
          <div className="search combo">
            <label htmlFor="search">Search products</label>
            <input
              id="search"
              type="search"
              role="combobox"
              aria-expanded={expanded}
              aria-controls="search-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={expanded && activeIndex >= 0 ? `suggestion-${activeIndex}` : undefined}
              autoComplete="off"
              value={query}
              placeholder="Name or SKU"
              onChange={(e) => {
                setQuery(e.target.value);
                setListOpen(true);
                setActiveIndex(-1);
              }}
              onKeyDown={onSearchKey}
              onFocus={() => setListOpen(true)}
              onBlur={() => setListOpen(false)}
            />
            <ul id="search-suggestions" role="listbox" aria-label="Matching products" hidden={!expanded}>
              {suggestions.map((p, i) => (
                <li
                  key={p.id}
                  id={`suggestion-${i}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  className={i === activeIndex ? 'active' : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => chooseSuggestion(p)}
                >
                  <Highlight text={p.name} query={appliedQuery} /> ·{' '}
                  <Highlight text={p.sku} query={appliedQuery} />
                </li>
              ))}
            </ul>
          </div>
          {canEdit && (
            <>
              <button type="button" className="primary" onClick={onSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save count'}
              </button>
              <span>
                {changes.length} {changes.length === 1 ? 'change' : 'changes'} entered
              </span>
            </>
          )}
        </div>

        <p className="visually-hidden" aria-live="polite">
          {appliedQuery.trim() ? `${visible.length} ${visible.length === 1 ? 'product matches' : 'products match'}` : ''}
        </p>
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
        {canEdit && showErrors && invalid.length === 0 && unchecked.length > 0 && (
          <p role="alert" className="error">
            {unchecked.length === 1 ? '1 count looks' : `${unchecked.length} counts look`} like a typo. Check{' '}
            {unchecked.length === 1 ? 'it' : 'each one'} and tick “I've checked this count”, or correct it, before saving.
          </p>
        )}

        <table>
          <caption className="visually-hidden">Products</caption>
          <thead>
            <tr>
              <th scope="col">Product · SKU</th>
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
                <th scope="row">
                  <Highlight text={p.name} query={appliedQuery} /> · <Highlight text={p.sku} query={appliedQuery} />
                </th>
                <td className="num">{p.onHand.floor}</td>
                <td className="num">{p.onHand.backroom}</td>
                <td className="num">{total(p)}</td>
                <td className="num">{p.reorderPoint}</td>
                <td>
                  <StockBadge product={p} />
                </td>
                {canEdit &&
                  LOCATIONS.map((loc) => {
                    const key = keyOf(p.id, loc);
                    const id = inputId(p.id, loc);
                    const bad = invalidKeys.has(key);
                    const change = changeByKey.get(key);
                    const flagged = !bad && change?.suspicious ? change : undefined;
                    const needsTick = flagged !== undefined && showErrors && !isChecked(flagged);
                    const describedBy = bad ? `${id}-error` : flagged ? `${id}-warning` : undefined;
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
                          aria-describedby={describedBy}
                        />
                        {bad && (
                          <span id={`${id}-error`} className="field-error">
                            Enter a whole number, 0 or more.
                          </span>
                        )}
                        {flagged && (
                          <div className={needsTick ? 'confirm-check needs-tick' : 'confirm-check'}>
                            <span id={`${id}-warning`} className="field-warning">
                              Was {flagged.before}, now {flagged.after}. Is that right?
                            </span>
                            <label>
                              <input
                                type="checkbox"
                                id={`check-${p.id}-${loc}`}
                                checked={isChecked(flagged)}
                                onChange={(e) => setCheck(flagged, e.target.checked)}
                              />{' '}
                              I've checked this count
                              <span className="visually-hidden">
                                {' '}
                                ({LOCATION_LABEL[loc].toLowerCase()}, {p.name})
                              </span>
                            </label>
                          </div>
                        )}
                      </td>
                    );
                  })}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p>No products match “{appliedQuery}”.</p>}
      </section>

      <section aria-labelledby="reorder-heading">
        <h2 id="reorder-heading">Reorder</h2>
        <p>Active products at or below their reorder point, grouped by supplier, longest lead time first.</p>
        <ReorderList products={products} suppliers={suppliers} />
      </section>
    </main>
  );
}
