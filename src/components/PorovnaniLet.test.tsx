// Porovnání let (karta) — data jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import PorovnaniLet, { MAX_LET_V_GRAFU } from './PorovnaniLet';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const DNES = '2026-12-03';
const data = new Map(Object.entries({
  '2024-11-05': 1000, '2024-12-10': 500,
  '2025-01-15': 2000, '2025-06-01': 3000, '2025-12-20': 1000,
  '2026-01-20': 2500, '2026-06-02': 3500, '2026-12-01': 400,
}));
const radky = () => within(screen.getByTestId('porovnani-let-tabulka')).getAllByRole('row').map((r) => r.textContent);
const roky = () => within(screen.getByTestId('porovnani-let-roky')).getAllByRole('button');

describe('PorovnaniLet', () => {
  it('tabulka po letech: celkem, do dnešního dne, proti loňsku; neúplný rok bez %', () => {
    render(<PorovnaniLet nadpis="Porovnání let" poDnech={data} pokrytiOd="2024-11-05" dnes={DNES} testId="karta" />);
    expect(radky()).toEqual([
      'RokCelkemDo 3. 12.Proti loňsku',
      // 2026: 64 hl do 3. 12. proti 50 hl loni ve stejném období = +28 %.
      '2026zatím64 hl64 hl+28 %',
      '202560 hl50 hl–', // 2025 proti 2024 nejde — 2024 jen od listopadu
      '2024od 5. 11.15 hl10 hl–',
    ]);
    expect(screen.getByTestId('porovnani-let-poznamka').textContent).toContain('Rok 2024 je jen od 5. 11. 2024 — dřívější zápisy nejsou');
    expect(screen.getByTestId('porovnani-let-poznamka').textContent).toContain('„Do 3. 12." = od 1. ledna do 3. 12. v každém roce');
  });

  it('roky v grafu: výchozí tři nejnovější, jde přidat a odebrat; víc než čtyři ne', () => {
    const vic = new Map(data);
    vic.set('2023-03-03', 100);
    vic.set('2022-03-03', 100);
    render(<PorovnaniLet nadpis="Porovnání let" poDnech={vic} pokrytiOd="2022-01-01" dnes={DNES} />);
    expect(roky().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['2026', 'true'], ['2025', 'true'], ['2024', 'true'], ['2023', 'false'], ['2022', 'false'],
    ]);
    fireEvent.click(roky()[3]); // + 2023 → čtyři
    expect(roky()[4]).toHaveProperty('disabled', true); // pátý už nejde
    expect(MAX_LET_V_GRAFU).toBe(4);
    fireEvent.click(roky()[0]); // − 2026
    expect(roky().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual(['2025', '2024', '2023']);
    fireEvent.click(roky()[1]); fireEvent.click(roky()[2]); fireEvent.click(roky()[3]);
    expect(screen.getByText('Vyber aspoň jeden rok.')).toBeTruthy();
  });

  it('jeden rok: bez výběru let, s větou, že srovnání bude; sloupec navíc; kusy', () => {
    render(
      <PorovnaniLet
        nadpis="Po letech" poDnech={new Map([['2026-07-02', 12]])} pokrytiOd="2026-07-01" dnes={DNES} jednotka="ks"
        navic={{ nazev: 'Objednávek', hodnota: (rok) => (rok === 2026 ? '3' : '0') }}
      />,
    );
    expect(screen.queryByTestId('porovnani-let-roky')).toBeNull();
    expect(radky()).toEqual(['RokCelkemDo 3. 12.Proti loňskuObjednávek', '2026zatímod 1. 7.12 ks12 ks–3']);
    expect(screen.getByTestId('porovnani-let-poznamka').textContent).toContain('S loňskem půjde srovnat, až budou zápisy aspoň za dva roky.');
  });

  it('bez zápisů řekne, že nic není', () => {
    render(<PorovnaniLet nadpis="Porovnání let" poDnech={new Map()} pokrytiOd={null} dnes={DNES} />);
    expect(screen.getByText('Zatím tu nejsou žádné zápisy.')).toBeTruthy();
    expect(screen.queryByTestId('porovnani-let-tabulka')).toBeNull();
  });
});
