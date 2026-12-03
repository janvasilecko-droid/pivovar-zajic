// Statistika → Výstav se staršími daty z tabulek (do 30. 6. 2026, majitel 2. 12. 2026).
// Data jsou vymyšlená.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

type Archiv = Omit<typeof ARCHIV, 'orders'> & {
  orders: (typeof ARCHIV['orders'][number] & { prirazeni?: 'prirazeno' | 'neuvedeny' | 'neprirazeno'; jmeno_tabulky?: string | null })[];
};

function vykresli(dnes: string, archiv: Archiv | null = ARCHIV, onPriradit?: () => void) {
  return render(
    <StatistikaVystav
      bottlingRows={[]} keggingRows={[sud('2026-11-10', 2)]} fasovaniRows={[]} writeoffRows={[]}
      obaly={OBALY} piva={PIVA}
      orders={[{ id: 'o1', place_name: 'Maneo', delivery_date: '2026-11-12', order_date: '2026-11-10', status: 'nova' }]}
      orderItems={[{ order_id: 'o1', package_id: 'keg50', quantity: 1 }]}
      dnes={dnes} obdobi="rok" onObdobi={vi.fn()} archiv={archiv ?? undefined} onPriradit={onPriradit}
    />,
  );
}

// Objednávky z tabulek s výsledkem přiřazení odběratele (lib/archivOdberatele.ts).
const obj = (i: number, den: string, prirazeni: 'prirazeno' | 'neuvedeny' | 'neprirazeno', place_name: string | null, jmeno_tabulky: string | null) =>
  ({ id: `archiv:obj:${i}`, place_name, delivery_date: den, order_date: den, status: 'archiv', prirazeni, jmeno_tabulky });
const ARCHIV_ODBERATELE: Archiv = {
  ...ARCHIV,
  orders: [
    obj(0, '2026-03-05', 'prirazeno', 'Lokálka Říčany', 'Lokalka'),
    obj(1, '2026-03-06', 'neprirazeno', 'Trilobit', 'Trilobit'),
    obj(2, '2026-04-07', 'neprirazeno', 'trilobit ', 'trilobit '), // stejné jméno jinak napsané = 1 jméno
    obj(3, '2026-04-08', 'neuvedeny', null, 'akce'),
    obj(4, '2025-04-08', 'neprirazeno', 'Hospoda U Lípy', 'U Lipy'), // loni — letos se nepočítá
  ],
  orderItems: [
    { order_id: 'archiv:obj:0', package_id: 'keg50', quantity: 3 },
    { order_id: 'archiv:obj:1', package_id: 'keg50', quantity: 2 },
    { order_id: 'archiv:obj:2', package_id: 'keg50', quantity: 1 },
    { order_id: 'archiv:obj:3', package_id: 'keg50', quantity: 4 },
    { order_id: 'archiv:obj:4', package_id: 'keg50', quantity: 9 },
  ],
};
const dlazdice = (popis: string) => (screen.getByText(popis).parentElement as HTMLElement).textContent?.replace(/\s/g, ' ');

