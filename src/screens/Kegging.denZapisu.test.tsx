// Stáčení KEG: den zápisu (majitel 14. 12. 2026, pondělí). Šest zápisů stáčení (63 sudů) dostalo středu 16. 12.
// místo minulé středy 9. 12., appka se při uložení na nic neptala a Sklad (počítá jen do dneška) je neukázal:
// „zadal sem stáčení na minulý týden, ale furt mi Sklad ukazuje stejný data … když se klikne u zadání na určitý
// datum, tak se to musí připsat na ten datum".
// Tady se hlídá celá cesta přes skutečnou obrazovku: den vybraný přes „Jiné" se uloží přesně takový, jaký je
// vybraný, a den, který teprve bude, se před uložením zeptá (a „Změnit den" nic neuloží).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import KeggingScreen from './Kegging';

type Radek = Record<string, unknown>;
type Odpoved = Promise<{ data: unknown; error: null }>;
type Dotaz = Odpoved & {
  select: () => Dotaz; order: () => Dotaz; eq: () => Dotaz; in: () => Dotaz; limit: () => Dotaz;
  maybeSingle: () => Odpoved; update: () => Dotaz; delete: () => Dotaz;
  insert: (radky: Radek | Radek[]) => Odpoved & { select: (sloupce?: string) => Odpoved };
};

const h = vi.hoisted(() => ({
  DB: {
    kegging: [],
    cellar_tanks: [],
    beers: [{ id: 'beer-12', name: 'Světlý ležák 12°', is_active: true, sort_order: 1 }],
    packages: [
      { id: 'pkg-50', label: 'KEG 50l', kind: 'keg', volume_l: 50, sort_order: 1 },
      { id: 'pkg-30', label: 'KEG 30l', kind: 'keg', volume_l: 30, sort_order: 2 },
    ],
    orders: [], order_items: [], inventory: [], fasovani: [], fasovani_private: [],
    writeoffs: [], keg_prefuk: [], zavoz_deductions: [],
  } as Record<string, Radek[]>,
  vlozeno: [] as Radek[],
  upraveno: [] as Radek[],
  otazky: [] as { text: string; opts: Record<string, unknown> }[],
  odpovedNaOtazku: true,
}));

vi.mock('../lib/supabase', () => {
  function makeQuery(table: string): Dotaz {
    const data = h.DB[table] ?? [];
    const q = Promise.resolve({ data, error: null }) as Dotaz;
    q.select = vi.fn(() => q);
    q.order = vi.fn(() => q);
    q.eq = vi.fn(() => q);
    q.in = vi.fn(() => q);
    q.limit = vi.fn(() => q);
    q.ilike = vi.fn(() => q);
    q.maybeSingle = vi.fn().mockResolvedValue({ data: data[0] ?? null, error: null });
    q.update = vi.fn((patch: Radek) => { h.upraveno.push({ ...patch, __tabulka: table }); return q; });
    q.delete = vi.fn(() => q);
    q.insert = vi.fn((payload: Radek | Radek[]) => {
      const radky = Array.isArray(payload) ? payload : [payload];
      if (table === 'kegging') h.vlozeno.push(...radky);
      const vlozene = radky.map((r, i) => ({ id: `novy-${i}`, ...r }));
      const vysledek = Promise.resolve({ data: vlozene, error: null }) as Odpoved & { select: (sloupce?: string) => Odpoved };
      vysledek.select = vi.fn(() => Promise.resolve({ data: vlozene, error: null }));
      return vysledek;
    });
    return q;
  }
  return {
    supabase: {
      from: vi.fn((t: string) => makeQuery(t)),
      rpc: vi.fn(async () => ({ data: null, error: null })),
    },
    fetchAllRows: vi.fn((t: string) => makeQuery(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerBorder: vi.fn(() => '#d97706'),
    beerText: vi.fn(() => '#000'),
    beerName: vi.fn((b: { name?: string } | null) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/toast', async (puvodni) => ({
  ...(await puvodni<Record<string, unknown>>()),
  oznam: vi.fn(),
  potvrd: vi.fn(async (text: string, opts: Record<string, unknown> = {}) => { h.otazky.push({ text, opts }); return h.odpovedNaOtazku; }),
}));
vi.mock('../lib/auth', () => ({ useAuth: vi.fn(() => ({ profile: { role: 'admin', display_name: 'Test' } })) }));
vi.mock('../lib/kegSanitation', () => ({
  autoLogKegSanitationFromChecklist: vi.fn().mockResolvedValue(undefined),
  isLastWeekOfMonth: vi.fn(() => false),
}));
vi.mock('../components/KeggingChecklistModal', () => ({
  KeggingChecklistModal: () => null,
  isStartChecklistCompleteForKeg: vi.fn(() => true),
  isMonthlyChecklistCompleteForKeg: vi.fn(() => true),
}));
vi.mock('../components/VoiceRecorder', () => ({ VoiceRecorder: () => null }));
vi.mock('../components/ImportKeggingFromImage', () => ({ ImportKeggingFromImage: () => null }));
vi.mock('../lib/excel', () => ({ exportKeggingToExcel: vi.fn() }));
vi.mock('../lib/orderParser', () => ({
  parseFreeTextEntries: vi.fn(() => []),
  loadAliasMap: vi.fn().mockResolvedValue({}),
  emptyAliasMap: vi.fn(() => ({})),
}));
// Pondělí 14. 12. 2026 — minulá středa je 9. 12., středa tohoto týdne 16. 12.
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<Record<string, unknown>>()),
  businessDateISO: () => '2026-12-14',
}));
vi.mock('../components/WeeklyOrderSummaryCard', () => ({
  isoWeekKey: vi.fn(() => '2026-51'),
  weekRange: vi.fn(() => ({ start: new Date('2026-12-14T00:00:00Z'), end: new Date('2026-12-20T00:00:00Z'), label: '14. 12. – 20. 12.' })),
  shiftWeek: vi.fn((k: string) => k),
}));

