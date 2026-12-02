// Vývoj piv v čase a mezi sebou (majitel 2. 12. 2026).
import { describe, expect, it } from 'vitest';
import { barvyPiv, obdobiVyvoje, prvniZapis, vyvojPiv } from './vyvojPiv';

const obaly = new Map([
  ['k50', { id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 }],
  ['k30', { id: 'k30', label: 'KEG 30l', kind: 'keg', volume_l: 30 }],
]);
const DNES = '2026-12-02';
const r = (entry_date: string, beer_id: string, quantity: number, package_id = 'k50') => ({ entry_date, beer_id, package_id, quantity });

describe('obdobiVyvoje', () => {
  it('12 měsíců do běžícího; před prvním zápisem bez dat', () => {
    const o = obdobiVyvoje('mesice', DNES, '2026-07-05');
    expect(o.map((x) => x.klic)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(o[11]).toEqual({ klic: '2026-12', popis: 'pro 26', bezi: true, maData: true });
    expect(o.filter((x) => x.maData).map((x) => x.klic)[0]).toBe('2026-07');
  });

  it('12 týdnů od pondělí; týden, který skončil před prvním zápisem, data nemá', () => {
    const o = obdobiVyvoje('tydny', DNES, '2026-10-01'); // čtvrtek
    expect(o[11]).toEqual({ klic: '2026-11-30', popis: '30.11.', bezi: true, maData: true });
    expect(o[0].klic).toBe('2026-09-14');
    // Týden od 28. 9. končí 4. 10. (po prvním zápisu) → má data; týden od 21. 9. ne.
    expect(o.find((x) => x.klic === '2026-09-28')?.maData).toBe(true);
    expect(o.find((x) => x.klic === '2026-09-21')?.maData).toBe(false);
  });

  it('bez zápisů nemá data nic', () => {
    expect(obdobiVyvoje('mesice', DNES, null).every((x) => !x.maData)).toBe(true);
  });
});

describe('prvniZapis', () => {
  it('nejstarší datum, prázdné se přeskočí', () => {
    expect(prvniZapis([r('2026-09-01', 'a', 1), { entry_date: null, beer_id: 'a', package_id: 'k50', quantity: 1 }, r('2026-07-05', 'b', 1)])).toBe('2026-07-05');
    expect(prvniZapis([])).toBeNull();
  });
});

describe('vyvojPiv', () => {
  const radky = [
    r('2026-07-05', 'b12', 2),
    r('2026-08-10', 'b12', 4),
    r('2026-08-12', 'b11', 3, 'k30'),
    r('2026-11-03', 'b12', 6),
    r('2026-11-20', 'b12', -8), // manko větší než stáčení v měsíci → nula, ne mínus
    r('2026-12-01', 'b11', 1),
    r('2025-11-01', 'b12', 99), // mimo okno
    r('2026-10-10', 'b10', -2), // jen manko → pivo bez odběru se nevrací
    { entry_date: '2026-10-10', beer_id: null, package_id: 'k50', quantity: 5 },
  ];

  it('litry po měsících pro každé pivo; manko odečte, ale ne pod nulu; před prvním zápisem null', () => {
    const v = vyvojPiv(radky, obaly, DNES, 'mesice');
    // První zápis je 2025-11-01 (mimo okno), takže data mají všechny měsíce okna.
    expect(v.rady.get('b12')).toEqual([0, 0, 0, 0, 0, 0, 100, 200, 0, 0, 0, 0]);
    // 11° se stáčí od 12. 8. — dřív data nemá (ne nulu).
    expect(v.rady.get('b11')).toEqual([null, null, null, null, null, null, null, 90, 0, 0, 0, 50]);
    expect(v.rady.has('b10')).toBe(false);
    expect(v.celkem).toEqual([{ id: 'b12', litry: 300 }, { id: 'b11', litry: 140 }]);
  });

  it('bez starého zápisu: měsíce před prvním zápisem jsou null', () => {
    const v = vyvojPiv(radky.filter((x) => x.entry_date !== '2025-11-01'), obaly, DNES, 'mesice');
    expect(v.rady.get('b12')).toEqual([null, null, null, null, null, null, 100, 200, 0, 0, 0, 0]);
  });

  it('pivo, které se začalo stáčet později, nemá data před svým prvním zápisem; nula po něm je nula', () => {
    const v = vyvojPiv(radky.filter((x) => x.entry_date !== '2025-11-01'), obaly, DNES, 'mesice');
    // 11°: první zápis 12. 8. → červenec null, září–listopad nula, prosinec 50
    expect(v.rady.get('b11')).toEqual([null, null, null, null, null, null, null, 90, 0, 0, 0, 50]);
    const t = vyvojPiv(radky.filter((x) => x.entry_date !== '2025-11-01'), obaly, DNES, 'tydny');
    // 11° v týdnech: první zápis 12. 8. je před oknem týdnů → všechny týdny okna mají data
    expect(t.rady.get('b11')!.every((x) => x !== null)).toBe(true);
    const novy = vyvojPiv([...radky, r('2026-11-25', 'nov', 1)], obaly, DNES, 'tydny');
    const iNov = novy.obdobi.findIndex((o) => o.klic === '2026-11-23');
    expect(novy.rady.get('nov')!.slice(0, iNov).every((x) => x === null)).toBe(true);
    expect(novy.rady.get('nov')![iNov]).toBe(50);
    expect(novy.rady.get('nov')![11]).toBe(0);
  });

  it('týdny', () => {
    const v = vyvojPiv(radky, obaly, DNES, 'tydny');
    expect(v.obdobi[11].klic).toBe('2026-11-30');
    // b12: 3. 11. → týden 2. 11. (+300), 20. 11. → týden 16. 11. (−400 → 0)
    const b12 = v.rady.get('b12')!;
    expect(b12[v.obdobi.findIndex((o) => o.klic === '2026-11-02')]).toBe(300);
    expect(b12[v.obdobi.findIndex((o) => o.klic === '2026-11-16')]).toBe(0);
    expect(v.rady.get('b11')![11]).toBe(50);
  });
});

describe('barvyPiv — barva patří pivu, ne pořadí', () => {
  const katalog = ['b12', 'b11', 'b10', 'b12t', 'jan'];
  const sData = new Set(['b12', 'b11', 'b12t', 'jan']);

  it('místo podle katalogu mezi pivy s daty; výběr ostatní nepřebarví', () => {
    expect([...barvyPiv(katalog, sData, ['b12', 'b12t'], 8)]).toEqual([['b12', 0], ['b12t', 2]]);
    expect([...barvyPiv(katalog, sData, ['b12t'], 8)]).toEqual([['b12t', 2]]);
    expect([...barvyPiv(katalog, sData, ['jan', 'b11', 'b12t'], 8)]).toEqual([['b11', 1], ['b12t', 2], ['jan', 3]]);
  });

  it('když je piv víc než barev, vybraná se stejnou barvou se rozestoupí', () => {
    // 3 barvy: b12→0, b11→1, b12t→2, jan→0 (kolize s b12)
    expect([...barvyPiv(katalog, sData, ['b12', 'jan'], 3)]).toEqual([['b12', 0], ['jan', 1]]);
    expect([...barvyPiv(katalog, sData, ['jan'], 3)]).toEqual([['jan', 0]]);
  });
});
