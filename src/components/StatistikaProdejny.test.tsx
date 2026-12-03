// Statistika → Prodejna (majitel 2. 12. 2026: „detailní statistiku prodejny, kolik, kdy, co se fasovalo").
// Data jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import StatistikaProdejny from './StatistikaProdejny';
import type { ZapisProdejny } from '../lib/statistikaProdejny';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [
  { id: 'b1', label: '1l', kind: 'bottle', volume_l: 1 },
  { id: 'b15', label: '1.5l', kind: 'bottle', volume_l: 1.5 },
  { id: 'b05', label: '0.5l', kind: 'bottle', volume_l: 0.5 },
];
const PIVA = [{ id: 'p12', name: '12° Světlá' }, { id: 'pj', name: 'Jantar' }, { id: 'pw', name: 'Winter (neaktivní)' }];
const DNES = '2026-12-02';
const z = (entry_date: string, beer_id: string, package_id: string, quantity: number): ZapisProdejny => ({ entry_date, beer_id, package_id, quantity });

// Každý měsíc víc (čvc 10 l … lis 50 l) → roste; vždy v pátek, jednou v úterý.
const ZAPISY = [
  z('2026-07-03', 'p12', 'b1', 10),
  z('2026-08-07', 'p12', 'b1', 20),
  z('2026-09-04', 'pj', 'b15', 20),
  z('2026-10-02', 'p12', 'b05', 80),
  z('2026-11-06', 'p12', 'b1', 30),
  z('2026-11-10', 'pw', 'b1', 20),
  z('2026-12-01', 'pj', 'b1', 4),
];
const vykresli = (zapisy = ZAPISY) => render(<StatistikaProdejny zapisy={zapisy} obaly={OBALY} piva={PIVA} dnes={DNES} />);

