// Řádek s dnem zápisu (2. 12. 2026: „dej tam možnost rovnou změnit datum, ať
// můžu fasování napsat zpětně"): pole s datem, den slovy, výrazné „zpětně"
// a návrat na dnešek.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DenZapisu } from './DenZapisu';

const DNES = '2026-12-02'; // středa

const pole = () => screen.getByLabelText('Datum') as HTMLInputElement;
const radek = () => screen.getByTestId('den-zapisu');

/** Řádek se stavem jako na obrazovce — den drží rodič. */
function SeStavem({ zacatek = DNES, sleduj, ...dalsi }: { zacatek?: string; sleduj?: (d: string) => void; vOkne?: boolean; uzamceno?: boolean; napoveda?: string }) {
  const [den, setDen] = useState(zacatek);
  return <DenZapisu id="den" den={den} dnes={DNES} zmen={(d) => { sleduj?.(d); setDen(d); }} {...dalsi} />;
}

describe('DenZapisu', () => {
  it('dnešek: pole s dnešním datem, den slovy a žádné „Dnes" tlačítko', () => {
    render(<SeStavem napoveda="platí pro všechny řádky." />);
    expect(pole().type).toBe('date');
    expect(pole().value).toBe(DNES);
    expect(radek().getAttribute('data-vztah')).toBe('dnes');
    expect(screen.getByRole('status').textContent).toBe('středa 2. 12. · dnes — platí pro všechny řádky.');
    expect(screen.queryByRole('button', { name: 'Dnes' })).toBeNull();
  });

  it('změna na dřívější den: předá ho dál a řekne nahlas, že se zapisuje zpětně', () => {
    const sleduj = vi.fn();
    render(<SeStavem sleduj={sleduj} napoveda="platí pro všechny řádky." />);
    fireEvent.change(pole(), { target: { value: '2026-11-30' } });
    expect(sleduj).toHaveBeenCalledWith('2026-11-30');
    expect(pole().value).toBe('2026-11-30');
    expect(radek().getAttribute('data-vztah')).toBe('zpetne');
    expect(screen.getByRole('status').textContent).toBe('Zapisuješ zpětně: pondělí 30. 11. (předevčírem).');
    // Nápověda k dnešku se u jiného dne neukazuje — důležitější je, který den to je.
    expect(screen.queryByText(/platí pro všechny řádky/)).toBeNull();
  });

  it('„Dnes" vrátí datum na dnešek', () => {
    const sleduj = vi.fn();
    render(<SeStavem zacatek="2026-11-25" sleduj={sleduj} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dnes' }));
    expect(sleduj).toHaveBeenCalledWith(DNES);
    expect(pole().value).toBe(DNES);
    expect(screen.queryByRole('button', { name: 'Dnes' })).toBeNull();
  });

  it('den, který teprve bude, je označený jako pozor', () => {
    render(<SeStavem zacatek="2026-12-30" />);
    expect(radek().getAttribute('data-vztah')).toBe('dopredu');
    expect(screen.getByRole('status').textContent).toBe('Pozor, tenhle den teprve bude: středa 30. 12. (za 28 dní).');
    expect(screen.getByRole('button', { name: 'Dnes' })).toBeTruthy();
  });

  it('smazané datum se nepřebírá — den zůstane ten poslední platný', () => {
    const sleduj = vi.fn();
    render(<SeStavem zacatek="2026-11-30" sleduj={sleduj} />);
    fireEvent.change(pole(), { target: { value: '' } });
    expect(sleduj).not.toHaveBeenCalled();
    expect(pole().value).toBe('2026-11-30');
  });

  it('napočítaný měsíc: upozorní předem, že se appka před uložením zeptá', () => {
    render(<SeStavem zacatek="2026-10-28" uzamceno />);
    expect(screen.getByText('Měsíc 10/2026 je už napočítaný — před uložením se appka zeptá.')).toBeTruthy();
  });

  it('bez napočítaného měsíce žádné upozornění', () => {
    render(<SeStavem zacatek="2026-11-30" />);
    expect(screen.queryByText(/je už napočítaný/)).toBeNull();
  });

  it('v okně s kusy se dnešek dál nepopisuje (místo pro pole s počtem), jiný den ano', () => {
    render(<SeStavem vOkne />);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(pole(), { target: { value: '2026-12-01' } });
    expect(screen.getByRole('status').textContent).toBe('Zapisuješ zpětně: úterý 1. 12. (včera).');
  });

  it('v okně Enter v poli s datem neodešle formulář (výdej by se uložil nedopsaný)', () => {
    const odeslano = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={odeslano}><SeStavem vOkne /><button type="submit">Uložit</button></form>);
    const nepokracovalo = !fireEvent.keyDown(pole(), { key: 'Enter' });
    expect(nepokracovalo).toBe(true);
    // Jiná klávesa (šipka mění den) se nechává být.
    expect(fireEvent.keyDown(pole(), { key: 'ArrowUp' })).toBe(true);
  });

  it('ve formuláři se Enter nechává být (odeslání formuláře jako u ostatních polí)', () => {
    render(<SeStavem />);
    expect(fireEvent.keyDown(pole(), { key: 'Enter' })).toBe(true);
  });

  it('neplatný den od rodiče: řekne, že datum chybí, a nabídne dnešek', () => {
    render(<SeStavem zacatek="" />);
    expect(radek().getAttribute('data-vztah')).toBe('neplatny');
    expect(screen.getByRole('status').textContent).toBe('Zadej platné datum.');
    expect(screen.getByRole('button', { name: 'Dnes' })).toBeTruthy();
  });
});
