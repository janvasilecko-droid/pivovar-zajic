// „Jiné" místo „Týden" ve stáčení — majitel 2. 12. 2026: „Když zadávám stáčení,
// fasování a je tam výběr dne, tak tam dej místo Týden Jiné — při kliknutí se
// objeví kalendář a můžu zadat jiný datum."
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PrepinacDne } from './KrokoveZadavani';

const BEZ = '__bez__';
const DNES = '2026-12-02'; // středa
const dny = [
  { day: 'po', label: 'Po', date: '2026-11-30' },
  { day: 'ut', label: 'Út', date: '2026-12-01' },
  { day: 'st', label: 'St', date: '2026-12-02' },
  { day: 'pa', label: 'Pá', date: '2026-12-04' },
  { day: BEZ, label: 'Bez dne', date: '2026-12-03' },
];

function vykresli(den: string, extra: { uzamceno?: boolean; bezDatumu?: boolean } = {}) {
  const zmen = vi.fn();
  const zmenDatum = vi.fn();
  render(
    <PrepinacDne
      dny={dny}
      vybrany="st"
      zmen={zmen}
      chybi={{ ut: 2 }}
      bezTerminu={BEZ}
      datum={extra.bezDatumu ? undefined : { den, dnes: DNES, zmen: zmenDatum, uzamceno: extra.uzamceno }}
    />,
  );
  return { zmen, zmenDatum };
}

const pole = () => document.getElementById('den-zapisu-staceni') as HTMLInputElement | null;

afterEach(() => {
  delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
});

describe('PrepinacDne — „Jiné" s kalendářem', () => {
  it('bez data zápisu zůstává „Týden" (jiná místa appky)', () => {
    const { zmen } = vykresli(DNES, { bezDatumu: true });
    fireEvent.click(screen.getByRole('button', { name: 'Týden' }));
    expect(zmen).toHaveBeenCalledWith('tyden');
    expect(screen.queryByTestId('den-jine')).toBeNull();
  });

  it('s datem zápisu je místo „Týden" tlačítko „Jiné"; dokud je dnešek, pole s datem je schované', () => {
    vykresli(DNES);
    expect(screen.queryByRole('button', { name: 'Týden' })).toBeNull();
    const jine = screen.getByTestId('den-jine');
    expect(jine.textContent).toBe('Jiné');
    expect(jine.getAttribute('aria-expanded')).toBe('false');
    expect(jine.getAttribute('aria-controls')).toBeNull();
    expect(pole()).toBeNull();
    // Dny plánu jsou tam dál.
    expect(screen.getByRole('button', { name: /^Út/ })).toBeTruthy();
  });

  it('klepnutí na „Jiné" ukáže pole s datem a otevře kalendář (showPicker)', () => {
    const showPicker = vi.fn();
    (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker = showPicker;
    vykresli(DNES);
    fireEvent.click(screen.getByTestId('den-jine'));
    expect(pole()).not.toBeNull();
    expect(pole()!.value).toBe(DNES);
    expect(showPicker).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('den-jine').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('den-jine').getAttribute('aria-controls')).toBe('den-zapisu-staceni');
    // Další klepnutí kalendář otevře znovu (pole zůstává).
    fireEvent.click(screen.getByTestId('den-jine'));
    expect(showPicker).toHaveBeenCalledTimes(2);
  });

  it('starý telefon bez showPicker (nebo když prohlížeč odmítne): aspoň se skočí do pole', () => {
    vykresli(DNES);
    fireEvent.click(screen.getByTestId('den-jine'));
    expect(document.activeElement).toBe(pole());

    (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker = () => { throw new Error('NotAllowedError'); };
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(screen.getByTestId('den-jine'));
    expect(document.activeElement).toBe(pole());
  });

  it('vybraný den se zapíše jako datum zápisu a přepne plán na ten den', () => {
    const { zmen, zmenDatum } = vykresli(DNES);
    fireEvent.click(screen.getByTestId('den-jine'));
    fireEvent.change(pole()!, { target: { value: '2026-12-01' } });
    expect(zmenDatum).toHaveBeenCalledWith('2026-12-01');
    expect(zmen).toHaveBeenLastCalledWith('ut');
  });

  it('den mimo týden plánu → datum zápisu, plán ukáže celý týden; „Bez dne" se podle data nevybírá', () => {
    const { zmen, zmenDatum } = vykresli(DNES);
    fireEvent.click(screen.getByTestId('den-jine'));
    fireEvent.change(pole()!, { target: { value: '2026-11-20' } });
    expect(zmenDatum).toHaveBeenCalledWith('2026-11-20');
    expect(zmen).toHaveBeenLastCalledWith('tyden');
    fireEvent.change(pole()!, { target: { value: '2026-12-03' } });
    expect(zmen).toHaveBeenLastCalledWith('tyden');
  });

  it('smazané pole datum nezmění (výdej bez dne uložit nejde)', () => {
    const { zmen, zmenDatum } = vykresli(DNES);
    fireEvent.click(screen.getByTestId('den-jine'));
    fireEvent.change(pole()!, { target: { value: '' } });
    expect(zmenDatum).not.toHaveBeenCalled();
    expect(zmen).not.toHaveBeenCalled();
  });

  it('zpětný den: na tlačítku „Jiné: út 1. 12." žlutě a pole je vidět samo i s „Zapisuješ zpětně"', () => {
    vykresli('2026-12-01');
    const jine = screen.getByTestId('den-jine');
    expect(jine.textContent).toBe('Jiné: út 1. 12.');
    expect(jine.className).toContain('btn-zalozka-zpetne');
    expect(jine.className).not.toContain('btn-zalozka-dopredu');
    expect(jine.getAttribute('aria-expanded')).toBe('true');
    expect(pole()!.value).toBe('2026-12-01');
    expect(screen.getByText(/Zapisuješ zpětně/)).toBeTruthy();
  });

  it('den dopředu: červeně „Jiné: pá 4. 12."; tlačítko „Dnes" vrátí dnešek a plán na dnešní den', () => {
    const { zmen, zmenDatum } = vykresli('2026-12-04');
    const jine = screen.getByTestId('den-jine');
    expect(jine.textContent).toBe('Jiné: pá 4. 12.');
    expect(jine.className).toContain('btn-zalozka-dopredu');
    expect(screen.getByText(/teprve bude/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dnes' }));
    expect(zmenDatum).toHaveBeenCalledWith(DNES);
    expect(zmen).toHaveBeenLastCalledWith('st');
  });

  it('jiný rok je na tlačítku i s rokem', () => {
    vykresli('2025-12-30');
    expect(screen.getByTestId('den-jine').textContent).toBe('Jiné: út 30. 12. 2025');
  });

  it('napočítaný měsíc: pod datem upozornění, že se appka před uložením zeptá', () => {
    vykresli('2026-10-30', { uzamceno: true });
    expect(screen.getByText(/10\/2026 je už napočítaný/)).toBeTruthy();
  });
});
