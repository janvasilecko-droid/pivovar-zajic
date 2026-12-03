// Statistika → Odběratelé (majitel 2. 12. 2026): výběr, trend, nejvíc/nejmíň,
// dny závozu, obaly a piva jednoho odběratele.
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import StatistikaOdberatelu from './StatistikaOdberatelu';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [
  { id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 },
  { id: 'k30', label: 'KEG 30l', kind: 'keg', volume_l: 30 },
];
const PIVA = [{ id: 'b12', name: '12° Světlá' }, { id: 'b11', name: '11° Světlá' }];
const DNES = '2026-12-02';

// Lokálka: každý měsíc o padesátku víc (čvc 1×50 … lis 5×50) → roste; Maneo jednou, víc litrů celkem.
const orders = [
  ...['2026-07-03', '2026-08-07', '2026-09-04', '2026-10-02', '2026-11-06'].map((d, i) => ({ id: `l${i}`, place_name: 'Lokálka Říčany', delivery_date: d, order_date: d, status: 'dodano' })),
  { id: 'l9', place_name: 'Lokálka Říčany', delivery_date: '2026-12-01', order_date: '2026-11-30', status: 'nova' },
  { id: 'm1', place_name: 'Maneo', delivery_date: '2026-11-10', order_date: '2026-11-09', status: 'dodano' },
];
const items = [
  ...[1, 2, 3, 4, 5].map((n, i) => ({ order_id: `l${i}`, beer_id: 'b12', package_id: 'k50', quantity: n })),
  { order_id: 'l2', beer_id: 'b11', package_id: 'k30', quantity: 2 },
  { order_id: 'l9', beer_id: 'b12', package_id: 'k50', quantity: 1 },
  { order_id: 'm1', beer_id: 'b12', package_id: 'k50', quantity: 20 },
];

const vykresli = () => render(<StatistikaOdberatelu orders={orders} orderItems={items} obaly={OBALY} piva={PIVA} dnes={DNES} />);
const vyber = () => screen.getByTestId('odberatel-vyber') as HTMLSelectElement;

beforeEach(() => { try { localStorage.clear(); } catch { /* bez úložiště */ } });

