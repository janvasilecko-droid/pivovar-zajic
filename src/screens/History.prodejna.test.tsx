// 🛒 Statistika → Prodejna v obrazovce Statistika: data jdou z Fasování → Prodejna
// (fasovani_private) a limonády zvlášť (majitel 2. 11. 2026: „…nikdy nepočítej
// limonády, počítej je zvlášť"). Data jsou vymyšlená.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const tabulky = vi.hoisted(() => ({} as Record<string, unknown[]>));
const prodejna = vi.hoisted(() => ({ props: null as null | Record<string, any> }));

vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: async (t: string) => ({ data: tabulky[t] ?? [], error: null }),
}));
vi.mock('../lib/supabase', () => {
  const dotaz = (data: unknown[]) => {
    // eq filtruje doopravdy: aktivní piva (eq is_active) ≠ celý katalog.
    const api: any = {
      eq: (k: string, v: unknown) => dotaz(data.filter((r) => (r as Record<string, unknown>)[k] === v)),
      order: () => api,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok),
    };
    return api;
  };
  return {
    supabase: { from: (t: string) => ({ select: () => dotaz(tabulky[`db_${t}`] ?? []) }) },
    fetchAllRows: async () => ({ data: [], error: null }),
    useRealtime: () => {},
  };
});
vi.mock('../components/StatistikaProdejny', () => ({
  default: (p: Record<string, any>) => { prodejna.props = p; return <div data-testid="prodejna" />; },
}));
vi.mock('../components/StatistikaVystav', async (orig) => ({ ...(await orig<object>()), default: () => <div data-testid="vystav" /> }));
vi.mock('../components/StatistikaTrzby', () => ({ default: () => null }));
vi.mock('../components/StatistikaPoPivech', () => ({ default: () => null }));
vi.mock('../components/StatistikaTanku', () => ({ default: () => null }));
vi.mock('../components/StatistikaMalychSudu', () => ({ default: () => null }));
vi.mock('../components/StatistikaTrendy', () => ({ default: () => null }));

import History from './History';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-02T10:00:00+01:00'));
  prodejna.props = null;
  tabulky.db_beers = [{ id: 'b12', name: '12° Světlá', is_active: true, sort_order: 1 }];
  tabulky.db_packages = [{ id: 'l1', label: '1l', kind: 'bottle', volume_l: 1, sort_order: 1 }];
  tabulky.fasovani_private = [
    { entry_date: '2026-11-20', beer_id: 'b12', package_id: 'l1', quantity: 12 },
    { entry_date: '2026-11-20', beer_id: 'bcit', package_id: 'l1', quantity: 6 },
    // Limonáda poznaná jen podle jména zápisu (pivo už v katalogu není).
    { entry_date: '2026-11-21', beer_id: 'bstara', beer_name: 'Limo grep', package_id: 'l1', quantity: 4 },
  ];
  // Fasování personálu do prodejny nepatří.
  tabulky.fasovani = [{ entry_date: '2026-11-22', beer_id: 'b12', package_id: 'l1', quantity: 99 }];
});
afterEach(() => { vi.useRealTimers(); });

describe('Statistika → Prodejna: odkud data a limonády zvlášť', () => {
  it('záložka Prodejna dostane fasování do prodejny bez limonád; limonády zvlášť', async () => {
    (tabulky.db_beers as unknown[]).push({ id: 'bcit', name: 'Citron', is_active: false, sort_order: 9 });
    render(<History initialSubTab="prodejna" />);
    await waitFor(() => expect(prodejna.props?.zapisy?.length).toBe(1));
    const p = prodejna.props!;
    expect(p.zapisy).toEqual([{ entry_date: '2026-11-20', beer_id: 'b12', package_id: 'l1', quantity: 12 }]);
    expect(p.limonady.map((z: any) => z.beer_id)).toEqual(['bcit', 'bstara']);
    // Jména piv i z neaktivních (celý katalog), dnešek z hodin.
    expect(p.piva.map((b: any) => b.id)).toEqual(['b12', 'bcit']);
    expect(p.dnes).toBe('2026-12-02');
  });

  it('záložka je v liště Statistiky a přepne na Prodejnu', async () => {
    render(<History />);
    await waitFor(() => expect(screen.getByTestId('vystav')).toBeTruthy());
    expect(screen.queryByTestId('prodejna')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Prodejna$/ }));
    expect(await screen.findByTestId('prodejna')).toBeTruthy();
  });
});
