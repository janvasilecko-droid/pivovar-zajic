// Statistika → Odběratelé: dva pohledy (detail jednoho odběratele / podíl z celku) a poznámka o sloučených jménech
// (majitel 14. 12. 2026). Vymyšlená data.
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import StatistikaOdberatelu from './StatistikaOdberatelu';
import type { CelekPodilu } from './PodilOdberatelu';
import type { VyrobniRadek } from '../lib/statistika';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 },
];
const PIVA = [{ id: 'b12', name: '12° Světlá' }];
const DNES = '2026-12-02';

// Alfa bere víc (10× 50l), Beta 2× 50l — Alfa je v detailu předvybraná.
const orders = [
  { id: 'a1', place_name: 'Alfa', delivery_date: '2026-11-06', order_date: '2026-11-05', status: 'dodano' },
  { id: 'b1', place_name: 'Beta', delivery_date: '2026-11-10', order_date: '2026-11-09', status: 'dodano' },
];
const items = [
  { order_id: 'a1', beer_id: 'b12', package_id: 'k50', quantity: 10 },
  { order_id: 'b1', beer_id: 'b12', package_id: 'k50', quantity: 2 },
];
const celek: CelekPodilu = {
  objednavky: orders,
  polozky: items,
  sudy: [{ entry_date: '2026-11-01', beer_id: 'b12', package_id: 'k50', quantity: 40 } as VyrobniRadek],
  lahve: [],
};

const vykresli = (d: Partial<React.ComponentProps<typeof StatistikaOdberatelu>> = {}) =>
  render(<StatistikaOdberatelu orders={orders} orderItems={items} obaly={OBALY} piva={PIVA} dnes={DNES} celek={celek} {...d} />);

beforeEach(() => { try { localStorage.clear(); } catch { /* bez úložiště */ } });

describe('StatistikaOdberatelu — pohled „Podíl z celku"', () => {
  it('bez celku (staré volání) se přepínač neukáže a je to jen detail jednoho odběratele', () => {
    vykresli({ celek: undefined });
    expect(screen.queryByTestId('odberatele-rezim')).toBeNull();
    expect(screen.getByTestId('odberatel-souhrn')).toBeTruthy();
  });

  it('s celkem je nahoře přepínač; výchozí je detail jako dřív', () => {
    vykresli();
    const rezim = screen.getByTestId('odberatele-rezim');
    expect(within(rezim).getByRole('button', { name: 'Jeden odběratel' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('odberatel-souhrn')).toBeTruthy();
    expect(screen.queryByTestId('podil-odberatelu')).toBeNull();
  });

  it('„Podíl z celku" ukáže výběr a kartu podílu, z detailu převezme odběratele; zpět na detail', () => {
    vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Podíl z celku' }));
    expect(screen.getByTestId('podil-odberatelu')).toBeTruthy();
    expect(screen.queryByTestId('odberatel-souhrn')).toBeNull();
    expect(within(screen.getByTestId('podil-chipy')).getByRole('button', { name: 'Alfa' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(screen.getByTestId('podil-chipy')).getByRole('button', { name: 'Beta' }).getAttribute('aria-pressed')).toBe('false');
    // Alfa 500 l z výstavu 2 000 l = 25 % (letos, listopad je v roce 2026)
    expect(screen.getByTestId('podil-souhrn').textContent).toContain('25 %');
    fireEvent.click(screen.getByRole('button', { name: 'Jeden odběratel' }));
    expect(screen.getByTestId('odberatel-souhrn')).toBeTruthy();
    expect(screen.queryByTestId('podil-odberatelu')).toBeNull();
  });

  it('zvolený pohled se pamatuje i po novém otevření', () => {
    const { unmount } = vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Podíl z celku' }));
    unmount();
    vykresli();
    expect(screen.getByTestId('podil-odberatelu')).toBeTruthy();
  });

  it('detail řekne, jaká jména se pod odběratele sloučila (skupina závozu)', () => {
    vykresli({ sloucena: new Map([['Alfa', ['Dadali', 'Jona']]]) });
    expect(screen.getByTestId('odberatel-zahrnuje').textContent).toBe('Počítá se i: Dadali, Jona (skupina závozu Alfa).');
  });

  it('bez sloučených jmen se poznámka neukáže', () => {
    vykresli();
    expect(screen.queryByTestId('odberatel-zahrnuje')).toBeNull();
  });

  it('pod tabulkou je graf letos × loni; řídí se přepínačem „Podíl z" a bez výběru se neukáže', () => {
    vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Podíl z celku' }));
    const karta = screen.getByTestId('podil-letos-loni');
    expect(karta.textContent).toContain('Podíl z výstavu: letos a loni');
    // Alfa 500 l z 2 000 l výstavu letos
    expect(within(screen.getByTestId('podil-letos-loni-tabulka')).getByText('25 %')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Odběratelů' }));
    expect(screen.getByTestId('podil-letos-loni').textContent).toContain('Podíl z všech odběratelů: letos a loni');
  });
});
