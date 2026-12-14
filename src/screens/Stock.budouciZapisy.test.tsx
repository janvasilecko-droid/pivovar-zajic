// Sklad: pruh „zápisy na den po dnešku Sklad nepočítá" (majitel 14. 12. 2026: šest záznamů stáčení KEG s budoucí středou
// a „Sklad ukazuje pořád stejné"). Skutečná obrazovka Sklad nad vymyšlenými daty, dnes je pondělí 14. 12. 2026.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

type Radek = Record<string, unknown>;
const h = vi.hoisted(() => ({
  DB: {} as Record<string, Radek[]>,
}));

vi.mock('../lib/supabase', () => {
  const dotaz = (tabulka: string) => {
    const q: any = Promise.resolve({ data: h.DB[tabulka] ?? [], error: null });
    for (const m of ['select', 'eq', 'neq', 'order', 'in', 'limit', 'range', 'gte', 'lte', 'gt', 'lt', 'or', 'is', 'not', 'ilike']) q[m] = vi.fn(() => q);
    return q;
  };
  return {
    supabase: { from: vi.fn((t: string) => dotaz(t)) },
    fetchAllRows: vi.fn((t: string) => dotaz(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerBorder: vi.fn(() => '#d97706'),
    beerText: vi.fn(() => '#000'),
    beerName: vi.fn((b: { name?: string } | null) => b?.name ?? ''),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async (t: string) => ({ data: h.DB[t] ?? [], error: null })),
}));
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<Record<string, unknown>>()),
  businessDateISO: () => '2026-12-14',
}));

import Stock from './Stock';

const stavDb = (kegging: Radek[]) => {
  h.DB = {
    beers: [{ id: 'b12', name: '12° Světlá', is_active: true, sort_order: 1 }],
    packages: [{ id: 'k30', label: 'KEG 30l', kind: 'keg', volume_l: 30, sort_order: 1 }],
    inventory: [{ id: 'i1', entry_date: '2026-12-01', beer_id: 'b12', package_id: 'k30', quantity: 5, note: 'Počáteční stav' }],
    kegging,
    bottling: [], order_items: [], orders: [], writeoffs: [], akce: [], fasovani: [], fasovani_private: [], keg_prefuk: [],
    zavoz_deductions: [], inventory_adjustments: [],
  };
};
const keg = (id: string, den: string, kusu: number) => ({ id, entry_date: den, created_at: `${den}T08:00:00Z`, beer_id: 'b12', package_id: 'k30', quantity: kusu });
const pockejNaNacteni = () => screen.findByRole('button', { name: /12° Světlá/ });

describe('Sklad — zápisy na den po dnešku', () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

  it('stáčení KEG na středu 16. 12. (dnes 14. 12.): pruh řekne co, ke kterému dni a kolik', async () => {
    stavDb([keg('k1', '2026-12-16', 39), keg('k2', '2026-12-16', 24), keg('k3', '2026-12-09', 7)]);
    render(<Stock setPage={vi.fn()} />);
    const pruh = await screen.findByTestId('budouci-zapisy');
    expect(pruh.textContent).toContain('Sklad zatím nepočítá zápisy na dny, které teprve budou');
    expect(screen.getByTestId('budouci-den-2026-12-16').textContent).toBe('st 16. 12. (za 2 dny): Stáčení KEG 63 ks');
    expect(screen.queryByTestId('budouci-den-2026-12-09')).toBeNull(); // minulý den je ve Skladu normálně
  });

  it('„Opravit den: Stáčení KEG" otevře Stáčení KEG, záložku Přehled', async () => {
    stavDb([keg('k1', '2026-12-16', 63)]);
    const setPage = vi.fn();
    render(<Stock setPage={setPage} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Opravit den: Stáčení KEG' }));
    expect(setPage).toHaveBeenCalledWith('kegging', undefined, 'prehled');
  });

  it('stáčení na minulou středu 9. 12. a na dnešek: žádný pruh', async () => {
    stavDb([keg('k1', '2026-12-09', 63), keg('k2', '2026-12-14', 4)]);
    render(<Stock setPage={vi.fn()} />);
    await pockejNaNacteni();
    await waitFor(() => expect(screen.queryByTestId('budouci-zapisy')).toBeNull());
  });
});
