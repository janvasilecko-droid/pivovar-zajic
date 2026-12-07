// 📝 „Zapsáno" s přepínači „↩ Vrátit" (components/ZapsanoRadky.tsx, 7. 12. 2026) a věta pod zaškrtávátkem.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HintSmeru, PrepinacVraceni } from './PrepinacVraceni';
import { ZapsanoRadky } from './ZapsanoRadky';

vi.mock('../lib/supabase', () => ({
  beerBg: vi.fn(() => '#f59e0b'),
  beerName: vi.fn((b: { name?: string } | undefined) => b?.name ?? ''),
  formatPackageLabel: vi.fn((l: string) => l),
}));

const BEERS = [{ id: 'b12', name: '12° Světlá' }, { id: 'b10', name: '10° Desítka' }] as never[];
const PACKAGES = [{ id: 'p05', label: '0,5 l' }, { id: 'p30', label: '30l' }] as never[];
const radky = [
  { beerId: '', pkgId: '', qty: '', vycep: false },
  { beerId: 'b12', pkgId: 'p05', qty: '20', vrat: false, who: 'Pavel' },
  { beerId: 'b10', pkgId: 'p30', qty: '0', vrat: true },
  { beerId: 'b10', pkgId: 'p30', qty: '2', vrat: true },
];

describe('ZapsanoRadky', () => {
  it('bez zapsaného řádku (prázdné, nebo s nulou) se nekreslí nic', () => {
    const { container } = render(<ZapsanoRadky radky={[radky[0], radky[2]]} beers={BEERS} packages={PACKAGES} zobrazKdo={false} onPrepni={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('ukáže jen zapsané řádky; vrácený je modrý s mínusem, fasovaný zelený bez něj', () => {
    render(<ZapsanoRadky radky={radky} beers={BEERS} packages={PACKAGES} zobrazKdo={false} onPrepni={vi.fn()} />);
    const rady = Array.from(document.querySelectorAll<HTMLElement>('[data-vraceni]'));
    expect(rady).toHaveLength(2);
    expect(rady[0].textContent).toContain('12° Světlá · 0,5 l');
    expect(rady[0].textContent).toContain('20 ks');
    expect(rady[0].textContent).not.toContain('−');
    expect(rady[0].getAttribute('data-vraceni')).toBe('ne');
    expect(rady[1].textContent).toContain('10° Desítka · 30l');
    expect(rady[1].textContent).toContain('−2 ks');
    expect(rady[1].getAttribute('data-vraceni')).toBe('ano');
    expect(rady[1].className).toContain('bg-sky-50');
  });

  it('klepnutí na přepínač předá pozici řádku v původním poli (i když prázdné řádky před ním nejsou vidět)', () => {
    const onPrepni = vi.fn();
    render(<ZapsanoRadky radky={radky} beers={BEERS} packages={PACKAGES} zobrazKdo={false} onPrepni={onPrepni} />);
    const rady = Array.from(document.querySelectorAll<HTMLElement>('[data-vraceni]'));
    fireEvent.click(within(rady[0]).getByRole('button', { name: /↩/ }));
    expect(onPrepni).toHaveBeenLastCalledWith(1);
    fireEvent.click(within(rady[1]).getByRole('button', { name: /↩/ }));
    expect(onPrepni).toHaveBeenLastCalledWith(3);
  });

  it('jméno „pro koho" se ukáže jen v Personálu', () => {
    const { rerender } = render(<ZapsanoRadky radky={radky} beers={BEERS} packages={PACKAGES} zobrazKdo={false} onPrepni={vi.fn()} />);
    expect(screen.queryByText(/Pavel/)).toBeNull();
    rerender(<ZapsanoRadky radky={radky} beers={BEERS} packages={PACKAGES} zobrazKdo onPrepni={vi.fn()} />);
    expect(screen.getByText(/Pavel/)).toBeTruthy();
  });

  it('říká, co přepínač dělá', () => {
    render(<ZapsanoRadky radky={radky} beers={BEERS} packages={PACKAGES} zobrazKdo={false} onPrepni={vi.fn()} />);
    expect(screen.getByText(/vrátí se na sklad místo fasování/)).toBeTruthy();
  });
});

describe('PrepinacVraceni', () => {
  it('nese text i stav; klepnutí zavolá přepnutí', () => {
    const onPrepni = vi.fn();
    const { rerender } = render(<PrepinacVraceni vraci={false} onPrepni={onPrepni} />);
    const tlacitko = screen.getByRole('button', { name: '↩ Vrátit' });
    expect(tlacitko.getAttribute('aria-pressed')).toBe('false');
    expect(tlacitko.getAttribute('type')).toBe('button');
    fireEvent.click(tlacitko);
    expect(onPrepni).toHaveBeenCalledTimes(1);
    rerender(<PrepinacVraceni vraci onPrepni={onPrepni} />);
    expect(screen.getByRole('button', { name: '↩ Vrací se' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('HintSmeru', () => {
  it('u samého fasování nic; u samých vrácení řekne, co se zapíše; u směsi vysvětlí modré řádky', () => {
    const { container, rerender } = render(<HintSmeru smer="vydej" />);
    expect(container.firstChild).toBeNull();
    rerender(<HintSmeru smer="vraceni" />);
    expect(screen.getByText('Zapíše se záporný řádek — kusy se vrátí na sklad.')).toBeTruthy();
    rerender(<HintSmeru smer="smes" />);
    expect(screen.getByText(/Vrací se jen řádky označené „Vrací se" \(modře\)/)).toBeTruthy();
  });
});
