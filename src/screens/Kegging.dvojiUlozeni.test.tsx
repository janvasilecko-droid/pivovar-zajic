// Stáčení KEG: jedno stočení se nesmí uložit dvakrát (nalezeno 15. 12. 2026 čtením databáze).
// 2. 12. 2026 se do `kegging` zapsalo totéž pivo dvakrát za sebou během tří vteřin — podruhé s přidaným
// řádkem jiného piva. Sklad pak ukazoval sudy navíc, z tanku se odečetl objem dvakrát a výstav vyšel vyšší.
//
// Jak se to stalo: „Hotovo — uložit" v okně s kusy volá `add()` mimo tlačítko „Uložit stáčení" (to je při
// ukládání zamčené), takže zámek `saving` nic nehlídal; `add()` ho navíc nastavovala až po dialozích.
// Formulář se vyprázdnil až na úplném konci, po odečtech z tanku — na slabém signálu pár vteřin, ve kterých
// zůstaly uložené řádky ve formuláři vidět. Kdo mezitím dodělal další pivo a dal „Hotovo", uložil
// podruhé i to první.
//
// Tady se server zdržuje schválně (odpověď na zápis a odečet z tanku čeká na povolení) a hlídá se, že
// každý řádek jde do databáze právě jednou, že nic z toho, co člověk mezitím napsal, nezmizí a že
// „Hotovo" za chodu nezůstane nezapsané. Data jsou vymyšlená.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import KeggingScreen from './Kegging';

type Radek = Record<string, unknown>;
type Brana = { cekej: Promise<void>; pust: () => void };
const novaBrana = (): Brana => {
  let pust!: () => void;
  const cekej = new Promise<void>((resolve) => { pust = resolve; });
  return { cekej, pust };
};

const h = vi.hoisted(() => ({
  DB: {
    kegging: [],
    cellar_tanks: [],
    beers: [
      { id: 'beer-sv', name: 'Světlý ležák 12°', is_active: true, sort_order: 1 },
      { id: 'beer-tm', name: 'Tmavý ležák 13°', is_active: true, sort_order: 2 },
    ],
    packages: [
      { id: 'pkg-30', label: 'KEG 30l', kind: 'keg', volume_l: 30, sort_order: 1 },
      { id: 'pkg-20', label: 'KEG 20l', kind: 'keg', volume_l: 20, sort_order: 2 },
    ],
    orders: [], order_items: [], inventory: [], fasovani: [], fasovani_private: [],
    writeoffs: [], keg_prefuk: [], zavoz_deductions: [],
  } as Record<string, Radek[]>,
  /** Co dorazilo na server (řádek tam je, i když odpověď ještě čeká). */
  vlozeno: [] as Radek[],
  /** Kolikrát se appka o zápis stáčení pokusila (i zamítnutým). */
  pokusyInsert: 0,
  rpc: [] as [string, Radek][],
  otazky: [] as string[],
  /** Zdržení odpovědi na zápis stáčení. */
  insertBrana: null as null | { cekej: Promise<void>; pust: () => void },
  /** Zdržení odečtu z tanku (a tím konce celého uložení). */
  rpcBrana: null as null | { cekej: Promise<void>; pust: () => void },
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
    q.update = vi.fn(() => q);
    q.delete = vi.fn(() => q);
    q.insert = vi.fn((payload: Radek | Radek[]) => {
      const radky = Array.isArray(payload) ? payload : [payload];
      const odmitnuto = table === 'kegging' ? h.insertChyba : null;
      if (table === 'kegging') h.pokusyInsert++;
      if (table === 'kegging' && !odmitnuto) h.vlozeno.push(...radky.map((r) => ({ ...r })));
      const vlozene = radky.map((r, i) => ({ id: `novy-${h.vlozeno.length}-${i}`, ...r }));
      const odpoved = async () => {
        if (table === 'kegging' && h.insertBrana) await h.insertBrana.cekej;
        if (odmitnuto) return { data: null, error: { message: odmitnuto } };
        return { data: vlozene, error: null };
      };
      const vysledek: any = odpoved();
      vysledek.select = vi.fn(() => odpoved());
      return vysledek;
    });
    return q;
  }
  return {
    supabase: {
      from: vi.fn((t: string) => makeQuery(t)),
      rpc: vi.fn(async (fn: string, args: Radek) => {
        h.rpc.push([fn, args]);
        // Odpověď ze sítě přijde vždycky až v další úloze (React se mezitím stihne překreslit).
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (h.rpcBrana) await h.rpcBrana.cekej;
        return { data: null, error: null };
      }),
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
  potvrd: vi.fn(async (text: string) => { h.otazky.push(text); return true; }),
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
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<Record<string, unknown>>()),
  businessDateISO: () => '2026-12-14',
}));
vi.mock('../components/WeeklyOrderSummaryCard', () => ({
  isoWeekKey: vi.fn(() => '2026-51'),
  weekRange: vi.fn(() => ({ start: new Date('2026-12-14T00:00:00Z'), end: new Date('2026-12-20T00:00:00Z'), label: '14. 12. – 20. 12.' })),
  shiftWeek: vi.fn((k: string) => k),
}));

