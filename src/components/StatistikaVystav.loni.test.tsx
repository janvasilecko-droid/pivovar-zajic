// Statistika → Výstav: karty za období proti stejnému období loni (majitel 3. 12. 2026:
// „I tyhle statistiky udělej tak, ať si můžu porovnávat s loňským rokem"). Data jsou vymyšlená.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import StatistikaVystav from './StatistikaVystav';
import type { Obdobi } from '../lib/statistika';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const OBALY = [
  { id: 'keg50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 },
  { id: 'lahev05', label: 'Lahev 0,5 l', kind: 'bottle', volume_l: 0.5 },
];
const PIVA = [{ id: 'b12', name: '12° Světlá' }];
const sud = (den: string, kusu: number) => ({ entry_date: den, beer_id: 'b12', package_id: 'keg50', quantity: kusu });
const lahve = (den: string, kusu: number) => ({ entry_date: den, beer_id: 'b12', package_id: 'lahev05', quantity: kusu });

// Tabulky z Disku začínají 4. 11. 2024 (do 30. 6. 2026), appka od 1. 7. 2026.
const ARCHIV_SUDY = [sud('2024-11-04', 1), sud('2024-12-10', 1), sud('2025-12-02', 2), sud('2025-12-20', 4), sud('2025-06-10', 2)];
const APP_SUDY = [sud('2026-11-02', 1), sud('2026-11-10', 3), sud('2026-12-01', 3)];

type Archiv = NonNullable<Parameters<typeof StatistikaVystav>[0]['archiv']>;
const archivZ = (casti: Partial<Archiv>): Archiv => ({ sudy: ARCHIV_SUDY, lahve: [], orders: [], orderItems: [], objednavkyDo: '2026-06-28', ...casti });

function vykresli({ dnes = '2026-12-03', obdobi = 'mesic' as Obdobi, archiv = archivZ({}), lahveApp = [] as ReturnType<typeof lahve>[], orders = [] as Parameters<typeof StatistikaVystav>[0]['orders'], orderItems = [] as Parameters<typeof StatistikaVystav>[0]['orderItems'], onPriradit = undefined as undefined | (() => void) } = {}) {
  return render(
    <StatistikaVystav
      bottlingRows={lahveApp} keggingRows={APP_SUDY} fasovaniRows={[]} writeoffRows={[]}
      obaly={OBALY} piva={PIVA} orders={orders} orderItems={orderItems}
      dnes={dnes} obdobi={obdobi} onObdobi={vi.fn()} archiv={archiv} onPriradit={onPriradit}
    />,
  );
}

const karta = (nadpis: string) => screen.getByRole('heading', { name: nadpis }).closest('section') as HTMLElement;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const hlavickaObalu = () => [...(karta('Obaly v číslech').querySelector('thead') as HTMLElement).querySelectorAll('th')].map((th) => th.textContent);
const radekObalu = (obal: string) => [...(within(karta('Obaly v číslech')).getByText(obal).closest('tr') as HTMLElement).querySelectorAll('td')].map((td) => text(td));
const prepinac = () => within(screen.getByTestId('srovnani-prepinac')).getAllByRole('button');

describe('Výstav — karty za období proti loňsku', () => {
  it('měsíc: výchozí srovnání s minulým měsícem, přepínač „S loňskem" srovná se stejnými dny loni a zapamatuje se', () => {
    vykresli();
    expect(prepinac().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['S minulým měsícem', 'true'], ['S loňskem', 'false']]);
    expect(hlavickaObalu()).toEqual(['Obal', 'Kusů', 'Hektolitrů', 'Podíl', 'Změna']);
    // 1.–3. 12. 2026: 3 sudy; 1.–3. 11. 2026: 1 sud → +200 %.
    expect(radekObalu('KEG 50 l')).toEqual(['KEG 50 l', '3', '1,5', '100 %', '+200 %']);
    expect(text(karta('Obaly v číslech'))).toContain('změna proti období minulý měsíc (jeho stejná část)');

    fireEvent.click(prepinac()[1]);
    expect(hlavickaObalu()).toEqual(['Obal', 'Kusů', 'Hektolitrů', 'Podíl', 'Změna']);
    // Loni 1.–3. 12. 2025: 2 sudy (20. 12. 2025 už ne — srovnává se stejná část) → +50 %.
    expect(radekObalu('KEG 50 l')).toEqual(['KEG 50 l', '3', '1,5', '100 %', '+50 %']);
    expect(text(karta('Obaly v číslech'))).toContain('změna proti stejnému období loni (1. 12. – 3. 12. 2025)');
    // „Které pivo táhne" a „Piva v číslech" srovnávají stejně.
    expect(text(within(karta('Které pivo táhne')).getByTestId('pivo-zmena'))).toBe('+50 %');
    expect(text(karta('Které pivo táhne'))).toContain('změna proti stejnému období loni (1. 12. – 3. 12. 2025)');
    const piva = karta('Piva v číslech');
    expect(within(piva).getAllByRole('columnheader').map((th) => th.textContent)).toContain('Změna');
    expect(text(piva)).toContain('změna proti stejnému období loni (1. 12. – 3. 12. 2025)');
    expect(text(within(piva).getByText('12° Světlá').closest('tr'))).toContain('+50 %');

    // Volba přežije zavření obrazovky.
    cleanup();
    vykresli();
    expect(prepinac()[1].getAttribute('aria-pressed')).toBe('true');
    expect(text(karta('Obaly v číslech'))).toContain('změna proti stejnému období loni');
  });

  it('ukončený měsíc (šipkou zpět) se srovnává s celým stejným měsícem loni', () => {
    vykresli();
    fireEvent.click(prepinac()[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Předchozí období' }));
    fireEvent.click(screen.getByRole('button', { name: 'Předchozí období' })); // říjen 2026: nic stočeno
    fireEvent.click(screen.getByRole('button', { name: 'Následující období' })); // listopad 2026
    // Listopad 2026: 4 sudy; listopad 2025: nic → změna se neukáže (není s čím), sloupec ano.
    expect(radekObalu('KEG 50 l')).toEqual(['KEG 50 l', '4', '2', '100 %', '']);
    expect(text(karta('Obaly v číslech'))).toContain('změna proti stejnému období loni (listopad 2025)');
    expect(screen.queryByTestId('podil-drive-sudy')).toBeNull(); // loni v listopadu nic — podíl 0 % by nic neříkal
  });

  it('týden: stejný týden loni (o 52 týdnů dřív, pondělí až tentýž den v týdnu)', () => {
    vykresli({ obdobi: 'tyden' });
    expect(prepinac().map((b) => b.textContent)).toEqual(['S minulým týdnem', 'S loňskem']);
    fireEvent.click(prepinac()[1]);
    // Týden 30. 11.–6. 12. 2026 do čtvrtka 3. 12. proti 1. 12.–4. 12. 2025: 3 sudy proti 2.
    expect(radekObalu('KEG 50 l')).toEqual(['KEG 50 l', '3', '1,5', '100 %', '+50 %']);
    expect(text(karta('Obaly v číslech'))).toContain('změna proti stejnému období loni (1. 12. – 4. 12. 2025)');
  });

  it('rok se proti loňsku srovnává vždy (bez přepínače), u Celkem není s čím', () => {
    localStorage.setItem('statistika.vystav.srovnani', '"loni"'); // volba z týdne/měsíce rok nemění
    const { unmount } = vykresli({ obdobi: 'rok' });
    expect(screen.queryByTestId('srovnani-prepinac')).toBeNull();
    expect(hlavickaObalu()).toContain('Změna');
    expect(text(karta('Obaly v číslech'))).toContain('změna proti období loni (jeho stejná část)');
    unmount();
    vykresli({ obdobi: 'vse' });
    expect(screen.queryByTestId('srovnani-prepinac')).toBeNull();
    expect(hlavickaObalu()).not.toContain('Změna');
  });

  it('období ke srovnání bez celých zápisů (tabulky od 4. 11. 2024) se nesrovnává — ani loni, ani minulé', () => {
    // Prosinec 2024 proti prosinci 2023: zápisy ještě nebyly.
    const { unmount } = vykresli({ dnes: '2024-12-15' });
    fireEvent.click(prepinac()[1]);
    expect(hlavickaObalu()).not.toContain('Změna');
    expect(text(karta('Obaly v číslech'))).toContain('s loňskem srovnat nejde — zápisy jsou až od 4. 11. 2024');
    // …a proti listopadu 2024 taky ne — ten je zapsaný až od 4. 11.
    fireEvent.click(prepinac()[0]);
    expect(hlavickaObalu()).not.toContain('Změna');
    expect(text(karta('Obaly v číslech'))).toContain('s obdobím minulý měsíc srovnat nejde — zápisy jsou až od 4. 11. 2024');
    unmount();
    // Rok 2025 proti roku 2024 (jen listopad a prosinec) by ukázal nesmyslný nárůst.
    vykresli({ dnes: '2025-06-15', obdobi: 'rok' });
    expect(hlavickaObalu()).not.toContain('Změna');
    expect(text(karta('Obaly v číslech'))).toContain('s obdobím loni srovnat nejde — zápisy jsou až od 4. 11. 2024');
  });

  it('období ke srovnání, které začíná přesně v den prvního zápisu, se srovnává', () => {
    // Týden od 3. 11. 2025 proti týdnu od 4. 11. 2024 (první zápis tabulek): 2 sudy proti 1.
    vykresli({ dnes: '2025-11-05', obdobi: 'tyden', archiv: archivZ({ sudy: [...ARCHIV_SUDY, sud('2025-11-04', 2)] }) });
    fireEvent.click(prepinac()[1]);
    expect(radekObalu('KEG 50 l')).toEqual(['KEG 50 l', '2', '1', '100 %', '+100 %']);
    expect(text(karta('Obaly v číslech'))).toContain('změna proti stejnému období loni (4. 11. – 6. 11. 2024)');
  });

  it('lahve mají vlastní začátek zápisů: bez loňských lahví jen sudy a věta pod tabulkou; podíl sudy × lahve loni se neukáže', () => {
    vykresli({ lahveApp: [lahve('2026-07-01', 10), lahve('2026-12-02', 40)] });
    fireEvent.click(prepinac()[1]);
    expect(radekObalu('KEG 50 l')[4]).toBe('+50 %');
    expect(radekObalu('Lahev 0,5 l')).toEqual(['Lahev 0,5 l', '40', '0,2', '100 %', '']);
    expect(text(screen.getByTestId('lahve-bez-srovnani'))).toBe('Lahve se srovnat nedají — jejich zápisy jsou až od 1. 7. 2026.');
    expect(screen.queryByTestId('podil-drive-sudy')).toBeNull();
    expect(screen.queryByTestId('podil-drive-lahve')).toBeNull();
  });

  it('lahve zapsané až uprostřed loňského období se nesrovnávají (část období není změna)', () => {
    vykresli({ archiv: archivZ({ lahve: [lahve('2025-12-02', 20)] }), lahveApp: [lahve('2026-12-02', 40)] });
    fireEvent.click(prepinac()[1]);
    // Loni 1.–3. 12. 2025, lahve až od 2. 12. 2025 → +100 % by srovnávalo s neúplným obdobím.
    expect(radekObalu('Lahev 0,5 l')).toEqual(['Lahev 0,5 l', '40', '0,2', '100 %', '']);
    expect(text(screen.getByTestId('lahve-bez-srovnani'))).toBe('Lahve se srovnat nedají — jejich zápisy jsou až od 2. 12. 2025.');
  });

  it('KEG vs lahve: pod podílem totéž ve srovnávaném období (loni nebo minulý měsíc)', () => {
    vykresli({
      archiv: archivZ({ lahve: [lahve('2024-11-04', 2), lahve('2025-12-03', 40)] }),
      lahveApp: [lahve('2026-12-02', 60)],
    });
    // Minulý měsíc (1.–3. 11. 2026): 1 sud, lahve žádné → 100 % v sudech.
    expect(text(screen.getByTestId('podil-drive-sudy'))).toBe('minulý měsíc 100 % · 0,5 hl');
    expect(text(screen.getByTestId('podil-drive-lahve'))).toBe('minulý měsíc 0 % · 0 hl');
    fireEvent.click(prepinac()[1]);
    // Loni 1.–3. 12. 2025: výstav 100 l, z toho 20 l do lahví → 80 % / 20 %.
    expect(text(screen.getByTestId('podil-drive-sudy'))).toBe('loni 80 % · 0,8 hl');
    expect(text(screen.getByTestId('podil-drive-lahve'))).toBe('loni 20 % · 0,2 hl');
    expect(text(karta('KEG vs lahve'))).toContain('pod tím loni (1. 12. – 3. 12. 2025)');
    expect(screen.queryByTestId('lahve-bez-srovnani')).toBeNull();
    // Listopad 2026 proti listopadu 2025, kdy se nestáčelo nic: „loni 0 %" by nic neříkalo — řádek pod podílem není.
    fireEvent.click(screen.getByRole('button', { name: 'Předchozí období' }));
    expect(screen.queryByTestId('podil-drive-sudy')).toBeNull();
    expect(text(karta('KEG vs lahve'))).not.toContain('pod tím');
  });
});

// ── Největší odběratelé proti loňsku ──────────────────────────────────────
const objednavka = (id: string, place_name: string, den: string, status = 'nova') => ({ id, place_name, delivery_date: den, order_date: den, status });
const archivObj = (id: string, place_name: string | null, den: string, prirazeni: 'prirazeno' | 'neuvedeny' | 'neprirazeno', jmeno_tabulky: string | null = place_name) =>
  ({ id, place_name, delivery_date: den, order_date: den, status: 'archiv', prirazeni, jmeno_tabulky });
const polozka = (order_id: string, kusu: number) => ({ order_id, package_id: 'keg50', quantity: kusu });

const ARCHIV_OBJ = archivZ({
  orders: [
    archivObj('a0', 'Hospoda', '2024-11-05', 'prirazeno'), // první objednávka v tabulkách
    archivObj('a1', 'Hospoda', '2025-11-15', 'prirazeno'),
    archivObj('a2', 'Hospoda', '2025-12-02', 'prirazeno'),
    archivObj('a3', 'Hospoda', '2025-12-20', 'prirazeno'), // loni až po 3. 12.
    archivObj('a4', 'U Lipy', '2025-12-01', 'neprirazeno'),
    archivObj('a5', 'Trilobit', '2026-03-03', 'neprirazeno'), // letos z tabulek, nepřiřazené
  ],
  orderItems: [polozka('a0', 1), polozka('a1', 2), polozka('a2', 2), polozka('a3', 4), polozka('a4', 1), polozka('a5', 1)],
});
const OBJ_APP = [
  objednavka('o1', 'Hospoda', '2026-11-12'),
  objednavka('o2', 'Hospoda', '2026-12-01'),
  objednavka('o3', 'Hospoda', '2026-12-10'), // závoz později v prosinci
  objednavka('o4', 'Nová Pivnice', '2026-12-02'),
  objednavka('o5', 'Hospoda', '2023-05-05', 'storno'), // storno se do začátku zápisů nepočítá
];
const POL_APP = [polozka('o1', 1), polozka('o2', 3), polozka('o3', 2), polozka('o4', 1), polozka('o5', 9)];
const odberatele = () => karta('Největší odběratelé');
const radekOdberatele = (jmeno: string) => within(odberatele()).getByText(jmeno).closest('button') as HTMLElement;

describe('Výstav — Největší odběratelé proti loňsku', () => {
  it('běžící měsíc: do dneška letos proti stejným dnům loni; nový odběratel „loni nic"; nepřiřazená jména loni řekne poznámka', () => {
    const priradit = vi.fn();
    vykresli({ archiv: ARCHIV_OBJ, orders: OBJ_APP, orderItems: POL_APP, onPriradit: priradit });
    expect(text(odberatele())).toContain('proti loňsku: 1. 12. – 3. 12. 2025');
    // Hospoda: v prosinci 2,5 hl (i závoz 10. 12.), do 3. 12. 1,5 hl proti 1 hl loni → +50 %.
    const hospoda = radekOdberatele('Hospoda');
    expect(text(hospoda)).toContain('2,5 hl');
    expect(text(within(hospoda).getByTestId('odberatel-loni'))).toBe('do 3. 12.: letos 1,5 hl · loni 1 hl +50 %');
    expect(text(within(radekOdberatele('Nová Pivnice')).getByTestId('odberatel-loni'))).toBe('do 3. 12.: letos 0,5 hl · loni nic');
    const poznamka = screen.getByTestId('odberatele-loni-neprirazeno');
    expect(text(poznamka.querySelector('p'))).toBe('Loni ve stejném období je v tabulkách 1 nepřiřazené jméno (0,5 hl) — srovnání s loňskem je nepočítá.');
    fireEvent.click(within(poznamka).getByRole('button', { name: 'Přiřadit odběratele' }));
    expect(priradit).toHaveBeenCalledTimes(1);
  });

  it('ukončený měsíc: celý měsíc proti celému stejnému měsíci loni', () => {
    vykresli({ archiv: ARCHIV_OBJ, orders: OBJ_APP, orderItems: POL_APP });
    fireEvent.click(within(odberatele()).getByRole('button', { name: 'Předchozí období odběratelů' })); // listopad 2026
    expect(text(odberatele())).toContain('proti loňsku: listopad 2025');
    // Listopad 2026: 0,5 hl proti 1 hl v listopadu 2025 → −50 %.
    expect(text(within(radekOdberatele('Hospoda')).getByTestId('odberatel-loni'))).toBe('loni 1 hl -50 %');
    expect(screen.queryByTestId('odberatele-loni-neprirazeno')).toBeNull();
  });

  it('rok: letos do dneška proti loňsku do téhož dne; obě poznámky o nepřiřazených, tlačítko jen jednou', () => {
    vykresli({ archiv: ARCHIV_OBJ, orders: OBJ_APP, orderItems: POL_APP, onPriradit: vi.fn() });
    fireEvent.click(within(odberatele()).getByRole('button', { name: 'Rok' }));
    expect(text(odberatele())).toContain('proti loňsku: 1. 1. – 3. 12. 2025');
    // 2026 do 3. 12.: 0,5 + 1,5 = 2 hl; 2025 do 3. 12.: 1 + 1 = 2 hl → 0 %.
    expect(text(within(radekOdberatele('Hospoda')).getByTestId('odberatel-loni'))).toBe('do 3. 12.: letos 2 hl · loni 2 hl 0 %');
    expect(screen.getByTestId('odberatele-archiv')).toBeTruthy();
    expect(text(screen.getByTestId('odberatele-loni-neprirazeno').querySelector('p'))).toContain('1 nepřiřazené jméno (0,5 hl)');
    expect(within(odberatele()).getAllByRole('button', { name: 'Přiřadit odběratele' })).toHaveLength(1);
  });

  it('pokrytí objednávek počítá i nepřiřazená jména z tabulek; loňské období od prvního dne objednávek se srovnává', () => {
    // První objednávka v tabulkách 1. 11. 2024 (nepřiřazená) → listopad 2024 je pokrytý celý.
    const archiv = archivZ({
      orders: [archivObj('b0', 'Neznámý', '2024-11-01', 'neprirazeno'), archivObj('b1', 'Hospoda', '2024-11-12', 'prirazeno'), archivObj('b2', 'Hospoda', '2025-11-10', 'prirazeno')],
      orderItems: [polozka('b0', 1), polozka('b1', 1), polozka('b2', 3)],
    });
    vykresli({ dnes: '2025-11-20', archiv });
    expect(text(odberatele())).toContain('proti loňsku: 1. 11. – 20. 11. 2024');
    expect(text(within(radekOdberatele('Hospoda')).getByTestId('odberatel-loni'))).toBe('do 20. 11.: letos 1,5 hl · loni 0,5 hl +200 %');
  });

  it('loňské období bez celých objednávek se nesrovnává', () => {
    vykresli({ dnes: '2025-06-10', archiv: ARCHIV_OBJ, orders: OBJ_APP, orderItems: POL_APP });
    fireEvent.click(within(odberatele()).getByRole('button', { name: 'Rok' }));
    // Rok 2024 je v objednávkách až od 5. 11. 2024 (storno z roku 2023 se nepočítá).
    expect(text(odberatele())).toContain('s loňskem srovnat nejde — objednávky jsou až od 5. 11. 2024');
    expect(screen.queryAllByTestId('odberatel-loni')).toEqual([]);
  });
});
