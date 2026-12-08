// 🛢️ Co stočit: sudy do VLASTNÍCH sudů odběratelů zvlášť (Duck and Dog, Michal Fojtovice, Martin u malých).
// Majitel 8. 12. 2026: „když budu mít ve skladě 2×50, stejně se musí stočit 3×50 11° DaD" a „vedle sudů co je
// potřeba stočit ukaž kolik je potřeba stočit sudů DaD … ať vím, jestli mám dostatek našich sudů".
// Plán se tu počítá skutečným computeKeggingPlan nad vymyšlenými daty (repozitář je veřejný); dnes je v testu
// úterý 8. 12. 2026 a závoz je ve čtvrtek 10. 12.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import CoStocitOkno from './CoStocitOkno';
import { computeKeggingPlan } from '../lib/keggingPlan';

vi.mock('../lib/businessDate', async (orig) => ({
  ...(await orig<typeof import('../lib/businessDate')>()),
  businessDateISO: () => '2026-12-08',
}));
vi.mock('../lib/supabase', () => ({
  beerBg: () => '#f59e0b',
  beerName: (b: { name: string }) => b.name,
  supabase: {},
}));

const h = vi.hoisted(() => ({ vstup: null as any }));
vi.mock('../lib/usePlanStaceni', async () => {
  const { computeKeggingPlan: plan } = await import('../lib/keggingPlan');
  return {
    usePlanStaceni: () => {
      const v = h.vstup;
      const planySudy = plan({
        beers: v.beers, packages: v.packages, orders: v.orders, orderItems: v.orderItems, keggingRows: v.kegging ?? [],
        weekKey: '2026-50', currentStockMap: v.zasoba, dnes: '2026-12-08',
      });
      return { data: v, chyba: false, zPameti: false, nacti: vi.fn(), planySudy, planyLahve: [] };
    },
  };
});

const piva = [{ id: 'b11', name: '11° Světlá' }, { id: 'b12', name: '12° Světlá' }];
const obaly = [
  { id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 },
  { id: 'k30', label: 'KEG 30l', kind: 'keg', volume_l: 30 },
  { id: 'k20', label: 'KEG 20l', kind: 'keg', volume_l: 20 },
];
const obj = (id: string, misto: string, zavoz = '2026-12-10') => ({
  id, order_date: '2026-12-07', delivery_date: zavoz, delivery_day: 'ct', place_name: misto, status: 'nova', is_delivered: false,
});
const pol = (id: string, order_id: string, beer_id: string, package_id: string, quantity: number) => ({ id, order_id, beer_id, package_id, quantity });

const VYCHOZI = () => ({
  beers: piva,
  packages: obaly,
  orders: [obj('d', 'Duck and Dog'), obj('m', 'Malešice')],
  orderItems: [
    pol('d1', 'd', 'b11', 'k50', 3), pol('d2', 'd', 'b11', 'k30', 13), pol('d3', 'd', 'b11', 'k20', 4),
    pol('m1', 'm', 'b12', 'k30', 4),
  ],
  kegging: [] as any[],
  // Ve skladu leží 2×50 11° — DaD je přesto nesmí dostat.
  zasoba: new Map([['b11__k50', 2]]),
});

beforeEach(() => {
  cleanup();
  localStorage.clear();
  h.vstup = VYCHOZI();
});

const otevri = () => render(<CoStocitOkno setPage={vi.fn()} sudy lahve={false} />);
const rozbal = () => fireEvent.click(screen.getByRole('button', { name: /Co stočit/ }));

describe('Co stočit — sudy do vlastních sudů odběratelů zvlášť', () => {
  it('vedle počtu sudů v hlavičce je napsáno, kolik z nich je vlastních (i při sbaleném okně)', () => {
    otevri();
    expect(screen.getByTestId('costocit-vlastni-hlavicka').textContent).toBe('z toho vlastní sudy odběratelů: 20 (Duck and Dog)');
    // Číslo v hlavičce je celkem 24 (20 DaD + 4 Malešice); okno je sbalené.
    expect(screen.getByRole('button', { name: /Co stočit/ }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: /Co stočit/ }).textContent).toContain('24');
  });

  it('po rozbalení: celkem, vlastní a naše zvlášť a řádky vlastních sudů s odběratelem', () => {
    otevri();
    rozbal();
    const blok = screen.getByTestId('costocit-vlastni').textContent ?? '';
    expect(blok).toContain('Sudů celkem 24: vlastní sudy odběratelů 20 (sklad je nepokryje), naše 4');
    expect(blok).toContain('13× 30l 11° Světlá (Duck and Dog)');
    expect(blok).toContain('4× 20l 11° Světlá (Duck and Dog)');
    // Případ majitele: ve skladu 2×50, DaD chce 3×50 → stočit všechny 3, ne 1.
    expect(blok).toContain('3× 50l 11° Světlá (Duck and Dog)');
    expect(blok).not.toContain('Malešice');
  });

  it('jen obyčejní odběratelé: nic „vlastního" se neukazuje', () => {
    h.vstup.orders = [obj('m', 'Malešice')];
    h.vstup.orderItems = [pol('m1', 'm', 'b12', 'k30', 4)];
    otevri();
    expect(screen.queryByTestId('costocit-vlastni-hlavicka')).toBeNull();
    rozbal();
    expect(screen.queryByTestId('costocit-vlastni')).toBeNull();
  });

  it('stočené sudy DaD (Stočeno u položky) z čísla ubydou; zbývá jen to, co ještě chybí', () => {
    h.vstup.kegging = [
      { entry_date: '2026-12-08', beer_id: 'b11', package_id: 'k30', quantity: 13, order_item_id: 'd2' },
      { entry_date: '2026-12-08', beer_id: 'b11', package_id: 'k20', quantity: 4, order_item_id: 'd3' },
    ];
    h.vstup.zasoba = new Map([['b11__k50', 2], ['b11__k30', 13], ['b11__k20', 4]]);
    otevri();
    expect(screen.getByTestId('costocit-vlastni-hlavicka').textContent).toBe('z toho vlastní sudy odběratelů: 3 (Duck and Dog)');
    rozbal();
    expect(screen.getByTestId('costocit-vlastni').textContent).toContain('Sudů celkem 7: vlastní sudy odběratelů 3 (sklad je nepokryje), naše 4');
  });

  it('vybraný den: pondělí bez DaD nic vlastního neukáže, čtvrtek ano', () => {
    otevri();
    rozbal();
    fireEvent.click(screen.getByRole('button', { name: /^Po/ }));
    expect(screen.queryByTestId('costocit-vlastni')).toBeNull();
    expect(screen.queryByTestId('costocit-vlastni-hlavicka')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Čt/ }));
    expect(within(screen.getByTestId('costocit-vlastni')).getByText(/vlastní sudy odběratelů 20/)).toBeTruthy();
  });
});

// Kontrola, že test nad skutečným plánem vychází stejně jako čistá funkce — ať se obrazovka a plán nerozejdou.
describe('stejný výpočet jako plán stáčení', () => {
  it('Čt: 24 chybí, z toho 20 do vlastních sudů', () => {
    const v = VYCHOZI();
    const plany = computeKeggingPlan({
      beers: v.beers, packages: v.packages, orders: v.orders, orderItems: v.orderItems, keggingRows: [],
      weekKey: '2026-50', currentStockMap: v.zasoba, dnes: '2026-12-08',
    });
    const ct = plany.find((p) => p.day === 'ct')!;
    expect(ct.totalMissing).toBe(24);
    expect(ct.items.reduce((s, x) => s + (x.doVlastnichSudu ?? 0), 0)).toBe(20);
  });
});
