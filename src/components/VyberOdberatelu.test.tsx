// Výběr víc odběratelů klepnutím (majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů" a po zkoušce na telefonu
// „ať to můžu líp naklikávat, ten scroller se blbě na telefonu posouvá"). Vymyšlená jména.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import VyberOdberatelu, { POCET_HNED } from './VyberOdberatelu';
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
/** Hodně odběratelů (jako skutečných šedesát): O01 největší … */
const MNOHO: OdberatelVeVyberu[] = Array.from({ length: 30 }, (_, i) => ({ nazev: `O${String(i + 1).padStart(2, '0')}`, litry: (31 - i) * 100, objednavek: 1 }));

/** Řízená komponenta potřebuje někoho, kdo drží výběr — jako ji drží obrazovka. */
function Drzak({ seznam = SEZNAM, start = [], zmena, sloucena }: { seznam?: OdberatelVeVyberu[]; start?: string[]; zmena?: (v: string[]) => void; sloucena?: Map<string, string[]> }) {
  const [vybrani, setVybrani] = useState<string[]>(start);
  return <VyberOdberatelu seznam={seznam} vybrani={vybrani} onZmena={(v) => { setVybrani(v); zmena?.(v); }} sloucena={sloucena} />;
}
const chip = (nazev: string) => within(screen.getByTestId('podil-chipy')).getByRole('button', { name: nazev });
const nazvyChipu = () => [...screen.getByTestId('podil-chipy').querySelectorAll('button')].map((b) => b.textContent);
const vybraniChipy = () => [...screen.getByTestId('podil-vybrani').querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));

describe('VyberOdberatelu', () => {
  it('každý odběratel je chip v pořadí podle odběru; nic není vybrané', () => {
    render(<Drzak />);
    expect(nazvyChipu()).toEqual(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Dávno nebral']);
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 0 z 7');
    expect(screen.getByTestId('podil-nikdo').textContent).toContain('Zatím nikdo');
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

  it('vybraní jsou nahoře vždycky vidět a odeberou se jedním klepnutím', () => {
    const zmena = vi.fn();
    render(<Drzak start={['Gama', 'Alfa']} zmena={zmena} />);
    expect(vybraniChipy()).toEqual(['Odebrat Gama', 'Odebrat Alfa']);
    expect(screen.queryByTestId('podil-nikdo')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat Gama' }));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa']);
    expect(vybraniChipy()).toEqual(['Odebrat Alfa']);
    expect(chip('Gama').getAttribute('aria-pressed')).toBe('false');
  });

  it('hledání bez háčků zúží chipy; vybraní zůstávají nahoře, i když je hledání nezahrnuje', () => {
    render(<Drzak start={['Gama']} />);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'ricany' } });
    expect(nazvyChipu()).toEqual(['Lokálka Říčany']);
    expect(vybraniChipy()).toEqual(['Odebrat Gama']);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'xyz' } });
    expect(screen.getByText('Nikoho takového nenacházím.')).toBeTruthy();
    expect(vybraniChipy()).toEqual(['Odebrat Gama']);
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
    expect(screen.getByTestId('podil-nikdo')).toBeTruthy();
  });

  it('popisek chipu řekne odběr za 12 měsíců a jména sloučená pod odběratele (skupina závozu)', () => {
    render(<Drzak sloucena={new Map([['Alfa', ['Beta2', 'Gama2']]])} />);
    expect(chip('Alfa').getAttribute('title')).toContain('50 hl za 12 měsíců');
    expect(chip('Alfa').getAttribute('title')).toContain('včetně: Beta2, Gama2');
    expect(chip('Dávno nebral').getAttribute('title')).toBe('za 12 měsíců nic');
  });
});

describe('VyberOdberatelu — dlouhý seznam bez vnitřního posuvníku (telefon)', () => {
  it(`hned je vidět ${POCET_HNED} největších, ostatní za „Ukázat všechny" — seznam se rozbalí do stránky`, () => {
    render(<Drzak seznam={MNOHO} />);
    expect(nazvyChipu().length).toBe(POCET_HNED);
    expect(nazvyChipu()[0]).toBe('O01');
    const rozbalit = screen.getByTestId('podil-vsichni');
    expect(rozbalit.textContent).toBe('Ukázat všechny (30)');
    expect(rozbalit.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(rozbalit);
    expect(nazvyChipu().length).toBe(30);
    expect(screen.getByTestId('podil-vsichni').textContent).toBe('Ukázat méně');
    expect(screen.getByTestId('podil-vsichni').getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(nazvyChipu().length).toBe(POCET_HNED);
  });

  it('při hledání se ukážou všichni nalezení a tlačítko rozbalení zmizí', () => {
    render(<Drzak seznam={MNOHO} />);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'o2' } });
    // „o2" najde O20–O29 — všechno mimo prvních dvanáct, které jsou vidět hned
    expect(nazvyChipu()).toEqual(['O20', 'O21', 'O22', 'O23', 'O24', 'O25', 'O26', 'O27', 'O28', 'O29']);
    expect(screen.queryByTestId('podil-vsichni')).toBeNull();
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: '' } });
    expect(nazvyChipu().length).toBe(POCET_HNED);
    expect(screen.getByTestId('podil-vsichni')).toBeTruthy();
  });

  it('vybraný, který je mimo prvních dvanáct, je vidět nahoře mezi vybranými a jde odebrat', () => {
    const zmena = vi.fn();
    render(<Drzak seznam={MNOHO} start={['O30']} zmena={zmena} />);
    expect(nazvyChipu()).not.toContain('O30');
    expect(vybraniChipy()).toEqual(['Odebrat O30']);
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat O30' }));
    expect(zmena).toHaveBeenLastCalledWith([]);
  });

  it('rozbalení nemění výběr a krátký seznam tlačítko nemá', () => {
    render(<Drzak seznam={MNOHO} start={['O01']} />);
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 1 z 30');
    expect(chip('O01').getAttribute('aria-pressed')).toBe('true');
    render(<Drzak />);
    expect(screen.queryAllByTestId('podil-vsichni').length).toBe(1); // jen u dlouhého; krátký seznam (7) tlačítko nemá
  });

  it('nikde není okno s vlastním posuvníkem (max-height + overflow) — na telefonu se prst zasekává', () => {
    const { container } = render(<Drzak seznam={MNOHO} />);
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(container.querySelector('.overflow-y-auto, .overflow-auto, .overflow-y-scroll, [class*="max-h-"]')).toBeNull();
  });
});
