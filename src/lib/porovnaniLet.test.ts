// Porovnání let — data jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { litryPoDnech, popisDatumu, popisDneVRoce, porovnaniLet, prvniDen, type SouctyPoDnech } from './porovnaniLet';

const soucty = (z: Record<string, number>): SouctyPoDnech => new Map(Object.entries(z));

describe('porovnaniLet', () => {
  // Zápisy od 4. 11. 2024 (jako tabulky z Disku), dnes 3. 12. 2026.
  const DNES = '2026-12-03';
  const data = soucty({
    '2024-11-04': 100, '2024-12-20': 50,
    '2025-01-10': 200, '2025-12-02': 30, '2025-12-04': 70, '2025-12-31': 10,
    '2026-01-05': 250, '2026-12-03': 40,
    '2026-12-18': 999, // objednávka na později v běžícím měsíci — do celku i do měsíce ano, do „do dneška" ne
  });

  it('roky od začátku zápisů po letošek; celek, stejné období a měsíce', () => {
    const r = porovnaniLet(data, '2024-11-04', DNES);
    expect(r.map((x) => x.rok)).toEqual([2024, 2025, 2026]);
    expect(r.map((x) => [x.celkem, x.doDne])).toEqual([
      [150, 100], // 20. 12. je po 3. 12. — do stejného dne jen listopad
      [310, 230], // 2. 12. ano, 4. 12. a 31. 12. ne
      [1289, 290], // 3. 12. včetně; 18. 12. jen do celku
    ]);
    // 2024: měsíce před začátkem zápisů nejsou nula, jsou bez dat.
    expect(r[0].mesice).toEqual([null, null, null, null, null, null, null, null, null, null, 100, 50]);
    expect(r[1].mesice).toEqual([200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 110]);
    // Letos: prosinec běží — i s objednávkou na 18. 12. (jako graf odběratele „včetně celého běžícího měsíce").
    expect(r[2].mesice).toEqual([250, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1039]);
  });

  it('pokrytí a změna: rok bez celého ledna se v % nesrovnává', () => {
    const r = porovnaniLet(data, '2024-11-04', DNES);
    expect(r.map((x) => x.pokrytOd)).toEqual(['2024-11-04', null, null]);
    // 2025 proti 2024 nejde (2024 jen od listopadu); 2026 proti 2025: 290 / 230 = +26,1 %.
    expect(r[0].zmena).toBeNull();
    expect(r[1].zmena).toBeNull();
    expect(r[2].zmena).toBeCloseTo(26.087, 2);
  });

  it('loni nula ve stejném období = změna se neukáže (dělení nulou)', () => {
    const r = porovnaniLet(soucty({ '2025-12-20': 10, '2026-01-02': 5 }), '2025-01-01', '2026-03-01');
    expect(r.map((x) => [x.rok, x.doDne, x.zmena])).toEqual([[2025, 0, null], [2026, 5, null]]);
  });

  it('budoucí měsíce letoška jsou bez dat (zápis v nich jen do celku); zápis mimo roky se ignoruje', () => {
    const r = porovnaniLet(soucty({ '2026-02-10': 8, '2026-05-01': 7, '2023-05-05': 1, 'nesmysl': 3, '2026-03-01': Number.NaN }), '2026-01-01', '2026-03-15');
    expect(r).toHaveLength(1);
    expect(r[0].mesice).toEqual([0, 8, 0, null, null, null, null, null, null, null, null, null]);
    expect([r[0].celkem, r[0].doDne]).toEqual([15, 8]);
  });

  it('bez pokrytí (žádná data) nebo s nesmyslným datem nic', () => {
    expect(porovnaniLet(data, null, DNES)).toEqual([]);
    expect(porovnaniLet(data, '2027-01-01', DNES)).toEqual([]);
    expect(porovnaniLet(data, '2024-11-04', 'dnes')).toEqual([]);
  });

  it('29. února: stejné období v nepřestupném roce končí 28. 2.', () => {
    const r = porovnaniLet(soucty({ '2027-02-28': 4, '2027-03-01': 6, '2028-02-29': 5 }), '2027-01-01', '2028-02-29');
    expect(r.map((x) => x.doDne)).toEqual([4, 5]);
    expect(r[1].zmena).toBeCloseTo(25, 5);
  });
});

describe('litryPoDnech a prvniDen', () => {
  const obaly = new Map([['k50', { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 }], ['l1', { id: 'l1', label: '1l', kind: 'bottle', volume_l: '1' }]]);
  const radky = [
    { entry_date: '2026-03-03', beer_id: 'b12', package_id: 'k50', quantity: 2 },
    { entry_date: '2026-03-03T10:00:00', beer_id: 'b11', package_id: 'k50', quantity: 1 },
    { entry_date: '2026-03-04', beer_id: 'b12', package_id: 'l1', quantity: 12 },
    { entry_date: '2026-03-05', beer_id: 'b12', package_id: 'k50', quantity: -1 }, // oprava z inventury
    { entry_date: null, beer_id: 'b12', package_id: 'k50', quantity: 9 },
  ];

  it('sečte litry po dnech (oprava se odečte), filtr vybere jedno pivo', () => {
    expect(litryPoDnech(radky as never, obaly as never)).toEqual(new Map([['2026-03-03', 150], ['2026-03-04', 12], ['2026-03-05', -50]]));
    expect(litryPoDnech(radky as never, obaly as never, (r) => r.beer_id === 'b11')).toEqual(new Map([['2026-03-03', 50]]));
  });

  it('první den zápisu (datum i s časem), bez zápisů null', () => {
    expect(prvniDen([{ entry_date: '2026-03-05' }, { entry_date: '2026-03-03T10:00:00' }, { entry_date: null }])).toBe('2026-03-03');
    expect(prvniDen([])).toBeNull();
  });

  it('popisky dne', () => {
    expect(popisDneVRoce('2026-12-03')).toBe('3. 12.');
    expect(popisDatumu('2024-11-04')).toBe('4. 11. 2024');
  });
});
