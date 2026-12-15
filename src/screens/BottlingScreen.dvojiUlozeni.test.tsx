// Stáčení lahví: jedno stočení se nesmí uložit dvakrát (stejná příčina jako u KEGů, viz
// Kegging.dvojiUlozeni.test.tsx a lib/ulozeniFormulare.ts).
//
// „Hotovo" v dlaždici piva volá uložení mimo tlačítko „Uložit stáčení lahví" (to je při ukládání zamčené),
// takže zámek `saving` nic nehlídal a formulář se vyprázdnil až po odpovědi databáze. Kdo mezitím dodělal
// další pivo a dal „Hotovo", uložil podruhé i to první.
//
// Tady se odpověď na zápis zdržuje schválně a hlídá se, že každý řádek jde do databáze právě jednou
// a že „Hotovo" za chodu nezůstane nezapsané. Data jsou vymyšlená.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import BottlingScreen from './BottlingScreen';

type Radek = Record<string, any>;
type Brana = { cekej: Promise<void>; pust: () => void };
const novaBrana = (): Brana => {
  let pust!: () => void;
  const cekej = new Promise<void>((resolve) => { pust = resolve; });
  return { cekej, pust };
};

const h = vi.hoisted(() => ({
  DB: {
    bottling: [],
    beers: [
      { id: 'beer-sv', name: 'Světlý ležák 12°', is_active: true, sort_order: 1 },
      { id: 'beer-tm', name: 'Tmavý ležák 13°', is_active: true, sort_order: 2 },
    ],
    packages: [
      { id: 'pkg-15', label: 'PET 1,5 l', kind: 'bottle', volume_l: 1.5, sort_order: 1 },
      { id: 'pkg-05', label: 'PET 0,5 l', kind: 'bottle', volume_l: 0.5, sort_order: 2 },
      { id: 'keg-50', label: 'KEG 50l', kind: 'keg', volume_l: 50, sort_order: 3 },
    ],
    orders: [], order_items: [], inventory: [], fasovani: [], fasovani_private: [],
    writeoffs: [], kegging: [], keg_prefuk: [], zavoz_deductions: [], bottling_plans: [],
  } as Record<string, any[]>,
  /** Co dorazilo na server (řádek tam je, i když odpověď ještě čeká). */
  vlozeno: [] as any[],
  /** Kolikrát se appka o zápis stáčení pokusila (i zamítnutým). */
  pokusyInsert: 0,
  /** Zdržení odpovědi na zápis stáčení. */
  insertBrana: null as null | { cekej: Promise<void>; pust: () => void },
  /** Server zápis odmítne (po odpovědi). */
  insertChyba: null as null | string,
}));