const SVETLY = /Světlý ležák 12°/;
const TMAVY = /Tmavý ležák 13°/;
const tank = (id: string, label: string, pivo: string, litry: number) =>
  ({ id, label, current_beer_id: pivo, current_volume_l: litry, kegging_active: true, status: 'active' });

const otevri = () => render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab="zapis" />);
const pole = (panel: HTMLElement) => within(panel).getByRole('textbox') as HTMLInputElement;

/**
 * Klepne na dlaždici piva a napíše počty (nejdřív se vybírá velikost, pak číslo — číslo napsané před výběrem
 * velikosti by se přesunulo na vybranou). `hotovo` = „Hotovo — uložit", jinak se okno jen zavře a rozepsané
 * zůstane v zápisu.
 */
async function zapis(pivo: RegExp, kusy: [obal: string, pocet: string][], hotovo = true) {
  fireEvent.click((await screen.findAllByRole('button', { name: pivo }))[0]);
  const panel = await screen.findByRole('dialog');
  for (const [obal, pocet] of kusy) {
    fireEvent.click(within(panel).getByRole('radio', { name: new RegExp(obal) }));
    fireEvent.change(pole(panel), { target: { value: pocet } });
  }
  fireEvent.click(within(panel).getByRole('button', { name: hotovo ? 'Hotovo — uložit' : /Zavřít a nechat rozepsané/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

/** Součet kusů podle piva a obalu ze všeho, co dorazilo na server. */
function soucty() {
  const out: Record<string, number> = {};
  for (const r of h.vlozeno) {
    const k = `${r.beer_id}|${r.package_id}`;
    out[k] = (out[k] ?? 0) + Number(r.quantity);
  }
  return out;
}
/** Odečty z tanků jako [tank, litry]. */
const odecty = () => h.rpc.filter(([fn]) => fn === 'adjust_tank_volume').map(([, a]) => [a.p_tank_id, a.p_delta_l]);

/** Počká, až doběhne celé uložení a formulář je prázdný. */
const dobehloUlozeni = () => waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
const ulozit = () => fireEvent.click(screen.getByRole('button', { name: 'Uložit stáčení' }));

describe('Stáčení KEG — nic se neuloží dvakrát', () => {
  // jsdom nechává `window.event` nastavené na poslední klepnutí, takže React bere i změny stavu po `await` jako
  // reakci na klepnutí a vykreslí je hned v mikroúloze. V prohlížeči je mimo obsluhu události `undefined` a změna
  // se po odpovědi ze sítě vykreslí až v další úloze — právě v tom okně, kdy odložené „Hotovo" začíná.
  const puvodniUdalost = Object.getOwnPropertyDescriptor(window, 'event');
  beforeAll(() => {
    Object.defineProperty(window, 'event', { configurable: true, get: () => undefined });
  });
  afterAll(() => {
    if (puvodniUdalost) Object.defineProperty(window, 'event', puvodniUdalost);
    else delete (window as { event?: unknown }).event;
  });

  beforeEach(() => {
    localStorage.clear();
    h.vlozeno.length = 0;
    h.pokusyInsert = 0;
    h.rpc.length = 0;
    h.otazky.length = 0;
    h.insertBrana = null;
    h.rpcBrana = null;
    h.insertChyba = null;
    h.DB.cellar_tanks = [tank('t-sv', 'Tank 1', 'beer-sv', 7000), tank('t-tm', 'Tank 2', 'beer-tm', 7000)];
    vi.clearAllMocks();
  });

  // Dva okamžiky, kdy předchozí uložení ještě běží: server ještě neodpověděl na zápis, nebo už odpověděl
  // a čeká se na odečet z tanku. V obou je „Hotovo" u dalšího piva a psaní dalšího řádku běžná věc.
  describe.each([
    ['čeká se na odpověď k zápisu', 'insertBrana'],
    ['čeká se na odečet z tanku', 'rpcBrana'],
  ] as const)('předchozí uložení ještě běží (%s)', (_popis, brana) => {
    it('„Hotovo" u dalšího piva nezapíše to první podruhé; druhé se zapíše, až první doběhne', async () => {
      h[brana] = novaBrana();
      otevri();
      await zapis(SVETLY, [['30 l', '7'], ['20 l', '3']]);
      await waitFor(() => expect(h.vlozeno).toHaveLength(2));
      // Druhé „Hotovo", zatímco první uložení ještě běží.
      await zapis(TMAVY, [['30 l', '4']]);
      h[brana]!.pust();
      await dobehloUlozeni();

      expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7, 'beer-sv|pkg-20': 3, 'beer-tm|pkg-30': 4 });
      expect(h.vlozeno).toHaveLength(3);
      // Z tanku se odečetlo pro každé pivo jednou: 7×30 + 3×20 = 270 l, 4×30 = 120 l.
      expect(odecty()).toEqual([['t-sv', -270], ['t-tm', -120]]);
      expect(h.otazky).toEqual([]);
    });

    it('řádky napsané za chodu uložení (bez „Hotovo") po jeho konci zůstanou v zápisu a uloží se jednou', async () => {
      h[brana] = novaBrana();
      otevri();
      await zapis(SVETLY, [['30 l', '7']]);
      await waitFor(() => expect(h.vlozeno).toHaveLength(1));
      // Člověk dopisuje další pivo a okno jen zavře — rozepsané má zůstat v zápisu.
      await zapis(TMAVY, [['30 l', '4']], false);
      h[brana]!.pust();
      // Po uložení prvního zůstane ve formuláři právě to druhé (a jen ono).
      expect(await screen.findByText(/Zápis stáčení \(4 ks\)/)).toBeTruthy();
      await waitFor(() => expect(h.rpc.length).toBeGreaterThan(0));
      expect(h.vlozeno).toHaveLength(1);
      ulozit();
      await dobehloUlozeni();
      expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7, 'beer-tm|pkg-30': 4 });
      expect(h.vlozeno).toHaveLength(2);
      expect(odecty()).toEqual([['t-sv', -210], ['t-tm', -120]]);
      // Rozepsaný zápis v telefonu zmizel s formulářem.
      expect(localStorage.getItem('rozepsane_staceni_keg')).toBeNull();
    });
  });

  it('uložení bez tanku (po zápisu se na nic nečeká): „Hotovo" za chodu se pustí hned po něm, ale první neuloží podruhé', async () => {
    // Bez tanku nezbývá po zápisu žádný dotaz, takže odložené „Hotovo" začne dřív, než se obrazovka stihne
    // překreslit — dostane ještě starý stav formuláře, ve kterém jsou uložené řádky vidět.
    h.DB.cellar_tanks = [];
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    await zapis(TMAVY, [['30 l', '4']]);
    h.insertBrana.pust();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7, 'beer-tm|pkg-30': 4 });
    expect(h.vlozeno).toHaveLength(2);
    expect(odecty()).toEqual([]);
  });

  it('uložení bez tanku a přepsaný počet: přepsaný řádek se neuloží celý znovu, rozdíl zůstane k uložení', async () => {
    // Bez tanku se odložené „Hotovo" rozběhne dřív, než se obrazovka překreslí (v jeho řádcích je ještě přepsané
    // „9"). Uložené 7 se znovu nesmí uložit; rozdíl 2 se do formuláře dostane až s překreslením, takže ho tohle
    // „Hotovo" nezapíše — zůstane viditelný ve formuláři a člověk ho uloží sám.
    h.DB.cellar_tanks = [];
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    await zapis(SVETLY, [['30 l', '9']]);
    h.insertBrana.pust();
    expect(await screen.findByText(/Zápis stáčení \(2 ks\)/)).toBeTruthy();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7 });
    expect(h.vlozeno).toHaveLength(1);
    h.insertBrana = null;
    ulozit();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 9 });
    expect(h.vlozeno).toHaveLength(2);
  });

  it('obrazovka zavřená za chodu uložení: odložené „Hotovo" se dokončí, první pivo se neuloží podruhé a rozepsaný zápis v telefonu zmizí', async () => {
    h.insertBrana = novaBrana();
    h.DB.cellar_tanks = [];
    const { unmount } = otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    await zapis(TMAVY, [['30 l', '4']]);
    // Zápis má rozepsaný koncept v telefonu; člověk odejde na jinou obrazovku, než server odpoví.
    await waitFor(() => expect(localStorage.getItem('rozepsane_staceni_keg')).not.toBeNull());
    unmount();
    h.insertBrana.pust();
    // Odložené „Hotovo" se dokončí i bez obrazovky (po zavření se už nic nepřekreslí) a první pivo neuloží podruhé.
    await waitFor(() => expect(h.vlozeno).toHaveLength(2));
    await waitFor(() => expect(localStorage.getItem('rozepsane_staceni_keg')).toBeNull());
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7, 'beer-tm|pkg-30': 4 });
  });

  it('uložené řádky jsou z formuláře pryč hned po zápisu, ne až po odečtu z tanku', async () => {
    h.rpcBrana = novaBrana();
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.rpc).toHaveLength(1));   // odečet z tanku už běží (a čeká)
    await dobehloUlozeni();
    // Další „Hotovo" u téhož piva je nový zápis navíc (formulář ukazuje nulu), ne přepsání prvního.
    await zapis(SVETLY, [['30 l', '2']]);
    h.rpcBrana.pust();
    await waitFor(() => expect(h.vlozeno).toHaveLength(2));
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 9 });
    expect(odecty()).toEqual([['t-sv', -210], ['t-sv', -60]]);
  });

  it('počet přepsaný, dokud se čeká na odpověď k zápisu: zapíše se jen rozdíl, ne celé číslo znovu', async () => {
    h.insertBrana = novaBrana();
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.vlozeno).toHaveLength(1));
    // V okně je ještě vidět 7 — člověk to opraví na 9 („Hotovo"): dohromady má být 9, ne 7 + 9.
    await zapis(SVETLY, [['30 l', '9']]);
    h.insertBrana.pust();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 9 });
    expect(odecty()).toEqual([['t-sv', -210], ['t-sv', -60]]);
  });

  it('zápis, který server odmítne: „Hotovo" za chodu se nepustí samo, nic se neztratí a nic se nezdvojí', async () => {
    h.insertBrana = novaBrana();
    h.insertChyba = 'Server zápis odmítl';
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await waitFor(() => expect(h.pokusyInsert).toBe(1));
    await zapis(TMAVY, [['30 l', '4']]);
    h.insertBrana.pust();
    // Chyba se ukáže a oba zápisy zůstanou ve formuláři, ať je člověk uloží znovu.
    expect((await screen.findAllByText(/Server zápis odmítl/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Zápis stáčení \(11 ks\)/)).toBeTruthy();
    expect(h.pokusyInsert).toBe(1);
    expect(h.vlozeno).toEqual([]);
    expect(odecty()).toEqual([]);
    // Po opravě se uloží obojí najednou, jednou.
    h.insertBrana = null;
    h.insertChyba = null;
    ulozit();
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7, 'beer-tm|pkg-30': 4 });
    expect(h.vlozeno).toHaveLength(2);
  });

  it('dvojklik na „Uložit stáčení" uloží jen jednou', async () => {
    otevri();
    await zapis(SVETLY, [['30 l', '7']], false);
    await screen.findByText(/Zápis stáčení \(7 ks\)/);
    // Tlačítko se po prvním klepnutí přepíše na „Ukládám…" a zamkne — druhé klepnutí nesmí nic udělat.
    const tlacitko = screen.getByRole('button', { name: 'Uložit stáčení' });
    fireEvent.click(tlacitko);
    fireEvent.click(tlacitko);
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7 });
    expect(h.vlozeno).toHaveLength(1);
    expect(odecty()).toEqual([['t-sv', -210]]);
  });

  it('běžné uložení bez zdržení zůstává při starém: jedno „Hotovo" = jeden zápis a prázdný formulář', async () => {
    otevri();
    await zapis(SVETLY, [['30 l', '7']]);
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 7 });
    expect(odecty()).toEqual([['t-sv', -210]]);
    // Další „Hotovo" u stejného piva je nový zápis (nic se nepřipočítává ani nemaže).
    await zapis(SVETLY, [['30 l', '2']]);
    await dobehloUlozeni();
    expect(soucty()).toEqual({ 'beer-sv|pkg-30': 9 });
    expect(h.vlozeno).toHaveLength(2);
  });
});