afterEach(() => {
  cleanup();
  localStorage.clear();
});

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
    expect([...brezen.querySelectorAll('td')].slice(1).map((td) => td.textContent?.replace(/\s/g, ' '))).toEqual(['2', '1,5', '+0,5']);
  });

  it('žebříček odběratelů: z tabulek jen přiřazená jména; nepřiřazená řekne poznámka (s tlačítkem pro správce)', () => {
    const priradit = vi.fn();
    vykresli('2026-12-02', ARCHIV_ODBERATELE, priradit);
    const karta = screen.getByText('Největší odběratelé').closest('section') as HTMLElement;
    expect(within(karta).queryByTestId('odberatele-archiv')).toBeNull(); // prosinec: tabulky do června se netýkají
    fireEvent.click(within(karta).getByRole('button', { name: 'Rok' }));
    const poznamka = within(karta).getByTestId('odberatele-archiv');
    expect(poznamka.querySelector('p')?.textContent).toBe(
      'Z tabulek (do 28. 6. 2026) ještě není přiřazené 1 jméno (1,5 hl) — do žebříčku se nepočítají.',
    );
    // Přiřazený odběratel a „bez odběratele" z tabulek v žebříčku jsou, nepřiřazené jméno ne.
    expect(within(karta).getByText('Lokálka Říčany')).toBeTruthy();
    expect(within(karta).getByText('Neuvedený odběratel')).toBeTruthy();
    expect(within(karta).getByText('Maneo')).toBeTruthy();
    expect(within(karta).queryByText(/Trilobit|trilobit/)).toBeNull();
    fireEvent.click(within(poznamka).getByRole('button', { name: 'Přiřadit odběratele' }));
    expect(priradit).toHaveBeenCalledTimes(1);
  });

  it('poznámka o nepřiřazených: tvary podle počtu jmen; bez práva správce bez tlačítka; všechno přiřazené = žádná poznámka', () => {
    const tri: Archiv = {
      ...ARCHIV_ODBERATELE,
      orders: [
        obj(1, '2026-03-06', 'neprirazeno', 'A', 'A'), obj(2, '2026-03-07', 'neprirazeno', 'B', 'B'), obj(3, '2026-03-08', 'neprirazeno', 'C', 'C'),
      ],
      orderItems: [1, 2, 3].map((i) => ({ order_id: `archiv:obj:${i}`, package_id: 'keg50', quantity: 1 })),
    };
    const { unmount } = vykresli('2026-12-02', tri);
    fireEvent.click(within(screen.getByText('Největší odběratelé').closest('section') as HTMLElement).getByRole('button', { name: 'Rok' }));
    const poznamka = screen.getByTestId('odberatele-archiv');
    expect(poznamka.querySelector('p')?.textContent).toBe('Z tabulek (do 28. 6. 2026) ještě nejsou přiřazená 3 jména (1,5 hl) — do žebříčku se nepočítají.');
    expect(within(poznamka).queryByRole('button')).toBeNull();
    unmount();
    const pet: Archiv = {
      ...tri,
      orders: [1, 2, 3, 4, 5].map((i) => obj(i, '2026-03-0' + i, 'neprirazeno', `J${i}`, `J${i}`)),
      orderItems: [1, 2, 3, 4, 5].map((i) => ({ order_id: `archiv:obj:${i}`, package_id: 'keg50', quantity: 1 })),
    };
    const druhy = vykresli('2026-12-02', pet);
    fireEvent.click(within(screen.getByText('Největší odběratelé').closest('section') as HTMLElement).getByRole('button', { name: 'Rok' }));
    expect(screen.getByTestId('odberatele-archiv').querySelector('p')?.textContent).toContain('ještě není přiřazeno 5 jmen (2,5 hl)');
    druhy.unmount();
    vykresli('2026-12-02', { ...ARCHIV_ODBERATELE, orders: ARCHIV_ODBERATELE.orders.filter((o) => o.prirazeni !== 'neprirazeno') }, vi.fn());
    fireEvent.click(within(screen.getByText('Největší odběratelé').closest('section') as HTMLElement).getByRole('button', { name: 'Rok' }));
    expect(screen.queryByTestId('odberatele-archiv')).toBeNull();
    expect(screen.getByText('Lokálka Říčany')).toBeTruthy();
  });

  it('vložená karta (porovnání let) je pod grafem po měsících, před týdny', () => {
    render(
      <StatistikaVystav
        bottlingRows={[]} keggingRows={[sud('2026-11-10', 2)]} fasovaniRows={[]} writeoffRows={[]}
        obaly={OBALY} piva={PIVA} orders={[]} orderItems={[]} dnes="2026-12-02" obdobi="rok" onObdobi={vi.fn()}
        poMesicich={<section data-testid="vlozena-karta">roky</section>}
      />,
    );
    const vlozena = screen.getByTestId('vlozena-karta');
    const tydny = screen.getByText('Posledních 12 týdnů').closest('section') as HTMLElement;
    expect(vlozena.compareDocumentPosition(tydny) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('bez archivu je všechno jako dřív', () => {
    vykresli('2026-12-02', null);
    expect(dlazdice('Letos')).toContain('1 hl');
    expect(dlazdice('Výstav celkem')).toContain('1 hl');
    expect(screen.queryByTestId('odberatele-archiv')).toBeNull();
    expect(screen.queryByTestId('staceni-zdroj')).toBeNull();
  });

  it('stočeno vs. objednáno: 6 měsíců / rok / vše od prvního zápisu z tabulek; volba se pamatuje (3. 12. 2026)', () => {
    vykresli('2026-12-02');
    const karta = () => screen.getByRole('heading', { name: 'Stočeno vs. objednáno' }).closest('section') as HTMLElement;
    const mesice = () => within(karta()).getAllByRole('row').slice(1).map((r) => r.querySelector('td')?.textContent);
    expect(mesice()).toEqual(['červenec 2026', 'srpen 2026', 'září 2026', 'říjen 2026', 'listopad 2026', 'prosinec 2026']);
    expect(within(karta()).getByTestId('staceni-zdroj').textContent).toBe(
      'Do 30. 6. 2026 je stočeno i objednáno ze starých tabulek z Disku (od března 2025), od 1. 7. 2026 z appky. Starší měsíce: „Vše“ nebo šipka ‹.',
    );
    fireEvent.click(within(karta()).getByRole('button', { name: 'Předchozí měsíc' })); // posun se přepnutím rozsahu zruší
    fireEvent.click(within(karta()).getByRole('button', { name: 'Vše' }));
    // Od prvního zápisu (stáčení z tabulky 3. 3. 2025) do teď, šipky nejsou potřeba.
    expect(mesice()[0]).toBe('březen 2025');
    expect(mesice()).toHaveLength(22);
    expect(mesice()[21]).toBe('prosinec 2026');
    expect(within(karta()).queryByRole('button', { name: 'Předchozí měsíc' })).toBeNull();
    const brezen26 = within(karta()).getAllByRole('row').find((r) => r.textContent?.startsWith('březen 2026')) as HTMLElement;
    expect([...brezen26.querySelectorAll('td')].slice(1).map((td) => td.textContent?.replace(/\s/g, ' '))).toEqual(['2', '1,5', '+0,5']);
    fireEvent.click(within(karta()).getByRole('button', { name: 'Rok' }));
    expect(mesice()).toHaveLength(12);
    expect(mesice()[0]).toBe('leden 2026');
    fireEvent.click(within(karta()).getByRole('button', { name: 'Předchozí měsíc' }));
    expect(mesice()[0]).toBe('prosinec 2025');
    // Volba přežije zavření obrazovky (posun šipkou ne).
    cleanup();
    vykresli('2026-12-02');
    expect(within(karta()).getByRole('button', { name: 'Rok' }).getAttribute('aria-pressed')).toBe('true');
    expect(mesice()[0]).toBe('leden 2026');
  });

  it('stočeno vs. objednáno „Vše" bez jakýchkoli zápisů ukáže jen tento měsíc', () => {
    render(
      <StatistikaVystav
        bottlingRows={[]} keggingRows={[]} fasovaniRows={[]} writeoffRows={[]}
        obaly={OBALY} piva={PIVA} orders={[]} orderItems={[]} dnes="2026-12-02" obdobi="rok" onObdobi={vi.fn()}
      />,
    );
    const karta = screen.getByRole('heading', { name: 'Stočeno vs. objednáno' }).closest('section') as HTMLElement;
    fireEvent.click(within(karta).getByRole('button', { name: 'Vše' }));
    expect(within(karta).getAllByRole('row').slice(1).map((r) => r.querySelector('td')?.textContent)).toEqual(['prosinec 2026']);
  });

  it('stočeno vs. objednáno „Vše": začátek je i první objednávka, když je dřív než stáčení', () => {
    vykresli('2026-12-02', { ...ARCHIV, orders: [{ ...ARCHIV.orders[0], delivery_date: '2024-12-05', order_date: '2024-12-05' }] });
    const karta = screen.getByRole('heading', { name: 'Stočeno vs. objednáno' }).closest('section') as HTMLElement;
    fireEvent.click(within(karta).getByRole('button', { name: 'Vše' }));
    expect(within(karta).getAllByRole('row')[1].querySelector('td')?.textContent).toBe('prosinec 2024');
    expect(within(karta).getByTestId('staceni-zdroj').textContent).toContain('(od prosince 2024)');
  });
});
