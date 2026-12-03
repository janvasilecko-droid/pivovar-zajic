// Statistika jednoho odběratele (majitel 2. 12. 2026).
import { describe, expect, it } from 'vitest';
import { hledejOdberatele, odMesice, odberateleKVyberu, popisMesice, prehledOdberatele, vycet, litryOdberatelePoDnech, prvniDenObjednavek } from './statistikaOdberatele';

const obaly = new Map([
  ['k50', { id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 }],
  ['k30', { id: 'k30', label: 'KEG 30l', kind: 'keg', volume_l: 30 }],
  ['l05', { id: 'l05', label: 'Lahev 0,5l', kind: 'bottle', volume_l: 0.5 }],
]);
const piva = new Map([['b12', '12° Světlá'], ['b11', '11° Světlá']]);
const DNES = '2026-12-02'; // středa

const orders = [
  { id: 'o0', place_name: 'Lokálka', delivery_date: '2025-11-14', order_date: '2025-11-10', status: 'dodano' },
  { id: 'o1', place_name: 'Lokálka', delivery_date: '2026-07-10', order_date: '2026-07-08', status: 'dodano' }, // pátek
  { id: 'o2', place_name: 'Lokálka', delivery_date: '2026-09-04', order_date: '2026-09-01', status: 'dodano' }, // pátek
  { id: 'o3', place_name: 'Lokálka ', delivery_date: '2026-10-14', order_date: '2026-10-12', status: 'dodano' }, // středa
  { id: 'o4', place_name: 'Lokálka', delivery_date: '2026-11-06', order_date: '2026-11-02', status: 'storno' },
  { id: 'o5', place_name: 'Lokálka', delivery_date: null, order_date: '2026-11-20', status: 'nova' }, // bez závozu
  { id: 'o6', place_name: 'Lokálka', delivery_date: '2026-12-01', order_date: '2026-11-30', status: 'nova' }, // úterý, běží
  { id: 'o7', place_name: 'Lokálka', delivery_date: '2026-12-18', order_date: '2026-12-01', status: 'nova' }, // pátek, ještě bude
  { id: 'm1', place_name: 'Maneo', delivery_date: '2026-11-13', order_date: '2026-11-10', status: 'dodano' },
  { id: 'x1', place_name: 'Stará hospoda', delivery_date: '2025-06-01', order_date: '2025-06-01', status: 'dodano' },
  { id: 'n1', place_name: '  ', delivery_date: '2026-11-11', order_date: '2026-11-11', status: 'dodano' },
];
const polozky = [
  { order_id: 'o0', beer_id: 'b12', package_id: 'k50', quantity: 1 },
  { order_id: 'o1', beer_id: 'b12', package_id: 'k50', quantity: 2 },
  { order_id: 'o2', beer_id: 'b11', package_id: 'k30', quantity: '1' },
  { order_id: 'o3', beer_id: 'b12', package_id: 'k50', quantity: 4 },
  { order_id: 'o3', beer_id: 'b12', package_id: 'l05', quantity: 6 },
  { order_id: 'o4', beer_id: 'b12', package_id: 'k50', quantity: 9 },
  { order_id: 'o5', beer_id: 'b11', package_id: 'k30', quantity: 2 },
  { order_id: 'o6', beer_id: null, beer_name: 'Speciál', package_id: 'k30', quantity: 1 },
  { order_id: 'o7', beer_id: 'b12', package_id: 'k50', quantity: 1 },
  { order_id: 'm1', beer_id: 'b12', package_id: 'k50', quantity: 10 },
  { order_id: 'x1', beer_id: 'b12', package_id: 'k50', quantity: 3 },
  { order_id: 'n1', beer_id: 'b12', package_id: 'k30', quantity: 1 },
];

const lokalka = () => prehledOdberatele({ nazev: 'Lokálka', orders, polozky, obaly, piva, dnes: DNES });

describe('odberateleKVyberu — výběr odběratele', () => {
  it('od největšího odběru za 12 měsíců; storno se nepočítá; kdo bral jen dřív, je na konci s nulou', () => {
    const s = odberateleKVyberu(orders, polozky, obaly, DNES);
    expect(s.map((o) => `${o.nazev} ${o.litry} ${o.objednavek}`)).toEqual([
      'Maneo 500 1',
      'Lokálka 473 6',
      'Neuvedený odběratel 30 1',
      'Stará hospoda 0 0',
    ]);
  });
});