vi.mock('../lib/supabase', () => {
  function makeQuery(table: string) {
    const data = h.DB[table] ?? [];
    const q: any = Promise.resolve({ data, error: null });
    q.select = vi.fn(() => q);
    q.order = vi.fn(() => q);
    q.eq = vi.fn(() => q);
    q.in = vi.fn(() => q);
    q.limit = vi.fn(() => q);
    q.maybeSingle = vi.fn().mockResolvedValue({ data: data[0] ?? null, error: null });
    q.insert = vi.fn((payload: any) => {
      const radky = Array.isArray(payload) ? payload : [payload];
      const odmitnuto = table === 'bottling' ? h.insertChyba : null;
      if (table === 'bottling') h.pokusyInsert++;
      if (!odmitnuto) h.vlozeno.push(...radky.map((r: any) => ({ ...r, __tabulka: table })));
      const odpoved = async () => {
        if (table === 'bottling' && h.insertBrana) await h.insertBrana.cekej;
        return odmitnuto ? { data: null, error: { message: odmitnuto } } : { data: [], error: null };
      };
      const v: any = odpoved();
      v.select = vi.fn(() => odpoved());
      return v;
    });
    q.update = vi.fn(() => q);
    return q;
  }
  return {
    supabase: { from: vi.fn((t: string) => makeQuery(t)) },
    fetchAllRows: vi.fn((t: string) => makeQuery(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerText: vi.fn(() => '#000'),
    beerName: vi.fn((b: any) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async (t: string) => ({ data: h.DB[t] ?? [], error: null })),
}));
vi.mock('../lib/auth', () => ({ useAuth: vi.fn(() => ({ profile: { role: 'admin', display_name: 'Test' } })) }));
vi.mock('../lib/checklistData', () => ({ synchronizuj: vi.fn().mockResolvedValue(undefined), ulozStav: vi.fn() }));
vi.mock('../lib/bottleSanitation', () => ({ autoLogBottleSanitationFromChecklist: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../components/BottlingChecklistModal', () => ({
  BottlingChecklistModal: () => null,
  DEFAULT_ITEMS: [],
  isStartChecklistCompleteForDate: vi.fn(() => true),
  isMonthlyChecklistCompleteForDate: vi.fn(() => true),
  MONTHLY_CATEGORY: '4. Měsíční údržba (1x měsíčně)',
}));
vi.mock('../components/VoiceRecorder', () => ({ VoiceRecorder: () => null }));
vi.mock('../components/ImportBottlingFromImage', () => ({ ImportBottlingFromImage: () => null }));
vi.mock('../components/ImportStaceniLahviExcel', () => ({ default: () => null }));
vi.mock('../lib/orderParser', () => ({
  parseFreeTextEntries: vi.fn(() => []),
  loadAliasMap: vi.fn().mockResolvedValue({}),
  emptyAliasMap: vi.fn(() => ({})),
}));
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<any>()),
  businessDateISO: () => '2026-12-14',
}));
vi.mock('../components/WeeklyOrderSummaryCard', () => ({
  isoWeekKey: vi.fn(() => '2026-51'),
  weekRange: vi.fn(() => ({ start: new Date('2026-12-14T00:00:00Z'), end: new Date('2026-12-20T00:00:00Z'), label: '14. 12. – 20. 12.' })),
  shiftWeek: vi.fn((k: string) => k),
}));

const SVETLY = /Světlý ležák 12°/;
const TMAVY = /Tmavý ležák 13°/;
const KLIC = 'rozepsane_staceni_lahve';
const otevri = () => render(<BottlingScreen setPage={vi.fn()} initialSubTab="zapis" />);

/**
 * Otevře dlaždici piva, přejde na krok „Kolik lahví", vybere obal a napíše počet; „Hotovo — uložit" rovnou
 * zapíše stáčení, jinak se okno jen zavře a rozepsané zůstane v zápisu.
 */
