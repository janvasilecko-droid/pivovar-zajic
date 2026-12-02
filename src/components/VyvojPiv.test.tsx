// Statistika → Po pivech: graf vývoje piv v čase a mezi sebou (2. 12. 2026).
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import VyvojPiv, { MAX_PIV_V_GRAFU } from './VyvojPiv';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [{ id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 }];
const PIVA = [
  { id: 'b12', name: '12° Světlá' }, { id: 'b11', name: '11° Světlá' }, { id: 'b10', name: '10° Desítka' },
  { id: 'jan', name: 'Jantar' }, { id: 'osm', name: 'Osma' }, { id: 'lim', name: 'Bez dat' },
];
const DNES = '2026-12-02';
const MESICE = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
// 12°: roste (2,4,6,8,10,12 sudů), 11°: klesá (12…2), 10°: drží (5×), Jantar a Osma málo.
const SUDY = [
  ...MESICE.map((m, i) => ({ entry_date: `${m}-10`, beer_id: 'b12', package_id: 'k50', quantity: 2 * (i + 1) })),
  ...MESICE.map((m, i) => ({ entry_date: `${m}-11`, beer_id: 'b11', package_id: 'k50', quantity: 12 - 2 * i })),
  ...MESICE.map((m) => ({ entry_date: `${m}-12`, beer_id: 'b10', package_id: 'k50', quantity: 5 })),
  { entry_date: '2026-11-05', beer_id: 'jan', package_id: 'k50', quantity: 1 },
  { entry_date: '2026-11-06', beer_id: 'osm', package_id: 'k50', quantity: 1 },
];

const vykresli = (lahve: typeof SUDY = []) => render(<VyvojPiv sudy={SUDY} lahve={lahve} obaly={OBALY} piva={PIVA} dnes={DNES} />);
const volba = () => within(screen.getByTestId('vyvoj-piv-volba'));
const tlacitko = (nazev: string) => volba().getByRole('button', { name: nazev });
const barvaTecky = (nazev: string) => (tlacitko(nazev).querySelector('span[aria-hidden="true"]') as HTMLElement | null)?.style.backgroundColor ?? null;

describe('VyvojPiv', () => {
  it('nabídka jen s pivy, která mají data; výchozí tři největší za rok', () => {
    vykresli();
    expect(volba().getAllByRole('button').map((b) => b.textContent)).toEqual(['12° Světlá', '11° Světlá', '10° Desítka', 'Jantar', 'Osma']);
    const zapnuta = volba().getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
    expect(zapnuta).toEqual(['12° Světlá', '11° Světlá', '10° Desítka']);
  });

  it(`najednou nejvýš ${MAX_PIV_V_GRAFU} piva; odebrat a přidat jde`, () => {
    vykresli();
    fireEvent.click(tlacitko('Jantar'));
    expect(tlacitko('Jantar').getAttribute('aria-pressed')).toBe('true');
    expect((tlacitko('Osma') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(tlacitko('11° Světlá'));
    expect((tlacitko('Osma') as HTMLButtonElement).disabled).toBe(false);
  });

  it('barva patří pivu: odebrání jiného piva ho nepřebarví', () => {
    vykresli();
    const predtim = barvaTecky('10° Desítka');
    expect(predtim).toBeTruthy();
    expect(barvaTecky('12° Světlá')).not.toBe(predtim);
    fireEvent.click(tlacitko('12° Světlá'));
    fireEvent.click(tlacitko('11° Světlá'));
    expect(barvaTecky('10° Desítka')).toBe(predtim);
    expect(barvaTecky('12° Světlá')).toBeNull();
  });

  it('jedno pivo: věta a čára trendu; víc piv věta ne', () => {
    vykresli();
    expect(screen.queryByTestId('trend-veta')).toBeNull();
    fireEvent.click(tlacitko('11° Světlá'));
    fireEvent.click(tlacitko('10° Desítka'));
    expect(screen.getByTestId('trend-veta').getAttribute('data-smer')).toBe('roste');
    fireEvent.click(tlacitko('12° Světlá'));
    expect(screen.getByText('Vyber aspoň jedno pivo.')).toBeTruthy();
  });

  it('tabulka všech piv: hektolitry za 12 měsíců a směr trendu', () => {
    vykresli();
    const radky = within(screen.getByTestId('vyvoj-piv-srovnani')).getAllByRole('row').slice(1);
    expect(radky.map((r) => `${r.querySelector('th')?.textContent} ${r.querySelectorAll('td')[0].textContent} ${r.getAttribute('data-smer')}`)).toEqual([
      '12° Světlá 21 roste',
      '11° Světlá 21 klesa',
      '10° Desítka 15 drzi',
      'Jantar 0,5 neurcen',
      'Osma 0,5 neurcen',
    ]);
  });

  it('lahve zvlášť; bez zápisů lahví prázdný stav s možností přepnout zpět', () => {
    vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Lahve' }));
    expect(screen.getByText(/žádné zápisy stáčení lahví/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sudy' }));
    expect(tlacitko('12° Světlá').getAttribute('aria-pressed')).toBe('true');
  });

  it('přepnutí na týdny', () => {
    vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Týdny' }));
    expect(screen.getByText(/posledních 12 týdnů/, { selector: 'caption' })).toBeTruthy();
  });
});
