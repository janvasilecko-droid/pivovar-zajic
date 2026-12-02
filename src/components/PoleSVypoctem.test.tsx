// Pole s výpočtem v inventuře (2. 12. 2026: „58 a na druhým místě 17x12 plus 2").
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import PoleSVypoctem from './PoleSVypoctem';

/** Pole napojené na stav jako v inventuře; vrací, co šlo „do inventury". */
function Obal({ start = '', onEnter, zaznam }: { start?: string; onEnter?: () => void; zaznam: string[] }) {
  const [v, setV] = useState(start);
  return (
    <>
      <PoleSVypoctem value={v} onZmena={(x) => { zaznam.push(x); setV(x); }} onEnter={onEnter} ariaLabel="Napočítáno" />
      <output data-testid="ulozeno">{v}</output>
      <button type="button" onClick={() => setV('7')}>zvenku 7</button>
      <button type="button" onClick={() => setV(String(Number(v || 0) + 1))}>plus jedna</button>
    </>
  );
}

const pole = () => screen.getByLabelText('Napočítáno') as HTMLInputElement;
const ulozeno = () => screen.getByTestId('ulozeno').textContent;
const pis = (t: string) => fireEvent.change(pole(), { target: { value: t } });

describe('PoleSVypoctem', () => {
  it('obyčejné číslo jde do inventury jako dřív (čárka → tečka)', () => {
    const zaznam: string[] = [];
    render(<Obal zaznam={zaznam} />);
    pis('58');
    expect(ulozeno()).toBe('58');
    pis('2,5');
    expect(ulozeno()).toBe('2.5');
    expect(pole().getAttribute('inputmode')).toBe('decimal');
  });

  it('příklad majitele: 58+17x12+2 → do inventury 264, náhled „= 264", po opuštění číslo a pod ním výpočet', () => {
    const zaznam: string[] = [];
    render(<Obal zaznam={zaznam} />);
    fireEvent.focus(pole());
    pis('58+17x12+2');
    expect(ulozeno()).toBe('264');
    expect(screen.getByTestId('nahled-vypoctu').textContent).toBe('= 264');
    // Do inventury nikdy nejde text výpočtu, jen čísla.
    expect(zaznam.every((x) => /^-?\d+(\.\d+)?$/.test(x))).toBe(true);
    fireEvent.blur(pole());
    expect(pole().value).toBe('264');
    expect(screen.getByTestId('vzorec-vypoctu').textContent).toBe('z 58+17x12+2');
    expect(screen.queryByTestId('lista-vypoctu')).toBeNull();
  });

  it('lišta se ukáže jen při psaní; znaménko jde na konec i přes označené číslo a pole nepřijde o kurzor', () => {
    const zaznam: string[] = [];
    render(<Obal start="58" zaznam={zaznam} />);
    expect(screen.queryByTestId('lista-vypoctu')).toBeNull();
    fireEvent.focus(pole());
    pole().select();
    const plus = screen.getByTitle('Přičíst');
    // mousedown je zrušený → klepnutí na tlačítko nevezme poli kurzor
    expect(fireEvent.mouseDown(plus)).toBe(false);
    fireEvent.click(plus);
    expect(pole().value).toBe('58+');
    expect(ulozeno()).toBe('58');
    pis(`${pole().value}17`);
    fireEvent.click(screen.getByTitle('Krát'));
    pis(`${pole().value}12`);
    fireEvent.click(screen.getByTitle('Přičíst'));
    pis(`${pole().value}2`);
    expect(pole().value).toBe('58+17×12+2');
    expect(ulozeno()).toBe('264');
  });

  it('dělení a odečítání z lišty; „=" dopočítá rovnou v poli', () => {
    const zaznam: string[] = [];
    render(<Obal start="100" zaznam={zaznam} />);
    fireEvent.focus(pole());
    fireEvent.click(screen.getByTitle('Děleno'));
    pis(`${pole().value}3`);
    expect(ulozeno()).toBe('33.33');
    fireEvent.click(screen.getByTitle('Odečíst'));
    pis(`${pole().value}0,33`);
    expect(ulozeno()).toBe('33');
    fireEvent.click(screen.getByTitle('Spočítat'));
    expect(pole().value).toBe('33');
    expect(screen.getByTestId('vzorec-vypoctu').textContent).toBe('z 100÷3−0,33');
  });

  it('rozepsaný výpočet: do inventury jde, co je celé; po opuštění zůstane číslo', () => {
    const zaznam: string[] = [];
    render(<Obal start="58" zaznam={zaznam} />);
    fireEvent.focus(pole());
    pis('58+');
    expect(ulozeno()).toBe('58');
    expect(screen.getByTestId('nahled-vypoctu').textContent).toBe('= 58 …');
    fireEvent.blur(pole());
    expect(pole().value).toBe('58');
  });

  it('rozepsaný výpočet napsaný naráz (vložený) pošle do inventury, co je celé', () => {
    const zaznam: string[] = [];
    render(<Obal zaznam={zaznam} />);
    pis('58+17×');
    expect(ulozeno()).toBe('75');
  });

  it('co spočítat nejde, se neuloží: pole se vrátí na poslední číslo a řekne proč', () => {
    const zaznam: string[] = [];
    render(<Obal start="58" zaznam={zaznam} />);
    fireEvent.focus(pole());
    pis('5//3');
    expect(ulozeno()).toBe('58');
    expect(screen.getByTestId('nahled-vypoctu').textContent).toMatch(/nejde spočítat/);
    fireEvent.blur(pole());
    expect(pole().value).toBe('58');
    expect(screen.getByTestId('chyba-vypoctu').textContent).toMatch(/Zůstává 58/);
    expect(zaznam).not.toContain('5//3');
  });

  it('Enter dopočítá a potvrdí; výpočet s chybou se nepotvrdí', () => {
    const onEnter = vi.fn();
    const zaznam: string[] = [];
    render(<Obal zaznam={zaznam} onEnter={onEnter} />);
    fireEvent.focus(pole());
    pis('12x7');
    fireEvent.keyDown(pole(), { key: 'Enter' });
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(pole().value).toBe('84');
    expect(ulozeno()).toBe('84');
    pis('100/0');
    fireEvent.keyDown(pole(), { key: 'Enter' });
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(ulozeno()).toBe('84');
  });

  it('číslo změněné zvenku (±1, načtení) pole přepíše; potvrzení téhož čísla výpočet v poli nechá', () => {
    const zaznam: string[] = [];
    render(<Obal zaznam={zaznam} />);
    fireEvent.focus(pole());
    pis('58+2');
    expect(pole().value).toBe('58+2');
    act(() => { fireEvent.click(screen.getByText('zvenku 7')); });
    expect(pole().value).toBe('7');
    act(() => { fireEvent.click(screen.getByText('plus jedna')); });
    expect(pole().value).toBe('8');
  });
});
