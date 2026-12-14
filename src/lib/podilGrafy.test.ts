// Grafy podílu odběratelů (majitel 14. 12. 2026: „grafy, ve kterých bude znázorněno, jaký odběratel má kolik % odběru
// celkem, atd."). Vymyšlená data: odběratelé Alfa, Beta a C01–C12; obaly sud 30 l, sud 50 l, lahev 1 l.
import { describe, expect, it } from 'vitest';
import type { Obal } from './statistika';
import type { ObjednavkaOdberatele, PolozkaOdberatele } from './statistikaOdberatele';
import { POCET_V_ZEBRICKU, podilVybranychPoMesicich, zebricekOdberatelu, type VstupGrafu } from './podilGrafy';

const OBALY = new Map<string, Obal>([
  ['k50', { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 }],
  ['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }],
  ['l1', { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 }],
]);
const obj = (id: string, place_name: string | null, den: string, status = 'nova'): ObjednavkaOdberatele => ({ id, place_name, delivery_date: den, order_date: den, status });
const pol = (order_id: string, package_id: string, quantity: number): PolozkaOdberatele => ({ order_id, package_id, quantity, beer_id: 'b12' });

// Alfa: březen 3× 30l (90 l) + 20× 1l (20 l) = 110 l; červen 1× 50l = 50 l → 160 l. Beta: červen 4× 30l (120 l) + květen 20× 1l (20 l) = 140 l.
// Nepřiřazené jméno ze starých tabulek: duben 1× 30l (30 l). Storno a loňský rok se nepočítají.
const OBJEDNAVKY = [
  obj('a1', 'Alfa', '2025-03-10'), obj('a2', 'Alfa', '2025-06-02'), obj('b1', 'Beta', '2025-06-20'), obj('b2', 'Beta', '2025-05-05'),
  obj('s1', 'Alfa', '2025-04-04', 'storno'), obj('x1', 'Alfa', '2024-12-31'),
];
const POLOZKY = [
  pol('a1', 'k30', 3), pol('a1', 'l1', 20), pol('a2', 'k50', 1), pol('b1', 'k30', 4), pol('b2', 'l1', 20), pol('s1', 'k50', 9), pol('x1', 'k50', 9),
];
const VSECHNY_OBJEDNAVKY = [...OBJEDNAVKY, obj('n1', 'Neznámé jméno', '2025-04-15')];
const VSECHNY_POLOZKY = [...POLOZKY, pol('n1', 'k30', 1)];

const vstup = (d: Partial<VstupGrafu> = {}): VstupGrafu => ({
  objednavky: OBJEDNAVKY, polozky: POLOZKY, vsechnyObjednavky: VSECHNY_OBJEDNAVKY, vsechnyPolozky: VSECHNY_POLOZKY,
  obaly: OBALY, od: '2025-01-01', do: '2025-12-31', vybrani: ['Alfa'], ...d,
});

describe('zebricekOdberatelu', () => {
  const z = zebricekOdberatelu(vstup());

  it('každý odběratel s podílem z celkového odběru (včetně nepřiřazených jmen); součet podílů je 100 %', () => {
    expect(z.celekL).toBe(330); // 160 + 140 + 30
    expect(z.radky.map((r) => [r.nazev, r.litry])).toEqual([['Alfa', 160], ['Beta', 140], ['Nepřiřazená jména', 30]]);
    expect(z.radky[0].podil).toBeCloseTo(160 / 330, 6);
    expect(z.radky.reduce((s, r) => s + r.podil, 0)).toBeCloseTo(1, 6);
    expect(z.pocetOdberatelu).toBe(2);
  });

  it('sudy a lahve každého řádku zvlášť; nepřiřazená jména mají své', () => {
    expect(z.radky[0]).toMatchObject({ sudyL: 140, lahveL: 20 });
    expect(z.radky[1]).toMatchObject({ sudyL: 120, lahveL: 20 });
    expect(z.radky[2]).toMatchObject({ druh: 'neprirazeno', sudyL: 30, lahveL: 0 });
  });

  it('vybraný je označený, ostatní ne', () => {
    expect(z.radky.map((r) => r.vybran)).toEqual([true, false, false]);
  });

  it('storno, loňský rok i mimo období se nepočítá; období je včetně obou krajů', () => {
    const jenCerven = zebricekOdberatelu(vstup({ od: '2025-06-02', do: '2025-06-20' }));
    expect(jenCerven.radky.map((r) => [r.nazev, r.litry])).toEqual([['Beta', 120], ['Alfa', 50]]);
    expect(zebricekOdberatelu(vstup({ od: '2025-06-03', do: '2025-06-19' })).radky).toEqual([]);
  });

  it('bez „všech objednávek" se celek bere z přiřazených a řádek nepřiřazených chybí', () => {
    const bez = zebricekOdberatelu(vstup({ vsechnyObjednavky: undefined, vsechnyPolozky: undefined }));
    expect(bez.celekL).toBe(300);
    expect(bez.radky.map((r) => r.nazev)).toEqual(['Alfa', 'Beta']);
  });

  it('bez objednávek v období je žebříček prázdný', () => {
    const nic = zebricekOdberatelu(vstup({ od: '2030-01-01', do: '2030-12-31' }));
    expect(nic).toEqual({ radky: [], celekL: 0, pocetOdberatelu: 0 });
  });
});

describe('zebricekOdberatelu — hodně odběratelů', () => {
  // C01 má 120 l, C02 110 l … C12 10 l (po jednom sudu 10 l; použijeme sudy 30 l: kusy × 30 → 4, 3,67…) → radši lahve 1 l.
  const mnoho = () => {
    const objednavky: ObjednavkaOdberatele[] = [];
    const polozky: PolozkaOdberatele[] = [];
    for (let i = 1; i <= 12; i++) {
      const jmeno = `C${String(i).padStart(2, '0')}`;
      objednavky.push(obj(`c${i}`, jmeno, '2025-05-05'));
      polozky.push(pol(`c${i}`, 'l1', (13 - i) * 10)); // C01 120 l … C12 10 l
    }
    return { objednavky, polozky };
  };

  it('největších deset, zbytek jako „Ostatní odběratelé (N)"; součet řádků = celek', () => {
    const { objednavky, polozky } = mnoho();
    const z = zebricekOdberatelu(vstup({ objednavky, polozky, vsechnyObjednavky: undefined, vsechnyPolozky: undefined, vybrani: [] }));
    expect(z.radky.length).toBe(POCET_V_ZEBRICKU + 1);
    expect(z.radky[0].nazev).toBe('C01');
    expect(z.radky[POCET_V_ZEBRICKU - 1].nazev).toBe('C10');
    expect(z.radky[POCET_V_ZEBRICKU]).toMatchObject({ druh: 'ostatni', nazev: 'Ostatní odběratelé (2)', pocet: 2, litry: 30, vybran: false });
    expect(z.radky.reduce((s, r) => s + r.litry, 0)).toBe(z.celekL);
    expect(z.pocetOdberatelu).toBe(12);
  });

  it('vybraný menší odběratel je v žebříčku navíc, ať je zvýrazněný vidět', () => {
    const { objednavky, polozky } = mnoho();
    const z = zebricekOdberatelu(vstup({ objednavky, polozky, vsechnyObjednavky: undefined, vsechnyPolozky: undefined, vybrani: ['C12'] }));
    expect(z.radky.map((r) => r.nazev)).toEqual([...Array.from({ length: 10 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`), 'C12', 'Ostatní odběratelé (1)']);
    expect(z.radky.find((r) => r.nazev === 'C12')).toMatchObject({ vybran: true, litry: 10 });
    expect(z.radky.reduce((s, r) => s + r.litry, 0)).toBe(z.celekL);
  });

  it('VŠICHNI vybraní jsou v žebříčku zvýrazněni, i když jich mimo deset největších je víc než deset (nic se neschová do „Ostatní")', () => {
    // 25 odběratelů D01 (240 l) … D25 (10 l); vybráno patnáct nejmenších (D11–D25)
    const objednavky: ObjednavkaOdberatele[] = [];
    const polozky: PolozkaOdberatele[] = [];
    for (let i = 1; i <= 25; i++) {
      const jmeno = `D${String(i).padStart(2, '0')}`;
      objednavky.push(obj(`d${i}`, jmeno, '2025-05-05'));
      polozky.push(pol(`d${i}`, 'l1', (26 - i) * 10));
    }
    const vybrani = Array.from({ length: 15 }, (_, k) => `D${String(k + 11).padStart(2, '0')}`);
    const z = zebricekOdberatelu(vstup({ objednavky, polozky, vsechnyObjednavky: undefined, vsechnyPolozky: undefined, vybrani }));
    expect(z.radky.length).toBe(25);
    expect(z.radky.some((r) => r.druh === 'ostatni')).toBe(false);
    expect(z.radky.filter((r) => r.vybran).map((r) => r.nazev)).toEqual(vybrani);
    expect(z.radky.reduce((s, r) => s + r.litry, 0)).toBe(z.celekL);
  });

  it('vybraný, který v období nic neodebral, v žebříčku není (nemá co ukázat)', () => {
    const { objednavky, polozky } = mnoho();
    const z = zebricekOdberatelu(vstup({ objednavky, polozky, vsechnyObjednavky: undefined, vsechnyPolozky: undefined, vybrani: ['Nikdo'] }));
    expect(z.radky.some((r) => r.nazev === 'Nikdo')).toBe(false);
  });
});

describe('podilVybranychPoMesicich', () => {
  it('každý měsíc období: odběr vybraných, odběr všech a podíl; měsíc bez odběru nemá podíl', () => {
    const v = podilVybranychPoMesicich(vstup({ od: '2025-03-01', do: '2025-07-31' }));
    expect(v.mesice.map((m) => m.klic)).toEqual(['2025-03', '2025-04', '2025-05', '2025-06', '2025-07']);
    // březen: jen Alfa; duben: jen nepřiřazené jméno (storno se nepočítá); květen: jen Beta; červen: Alfa 50 + Beta 120
    expect(v.mesice.map((m) => [m.vybraniL, m.celekL])).toEqual([[110, 110], [0, 30], [0, 20], [50, 170], [0, 0]]);
    expect(v.mesice.map((m) => m.podil)).toEqual([1, 0, 0, 50 / 170, null]);
    expect(v.podilObdobi).toBeCloseTo(160 / 330, 6);
    expect(v.mesice[0].popis).toBe('bře 25');
  });

  it('víc vybraných se sčítá; nikdo vybraný = nulový podíl, ne chyba', () => {
    const oba = podilVybranychPoMesicich(vstup({ vybrani: ['Alfa', 'Beta'] }));
    expect(oba.podilObdobi).toBeCloseTo(300 / 330, 6);
    const nikdo = podilVybranychPoMesicich(vstup({ vybrani: [] }));
    expect(nikdo.podilObdobi).toBe(0);
    expect(nikdo.mesice.find((m) => m.klic === '2025-03')!.podil).toBe(0);
  });

  it('období přes rok: měsíce jdou po sobě včetně prázdných', () => {
    const v = podilVybranychPoMesicich(vstup({ od: '2024-11-04', do: '2025-02-10' }));
    expect(v.mesice.map((m) => m.klic)).toEqual(['2024-11', '2024-12', '2025-01', '2025-02']);
    expect(v.mesice[1]).toMatchObject({ vybraniL: 450, celekL: 450 }); // o x1: 9× 50l na 31. 12. 2024
    expect(v.mesice[2].podil).toBeNull();
  });

  it('bez objednávek v období není podíl za období', () => {
    expect(podilVybranychPoMesicich(vstup({ od: '2030-01-01', do: '2030-02-28' })).podilObdobi).toBeNull();
  });
});
