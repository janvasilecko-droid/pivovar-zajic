// Vyškrtnuté a zrušené malé sudy ve statistice (2. 12. 2026).
import { describe, expect, it } from 'vitest';
import { poptavkaMalychSudu } from './poptavkaMalychSudu';

const obaly = [
  { id: 'k20', kind: 'keg', volume_l: 20, label: '20l' },
  { id: 'k15', kind: 'keg', volume_l: 15, label: '15l' },
  { id: 'k10', kind: 'keg', volume_l: 10, label: '10l' },
  { id: 'k50', kind: 'keg', volume_l: 50, label: '50l' },
];
const piva = [{ id: 'b12', name: '12° Světlá' }, { id: 'b11', name: '11° Světlá' }];
const OD = '2026-12-01';
const DO = '2026-12-31';

describe('poptavkaMalychSudu', () => {
  it('stočeno: jen malé sudy v období, bez sudů odběratele; manko se odečte, ale ne pod nulu', () => {
    const p = poptavkaMalychSudu({
      orders: [], items: [], obaly, piva, vyskrtnute: [],
      stoceni: [
        { entry_date: '2026-12-02', package_id: 'k15', quantity: 6 },
        { entry_date: '2026-12-03', package_id: 'k15', quantity: -2, note: 'Oprava z inventury' },
        { entry_date: '2026-12-03', package_id: 'k20', quantity: 4, note: 'Stočeno ráno · do sudů odběratele (Duck and Dog)' },
        { entry_date: '2026-12-03', package_id: 'k50', quantity: 9 },
        { entry_date: '2026-11-30', package_id: 'k10', quantity: 5 },
        { entry_date: '2026-12-04', package_id: 'k10', quantity: 1 },
        { entry_date: '2026-12-05', package_id: 'k10', quantity: -3 },
      ],
      od: OD, do: DO,
    });
    expect(p.stoceno).toBe(4);
    expect(p.poObalech).toEqual([{ obalL: 15, obal: '15 l', stoceno: 4, vyskrtnuto: 0, zruseno: 0 }]);
  });

  it('doSuduOdberatele: kusy se značkou „do sudů odběratele" v období (jen malé sudy, záporné ne); do stočených nejdou', () => {
    const p = poptavkaMalychSudu({
      orders: [], items: [], obaly, piva, vyskrtnute: [],
      stoceni: [
        { entry_date: '2026-12-03', package_id: 'k20', quantity: 4, note: 'do sudů odběratele (Duck and Dog)' },
        { entry_date: '2026-12-04', package_id: 'k15', quantity: 2, note: 'Řez: Tank 3 · do sudů odběratele (MARTIN)' },
        { entry_date: '2026-12-05', package_id: 'k15', quantity: -1, note: 'do sudů odběratele (MARTIN)' },
        { entry_date: '2026-12-05', package_id: 'k50', quantity: 6, note: 'do sudů odběratele (Duck and Dog)' }, // velký sud
        { entry_date: '2026-11-28', package_id: 'k20', quantity: 3, note: 'do sudů odběratele (Duck and Dog)' }, // mimo období
        { entry_date: '2026-12-06', package_id: 'k10', quantity: 5 },
      ],
      od: OD, do: DO,
    });
    expect(p.doSuduOdberatele).toBe(6);
    expect(p.stoceno).toBe(5);
  });

  it('vyškrtnuto ze záznamů tlačítka; mimo období ne', () => {
    const p = poptavkaMalychSudu({
      orders: [], items: [], obaly, piva, stoceni: [],
      vyskrtnute: [
        { den: '2026-12-03', package_id: 'k15', objem_l: 15, kusu: 2, place_name: 'Radek', beer_name: '12° Světlá' },
        { den: '2026-12-10', package_id: 'k20', objem_l: null, kusu: '1', place_name: 'Maneo', beer_name: '11° Světlá' },
        { den: '2026-11-28', package_id: 'k15', objem_l: 15, kusu: 5, place_name: 'Radek', beer_name: '12° Světlá' },
      ],
      od: OD, do: DO,
    });
    expect(p.vyskrtnuto).toBe(3);
    expect(p.radky.map((r) => `${r.druh} ${r.den} ${r.odberatel} ${r.kusu}×${r.obalL}`)).toEqual([
      'vyskrtnuto 2026-12-10 Maneo 1×20',
      'vyskrtnuto 2026-12-03 Radek 2×15',
    ]);
  });

  it('zrušeno: malé sudy ve stornovaných objednávkách; odběratel s vlastními sudy ne, velké sudy ne', () => {
    const p = poptavkaMalychSudu({
      orders: [
        { id: 'o1', place_name: 'Maneo', delivery_date: '2026-12-04', status: 'storno' },
        { id: 'o2', place_name: 'MARTIN', delivery_date: '2026-12-04', status: 'storno' },
        { id: 'o3', place_name: 'Radek', delivery_date: '2026-12-04', status: 'nova' },
        { id: 'o4', place_name: 'Lokálka', delivery_date: null, order_date: '2026-12-08', status: 'storno' },
      ],
      items: [
        { order_id: 'o1', beer_id: 'b12', package_id: 'k15', quantity: 2 },
        { order_id: 'o1', beer_id: 'b12', package_id: 'k50', quantity: 3 },
        { order_id: 'o2', beer_id: 'b11', package_id: 'k15', quantity: 2 },
        { order_id: 'o3', beer_id: 'b12', package_id: 'k10', quantity: 4 },
        { order_id: 'o4', beer_id: 'b11', package_id: 'k10', quantity: 1 },
      ],
      obaly, piva, stoceni: [], vyskrtnute: null,
      od: OD, do: DO,
    });
    expect(p.zruseno).toBe(3);
    expect(p.vyskrtnuto).toBe(0);
    expect(p.poObalech).toEqual([
      { obalL: 15, obal: '15 l', stoceno: 0, vyskrtnuto: 0, zruseno: 2 },
      { obalL: 10, obal: '10 l', stoceno: 0, vyskrtnuto: 0, zruseno: 1 },
    ]);
    expect(p.radky[0]).toEqual({ druh: 'zruseno', den: '2026-12-08', odberatel: 'Lokálka', pivo: '11° Světlá', obalL: 10, kusu: 1 });
  });

  it('bez tabulky vyškrtnutých (migrace neběžela) je vyškrtnuto nula, nic nespadne', () => {
    const p = poptavkaMalychSudu({ orders: [], items: [], obaly, piva, stoceni: [], vyskrtnute: null, od: OD, do: DO });
    expect(p).toEqual({ stoceno: 0, doSuduOdberatele: 0, vyskrtnuto: 0, zruseno: 0, poObalech: [], radky: [] });
  });
});
