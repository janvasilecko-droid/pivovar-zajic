// Statistika prodejny (majitel 2. 12. 2026: „detailní statistiku prodejny, kolik, kdy, co se fasovalo").
// Data v testech jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { objemObaluProdejny, prehledProdejny, type ZapisProdejny } from './statistikaProdejny';
import type { Obal } from './statistika';

const obaly = new Map<string, Obal>([
  ['b1', { id: 'b1', label: '1l', kind: 'bottle', volume_l: 1 }],
  ['b15', { id: 'b15', label: '1.5l', kind: 'bottle', volume_l: 1.5 }],
  ['b05', { id: 'b05', label: '0.5l', kind: 'bottle', volume_l: '0.5' }],
  ['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }],
]);
const piva = new Map([['p12', '12° Světlá'], ['pj', 'Jantar'], ['p11', '11° Světlá']]);
const DNES = '2026-12-02'; // středa
const z = (entry_date: string, beer_id: string, package_id: string, quantity: number | string): ZapisProdejny => ({ entry_date, beer_id, package_id, quantity });

const ZAKLAD = [
  z('2026-07-03', 'p12', 'b1', 10), // pá
  z('2026-07-03', 'p12', 'b15', 4), //    týž den → jeden den fasování
  z('2026-07-10', 'pj', 'b1', 6), // pá
  z('2026-08-14', 'p12', 'b05', '20'), // pá (počet jako text)
  // září nic
  z('2026-10-06', 'p11', 'k30', 1), // út
  z('2026-11-20', 'p12', 'b1', 12), // pá
  z('2026-11-24', 'pj', 'b15', 2), // út
  z('2026-12-01', 'p12', 'b1', 5), // út, běžící měsíc
];
const prehled = (zapisy: ZapisProdejny[], dnes = DNES) => prehledProdejny({ zapisy, obaly, piva, dnes });

describe('prehledProdejny', () => {
  it('kolik: litry a kusy po měsících; před prvním zápisem data nejsou; běžící měsíc', () => {
    const p = prehled(ZAKLAD);
    expect(p.prvni).toBe('2026-07-03');
    expect(p.posledni).toBe('2026-12-01');
    expect(p.mesice.map((m) => m.klic)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(p.mesice.filter((m) => !m.maData).map((m) => m.klic)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    expect(p.mesice.slice(6).map((m) => [m.popis, m.litry, m.kusu, m.dnu, m.nejPivo, m.bezi])).toEqual([
      ['čvc 26', 22, 20, 2, '12° Světlá', false],
      ['srp 26', 10, 20, 1, '12° Světlá', false],
      ['zář 26', 0, 0, 0, null, false],
      ['říj 26', 30, 1, 1, '11° Světlá', false],
      ['lis 26', 15, 14, 2, '12° Světlá', false],
      ['pro 26', 5, 5, 1, '12° Světlá', true],
    ]);
    expect([p.litry12, p.kusu12, p.dnu12]).toEqual([82, 60, 7]);
  });

  it('kdy: nejvíc a nejmíň z ukončených měsíců s fasováním, měsíce bez fasování, jak často', () => {
    const p = prehled(ZAKLAD);
    expect(p.nejvic).toEqual({ klic: '2026-10', litry: 30 });
    expect(p.nejmin).toEqual({ klic: '2026-08', litry: 10 });
    expect(p.mesicuBez).toBe(1);
    // 7 dní fasování od 3. 7. do 1. 12. (151 dní) → zhruba každých 25 dní
    expect(p.kazdychDni).toBe(25);
  });

  it('kdy: dny v týdnu od pondělí — kolik dní a litrů', () => {
    const p = prehled(ZAKLAD);
    expect(p.dnyTydne.map((d) => [d.zkratka, d.dnu, d.litry])).toEqual([
      ['po', 0, 0], ['út', 3, 38], ['st', 0, 0], ['čt', 0, 0], ['pá', 4, 44], ['so', 0, 0], ['ne', 0, 0],
    ]);
  });

  it('týdny: 12 týdnů od pondělí, průměr z ukončených týdnů s daty', () => {
    const p = prehled(ZAKLAD);
    expect(p.tydny[0].klic).toBe('2026-09-14');
    expect(p.tydny[11]).toMatchObject({ klic: '2026-11-30', popis: '30.11.', litry: 5, bezi: true, maData: true });
    expect(p.tydny.find((t) => t.klic === '2026-10-05')?.litry).toBe(30);
    // ukončených 11 týdnů (14. 9. – 23. 11.): 30 + 12 + 3 = 45 l
    expect(p.prumerTydneL).toBeCloseTo(45 / 11, 5);
  });

  it('co: obaly podle kusů, piva podle litrů, pivo × obal v kusech', () => {
    const p = prehled(ZAKLAD);
    expect(p.obaly.map((o) => [o.nazev, o.kusu, o.litry])).toEqual([['1l', 33, 33], ['0.5l', 20, 10], ['1.5l', 6, 9], ['30l', 1, 30]]);
    expect(p.piva.map((v) => [v.nazev, v.litry, v.kusu])).toEqual([['12° Světlá', 43, 51], ['11° Světlá', 30, 1], ['Jantar', 9, 8]]);
    expect(p.matice.map((r) => [r.nazev, r.kusy])).toEqual([
      ['12° Světlá', [27, 20, 4, 0]],
      ['11° Světlá', [0, 0, 0, 1]],
      ['Jantar', [6, 0, 2, 0]],
    ]);
    expect(p.roky).toEqual([{ rok: '2026', litry: 82, kusu: 60 }]);
  });

  it('zápis s datem po dnešku se počítá do měsíce, ale „naposledy" je do dneška', () => {
    const p = prehled([...ZAKLAD, z('2026-12-05', 'p12', 'b1', 3)]);
    expect(p.posledni).toBe('2026-12-01');
    expect(p.mesice[11].litry).toBe(8);
    expect(p.dnu12).toBe(8);
    expect(p.kazdychDni).toBe(25);
  });

  it('starší zápis mimo okno: data od něj, měsíce bez fasování se počítají, rok zvlášť', () => {
    const p = prehled([z('2025-11-15', 'p12', 'b1', 1), ...ZAKLAD]);
    expect(p.prvni).toBe('2025-11-15');
    expect(p.mesice.every((m) => m.maData)).toBe(true);
    expect(p.mesicuBez).toBe(7); // leden–červen + září
    expect(p.litry12).toBe(82); // starý zápis je mimo 12 měsíců
    // …ani do dní, piv a obalů za 12 měsíců.
    expect(p.dnu12).toBe(7);
    expect(p.piva[0]).toMatchObject({ nazev: '12° Světlá', kusu: 51 });
    expect(p.obaly[0]).toMatchObject({ nazev: '1l', kusu: 33 });
    expect(p.roky).toEqual([{ rok: '2026', litry: 82, kusu: 60 }, { rok: '2025', litry: 1, kusu: 1 }]);
  });

  it('obal mimo katalog: objem z popisku zápisu, jinak 0 l (kusy se počítají); pivo bez id podle jména', () => {
    const p = prehled([
      { entry_date: '2026-11-03', beer_id: null, beer_name: 'Osma', package_id: 'stary', package_label: 'Lahve 0,33l', quantity: 6 },
      { entry_date: '2026-11-03', beer_id: null, beer_name: 'Osma', package_id: null, package_label: 'karton', quantity: 2 },
    ]);
    expect(p.obaly.map((o) => [o.nazev, o.kusu, Math.round(o.litry * 100) / 100])).toEqual([['Lahve 0,33l', 6, 1.98], ['karton', 2, 0]]);
    expect(p.piva.map((v) => [v.nazev, v.kusu])).toEqual([['Osma', 8]]);
  });

  it('zápisy bez platného data se přeskočí; vrácení (záporné kusy) se odečte', () => {
    const p = prehled([
      z('2026-11-10', 'p12', 'b1', 10),
      z('2026-11-12', 'p12', 'b1', -2),
      { entry_date: null, beer_id: 'p12', package_id: 'b1', quantity: 50 },
      { entry_date: 'nesmysl', beer_id: 'p12', package_id: 'b1', quantity: 50 },
    ]);
    expect(p.mesice[10]).toMatchObject({ litry: 8, kusu: 8, dnu: 2 });
    expect(p.prvni).toBe('2026-11-10');
  });

  it('málo dat: nejmíň až od dvou měsíců; průměr týdne až s ukončeným týdnem; bez zápisů prázdno', () => {
    // Jen běžící měsíc → žádný ukončený měsíc s fasováním.
    expect(prehled([z('2026-12-01', 'p12', 'b1', 4)]).nejvic).toBeNull();
    const q = prehled([z('2026-11-10', 'p12', 'b1', 4)]);
    expect(q.nejvic).toEqual({ klic: '2026-11', litry: 4 });
    expect(q.nejmin).toBeNull();
    expect(prehled([z('2026-12-01', 'p12', 'b1', 4)]).prumerTydneL).toBeNull();
    const prazdny = prehled([]);
    expect([prazdny.prvni, prazdny.posledni, prazdny.litry12, prazdny.kazdychDni, prazdny.obaly.length]).toEqual([null, null, 0, null, 0]);
    expect(prazdny.mesice.every((m) => !m.maData)).toBe(true);
  });
});

describe('objemObaluProdejny', () => {
  it('katalog má přednost; jinak číslo z popisku s tečkou i čárkou', () => {
    expect(objemObaluProdejny({ id: 'x', label: '1l', kind: 'bottle', volume_l: 1 }, 'Lahve 0.5l')).toBe(1);
    expect(objemObaluProdejny(undefined, 'Lahve 1.5l')).toBe(1.5);
    expect(objemObaluProdejny(undefined, '0,33 l')).toBe(0.33);
    expect(objemObaluProdejny({ id: 'x', label: '?', kind: 'bottle', volume_l: null }, ' 50l')).toBe(50);
    expect(objemObaluProdejny(undefined, 'karton')).toBe(0);
    expect(objemObaluProdejny(undefined, null)).toBe(0);
  });
});
