// Pruh ve Skladu: zápisy na den po dnešku (majitel 14. 12. 2026). Dnes je pondělí 14. 12. 2026.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import BudouciZapisyPruh from './BudouciZapisyPruh';
import type { Movement } from '../lib/stockLedger';

const DNES = '2026-12-14';
const KEGY_NA_STREDU: Movement[] = [
  { kind: 'kegovani', date: '2026-12-16', qty: 39, beer_id: 'b12', package_id: 'k30' },
  { kind: 'kegovani', date: '2026-12-16', qty: 24, beer_id: 'b11', package_id: 'k30' },
];

describe('BudouciZapisyPruh', () => {
  it('bez zápisů po dnešku se nevykreslí vůbec nic', () => {
    const { container } = render(<BudouciZapisyPruh pohyby={[{ kind: 'kegovani', date: '2026-12-09', qty: 63, beer_id: 'b12', package_id: 'k30' }]} dnes={DNES} otevri={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('závoz, akce a dorovnání inventury po dnešku pruh nevyvolají', () => {
    const { container } = render(<BudouciZapisyPruh dnes={DNES} otevri={vi.fn()} pohyby={[
      { kind: 'zavoz', date: '2026-12-17', qty: -5, beer_id: 'b12', package_id: 'k30' },
      { kind: 'akce', date: '2026-12-19', qty: -2, beer_id: 'b12', package_id: 'k30' },
      { kind: 'dorovnani', date: '2026-12-31', qty: 2, beer_id: 'b12', package_id: 'k30' },
    ]} />);
    expect(container.firstChild).toBeNull();
  });

  it('ukáže, co se nepočítá, ke kterému dni a kolik', () => {
    render(<BudouciZapisyPruh pohyby={KEGY_NA_STREDU} dnes={DNES} otevri={vi.fn()} />);
    const pruh = screen.getByTestId('budouci-zapisy');
    expect(pruh.getAttribute('role')).toBe('status');
    expect(within(pruh).getByText('Sklad zatím nepočítá zápisy na dny, které teprve budou')).toBeTruthy();
    expect(within(pruh).getByText(/Započtou se až ten den/)).toBeTruthy();
    expect(screen.getByTestId('budouci-den-2026-12-16').textContent).toBe('st 16. 12. (za 2 dny): Stáčení KEG 63 ks');
  });

  it('tlačítko otevře Přehled Stáčení KEG', () => {
    const otevri = vi.fn();
    render(<BudouciZapisyPruh pohyby={KEGY_NA_STREDU} dnes={DNES} otevri={otevri} />);
    fireEvent.click(screen.getByRole('button', { name: 'Opravit den: Stáčení KEG' }));
    expect(otevri).toHaveBeenCalledWith('kegging', 'prehled');
  });

  it('víc druhů a dnů: jedno tlačítko na každé místo opravy', () => {
    const otevri = vi.fn();
    render(<BudouciZapisyPruh dnes={DNES} otevri={otevri} pohyby={[
      ...KEGY_NA_STREDU,
      { kind: 'staceni', date: '2026-12-18', qty: 120, beer_id: 'b12', package_id: 'l1' },
      { kind: 'fasovani', date: '2026-12-18', qty: -6, beer_id: 'b12', package_id: 'l1' },
      { kind: 'odpis', date: '2026-12-18', qty: -1, beer_id: 'b12', package_id: 'l1' },
    ]} />);
    expect(screen.getByTestId('budouci-den-2026-12-18').textContent).toBe('pá 18. 12. (za 4 dny): Stáčení lahví 120 ks, Fasování 6 ks, Odpis 1 ks');
    const tlacitka = screen.getAllByRole('button').map((b) => b.textContent);
    expect(tlacitka).toEqual(['Opravit den: Stáčení KEG', 'Opravit den: Stáčení lahví', 'Opravit den: Fasování']);
    fireEvent.click(screen.getByRole('button', { name: 'Opravit den: Fasování' }));
    expect(otevri).toHaveBeenCalledWith('prodejna', undefined);
  });

  it('bez funkce pro otevření (Sklad bez navigace) ukáže jen text, tlačítka ne', () => {
    render(<BudouciZapisyPruh pohyby={KEGY_NA_STREDU} dnes={DNES} />);
    expect(screen.getByTestId('budouci-zapisy')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