describe('StatistikaProdejny', () => {
  it('souhrn: kolik za 12 měsíců, průměr týdně, naposledy, jak často', () => {
    vykresli();
    const souhrn = screen.getByTestId('prodejna-souhrn');
    expect(souhrn.textContent).toContain('od července 2026');
    expect(within(souhrn).getByText('154 l')).toBeTruthy(); // 10+20+30+40+30+20+4
    expect(within(souhrn).getByText('184 ks · 7 dní fasování')).toBeTruthy();
    expect(within(souhrn).getByText('út 1. 12.')).toBeTruthy();
    expect(within(souhrn).getByText('včera')).toBeTruthy();
    // 3. 7. → 1. 12. = 151 dní, 6 mezer → 25
    expect(within(souhrn).getByText('každých 25 dní')).toBeTruthy();
  });

  it('graf: trend „roste", tabulka čísel v litrech; přepnutí na kusy a na týdny', () => {
    vykresli();
    const graf = screen.getByTestId('prodejna-graf');
    expect(within(graf).getByTestId('trend-veta').getAttribute('data-smer')).toBe('roste');
    // Prodejna je v litrech, ne v hl jako Výstav (10, 20, 30, 40, 50 l → přibývá 10 l, průměr 30 l).
    expect(within(graf).getByTestId('trend-veta').textContent).toContain('přibývá v průměru 10 l měsíčně (průměr je 30 l měsíčně)');
    const radky = () => within(within(graf).getByTestId('tabulka-obdobi')).getAllByRole('row').slice(1).map((r) => r.cells[0].textContent + ' ' + r.cells[1].textContent);
    expect(within(within(graf).getByTestId('tabulka-obdobi')).getByRole('columnheader', { name: 'l' })).toBeTruthy();
    expect(radky()).toEqual(['čvc 26 10', 'srp 26 20', 'zář 26 30', 'říj 26 40', 'lis 26 50', 'pro 26 4']);
    fireEvent.click(within(graf).getByRole('button', { name: 'Kusy' }));
    expect(within(graf).getByTestId('trend-veta').textContent).toMatch(/ ks měsíčně/);
    expect(radky()).toEqual(['čvc 26 10', 'srp 26 20', 'zář 26 20', 'říj 26 80', 'lis 26 50', 'pro 26 4']);
    expect(within(within(graf).getByTestId('tabulka-obdobi')).getByRole('columnheader', { name: 'ks' })).toBeTruthy();
    fireEvent.click(within(graf).getByRole('button', { name: 'Týdny' }));
    expect(screen.getByText('Fasování po týdnech')).toBeTruthy();
  });

  it('kdy: nejvíc, nejmíň a nejčastější den v týdnu', () => {
    vykresli();
    expect(screen.getByTestId('prodejna-nejvic').textContent).toBe('Nejvíc: listopad 2026 — 50 l');
    expect(screen.getByTestId('prodejna-nejmin').textContent).toBe('Nejmíň: červenec 2026 — 10 l');
    expect(screen.queryByTestId('prodejna-bez')).toBeNull();
    expect(screen.getByTestId('prodejna-nejcastejsi-den').textContent).toBe('Nejčastěji pátek (5 z 7 dní).');
    const dny = within(screen.getByTestId('prodejna-dny')).getAllByRole('listitem').map((li) => li.textContent);
    expect(dny[0]).toBe('po0 · 0 l');
    expect(dny[1]).toBe('út2 · 24 l');
    expect(dny[4]).toBe('pá5 · 130 l');
  });

  it('co: piva podle litrů (i neaktivní pivo jménem z katalogu)', () => {
    vykresli();
    const piva = within(screen.getByTestId('prodejna-piva')).getAllByRole('listitem').map((li) => li.textContent);
    expect(piva).toEqual(['12° Světlá100 l · 140 ks', 'Jantar34 l · 24 ks', 'Winter (neaktivní)20 l · 20 ks']);
  });

  it('obaly: pořadí podle kusů a podíl kusů', () => {
    vykresli();
    const obaly = within(screen.getByTestId('prodejna-obaly')).getAllByRole('row').slice(1).map((r) => [...r.cells].map((c) => c.textContent));
    expect(obaly).toEqual([
      ['1l', '84', '84', '46 %'], // 84 ze 184 kusů
      ['0.5l', '80', '40', '43 %'],
      ['1.5l', '20', '30', '11 %'],
    ]);
    const matice = within(screen.getByTestId('prodejna-matice')).getAllByRole('row').map((r) => [...r.cells].map((c) => c.textContent));
    expect(matice).toEqual([
      ['Pivo', '1l', '0.5l', '1.5l', 'Litrů'],
      ['12° Světlá', '60', '80', '·', '100'],
      ['Jantar', '4', '·', '20', '34'],
      ['Winter (neaktivní)', '20', '·', '·', '20'],
    ]);
  });

  it('po měsících podrobně: od nejnovějšího, běžící měsíc označený, nejvíc pivo', () => {
    vykresli();
    const radky = within(screen.getByTestId('prodejna-mesice')).getAllByRole('row').slice(1).map((r) => [...r.cells].map((c) => c.textContent));
    expect(radky[0]).toEqual(['prosinec 2026 (běží)', '4', '4', '1', 'Jantar']);
    expect(radky[1]).toEqual(['listopad 2026', '50', '50', '2', '12° Světlá']);
    expect(radky[radky.length - 1]).toEqual(['červenec 2026', '10', '10', '1', '12° Světlá']);
    expect(radky).toHaveLength(6);
  });

  it('měsíc bez fasování se ukáže; poznámka o starších datech z Disku', () => {
    vykresli(ZAPISY.filter((x) => x.entry_date !== '2026-09-04'));
    expect(screen.getByTestId('prodejna-bez').textContent).toBe('Bez fasování: 1 měsíc');
    expect(screen.getByTestId('prodejna-poznamka').textContent).toContain('Starší fasování (do června) nahraje správce v Excel → Import → Starší data do statistik.');
  });

  it('se staršími daty z tabulky to řekne nahoře i dole', () => {
    render(<StatistikaProdejny zapisy={ZAPISY} obaly={OBALY} piva={PIVA} dnes={DNES} sArchivem />);
    expect(screen.getByTestId('prodejna-souhrn').textContent).toContain('Do 30. 6. 2026 z tabulky Fasování prodejna na Disku, od 1. 7. 2026 zápisy z Fasování → Prodejna.');
    expect(screen.getByTestId('prodejna-poznamka').textContent).toBe('Do 30. 6. 2026 data z tabulky na Disku (Excel → Import → Starší data do statistik), od 1. 7. 2026 z appky.');
  });

  it('porovnání let: letošek po letech; s tabulkou z Disku i odkud data jsou', () => {
    // Zápisy od 20. 12. 2024 → rok 2025 je celý a dá se s ním srovnat; 2024 ne.
    const sLoni = [z('2024-12-20', 'p12', 'b1', 2), z('2025-03-06', 'p12', 'b1', 15), z('2025-12-30', 'p12', 'b1', 5), ...ZAPISY];
    render(<StatistikaProdejny zapisy={sLoni} obaly={OBALY} piva={PIVA} dnes={DNES} sArchivem />);
    const karta = screen.getByTestId('prodejna-po-letech');
    // 2026: 10 + 20 + 30 + 40 + 30 + 20 + 4 = 154 l; do 2. 12. loni 15 l (30. 12. ještě ne) → +927 %.
    expect(within(karta).getAllByRole('row').map((r) => r.textContent)).toEqual([
      'RokCelkemDo 2. 12.Proti loňsku', '2026zatím1,5 hl1,5 hl+927 %', '20250,2 hl0,2 hl–', '2024od 20. 12.0 hl0 hl–',
    ]);
    expect(within(karta).getByTestId('porovnani-let-poznamka').textContent).toContain('Do 30. 6. 2026 ze staré tabulky Fasování prodejna, od 1. 7. 2026 z appky.');
  });

  it('bez zápisů jen řekne, že se nic nefasovalo', () => {
    vykresli([]);
    expect(screen.getByText('Do prodejny se zatím nic nefasovalo (Fasování → Prodejna).')).toBeTruthy();
    expect(screen.queryByTestId('prodejna-limonady')).toBeNull();
  });

  it('limonády zvlášť: jen součet za stejných 12 měsíců, do čísel výš nejdou', () => {
    const LIMONADY = [
      z('2026-11-13', 'pc', 'b05', 20), // 10 l
      { entry_date: '2026-10-02', beer_id: null, beer_name: 'Limo grep', package_id: null, package_label: 'Lahve 1,5l', quantity: 4 }, // 6 l
      z('2025-11-28', 'pc', 'b1', 50), // mimo 12 měsíců
    ];
    render(<StatistikaProdejny zapisy={ZAPISY} limonady={LIMONADY} obaly={OBALY} piva={PIVA} dnes={DNES} />);
    expect(screen.getByTestId('prodejna-limonady').textContent).toBe('Limonády zvlášť (v číslech nejsou): 24 ks · 16 l za 12 měsíců');
    // Čísla piva se nezměnila.
    expect(within(screen.getByTestId('prodejna-souhrn')).getByText('154 l')).toBeTruthy();
  });

  it('jen limonády: prázdný stav a pod ním jejich součet', () => {
    render(<StatistikaProdejny zapisy={[]} limonady={[z('2026-11-13', 'pc', 'b1', 6)]} obaly={OBALY} piva={PIVA} dnes={DNES} />);
    expect(screen.getByText('Do prodejny se zatím nic nefasovalo (Fasování → Prodejna).')).toBeTruthy();
    expect(screen.getByTestId('prodejna-limonady').textContent).toBe('Limonády zvlášť (v číslech nejsou): 6 ks · 6 l za 12 měsíců');
  });
});
