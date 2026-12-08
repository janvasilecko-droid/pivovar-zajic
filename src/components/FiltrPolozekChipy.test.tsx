// 🔎 Chipy filtru: pivo, obal, odběratel (components/FiltrPolozekChipy.tsx).
// Co se v nabídce ukáže, počítá lib/polozkovyFiltr.ts (má vlastní test); tady se hlídá jen vzhled a klepání:
// řada bez z čeho vybírat se neukazuje, klepnutí na vybraný chip filtr zruší, „Zrušit filtr" zruší všechno.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FiltrPolozekChipy } from './FiltrPolozekChipy';
import { BEZ_FILTRU, type ChipyFiltru, type FiltrPolozek } from '../lib/polozkovyFiltr';

afterEach(cleanup);

const chip = (klic: string, nazev: string, kusu: number, objednavek = 1, barva: string | null = null) => ({ klic, nazev, kusu, objednavek, barva });
const NABIDKA: ChipyFiltru = {
  piva: [chip('b12', '12° Světlá', 17, 3, '#e8b923'), chip('b11', '11° Světlá', 7, 2)],
  obaly: [chip('k30', '30l', 12, 3), chip('k50', '50l', 3, 2)],
  odberatele: [chip('pA', 'Hospoda U Zajíce', 6), chip('pB', 'Bistro Chmel', 4)],
};
const vykresli = (nabidka: ChipyFiltru, filtr: FiltrPolozek = BEZ_FILTRU, extra: Partial<Parameters<typeof FiltrPolozekChipy>[0]> = {}) => {
  const onZmena = vi.fn();
  const r = render(<FiltrPolozekChipy chipy={nabidka} filtr={filtr} onZmena={onZmena} {...extra} />);
  return { onZmena, ...r };
};
const rada = (popis: string) => within(screen.getByRole('group', { name: popis })).getAllByRole('button');

describe('FiltrPolozekChipy', () => {
  it('řady piv a obalů; odběratelé jen na požádání', () => {
    vykresli(NABIDKA);
    expect(rada('Filtr podle piva').map((b) => b.textContent)).toEqual(['Všechna piva', '12° Světlá 17 ks', '11° Světlá 7 ks']);
    expect(rada('Filtr podle obalu').map((b) => b.textContent)).toEqual(['Všechny obaly', '30l 12 ks', '50l 3 ks']);
    expect(screen.queryByRole('group', { name: 'Filtr podle odběratele' })).toBeNull();
  });

  it('s ukazOdberatele je i řada odběratelů', () => {
    vykresli(NABIDKA, BEZ_FILTRU, { ukazOdberatele: true });
    expect(rada('Filtr podle odběratele').map((b) => b.textContent)).toEqual(['Všichni odběratelé', 'Hospoda U Zajíce 6 ks', 'Bistro Chmel 4 ks']);
  });

  it('klepnutí na chip pošle filtr s tím pivem; ostatní zůstanou', () => {
    const { onZmena } = vykresli(NABIDKA, { pivo: null, obal: 'k30', odberatel: null });
    fireEvent.click(screen.getByRole('button', { name: /^12° Světlá \d/ }));
    expect(onZmena).toHaveBeenCalledWith({ pivo: 'b12', obal: 'k30', odberatel: null });
  });

  it('klepnutí na vybraný chip filtr té skupiny zruší; „Všechna piva" taky', () => {
    const { onZmena } = vykresli(NABIDKA, { pivo: 'b12', obal: 'k30', odberatel: null });
    fireEvent.click(screen.getByRole('button', { name: /^12° Světlá \d/ }));
    expect(onZmena).toHaveBeenLastCalledWith({ pivo: null, obal: 'k30', odberatel: null });
    fireEvent.click(screen.getByRole('button', { name: 'Všechna piva' }));
    expect(onZmena).toHaveBeenLastCalledWith({ pivo: null, obal: 'k30', odberatel: null });
    fireEvent.click(screen.getByRole('button', { name: 'Všechny obaly' }));
    expect(onZmena).toHaveBeenLastCalledWith({ pivo: 'b12', obal: null, odberatel: null });
  });

  it('vybraný chip má aria-pressed; „Všechna piva" je vybraná jen bez výběru', () => {
    vykresli(NABIDKA, { pivo: 'b11', obal: null, odberatel: null });
    expect(screen.getByRole('button', { name: /^11° Světlá \d/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^12° Světlá \d/ }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Všechna piva' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Všechny obaly' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('přístupné jméno chipu je viditelný text s kusy („12° Světlá 17 ks"), podrobnost je v title; barva piva je jen tečka', () => {
    vykresli(NABIDKA);
    const pivo = screen.getByRole('button', { name: '12° Světlá 17 ks' });
    expect(pivo.getAttribute('title')).toBe('17 ks v objednávkách: 3');
    // Žádný aria-label, který by viditelný text nahrazoval (pravidlo scripts/zkontroluj-popisky.mjs).
    expect(pivo.hasAttribute('aria-label')).toBe(false);
    // Skrytý text „ks" je position:absolute — tlačítko musí být `relative`, jinak by posuvná řada na telefonu nechala
    // stránku přetéct do šířky (zachyceno snímkem v prohlížeči 8. 12. 2026).
    expect(pivo.classList.contains('relative')).toBe(true);
  });

  it('řada, ve které není z čeho vybírat, se neukazuje; bez jediné řady se nevykreslí nic', () => {
    const jedno: ChipyFiltru = { piva: [chip('b12', '12° Světlá', 5)], obaly: [chip('k30', '30l', 5)], odberatele: [chip('pA', 'Hospoda U Zajíce', 5)] };
    const { container } = vykresli(jedno, BEZ_FILTRU, { ukazOdberatele: true });
    expect(container.firstChild).toBeNull();
  });

  it('vybraný chip drží řadu, i když je v ní jediný — ať jde zrušit', () => {
    const jedno: ChipyFiltru = { piva: [chip('b12', '12° Světlá', 5)], obaly: [chip('k30', '30l', 5)], odberatele: [] };
    const { onZmena } = vykresli(jedno, { pivo: 'b12', obal: null, odberatel: null });
    expect(screen.queryByRole('group', { name: 'Filtr podle obalu' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^12° Světlá \d/ }));
    expect(onZmena).toHaveBeenCalledWith(BEZ_FILTRU);
  });

  it('bez filtru žádný souhrn; s filtrem věta od obrazovky a „Zrušit filtr", které zruší všechno', () => {
    const bez = vykresli(NABIDKA);
    expect(screen.queryByTestId('filtr-polozek-souhrn')).toBeNull();
    bez.unmount();
    const { onZmena } = vykresli(NABIDKA, { pivo: 'b12', obal: 'k30', odberatel: 'pA' }, { ukazOdberatele: true, souhrn: '12° Světlá · 30l — 1 objednávka, 4 ks' });
    expect(screen.getByTestId('filtr-polozek-souhrn').textContent).toContain('12° Světlá · 30l — 1 objednávka, 4 ks');
    fireEvent.click(screen.getByRole('button', { name: 'Zrušit filtr' }));
    expect(onZmena).toHaveBeenCalledWith(BEZ_FILTRU);
  });

  it('bez věty od obrazovky stačí obecná; souhrn se ukazuje i když už není z čeho vybírat', () => {
    const prazdne: ChipyFiltru = { piva: [], obaly: [], odberatele: [] };
    vykresli(prazdne, { pivo: 'n:x', obal: null, odberatel: null });
    expect(screen.getByTestId('filtr-polozek-souhrn').textContent).toContain('Filtr je zapnutý');
  });
});
