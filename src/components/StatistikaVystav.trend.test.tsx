// Statistika → Výstav: trend a poctivé srovnání (2. 12. 2026: „ty grafy udělej
// barevnější přehlednější, ta hnědá splývá" a „ať to ukazuje trend, jestli to
// roste nebo klesá").
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import StatistikaVystav, { TabulkaObdobi, TrendVeta, indexyPopisku, radaBarev } from './StatistikaVystav';
import { SLOVA_TYDNY, trendRady } from '../lib/trendRady';
import { RADA_SVETLA } from '../lib/barvyGrafu';

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [{ id: 'keg50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 }];
const PIVA = [{ id: 'b12', name: '12° Světlá' }];
const DNES = '2026-12-02'; // středa; týden od 30. 11.

/** Jeden zápis stáčení: `sudu` padesátek v daný den. */
const stoceno = (den: string, sudu: number) => ({ entry_date: den, beer_id: 'b12', package_id: 'keg50', quantity: sudu });

function vykresli(kegging: ReturnType<typeof stoceno>[], dnes = DNES) {
  return render(
    <StatistikaVystav
      bottlingRows={[]} keggingRows={kegging} fasovaniRows={[]} writeoffRows={[]}
      obaly={OBALY} piva={PIVA} orders={[]} orderItems={[]}
      dnes={dnes} obdobi="mesic" onObdobi={vi.fn()}
    />,
  );
}

const sekce = (nadpis: string) => screen.getByRole('heading', { name: nadpis }).closest('section') as HTMLElement;
const veta = (nadpis: string) => within(sekce(nadpis)).getByTestId('trend-veta');
const dlazdice = (popis: string) => screen.getByText(popis).parentElement as HTMLElement;

// Pondělky posledních 12 týdnů k 2. 12. 2026 (poslední = běžící týden).
const PONDELKY = ['2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'];

describe('Výstav — trend v grafech', () => {
  it('týdny, které rostou: věta řekne „roste" a o kolik; běžící týden se nepočítá', () => {
    // 11 ukončených týdnů po 2, 4, 6 … 22 sudech (1 hl, 2 hl … 11 hl), běžící týden skoro nic.
    const data = PONDELKY.slice(0, 11).map((p, i) => stoceno(p, 2 * (i + 1)));
    data.push(stoceno('2026-11-30', 1));
    vykresli(data);
    const v = veta('Posledních 12 týdnů');
    expect(v.getAttribute('data-smer')).toBe('roste');
    expect(v.textContent).toBe('Trend: roste — za posledních 11 ukončených týdnů přibývá v průměru 1 hl týdně (průměr je 6 hl týdně).');
  });

  it('týdny, které klesají: „klesá"', () => {
    const data = PONDELKY.slice(0, 11).map((p, i) => stoceno(p, 2 * (11 - i)));
    vykresli(data);
    expect(veta('Posledních 12 týdnů').getAttribute('data-smer')).toBe('klesa');
    expect(veta('Posledních 12 týdnů').textContent).toContain('Trend: klesá — za posledních 11 ukončených týdnů ubývá v průměru 1 hl týdně');
  });

  it('samotný rozjetý týden trend neudělá: malý běžící týden po stejných týdnech není pokles', () => {
    const data = PONDELKY.slice(0, 11).map((p) => stoceno(p, 10));
    data.push(stoceno('2026-12-01', 1)); // běžící týden zatím 0,5 hl
    vykresli(data);
    const v = veta('Posledních 12 týdnů');
    expect(v.getAttribute('data-smer')).toBe('drzi');
    expect(v.textContent).toBe('Trend: drží se — za posledních 11 ukončených týdnů zhruba stejně, kolem 5 hl týdně.');
  });

  it('týdny před prvním zápisem se nepočítají jako nuly', () => {
    // Zápisy jsou jen z posledních čtyř ukončených týdnů — starších osm nemá data.
    const data = [stoceno('2026-11-02', 10), stoceno('2026-11-09', 10), stoceno('2026-11-16', 10), stoceno('2026-11-23', 10)];
    vykresli(data);
    // Kdyby se osm prázdných týdnů bralo jako nuly, vyšel by prudký růst.
    expect(veta('Posledních 12 týdnů').textContent).toBe('Trend: drží se — za poslední 4 ukončené týdny zhruba stejně, kolem 5 hl týdně.');
  });

  it('málo dat: řekne to a nic nehádá', () => {
    vykresli([stoceno('2026-11-23', 10), stoceno('2026-11-30', 3)]);
    const v = veta('Posledních 12 týdnů');
    expect(v.getAttribute('data-smer')).toBe('neurcen');
    expect(v.textContent).toBe('Trend zatím nejde určit. Je potřeba aspoň 3 ukončené týdny se zápisem.');
  });

  it('měsíce: trend je z posledních šesti ukončených měsíců, ne z celého roku (sezóna)', () => {
    // leden–listopad: od ledna do července nahoru, od srpna dolů; prosinec běží
    const hl = [20, 30, 60, 130, 170, 220, 240, 180, 160, 140, 70];
    const data = hl.map((h, i) => stoceno(`2026-${String(i + 1).padStart(2, '0')}-10`, h * 2));
    data.push(stoceno('2026-12-01', 6));
    vykresli(data);
    const v = veta('Výstav po měsících (sudy)');
    expect(v.getAttribute('data-smer')).toBe('klesa');
    expect(v.textContent).toContain('Trend: klesá — za posledních 6 ukončených měsíců ubývá');
  });

  it('pod grafem je tabulka čísel se změnou proti předchozímu období; běžící období změnu nemá', () => {
    const data = [stoceno('2026-09-10', 20), stoceno('2026-10-10', 30), stoceno('2026-11-10', 15), stoceno('2026-12-01', 2)];
    vykresli(data);
    const tabulka = within(sekce('Výstav po měsících (sudy)')).getByTestId('tabulka-obdobi');
    expect(within(tabulka).getByText('Čísla po měsících 2026')).toBeTruthy();
    const radky = within(tabulka).getAllByRole('row').slice(1).map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim());
    // Měsíce před prvním zápisem (leden–srpen) v tabulce nejsou.
    expect(radky).toEqual(['zář10', 'říj15+50 %', 'lis7,5-50 %', 'pro1ještě běží']);
  });

  it('tabulka po týdnech: poslední (běžící) týden je „ještě běží", týdny před prvním zápisem chybí', () => {
    const data = [stoceno('2026-11-09', 10), stoceno('2026-11-16', 20), stoceno('2026-11-23', 10), stoceno('2026-12-01', 4)];
    vykresli(data);
    const tabulka = within(sekce('Posledních 12 týdnů')).getByTestId('tabulka-obdobi');
    const radky = within(tabulka).getAllByRole('row').slice(1).map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(radky).toEqual(['9.11.5', '16.11.10+100 %', '23.11.5-50 %', '30.11.2ještě běží']);
  });
});

describe('Výstav — dlaždice srovnávají stejnou část předchozího období', () => {
  it('druhého v měsíci se měsíc nesrovnává s celým minulým měsícem', () => {
    // Listopad: 1.–2. 11. 10 sudů (5 hl), zbytek měsíce dalších 190 sudů. Prosinec 1.–2. 12.: 12 sudů (6 hl).
    const data = [stoceno('2026-11-02', 10), stoceno('2026-11-20', 190), stoceno('2026-12-01', 12)];
    vykresli(data);
    const d = dlazdice('Tento měsíc');
    // 6 hl proti 5 hl za stejné dva dny = +20 %. Proti celému listopadu (100 hl) by vyšlo −94 %.
    expect(d.textContent).toContain('+20 %');
    expect(d.textContent).toContain('proti stejné části minulého měsíce');
    expect(d.textContent).not.toContain('-94');
  });

  it('týden: pondělí až dnešek proti pondělí až témuž dni minulého týdne', () => {
    // Minulý týden po–st 4 sudy (2 hl), čt–pá dalších 40. Tento týden po–st 6 sudů (3 hl).
    const data = [stoceno('2026-11-24', 4), stoceno('2026-11-27', 40), stoceno('2026-12-01', 6)];
    vykresli(data);
    const d = dlazdice('Tento týden');
    expect(d.textContent).toContain('+50 %');
    expect(d.textContent).toContain('proti stejné části minulého týdne');
  });

  it('rok: k dnešku proti loňsku ke stejnému dni', () => {
    const data = [stoceno('2025-06-10', 100), stoceno('2025-12-20', 300), stoceno('2026-06-10', 150)];
    vykresli(data);
    const d = dlazdice('Letos');
    // 75 hl proti 50 hl do 2. 12. loni = +50 %; proti celému loňsku (200 hl) by vyšlo −63 %.
    expect(d.textContent).toContain('+50 %');
    expect(d.textContent).toContain('proti loňsku ke stejnému dni');
  });
});

describe('součásti grafů', () => {
  it('TrendVeta: slovo nese text, ne jen barva a šipka', () => {
    render(<TrendVeta trend={trendRady([10, 12, 14, 16])} slova={SLOVA_TYDNY} />);
    expect(screen.getByTestId('trend-veta').textContent).toContain('Trend: roste');
  });

  it('TabulkaObdobi: bez řádků se nevykreslí', () => {
    const { container } = render(<TabulkaObdobi nadpis="Čísla" sloupec="Týden od" radky={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('TabulkaObdobi: první řádek změnu nemá (není s čím srovnat), nula před ním taky ne', () => {
    render(<TabulkaObdobi nadpis="Čísla" sloupec="Týden od" radky={[
      { popis: '2.11.', hodnota: 0, bezi: false },
      { popis: '9.11.', hodnota: 10, bezi: false },
      { popis: '16.11.', hodnota: 5, bezi: false },
    ]} />);
    const radky = screen.getAllByRole('row').slice(1).map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(radky).toEqual(['2.11.0', '9.11.10', '16.11.5-50 %']);
  });

  it('indexyPopisku: nejvyšší ukončený, poslední ukončený a běžící — ne číslo nad každým sloupcem', () => {
    const vse = [true, true, true, true, true];
    expect([...indexyPopisku([5, 30, 10, 12, 2], vse, 4)].sort()).toEqual([1, 3, 4]);
    // období bez dat se nepopisuje, i kdyby mělo nejvyšší číslo
    expect([...indexyPopisku([99, 30, 10], [false, true, true], -1)].sort()).toEqual([1, 2]);
    // nejvyšší je zároveň poslední
    expect([...indexyPopisku([5, 30], [true, true], -1)]).toEqual([1]);
    expect([...indexyPopisku([], [], -1)]).toEqual([]);
  });

  it('radaBarev: osm barev v ověřeném pořadí; bez stylů (test) vrátí zálohu ze světlé řady', () => {
    expect(radaBarev()).toEqual([...RADA_SVETLA]);
  });

  it('radaBarev bere barvy z proměnných motivu, takže tmavý režim má vlastní odstíny', () => {
    document.documentElement.style.setProperty('--graf-1', '51 140 237');
    try {
      expect(radaBarev()[0]).toBe('rgb(51 140 237)');
    } finally {
      document.documentElement.style.removeProperty('--graf-1');
    }
  });
});