const MINULA_STREDA = '2026-12-09';
const STREDA_TOHOTO_TYDNE = '2026-12-16';

const dnyZapisu = () => h.vlozeno.map((r) => [r.entry_date, r.package_id, r.quantity]);
const poleSDatem = (panel: HTMLElement) => panel.querySelector('#den-zapisu-staceni') as HTMLInputElement;

/** Počká, až doběhne celé uložení (přenačtení, vyprázdnění zápisu), ať nic nezůstane běžet po testu. */
const dobehloUlozeni = () => waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
/** To samé po zamítnuté otázce: řádky zůstaly v zápisu. */
const zustalyRozepsane = () => screen.findByText(/Zápis stáčení \(3 ks\)/);

/** Klepne na pivo, vybere den přes „Jiné" (když je zadaný), napíše 3 × 30 l a dá „Hotovo — uložit". */
async function zapisTriSudy(den?: string) {
  render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="zapis" />);
  fireEvent.click((await screen.findAllByRole('button', { name: /Světlý ležák 12°/ }))[0]);
  const panel = await screen.findByRole('dialog');
  if (den) {
    fireEvent.click(within(panel).getByTestId('den-jine'));
    fireEvent.change(poleSDatem(panel), { target: { value: den } });
  }
  fireEvent.click(within(panel).getByRole('radio', { name: /30 l/ }));
  fireEvent.change(within(panel).getByRole('textbox'), { target: { value: '3' } });
  fireEvent.click(within(panel).getByRole('button', { name: /^Hotovo — uložit/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('Stáčení KEG — den zápisu', () => {
  beforeEach(() => {
    localStorage.clear();
    h.vlozeno.length = 0;
    h.upraveno.length = 0;
    h.otazky.length = 0;
    h.odpovedNaOtazku = true;
    h.DB.kegging = [];
    h.DB.inventory = [];
    vi.clearAllMocks();
  });

  it('bez zásahu se zapisuje na dnešek a nic se neptá', async () => {
    await zapisTriSudy();
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    expect(dnyZapisu()).toEqual([['2026-12-14', 'pkg-30', 3]]);
    expect(h.otazky).toEqual([]);
    await dobehloUlozeni();
  });

  it('„Jiné" → minulá středa: uloží se přesně 9. 12. a nic se neptá', async () => {
    await zapisTriSudy(MINULA_STREDA);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    expect(dnyZapisu()).toEqual([[MINULA_STREDA, 'pkg-30', 3]]);
    expect(h.otazky).toEqual([]);
    await dobehloUlozeni();
  });

  it('„Jiné" ukazuje vybraný den slovy hned po výběru (než se cokoli uloží)', async () => {
    render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="zapis" />);
    fireEvent.click((await screen.findAllByRole('button', { name: /Světlý ležák 12°/ }))[0]);
    const panel = await screen.findByRole('dialog');
    fireEvent.click(within(panel).getByTestId('den-jine'));
    fireEvent.change(poleSDatem(panel), { target: { value: MINULA_STREDA } });
    expect(within(panel).getByTestId('den-jine').textContent).toContain('st 9. 12.');
    expect(within(panel).getByRole('status').textContent).toBe('Zapisuješ zpětně: středa 9. 12. (před 5 dny).');
    // …a když je to naopak středa tohoto týdne, je to řečeno nahlas červeně už tady.
    fireEvent.change(poleSDatem(panel), { target: { value: STREDA_TOHOTO_TYDNE } });
    expect(within(panel).getByTestId('den-jine').textContent).toContain('st 16. 12.');
    expect(within(panel).getByRole('status').textContent).toBe('Pozor, tenhle den teprve bude: středa 16. 12. (za 2 dny).');
  });

  it('středa tohoto týdne: před uložením se zeptá a „Změnit den" nic neuloží', async () => {
    h.odpovedNaOtazku = false;
    await zapisTriSudy(STREDA_TOHOTO_TYDNE);
    await waitFor(() => expect(h.otazky).toHaveLength(1));
    const { text, opts } = h.otazky[0];
    expect(text).toContain('Den středa 16. 12. (za 2 dny) teprve bude.');
    expect(text).toContain('Sklad ho započítá až v ten den.');
    expect(opts).toMatchObject({ titulek: 'Datum je v budoucnu', potvrdit: 'Ano, zapsat dopředu', zrusit: 'Změnit den' });
    // Nic se nezapsalo a řádky zůstaly v zápisu (nic se neztratilo).
    expect(h.vlozeno).toEqual([]);
    expect(await zustalyRozepsane()).toBeTruthy();
  });

  it('po „Změnit den" jde ten samý zápis uložit na minulou středu (pole Datum ve formuláři)', async () => {
    h.odpovedNaOtazku = false;
    await zapisTriSudy(STREDA_TOHOTO_TYDNE);
    await waitFor(() => expect(h.otazky).toHaveLength(1));
    const datum = document.querySelector('form input[type="date"]') as HTMLInputElement;
    expect(datum.value).toBe(STREDA_TOHOTO_TYDNE);
    fireEvent.change(datum, { target: { value: MINULA_STREDA } });
    fireEvent.click(screen.getByRole('button', { name: 'Uložit stáčení' }));
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    expect(dnyZapisu()).toEqual([[MINULA_STREDA, 'pkg-30', 3]]);
    expect(h.otazky).toHaveLength(1); // podruhé se na nic neptá — den je minulý
    await dobehloUlozeni();
  });

  it('„Ano, zapsat dopředu" uloží přesně na vybraný budoucí den', async () => {
    h.odpovedNaOtazku = true;
    await zapisTriSudy(STREDA_TOHOTO_TYDNE);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    expect(dnyZapisu()).toEqual([[STREDA_TOHOTO_TYDNE, 'pkg-30', 3]]);
    expect(h.otazky).toHaveLength(1);
    await dobehloUlozeni();
  });

  it('zítřek je už dopředu, dnešek ne', async () => {
    h.odpovedNaOtazku = false;
    await zapisTriSudy('2026-12-15');
    await waitFor(() => expect(h.otazky).toHaveLength(1));
    expect(h.otazky[0].text).toContain('Den úterý 15. 12. (zítra) teprve bude.');
    expect(h.vlozeno).toEqual([]);
    await zustalyRozepsane();
  });

  describe('popisky už uloženého — zápis na jiný den se nevydává za dnešní', () => {
    const ULOZENO = (den: string) => [{ id: 'k1', entry_date: den, created_at: '2026-12-14T08:45:00Z', beer_id: 'beer-12', package_id: 'pkg-30', quantity: 3 }];

    it('uložené na dnešek: „dnes 3×30" a „Dnes stočeno KEG"', async () => {
      h.DB.kegging = ULOZENO('2026-12-14');
      render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="zapis" />);
      expect(await screen.findByText(/Dnes stočeno KEG/)).toBeTruthy();
      expect(screen.getAllByText(/dnes 3×30/).length).toBeGreaterThan(0);
    });

    it('vybraný je jiný den: dlaždice i nadpis říkají „st 9. 12.", ne „dnes" a ne 2026-12-09', async () => {
      h.DB.kegging = ULOZENO(MINULA_STREDA);
      render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="zapis" />);
      fireEvent.click((await screen.findAllByRole('button', { name: /Světlý ležák 12°/ }))[0]);
      const panel = await screen.findByRole('dialog');
      fireEvent.click(within(panel).getByTestId('den-jine'));
      fireEvent.change(poleSDatem(panel), { target: { value: MINULA_STREDA } });
      fireEvent.click(within(panel).getByRole('button', { name: /Zavřít a nechat rozepsané/ }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(await screen.findByText(/st 9\. 12\. stočeno KEG/)).toBeTruthy();
      expect(screen.getAllByText(/st 9\. 12\. 3×30/).length).toBeGreaterThan(0);
      expect(screen.queryByText(/dnes 3×30/)).toBeNull();
      expect(screen.queryByText(/2026-12-09 stočeno KEG/)).toBeNull();
    });
  });
  describe('úprava už uloženého záznamu (okno „Upravit záznam")', () => {
    const ZAZNAM = { id: 'k1', entry_date: MINULA_STREDA, created_at: '2026-12-14T08:45:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 3, note: null, cellar_tank_id: null, source_volume_l: null };

    async function otevriUpravu() {
      h.DB.kegging = [{ ...ZAZNAM }];
      render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="prehled" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Podrobnosti: Světlý ležák 12°' }));
      fireEvent.click(within(screen.getByTestId('zaznamy-davky')).getByRole('button', { name: 'Upravit záznam' }));
      return (await screen.findByDisplayValue(MINULA_STREDA)) as HTMLInputElement;
    }
    const upraveneKegging = () => h.upraveno.filter((r) => r.__tabulka === 'kegging');

    it('přesun na středu tohoto týdne se zeptá; „Změnit den" nic nezapíše', async () => {
      h.odpovedNaOtazku = false;
      const datum = await otevriUpravu();
      fireEvent.change(datum, { target: { value: STREDA_TOHOTO_TYDNE } });
      fireEvent.click(screen.getByRole('button', { name: 'Uložit změny' }));
      await waitFor(() => expect(h.otazky).toHaveLength(1));
      expect(h.otazky[0].text).toContain('Den středa 16. 12. (za 2 dny) teprve bude.');
      expect(upraveneKegging()).toEqual([]);
    });

    it('po potvrzení se záznam přesune přesně na vybraný den', async () => {
      h.odpovedNaOtazku = true;
      const datum = await otevriUpravu();
      fireEvent.change(datum, { target: { value: STREDA_TOHOTO_TYDNE } });
      fireEvent.click(screen.getByRole('button', { name: 'Uložit změny' }));
      await waitFor(() => expect(upraveneKegging()).toHaveLength(1));
      expect(upraveneKegging()[0].entry_date).toBe(STREDA_TOHOTO_TYDNE);
    });

    it('úprava na minulý den (jiné číslo, stejný den) se na nic neptá', async () => {
      const datum = await otevriUpravu();
      fireEvent.change(datum, { target: { value: '2026-12-10' } });
      fireEvent.click(screen.getByRole('button', { name: 'Uložit změny' }));
      await waitFor(() => expect(upraveneKegging()).toHaveLength(1));
      expect(upraveneKegging()[0].entry_date).toBe('2026-12-10');
      expect(h.otazky).toEqual([]);
    });
  });
});
