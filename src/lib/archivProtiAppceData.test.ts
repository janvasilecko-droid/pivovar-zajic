// Zápisy appky k porovnání s tabulkou z Disku (okno nahrání, 3. 12. 2026).
// Data jsou VYMYŠLENÁ; databáze je napodobená.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  piva: { data: [] as unknown[] | null, error: null as unknown },
  obaly: { data: [] as unknown[] | null, error: null as unknown },
  sdilene: {} as Record<string, { data: unknown[] | null; error: unknown }>,
  ctene: [] as string[],
  vyhodit: false,
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: (t: string) => ({
      select: () => {
        if (h.vyhodit) throw new Error('bez spojení');
        return Promise.resolve(t === 'beers' ? h.piva : h.obaly);
      },
    }),
  },
}));
vi.mock('./sdilenaData', () => ({
  nactiSdilenouTabulku: async (t: string) => {
    h.ctene.push(t);
    return h.sdilene[t] ?? { data: [], error: null };
  },
}));

import { nactiAppkuProPorovnani, radkyAppky } from './archivProtiAppceData';

const PIVA = [{ id: 'b10', name: 'Desítka' }, { id: 'b12', name: ' 12° Světlá ' }];
const OBALY = [
  { id: 'k50', kind: 'keg', volume_l: 50 },
  { id: 'k30', kind: 'keg', volume_l: '30' },
  { id: 'l1', kind: 'bottle', volume_l: 1 },
  { id: 'pet', kind: 'pet', volume_l: 1.5 },
  { id: 'nic', kind: 'bottle', volume_l: null },
];
const zaklad = { od: '2026-07-01', do: '2026-08-31', piva: PIVA, obaly: OBALY };

describe('radkyAppky', () => {
  it('Fasování prodejna a lahve: všechny zápisy v období; druh obalu sud / lahev (PET je lahev)', () => {
    const zapisy = [
      { entry_date: '2026-07-02', beer_id: 'b12', package_id: 'l1', quantity: 12 },
      { entry_date: '2026-07-02T10:00:00', beer_id: 'b10', package_id: 'pet', quantity: '6' },
      { entry_date: '2026-06-30', beer_id: 'b10', package_id: 'l1', quantity: 5 }, // před obdobím
      { entry_date: '2026-09-01', beer_id: 'b10', package_id: 'l1', quantity: 5 }, // po období
      { entry_date: '2026-08-31', beer_id: 'b10', package_id: 'k30', quantity: 1 },
    ];
    for (const zdroj of ['prodejna', 'lahve'] as const) {
      expect(radkyAppky({ ...zaklad, zdroj, zapisy })).toEqual([
        { den: '2026-07-02', pivo: '12° Světlá', druh: 'bottle', objemL: 1, kusu: 12 },
        { den: '2026-07-02', pivo: 'Desítka', druh: 'bottle', objemL: 1.5, kusu: 6 },
        { den: '2026-08-31', pivo: 'Desítka', druh: 'keg', objemL: 30, kusu: 1 },
      ]);
    }
  });

  it('bez obalu, s obalem bez objemu nebo s nulou kusů se řádek přeskočí; neznámé pivo zůstane vidět', () => {
    expect(radkyAppky({
      ...zaklad,
      zdroj: 'prodejna',
      zapisy: [
        { entry_date: '2026-07-05', beer_id: 'b10', package_id: null, quantity: 3 },
        { entry_date: '2026-07-05', beer_id: 'b10', package_id: 'neznamy', quantity: 3 },
        { entry_date: '2026-07-05', beer_id: 'b10', package_id: 'nic', quantity: 3 },
        { entry_date: '2026-07-05', beer_id: 'b10', package_id: 'l1', quantity: 0 },
        { entry_date: '2026-07-05', beer_id: 'b10', package_id: 'l1', quantity: null },
        { entry_date: null, beer_id: 'b10', package_id: 'l1', quantity: 3 },
        { entry_date: '2026-07-05', beer_id: 'zmizele', package_id: 'l1', quantity: -2 },
        { entry_date: '2026-07-05', beer_id: null, package_id: 'l1', quantity: 1 },
      ],
    })).toEqual([
      { den: '2026-07-05', pivo: '— bez piva —', druh: 'bottle', objemL: 1, kusu: -2 },
      { den: '2026-07-05', pivo: '— bez piva —', druh: 'bottle', objemL: 1, kusu: 1 },
    ]);
  });

  it('Stáčení KEG bez řezání, Řezání jen řádky s poznámkou „Řez: …"', () => {
    const zapisy = [
      { entry_date: '2026-07-07', beer_id: 'b10', package_id: 'k50', quantity: 4, note: null },
      { entry_date: '2026-07-07', beer_id: 'b12', package_id: 'k50', quantity: 2, note: 'Řez: T3 60 % + T5 40 %' },
      { entry_date: '2026-07-07', beer_id: 'b12', package_id: 'k30', quantity: 1, note: '  Řez: sudy ze skladu' },
      { entry_date: '2026-07-07', beer_id: 'b10', package_id: 'k30', quantity: 3, note: 'Doplněno z inventury · do sudů odběratele (DaD)' },
      { entry_date: '2026-07-07', beer_id: 'b10', package_id: 'k30', quantity: 1, note: 'řez: malým písmem appka nepíše' },
    ];
    expect(radkyAppky({ ...zaklad, zdroj: 'keg', zapisy }).map((r) => [r.pivo, r.objemL, r.kusu])).toEqual([
      ['Desítka', 50, 4], ['Desítka', 30, 3], ['Desítka', 30, 1],
    ]);
    expect(radkyAppky({ ...zaklad, zdroj: 'rezani', zapisy }).map((r) => [r.pivo, r.objemL, r.kusu])).toEqual([
      ['12° Světlá', 50, 2], ['12° Světlá', 30, 1],
    ]);
  });

  it('Výdej objednávek: bez storna, den závozu, bez závozu den objednání; položky cizích objednávek ne', () => {
    const objednavky = [
      { id: 'o1', delivery_date: '2026-07-08', order_date: '2026-07-01', status: 'nova' },
      { id: 'o2', delivery_date: null, order_date: '2026-07-09T08:30:00', status: null },
      { id: 'o3', delivery_date: '2026-07-10', order_date: '2026-07-02', status: 'storno' },
      { id: 'o4', delivery_date: '2026-09-02', order_date: '2026-08-30', status: 'hotovo' }, // závoz po období
      { id: 'o5', delivery_date: null, order_date: null, status: 'nova' },
    ];
    const polozky = [
      { order_id: 'o1', beer_id: 'b10', package_id: 'k50', quantity: 2 },
      { order_id: 'o2', beer_id: 'b12', package_id: 'l1', quantity: '12' },
      { order_id: 'o3', beer_id: 'b10', package_id: 'k50', quantity: 9 },
      { order_id: 'o4', beer_id: 'b10', package_id: 'k50', quantity: 9 },
      { order_id: 'o5', beer_id: 'b10', package_id: 'k50', quantity: 9 },
      { order_id: 'cizi', beer_id: 'b10', package_id: 'k50', quantity: 9 },
    ];
    expect(radkyAppky({ ...zaklad, zdroj: 'objednavky', objednavky, polozky, zapisy: [{ entry_date: '2026-07-08', beer_id: 'b10', package_id: 'k50', quantity: 99 }] })).toEqual([
      { den: '2026-07-08', pivo: 'Desítka', druh: 'keg', objemL: 50, kusu: 2 },
      { den: '2026-07-09', pivo: '12° Světlá', druh: 'bottle', objemL: 1, kusu: 12 },
    ]);
  });
});