async function zapis(pivo: RegExp, obal: string, pocet: string, hotovo = true) {
  fireEvent.click((await screen.findAllByRole('button', { name: pivo }))[0]);
  const panel = await screen.findByRole('dialog');
  fireEvent.click(within(panel).getByRole('button', { name: /Kolik lahví/ }));
  fireEvent.click(within(panel).getByRole('radio', { name: obal }));
  fireEvent.change(within(panel).getByRole('textbox'), { target: { value: pocet } });
  fireEvent.click(within(panel).getByRole('button', { name: hotovo ? 'Hotovo — uložit' : /Zavřít a nechat rozepsané/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

/** Součet kusů podle piva a obalu ze všeho, co dorazilo na server. */
function soucty() {
  const out: Record<string, number> = {};
  for (const r of h.vlozeno.filter((x) => x.__tabulka === 'bottling')) {
    const k = `${r.beer_id}|${r.package_id}`;
    out[k] = (out[k] ?? 0) + Number(r.quantity);
  }
  return out;
}
const dobehloUlozeni = () => waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());

describe('Stáčení lahví — nic se neuloží dvakrát', { timeout: 15_000 }, () => {
  // jsdom nechává `window.event` nastavené na poslední klepnutí, takže React bere i změny stavu po `await` jako
  // reakci na klepnutí a vykreslí je hned v mikroúloze. V prohlížeči je mimo obsluhu události `undefined`
  // a změna se po odpovědi ze sítě vykreslí až v další úloze — právě v tom okně, kdy odložené „Hotovo" začíná.
  const puvodniUdalost = Object.getOwnPropertyDescriptor(window, 'event');
  beforeAll(() => {
    Object.defineProperty(window, 'event', { configurable: true, get: () => undefined });
  });
  afterAll(() => {
    if (puvodniUdalost) Object.defineProperty(window, 'event', puvodniUdalost);
    else delete (window as { event?: unknown }).event;
  });

  let otazky: string[];
  beforeEach(() => {
    localStorage.clear();
    h.vlozeno.length = 0;
    h.pokusyInsert = 0;
    h.insertBrana = null;
    h.insertChyba = null;
    vi.clearAllMocks();
    otazky = [];
    vi.spyOn(window, 'confirm').mockImplementation((text?: string) => { otazky.push(String(text)); return true; });
  });

  it('„Hotovo" u dalšího piva za chodu uložení nezapíše to první podruhé; druhé se zapíše, až první doběhne', async () => {
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, '1,5 l', '30');
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    // Druhé „Hotovo", zatímco první uložení ještě čeká na odpověď databáze.
    await zapis(TMAVY, '0,5 l', '12');
    expect(h.vlozeno).toHaveLength(1);
    h.insertBrana.pust();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30, 'beer-tm|pkg-05': 12 });
    expect(h.vlozeno).toHaveLength(2);
    expect(localStorage.getItem(KLIC)).toBeNull();
  });

  it('řádek napsaný za chodu uložení (bez „Hotovo") po jeho konci zůstane v zápisu a uloží se jednou', async () => {
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, '1,5 l', '30');
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    await zapis(TMAVY, '0,5 l', '12', false);
    h.insertBrana.pust();
    // Po uložení prvního zůstane ve formuláři právě to druhé (a jen ono).
    expect(await screen.findByText(/Zápis stáčení \(0,5 l: 12\)/)).toBeTruthy();
    expect(h.vlozeno).toHaveLength(1);
    h.insertBrana = null;
    fireEvent.click(screen.getByRole('button', { name: 'Uložit stáčení lahví' }));
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30, 'beer-tm|pkg-05': 12 });
    expect(h.vlozeno).toHaveLength(2);
    expect(localStorage.getItem(KLIC)).toBeNull();
  });

  it('obrazovka zavřená za chodu uložení: odložené „Hotovo" se dokončí a první pivo se neuloží podruhé', async () => {
    h.insertBrana = novaBrana();
    const { unmount } = otevri();
    await zapis(SVETLY, '1,5 l', '30');
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    await zapis(TMAVY, '0,5 l', '12');
    unmount();
    h.insertBrana.pust();
    await waitFor(() => expect(h.vlozeno).toHaveLength(2));
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30, 'beer-tm|pkg-05': 12 });
  });

  it('zápis, který server odmítne: „Hotovo" za chodu se nepustí samo, nic se neztratí a nic se nezdvojí', async () => {
    h.insertBrana = novaBrana();
    h.insertChyba = 'Server zápis odmítl';
    otevri();
    await zapis(SVETLY, '1,5 l', '30');
    await waitFor(() => expect(h.pokusyInsert).toBe(1));
    await zapis(TMAVY, '0,5 l', '12');
    h.insertBrana.pust();
    // Chyba se ukáže a oba zápisy zůstanou ve formuláři, ať je člověk uloží znovu.
    expect((await screen.findAllByText(/Server zápis odmítl/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Zápis stáčení \(1,5 l: 30 · 0,5 l: 12\)/)).toBeTruthy();
    expect(h.pokusyInsert).toBe(1);
    expect(h.vlozeno).toEqual([]);
    // Po opravě se uloží obojí najednou, jednou.
    h.insertBrana = null;
    h.insertChyba = null;
    fireEvent.click(screen.getByRole('button', { name: 'Uložit stáčení lahví' }));
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30, 'beer-tm|pkg-05': 12 });
    expect(h.vlozeno).toHaveLength(2);
  });

  it('dvojklik na „Uložit stáčení lahví" uloží jen jednou', async () => {
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, '1,5 l', '30', false);
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    const tlacitko = screen.getByRole('button', { name: 'Uložit stáčení lahví' });
    fireEvent.click(tlacitko);
    fireEvent.click(tlacitko);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    h.insertBrana.pust();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30 });
    expect(h.vlozeno).toHaveLength(1);
  });

  it('běžné uložení bez zdržení zůstává při starém: jedno „Hotovo" = jeden zápis a prázdný formulář', async () => {
    otevri();
    await zapis(SVETLY, '1,5 l', '30');
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 30 });
    // Další „Hotovo" u stejného piva je nový zápis (nic se nepřipočítává ani nemaže).
    await zapis(SVETLY, '1,5 l', '10');
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-15': 40 });
    expect(h.vlozeno).toHaveLength(2);
  });
});