describe('StatistikaOdberatelu', () => {
  it('výběr seřazený podle odběru za 12 měsíců, předvybraný největší', () => {
    vykresli();
    expect([...vyber().options].map((o) => o.textContent)).toEqual(['Maneo — 10 hl', 'Lokálka Říčany — 8,6 hl']);
    expect(vyber().value).toBe('Maneo');
    expect(within(screen.getByTestId('odberatel-souhrn')).getByRole('heading').textContent).toBe('Maneo');
  });

  it('hledání bez háčků zúží výběr; vybraný odběratel v něm zůstane', () => {
    vykresli();
    fireEvent.change(screen.getByTestId('odberatel-hledat'), { target: { value: 'ricany' } });
    expect([...vyber().options].map((o) => o.value)).toEqual(['Maneo', 'Lokálka Říčany']);
    fireEvent.change(vyber(), { target: { value: 'Lokálka Říčany' } });
    expect(within(screen.getByTestId('odberatel-souhrn')).getByRole('heading').textContent).toBe('Lokálka Říčany');
    fireEvent.change(screen.getByTestId('odberatel-hledat'), { target: { value: 'xyz' } });
    expect(screen.getByText('Nikoho takového nenacházím.')).toBeTruthy();
  });

  it('vybraný odběratel se pamatuje i po novém otevření', () => {
    const { unmount } = vykresli();
    fireEvent.change(vyber(), { target: { value: 'Lokálka Říčany' } });
    unmount();
    vykresli();
    expect(vyber().value).toBe('Lokálka Říčany');
  });

  it('souhrn, trend „roste", nejvíc a nejmíň, den závozu, obaly a piva', () => {
    vykresli();
    fireEvent.change(vyber(), { target: { value: 'Lokálka Říčany' } });
    const souhrn = screen.getByTestId('odberatel-souhrn');
    // 1+2+3+4+5+1 padesátek = 800 l + 2×30 = 860 l (6 objednávek)
    expect(within(souhrn).getByText('8,6 hl')).toBeTruthy();
    expect(within(souhrn).getByText('6 objednávek')).toBeTruthy();
    expect(within(souhrn).getByText('143 l')).toBeTruthy();
    expect(within(souhrn).getByText('út 1. 12.')).toBeTruthy();
    expect(within(souhrn).getByText('včera')).toBeTruthy();

    const graf = screen.getByTestId('odberatel-graf');
    expect(within(graf).getByTestId('trend-veta').getAttribute('data-smer')).toBe('roste');

    expect(screen.getByTestId('odberatel-nejvic').textContent).toContain('listopad 2026');
    expect(screen.getByTestId('odberatel-nejvic').textContent).toContain('2,5 hl');
    expect(screen.getByTestId('odberatel-nejmin').textContent).toContain('červenec 2026');
    expect(screen.queryByTestId('odberatel-bez-odberu')).toBeNull();

    // Pátek 4×, úterý 1× (1. 12.).
    expect(screen.getByTestId('odberatel-nejcastejsi-den').textContent).toBe('Nejčastěji pátek (5 z 6).');

    const obaly = within(screen.getByTestId('odberatel-obaly')).getAllByRole('row').map((r) => r.textContent);
    expect(obaly).toEqual(['ObalKusůhlPodíl', 'KEG 50l16893 %', 'KEG 30l20,67 %']);
    expect(screen.getByTestId('odberatel-piva').textContent).toContain('12° Světlá');
    expect(screen.getByTestId('odberatel-roky').textContent).toContain('od července 2026');
  });

  it('přepnutí na týdny', () => {
    vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Týdny' }));
    expect(screen.getByText('Odběr po týdnech')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Týdny' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('starší objednávky ze starých tabulek (status „archiv"): po rocích i s nimi a popis řekne odkud', () => {
    const zTabulek = [
      { id: 'archiv:obj:1', place_name: 'Lokálka Říčany', delivery_date: '2025-03-04', order_date: '2025-03-04', status: 'archiv' },
      { id: 'archiv:obj:2', place_name: 'Lokálka Říčany', delivery_date: '2026-02-03', order_date: '2026-02-03', status: 'archiv' },
    ];
    const polozkyZTabulek = [
      { order_id: 'archiv:obj:1', beer_id: 'b12', package_id: 'k50', quantity: 4 },
      { order_id: 'archiv:obj:2', beer_id: 'b12', package_id: 'k50', quantity: 2 },
    ];
    render(<StatistikaOdberatelu orders={[...zTabulek, ...orders]} orderItems={[...polozkyZTabulek, ...items]} obaly={OBALY} piva={PIVA} dnes={DNES} />);
    fireEvent.change(vyber(), { target: { value: 'Lokálka Říčany' } });
    const roky = screen.getByTestId('odberatel-roky');
    expect(roky.textContent).toContain('Starší objednávky jsou ze starých tabulek (od března 2025 do 30. 6. 2026, jen jména přiřazená k odběrateli), novější z appky');
    expect(roky.textContent).not.toContain('Objednávky jsou v appce');
    // Po letech: 2025 jen z tabulky (4 × 50 l), 2026 tabulka (2 × 50 l) + appka; objednávky za rok vedle.
    const radky = within(roky).getAllByRole('row').map((r) => r.textContent);
    expect(radky).toEqual(['RokCelkemDo 2. 12.Proti loňskuObjednávek', '2026zatím9,6 hl9,6 hl–7', '2025od 4. 3.2 hl2 hl–1']);
    // Objednávky jsou zapsané až od 4. 3. 2025 — s neúplným rokem se v % nesrovnává.
    expect(within(roky).getByTestId('porovnani-let-poznamka').textContent).toContain('Rok 2025 je jen od 4. 3. 2025');
  });

  it('bez objednávek prázdný stav', () => {
    render(<StatistikaOdberatelu orders={[]} orderItems={[]} obaly={OBALY} piva={PIVA} dnes={DNES} />);
    expect(screen.getByText('Zatím tu nejsou žádné objednávky.')).toBeTruthy();
  });
});
