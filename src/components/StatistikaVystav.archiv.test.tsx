// Statistika → Výstav se staršími daty z tabulek (do 30. 6. 2026, majitel 2. 12. 2026).
// Data jsou vymyšlená.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import StatistikaVystav from './StatistikaVystav';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [{ id: 'keg50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 }];
const PIVA = [{ id: 'b12', name: '12° Světlá' }, { id: 'archiv:IPL', name: 'IPL' }];
const sud = (den: string, kusu: number, beer = 'b12') => ({ entry_date: den, beer_id: beer, package_id: 'keg50', quantity: kusu });

const ARCHIV = {
  sudy: [sud('2026-03-03', 4), sud('2025-03-03', 2, 'archiv:IPL')],
  lahve: [],
  orders: [{ id: 'archiv:obj:0', place_name: 'Lokálka', delivery_date: '2026-03-05', order_date: '2026-03-05', status: 'archiv' }],
  orderItems: [{ order_id: 'archiv:obj:0', package_id: 'keg50', quantity: 3 }],
  objednavkyDo: '2026-06-28',
};

function vykresli(dnes: string, archiv: typeof ARCHIV | null = ARCHIV) {
  return render(
    <StatistikaVystav
      bottlingRows={[]} keggingRows={[sud('2026-11-10', 2)]} fasovaniRows={[]} writeoffRows={[]}
      obaly={OBALY} piva={PIVA}
      orders={[{ id: 'o1', place_name: 'Maneo', delivery_date: '2026-11-12', order_date: '2026-11-10', status: 'nova' }]}
      orderItems={[{ order_id: 'o1', package_id: 'keg50', quantity: 1 }]}
      dnes={dnes} obdobi="rok" onObdobi={vi.fn()} archiv={archiv ?? undefined}
    />,
  );
}
const dlazdice = (popis: string) => (screen.getByText(popis).parentElement as HTMLElement).textContent?.replace(/\s/g, ' ');

describe('Výstav se staršími daty z tabulek', () => {
  it('dlaždice „Letos" a „Výstav celkem" počítají i tabulky; bez archivu jen appku', () => {
    vykresli('2026-12-02');
    expect(dlazdice('Letos')).toContain('3 hl'); // 4 × 50 l (tabulka, březen) + 2 × 50 l (appka, listopad)
    // …a proti loňsku ke stejnému dni (1 hl z března 2025) +200 %.
    expect(dlazdice('Letos')).toContain('+200 %');
    expect(dlazdice('Výstav celkem')).toContain('4 hl'); // + 2 × 50 l z března 2025
  });

  it('pivo jen z tabulek (IPL) je v rozpadu piv', () => {
    vykresli('2025-03-20');
    expect(screen.getAllByText('IPL').length).toBeGreaterThan(0);
  });

  it('rozpočet sudů zůstává jen z appky (u tabulek chybí fasování a odpisy)', () => {
    vykresli('2026-12-02');
    const karta = screen.getByText('Rozpočet sudů').closest('section') as HTMLElement;
    const radek = within(karta).getByText('KEG 50 l').closest('tr') as HTMLElement;
    // Letos ve appce 2 sudy; 4 sudy z tabulky (březen 2026) se do rozpočtu nepočítají.
    expect([...radek.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['KEG 50 l', '2', '0', '0', '1', '2']);
  });

  it('stočeno vs. objednáno: v měsících z tabulek je stočeno i objednáno z tabulek', () => {
    vykresli('2026-08-15'); // okno březen–srpen 2026
    const karta = screen.getByRole('heading', { name: 'Stočeno vs. objednáno' }).closest('section') as HTMLElement;
    const brezen = within(karta).getAllByRole('row').find((r) => /březen/i.test(r.textContent ?? '')) as HTMLElement;
    expect([...brezen.querySelectorAll('td')].slice(1).map((td) => td.textContent?.replace(/\s/g, ' '))).toEqual(['2 hl', '1,5 hl', '+0,5 hl']);
  });

  it('žebříček odběratelů jen z appky; za rok s daty z tabulek to řekne', () => {
    vykresli('2026-12-02');
    const karta = screen.getByText('Největší odběratelé').closest('section') as HTMLElement;
    expect(within(karta).queryByTestId('odberatele-archiv')).toBeNull(); // prosinec: tabulky do června se netýkají
    fireEvent.click(within(karta).getByRole('button', { name: 'Rok' }));
    expect(within(karta).getByTestId('odberatele-archiv').textContent).toBe(
      'Objednávky ze starých tabulek (do 28. 6. 2026) tu zatím nejsou — jména odběratelů z tabulek ještě nejsou přiřazená k odběratelům v appce.',
    );
    expect(within(karta).getByText('Maneo')).toBeTruthy();
    expect(within(karta).queryByText('Lokálka')).toBeNull();
  });

  it('bez archivu je všechno jako dřív', () => {
    vykresli('2026-12-02', null);
    expect(dlazdice('Letos')).toContain('1 hl');
    expect(dlazdice('Výstav celkem')).toContain('1 hl');
    expect(screen.queryByTestId('odberatele-archiv')).toBeNull();
  });
});
