import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getCurrentUser, getProducts, getSuppliers, saveCounts } from './api/inventory';
import type { CountUpdate, Location, Product, Supplier, User } from './api/inventory';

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
  if (product.status === 'discontinued') return <Badge variant="outline">discontinued</Badge>;
  const t = total(product);
  if (t === 0) return <Badge variant="destructive">out</Badge>;
  if (t <= product.reorderPoint) return <Badge variant="secondary">low</Badge>;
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
    <div className="flex flex-col gap-6">
      {groups.map(({ supplier, items }) => (
        <div key={supplier.id}>
          <h3 id={`sup-${supplier.id}`} className="mb-1 text-base font-semibold">
            {supplier.name}{' '}
            <span className="text-sm font-normal text-muted-foreground">({supplier.leadTimeDays}-day lead time)</span>
          </h3>
          <Table aria-labelledby={`sup-${supplier.id}`}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Product</TableHead>
                <TableHead scope="col">SKU</TableHead>
                <TableHead scope="col" className="text-right">Total</TableHead>
                <TableHead scope="col" className="text-right">Reorder point</TableHead>
                <TableHead scope="col" className="text-right">Suggested order</TableHead>
                <TableHead scope="col">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((p) => (
                <TableRow key={p.id}>
                  <TableHead scope="row" className="font-medium">
                    {p.name}
                  </TableHead>
                  <TableCell>{p.sku}</TableCell>
                  <TableCell className="text-right tabular-nums">{total(p)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.reorderPoint}</TableCell>
                  <TableCell className="text-right tabular-nums">{2 * p.reorderPoint - total(p)}</TableCell>
                  <TableCell>
                    <StockBadge product={p} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Drafts>({});
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useState<string>('stock');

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
        const parsed = parseCount(drafts[product.id]?.[location]);
        if (parsed.kind === 'invalid') invalid.push({ product, location });
        if (parsed.kind !== 'value') continue;
        const before = product.onHand[location];
        if (parsed.value === before) continue;
        changes.push({ product, location, before, after: parsed.value, suspicious: isSuspicious(before, parsed.value) });
      }
    }
    return { changes, invalid };
  }, [products, drafts]);

  const flagged = changes.filter((c) => c.suspicious);

  function focusInput(product: Product, location: Location) {
    setTab('count');
    // Give the tab panel (and a closing dialog's focus return) a moment before moving focus.
    setTimeout(() => document.getElementById(inputId(product.id, location))?.focus(), 50);
  }

  function setDraft(productId: string, location: Location, value: string) {
    setDrafts((d) => ({ ...d, [productId]: { ...d[productId], [location]: value } }));
    setMessage(null);
    setSaveError(null);
  }

  async function commit() {
    setConfirming(false);
    setSaving(true);
    setSaveError(null);
    const updates: CountUpdate[] = changes.map((c) => ({ productId: c.product.id, location: c.location, count: c.after }));
    try {
      const result = await saveCounts(updates);
      setProducts(await getProducts());
      setDrafts({});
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
      <main className="mx-auto max-w-6xl p-6">
        <h1 className="text-2xl font-semibold">Stock count</h1>
        <p role="alert" className="mt-4 text-destructive">
          Couldn't load stock: {loadError}
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-6xl p-6">
        <h1 className="text-2xl font-semibold">Stock count</h1>
        <p role="status" className="mt-4 text-muted-foreground">
          Loading stock…
        </p>
      </main>
    );
  }

  const invalidKeys = new Set(invalid.map((i) => `${i.product.id}:${i.location}`));

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">Stock count</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user.name} ({user.role})
        </p>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="mt-4">
        <TabsList aria-label="Stock views">
          <TabsTrigger value="stock">Stock</TabsTrigger>
          {canEdit && <TabsTrigger value="count">Count</TabsTrigger>}
          <TabsTrigger value="reorder">Reorder</TabsTrigger>
        </TabsList>

        <TabsContent value="stock">
          <div className="my-4 grid w-72 gap-1.5">
            <Label htmlFor="search">Search products</Label>
            <Input
              id="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              aria-describedby="search-hint"
            />
            <span id="search-hint" className="text-xs text-muted-foreground">
              Name or SKU
            </span>
          </div>
          <Table>
            <TableCaption className="sr-only">Products</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Product</TableHead>
                <TableHead scope="col">SKU</TableHead>
                <TableHead scope="col" className="text-right">Floor</TableHead>
                <TableHead scope="col" className="text-right">Back room</TableHead>
                <TableHead scope="col" className="text-right">Total</TableHead>
                <TableHead scope="col" className="text-right">Reorder point</TableHead>
                <TableHead scope="col">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((p) => (
                <TableRow key={p.id}>
                  <TableHead scope="row" className="font-medium">
                    {p.name}
                  </TableHead>
                  <TableCell>{p.sku}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.onHand.floor}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.onHand.backroom}</TableCell>
                  <TableCell className="text-right tabular-nums">{total(p)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.reorderPoint}</TableCell>
                  <TableCell>
                    <StockBadge product={p} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {visible.length === 0 && <p className="mt-4">No products match “{query}”.</p>}
        </TabsContent>

        {canEdit && (
          <TabsContent value="count">
            <div className="my-4 flex flex-wrap items-center gap-4">
              <Button onClick={onSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save count'}
              </Button>
              <span className="text-sm text-muted-foreground">
                {changes.length} {changes.length === 1 ? 'change' : 'changes'} entered. Leave a field empty to keep the
                current count.
              </span>
            </div>
            <div role="status" className="min-h-6 text-sm">
              {message}
            </div>
            {saveError && (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            )}
            {showErrors && invalid.length > 0 && (
              <p role="alert" className="text-sm text-destructive">
                {invalid.length === 1 ? '1 count is' : `${invalid.length} counts are`} not a whole number of 0 or more.
                Fix {invalid.length === 1 ? 'it' : 'them'} before saving.
              </p>
            )}
            <Table>
              <TableCaption className="sr-only">Enter new counts</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Product</TableHead>
                  <TableHead scope="col">SKU</TableHead>
                  <TableHead scope="col" className="text-right">Floor now</TableHead>
                  <TableHead scope="col">New floor count</TableHead>
                  <TableHead scope="col" className="text-right">Back room now</TableHead>
                  <TableHead scope="col">New back room count</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => (
                  <TableRow key={p.id}>
                    <TableHead scope="row" className="font-medium">
                      {p.name}
                    </TableHead>
                    <TableCell>{p.sku}</TableCell>
                    {LOCATIONS.map((loc) => {
                      const id = inputId(p.id, loc);
                      const bad = invalidKeys.has(`${p.id}:${loc}`);
                      return (
                        <Fragment key={loc}>
                          <TableCell className="text-right tabular-nums">{p.onHand[loc]}</TableCell>
                          <TableCell className="align-top">
                            <Input
                              id={id}
                              inputMode="numeric"
                              className="w-24"
                              aria-label={`${LOCATION_LABEL[loc]} count for ${p.name}`}
                              value={drafts[p.id]?.[loc] ?? ''}
                              onChange={(e) => setDraft(p.id, loc, e.target.value)}
                              aria-invalid={bad ? 'true' : undefined}
                              aria-describedby={bad ? `${id}-error` : undefined}
                            />
                            {bad && (
                              <span id={`${id}-error`} className="mt-1 block text-xs whitespace-normal text-destructive">
                                Enter a whole number, 0 or more.
                              </span>
                            )}
                          </TableCell>
                        </Fragment>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabsContent>
        )}

        <TabsContent value="reorder">
          <h2 className="mt-4 text-xl font-semibold">Reorder</h2>
          <p className="mb-4 text-muted-foreground">
            Active products at or below their reorder point, grouped by supplier, longest lead time first.
          </p>
          <ReorderList products={products} suppliers={suppliers} />
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open) goBack();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Check these counts</AlertDialogTitle>
            <AlertDialogDescription>
              {flagged.length === 1 ? 'This count is' : 'These counts are'} very different from what's on record. Is
              that right?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="list-disc pl-5 text-sm">
            {flagged.map((c) => (
              <li key={`${c.product.id}:${c.location}`}>
                {c.product.name}, {LOCATION_LABEL[c.location].toLowerCase()}: {c.before} → {c.after}
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction onClick={() => void commit()} disabled={saving}>
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
