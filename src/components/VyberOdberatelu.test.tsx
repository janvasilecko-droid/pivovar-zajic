// Výběr víc odběratelů klepnutím (majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů"). Vymyšlená jména.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import VyberOdberatelu from './VyberOdberatelu';
import type { OdberatelVeVyberu } from '../lib/statistikaOdberatele';

const SEZNAM: OdberatelVeVyberu[] = [
  { nazev: 'Alfa', litry: 5000, objednavek: 10 },
  { nazev: 'Lokálka Říčany', litry: 4000, objednavek: 9 },
  { nazev: 'Beta', litry: 3000, objednavek: 8 },
  { nazev: 'Gama', litry: 2000, objednavek: 7 },
  { nazev: 'Delta', litry: 1000, objednavek: 6 },
  { nazev: 'Epsilon', litry: 500, objednavek: 5 },
  { nazev: 'Dávno nebral', litry: 0, objednavek: 0 },
];

/** Řízená komponenta potřebuje někoho, kdo drží výběr — jako ji drží obrazovka. */
function Drzak({ start = [], zmena, sloucena }: { start?: string[]; zmena?: (v: string[]) => void; sloucena?: Map<string, string[]> }) {
  const [vybrani, setVybrani] = useState<string[]>(start);
  return <VyberOdberatelu seznam={SEZNAM} vybrani={vybrani} onZmena={(v) => { setVybrani(v); zmena?.(v); }} sloucena={sloucena} />;
}
const chip = (nazev: string) => screen.getByRole('button', { name: nazev });
const nazvyChipu = () => [...screen.getByTestId('podil-chipy').querySelectorAll('button')].map((b) => b.textContent);

describe('VyberOdberatelu', () => {
  it('každý odběratel je chip v pořadí podle odběru; nic není vybrané', () => {
    render(<Drzak />);
    expect(nazvyChipu()).toEqual(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Dávno nebral']);
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 0 z 7');
  });

  it('klepnutí přidá, další odebere; pořadí chipů se nemění', () => {
    const zmena = vi.fn();
    render(<Drzak zmena={zmena} />);
    fireEvent.click(chip('Beta'));
    fireEvent.click(chip('Alfa'));
    expect(zmena).toHaveBeenLastCalledWith(['Beta', 'Alfa']);
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 2 z 7');
    expect(nazvyChipu()[0]).toBe('Alfa');
    fireEvent.click(chip('Beta'));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa']);
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('false');
  });

  it('hledání bez háčků zúží chipy, vybraný zůstává i když ho hledání nezahrnuje', () => {
    render(<Drzak start={['Gama']} />);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'ricany' } });
    expect(nazvyChipu()).toEqual(['Lokálka Říčany', 'Gama']);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'xyz' } });
    expect(nazvyChipu()).toEqual(['Gama']);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: '' } });
    fireEvent.click(chip('Gama'));
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'xyz' } });
    expect(screen.getByText('Nikoho takového nenacházím.')).toBeTruthy();
  });

  it('„Největších 5" vybere pět největších (kdo za 12 měsíců nic nebral, mezi ně nepatří)', () => {
    const zmena = vi.fn();
    render(<Drzak zmena={zmena} />);
    fireEvent.click(screen.getByTestId('podil-nejvetsi'));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta']);
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 5 z 7');
  });

  it('„Největších 5" nevybere ty, kdo za 12 měsíců nic nebrali, ani když by na pět nezbylo', () => {
    const zmena = vi.fn();
    const malo: OdberatelVeVyberu[] = [
      { nazev: 'Prvni', litry: 100, objednavek: 1 }, { nazev: 'Druhy', litry: 50, objednavek: 1 },
      { nazev: 'Treti', litry: 0, objednavek: 0 }, { nazev: 'Ctvrty', litry: 0, objednavek: 0 },
    ];
    render(<VyberOdberatelu seznam={malo} vybrani={[]} onZmena={zmena} />);
    fireEvent.click(screen.getByTestId('podil-nejvetsi'));
    expect(zmena).toHaveBeenLastCalledWith(['Prvni', 'Druhy']);
  });

  it('„Zrušit výběr" je vypnuté, dokud nic není vybrané; pak výběr vyprázdní', () => {
    render(<Drzak start={['Alfa', 'Beta']} />);
    const zrusit = screen.getByTestId('podil-zrusit') as HTMLButtonElement;
    expect(zrusit.disabled).toBe(false);
    fireEvent.click(zrusit);
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 0 z 7');
    expect((screen.getByTestId('podil-zrusit') as HTMLButtonElement).disabled).toBe(true);
  });

  it('popisek chipu řekne odběr za 12 měsíců a jména sloučená pod odběratele (skupina závozu)', () => {
    render(<Drzak sloucena={new Map([['Alfa', ['Beta2', 'Gama2']]])} />);
    expect(chip('Alfa').getAttribute('title')).toContain('50 hl za 12 měsíců');
    expect(chip('Alfa').getAttribute('title')).toContain('včetně: Beta2, Gama2');
    expect(chip('Dávno nebral').getAttribute('title')).toBe('za 12 měsíců nic');
  });
});
