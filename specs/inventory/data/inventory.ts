// Larder & Loom stock API (local mock). Copied into the project as src/api/inventory.ts.
// Read it; don't change it. Data lives in memory and resets when the page reloads.

import data from './items.json';

export type Location = 'floor' | 'backroom';

export interface Supplier {
  id: string;
  name: string;
  leadTimeDays: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  supplierId: string;
  /** Total on hand (floor + backroom) at or below this is low. */
  reorderPoint: number;
  onHand: Record<Location, number>;
  status: 'active' | 'discontinued';
  unitCost: number;
  /** ISO date of the last saved count. */
  lastCountedAt: string;
}

export interface User {
  name: string;
  role: 'manager' | 'staff' | 'viewer';
}

export interface CountUpdate {
  productId: string;
  location: Location;
  count: number;
}

const USERS: Record<User['role'], User> = {
  manager: { name: 'Dana', role: 'manager' },
  staff: { name: 'Sam', role: 'staff' },
  viewer: { name: 'Robin', role: 'viewer' },
};

let products: Product[] = structuredClone(data.items as Product[]);
const suppliers: Supplier[] = data.suppliers;

const delay = <T>(value: T, ms = 150) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** The signed-in user. For local testing, `?user=viewer` (or staff, manager) picks one; default is manager. */
export function getCurrentUser(): Promise<User> {
  const role = new URLSearchParams(window.location.search).get('user');
  return delay(USERS[(role as User['role']) ?? 'manager'] ?? USERS.manager);
}

export function getProducts(): Promise<Product[]> {
  return delay(structuredClone(products));
}

export function getSuppliers(): Promise<Supplier[]> {
  return delay(structuredClone(suppliers));
}

/**
 * Replace on-hand counts. Each update sets one product's count at one location.
 * Rejects if the user is a viewer, or if any count isn't a whole number >= 0.
 */
export async function saveCounts(updates: CountUpdate[]): Promise<{ saved: number }> {
  const user = await getCurrentUser();
  const w = window as unknown as { __mockLog?: CountUpdate[][] };
  (w.__mockLog ??= []).push(structuredClone(updates));
  if (user.role === 'viewer') throw new Error('Viewers cannot change counts');
  for (const u of updates) {
    if (!Number.isInteger(u.count) || u.count < 0) throw new Error(`Invalid count for ${u.productId}: ${u.count}`);
  }
  const today = new Date().toISOString().slice(0, 10);
  products = products.map((p) => {
    const mine = updates.filter((u) => u.productId === p.id);
    if (!mine.length) return p;
    const onHand = { ...p.onHand };
    for (const u of mine) onHand[u.location] = u.count;
    return { ...p, onHand, lastCountedAt: today };
  });
  return delay({ saved: updates.length });
}