describe('nactiAppkuProPorovnani', () => {
  beforeEach(() => {
    h.piva = { data: PIVA, error: null };
    h.obaly = { data: OBALY, error: null };
    h.sdilene = {};
    h.ctene = [];
    h.vyhodit = false;
  });

  it('ke každé tabulce z Disku čte tu, která ji v appce nahradila', async () => {
    const zapis = [{ entry_date: '2026-07-02', beer_id: 'b10', package_id: 'k50', quantity: 1, note: 'Řez: T1' }];
    h.sdilene = { kegging: { data: zapis, error: null }, bottling: { data: [], error: null }, fasovani_private: { data: [], error: null } };
    expect(await nactiAppkuProPorovnani('rezani', '2026-07-01', '2026-07-31')).toEqual({ radky: [{ den: '2026-07-02', pivo: 'Desítka', druh: 'keg', objemL: 50, kusu: 1 }] });
    expect(await nactiAppkuProPorovnani('keg', '2026-07-01', '2026-07-31')).toEqual({ radky: [] });
    await nactiAppkuProPorovnani('lahve', '2026-07-01', '2026-07-31');
    await nactiAppkuProPorovnani('prodejna', '2026-07-01', '2026-07-31');
    h.sdilene.orders = { data: [{ id: 'o1', delivery_date: '2026-07-03', order_date: '2026-07-01', status: 'nova' }], error: null };
    h.sdilene.order_items = { data: [{ order_id: 'o1', beer_id: 'b12', package_id: 'l1', quantity: 2 }], error: null };
    expect(await nactiAppkuProPorovnani('objednavky', '2026-07-01', '2026-07-31')).toEqual({ radky: [{ den: '2026-07-03', pivo: '12° Světlá', druh: 'bottle', objemL: 1, kusu: 2 }] });
    expect(h.ctene).toEqual(['kegging', 'kegging', 'bottling', 'fasovani_private', 'orders', 'order_items']);
  });

  it('chyba = věta pro člověka, nikdy částečná data', async () => {
    h.piva = { data: null, error: { message: 'x' } };
    expect(await nactiAppkuProPorovnani('prodejna', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Piva nebo obaly z appky se nepodařilo načíst.' });
    h.piva = { data: PIVA, error: null };
    h.obaly = { data: null, error: { message: 'x' } };
    expect(await nactiAppkuProPorovnani('prodejna', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Piva nebo obaly z appky se nepodařilo načíst.' });
    h.obaly = { data: OBALY, error: null };
    h.sdilene = { fasovani_private: { data: null, error: { message: 'x' } } };
    expect(await nactiAppkuProPorovnani('prodejna', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Zápisy z appky se nepodařilo načíst.' });
    h.sdilene = { orders: { data: [], error: null }, order_items: { data: null, error: { message: 'x' } } };
    expect(await nactiAppkuProPorovnani('objednavky', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Objednávky z appky se nepodařilo načíst.' });
    h.sdilene = { orders: { data: null, error: { message: 'x' } }, order_items: { data: [], error: null } };
    expect(await nactiAppkuProPorovnani('objednavky', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Objednávky z appky se nepodařilo načíst.' });
    h.vyhodit = true;
    expect(await nactiAppkuProPorovnani('keg', '2026-07-01', '2026-07-31')).toEqual({ chyba: 'Data z appky se nepodařilo načíst — zkus to znovu se signálem.' });
  });
});
