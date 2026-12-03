// Po pivech → piva po letech — data jsou vymyšlená.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PivoPoLetech, VsechnaPivaPoLetech } from './PivaPoLetech';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [{ id: 'k50', label: '50l', kind: 'keg', volume_l: 50 }, { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 }];
const PIVA = [{ id: 'b12', name: '12° Světlá' }, { id: 'b11', name: '11° Světlá' }, { id: 'bsa', name: 'Summer Ale' }];
const sud = (den: string, beer: string, kusu: number) => ({ entry_date: den, beer_id: beer, package_id: 'k50', quantity: kusu });
const SUDY = [
  sud('2024-11-04', 'b12', 2), // začátek zápisů
  sud('2025-03-03', 'b12', 10), sud('2025-03-04', 'b11', 4), sud('2025-12-20', 'b12', 6),
  sud('2026-03-03', 'b12', 12), sud('2026-03-05', 'b11', 2), sud('2026-05-05', 'bsa', 3),
];
const LAHVE = [{ entry_date: '2026-04-04', beer_id: 'b12', package_id: 'l1', quantity: 30 }];
const DNES = '2026-12-03';

describe('VsechnaPivaPoLetech', () => {
  it('piva vedle sebe po letech, letošek proti stejnému období loni; neúplný rok s hvězdičkou', () => {
    const onVyber = vi.fn();
    render(<VsechnaPivaPoLetech sudy={SUDY} lahve={LAHVE} obaly={OBALY} piva={PIVA} dnes={DNES} vybrane="b12" onVyber={onVyber} />);
    const karta = screen.getByTestId('piva-po-letech');
    const radky = within(karta).getAllByRole('row').map((r) => r.textContent);
    expect(radky).toEqual([
      'Pivo2024*20252026zatímProti loňsku',
      // 12°: 2024 1 hl, 2025 8 hl, 2026 6 hl; do 3. 12. letos 6 hl proti 5 hl loni (bez 20. 12. 2025) = +20 %.
      '12° Světlá186+20 %',
      'Summer Ale––1,5–', // loni nic → změna se neukáže
      '11° Světlá–21-50 %',
    ]);
    expect(karta.textContent).toContain('* 2024 jen od 4. 11. 2024');
    fireEvent.click(within(karta).getByRole('button', { name: 'Summer Ale' }));
    expect(onVyber).toHaveBeenCalledWith('bsa');
    // Lahve: zápisy až od 4. 4. 2026 (pokrytí lahví je zvlášť) — jen 12° v roce 2026, s hvězdičkou.
    fireEvent.click(within(karta).getByRole('button', { name: 'Lahve' }));
    expect(within(karta).getAllByRole('row').map((r) => r.textContent)).toEqual(['Pivo2026*zatímProti loňsku', '12° Světlá0,3–']);
    expect(karta.textContent).toContain('* 2026 jen od 4. 4. 2026');
  });
});

describe('PivoPoLetech', () => {
  it('vybrané pivo po letech; pokrytí z celého zdroje, ne jen z piva', () => {
    render(<PivoPoLetech sudy={SUDY} lahve={LAHVE} obaly={OBALY} pivo={PIVA[2]} dnes={DNES} />);
    const karta = screen.getByTestId('pivo-po-letech');
    expect(karta.textContent).toContain('Summer Ale po letech');
    // Summer Ale se vařila až 2026, ale zápisy jsou od 4. 11. 2024 → 2025 je opravdu nula, ne „bez dat".
    expect(within(karta).getAllByRole('row').map((r) => r.textContent)).toEqual([
      'RokCelkemDo 3. 12.Proti loňsku',
      '2026zatím1,5 hl1,5 hl–',
      '20250 hl0 hl–',
      '2024od 4. 11.0 hl0 hl–',
    ]);
  });
});