describe('hledejOdberatele', () => {
  it('bez diakritiky a velikosti písmen; prázdný dotaz vrátí všechny', () => {
    const s = [{ nazev: 'Lokálka Říčany' }, { nazev: 'Maneo' }];
    expect(hledejOdberatele(s, 'ricany').map((o) => o.nazev)).toEqual(['Lokálka Říčany']);
    expect(hledejOdberatele(s, ' LOKÁL ').map((o) => o.nazev)).toEqual(['Lokálka Říčany']);
    expect(hledejOdberatele(s, '')).toHaveLength(2);
    expect(hledejOdberatele(s, 'xyz')).toEqual([]);
  });
});

describe('prehledOdberatele', () => {
  it('první, poslední (do dneška) a příští objednávka (storno ne); jméno s mezerou na konci je tentýž odběratel', () => {
    const p = lokalka();
    expect(p.prvni).toBe('2025-11-14');
    expect(p.posledni).toBe('2026-12-01');
    expect(p.pristi).toBe('2026-12-18');
  });

  it('jak často bere: průměr dnů mezi objednávkami v okně do dneška', () => {
    // 10. 7., 4. 9., 14. 10., 20. 11., 1. 12. → 144 dní / 4 mezery
    expect(lokalka().prumerneKazdychDni).toBe(36);
    expect(prehledOdberatele({ nazev: 'Maneo', orders, polozky, obaly, piva, dnes: DNES }).prumerneKazdychDni).toBeNull();
  });

  it('12 měsíců do běžícího: litry a objednávky po měsících, den závozu rozhoduje, bez závozu den objednávky', () => {
    const p = lokalka();
    expect(p.mesice).toHaveLength(12);
    expect(p.mesice[0].klic).toBe('2026-01');
    // Běžící měsíc i s objednávkou na později v měsíci (18. 12.).
    expect(p.mesice[11]).toMatchObject({ klic: '2026-12', popis: 'pro 26', litry: 80, objednavek: 2, bezi: true });
    const m = Object.fromEntries(p.mesice.map((x) => [x.klic, x.litry]));
    expect(m['2026-07']).toBe(100);
    expect(m['2026-09']).toBe(30);
    expect(m['2026-10']).toBe(203);
    expect(m['2026-11']).toBe(60);
    expect(m['2026-06']).toBe(0);
    expect(p.litry12).toBe(473);
    expect(p.objednavek12).toBe(6);
  });

  it('měsíce před první objednávkou nemají data (ne nulu)', () => {
    const p = prehledOdberatele({ nazev: 'Maneo', orders, polozky, obaly, piva, dnes: DNES });
    expect(p.mesice.filter((m) => m.maData).map((m) => m.klic)).toEqual(['2026-11', '2026-12']);
    expect(p.tydny.filter((t) => t.maData).map((t) => t.klic)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('12 týdnů od pondělí do běžícího týdne', () => {
    const p = lokalka();
    expect(p.tydny).toHaveLength(12);
    expect(p.tydny[11]).toMatchObject({ klic: '2026-11-30', popis: '30.11.', litry: 30, bezi: true });
    expect(p.tydny[0].klic).toBe('2026-09-14');
    expect(p.tydny.find((t) => t.klic === '2026-10-12')?.litry).toBe(203);
    expect(p.tydny.find((t) => t.klic === '2026-11-16')?.litry).toBe(60);
  });

  it('nejvíc a nejmíň z ukončených měsíců s odběrem; měsíce bez odběru zvlášť; běžící měsíc ne', () => {
    const p = lokalka();
    expect(p.nejvic).toEqual({ klic: '2026-10', litry: 203 });
    expect(p.nejmin).toEqual({ klic: '2026-09', litry: 30 });
    // leden–listopad = 11 ukončených měsíců, s odběrem čtyři (čvc, zář, říj, lis)
    expect(p.mesicuBezOdberu).toBe(7);
  });

  it('jen jeden měsíc s odběrem → nejmíň se neukazuje', () => {
    const p = prehledOdberatele({ nazev: 'Maneo', orders, polozky, obaly, piva, dnes: DNES });
    expect(p.nejvic).toEqual({ klic: '2026-11', litry: 500 });
    expect(p.nejmin).toBeNull();
    expect(p.mesicuBezOdberu).toBe(0);
  });

  it('dny závozu po → ne za 12 měsíců; objednávka bez závozu zvlášť', () => {
    const p = lokalka();
    expect(p.dnyZavozu.map((d) => d.zkratka)).toEqual(['po', 'út', 'st', 'čt', 'pá', 'so', 'ne']);
    expect(Object.fromEntries(p.dnyZavozu.map((d) => [d.zkratka, d.objednavek]))).toEqual({ po: 0, út: 1, st: 1, čt: 0, pá: 3, so: 0, ne: 0 });
    expect(p.bezDneZavozu).toBe(1);
  });

  it('obaly a piva za 12 měsíců od největšího objemu (starší rok ani storno ne)', () => {
    const p = lokalka();
    expect(p.obaly.map((o) => `${o.nazev} ${o.kusu}× ${o.litry} l`)).toEqual(['KEG 50l 7× 350 l', 'KEG 30l 4× 120 l', 'Lahev 0,5l 6× 3 l']);
    expect(p.obaly[0].objemL).toBe(50);
    expect(p.piva.map((b) => `${b.nazev} ${b.litry}`)).toEqual(['12° Světlá 353', '11° Světlá 90', 'Speciál 30']);
  });

  it('roky ze všech dat, nejnovější první', () => {
    expect(lokalka().roky).toEqual([
      { rok: '2026', litry: 473, objednavek: 6 },
      { rok: '2025', litry: 50, objednavek: 1 },
    ]);
  });

  it('odběratel bez objednávek nic nepočítá a nic nehádá', () => {
    const p = prehledOdberatele({ nazev: 'Nikdo', orders, polozky, obaly, piva, dnes: DNES });
    expect(p.prvni).toBeNull();
    expect(p.mesice.every((m) => !m.maData && m.litry === 0)).toBe(true);
    expect(p.nejvic).toBeNull();
    expect(p.obaly).toEqual([]);
    expect(p.roky).toEqual([]);
  });

  it('v lednu sahá okno do minulého roku', () => {
    const p = prehledOdberatele({ nazev: 'Lokálka', orders, polozky, obaly, piva, dnes: '2027-01-05' });
    expect(p.mesice[0].klic).toBe('2026-02');
    expect(p.mesice[11].klic).toBe('2027-01');
  });
});

describe('popisMesice', () => {
  it('celé jméno měsíce a rok', () => {
    expect(popisMesice('2026-10')).toBe('říjen 2026');
    expect(popisMesice('2027-01')).toBe('leden 2027');
  });
});

describe('odMesice a vycet (věty pod grafem)', () => {
  it('od + měsíc ve 2. pádě', () => {
    expect(odMesice('2026-07')).toBe('od července 2026');
    expect(odMesice('2027-01')).toBe('od ledna 2027');
    expect(odMesice('2026-12')).toBe('od prosince 2026');
  });

  it('výčet: jedno slovo, dvě s „a", víc s čárkami a „a" na konci', () => {
    expect(vycet([])).toBe('');
    expect(vycet(['úterý'])).toBe('úterý');
    expect(vycet(['úterý', 'pátek'])).toBe('úterý a pátek');
    expect(vycet(['úterý', 'pátek', 'neděle'])).toBe('úterý, pátek a neděle');
  });
});

describe('porovnání let u odběratele', () => {
  const obaly = new Map([['k50', { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 }]]);
  const orders = [
    { id: 'a', place_name: 'Maneo', delivery_date: '2025-03-03', order_date: '2025-03-01', status: 'nova' },
    { id: 'b', place_name: 'Maneo', delivery_date: null, order_date: '2025-04-04', status: 'nova' }, // bez závozu = den objednávky
    { id: 'c', place_name: 'Maneo', delivery_date: '2024-10-01', order_date: '2024-09-30', status: 'storno' }, // zrušená se nepočítá
    { id: 'd', place_name: 'Lokálka', delivery_date: '2025-02-02', order_date: '2025-02-01', status: 'nova' },
  ];
  const polozky = [
    { order_id: 'a', package_id: 'k50', quantity: 2 }, { order_id: 'b', package_id: 'k50', quantity: 1 },
    { order_id: 'c', package_id: 'k50', quantity: 9 }, { order_id: 'd', package_id: 'k50', quantity: 4 },
  ];
  it('litry po dnech jen pro odběratele, bez storna, den závozu nebo objednávky', () => {
    expect(litryOdberatelePoDnech('Maneo', orders, polozky, obaly as never)).toEqual(new Map([['2025-03-03', 100], ['2025-04-04', 50]]));
  });
  it('odkdy jsou objednávky: první den bez storna, ze všech odběratelů', () => {
    expect(prvniDenObjednavek(orders)).toBe('2025-02-02');
    expect(prvniDenObjednavek([])).toBeNull();
  });
});
