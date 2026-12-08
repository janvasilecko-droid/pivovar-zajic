// Stáčení KEG: sudy odběratele (Duck and Dog…) — majitel 27. a 29. 11. 2026: „DaD nepočítat … ani do počtu
// stočených sudů, myšleno jako počet obalů, jen se počítá objem“ a že to chce i v Přehledu stočení
// (při stáčení se to označí). Od 8. 12. 2026 je DaD jako každý odběratel s vlastními sudy („jde vždy do vlastních
// sudů, nepočítej ho do skladových zásob“): při zápisu se appka zeptá, řádek se připojí k jeho položce objednávky
// (plán ho nepočítá ostatním) a dostane značku — přehledy pak jeho kusy nepočítají mezi sudy pivovaru, litry ano.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import KeggingScreen from './Kegging';

const DAD = 'do sudů odběratele (Duck and Dog)';

const h = vi.hoisted(() => ({
  DB: {} as Record<string, any[]>,
  vlozeno: [] as any[],
  upraveno: [] as any[],
  volba: vi.fn(),
  potvrd: vi.fn(),
}));

const VYCHOZI = () => ({
  kegging: [
    { id: 'k1', entry_date: '2026-01-06', created_at: '2026-01-06T07:15:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-50', package_label: 'KEG 50l', quantity: 12, note: null },
  ],
  cellar_tanks: [],
  beers: [{ id: 'beer-12', name: 'Světlý ležák 12°', is_active: true, sort_order: 1 }],
  packages: [
    { id: 'pkg-50', label: 'KEG 50l', kind: 'keg', volume_l: 50, sort_order: 1 },
    { id: 'pkg-30', label: 'KEG 30l', kind: 'keg', volume_l: 30, sort_order: 2 },
  ],
  orders: [
    { id: 'o-dad', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '2026-01-05', delivery_date: '2026-01-08', note: null },
    { id: 'o-jiny', place_name: 'Restaurace U Zajíce', status: 'nova', is_delivered: false, order_date: '2026-01-05', delivery_date: '2026-01-08', note: null },
  ],
  order_items: [
    { id: 'i-30', order_id: 'o-dad', beer_id: 'beer-12', package_id: 'pkg-30', quantity: 13 },
    { id: 'i-50', order_id: 'o-dad', beer_id: 'beer-12', package_id: 'pkg-50', quantity: 3 },
    { id: 'i-x', order_id: 'o-jiny', beer_id: 'beer-12', package_id: 'pkg-30', quantity: 20 },
  ],
  inventory: [], fasovani: [], fasovani_private: [], writeoffs: [], keg_prefuk: [], zavoz_deductions: [],
});

vi.mock('../lib/supabase', () => {
  function makeQuery(table: string) {
    const data = h.DB[table] ?? [];
    const q: any = Promise.resolve({ data, error: null });
    q.select = vi.fn(() => q);
    q.order = vi.fn(() => q);
    q.eq = vi.fn(() => q);
    q.in = vi.fn(() => q);
    q.ilike = vi.fn(() => q);
    q.gte = vi.fn(() => q);
    q.lte = vi.fn(() => q);
    q.delete = vi.fn(() => q);
    q.limit = vi.fn(() => q);
    q.maybeSingle = vi.fn().mockResolvedValue({ data: data[0] ?? null, error: null });
    q.insert = vi.fn((payload: any) => {
      h.vlozeno.push(...(Array.isArray(payload) ? payload : [payload]).map((r: any) => ({ ...r, __tabulka: table })));
      const v: any = Promise.resolve({ data: [], error: null });
      v.select = vi.fn(() => v);
      return v;
    });
    q.update = vi.fn((patch: any) => { h.upraveno.push({ ...patch, __tabulka: table }); return q; });
    return q;
  }
  return {
    supabase: { from: vi.fn((t: string) => makeQuery(t)), rpc: vi.fn().mockResolvedValue({ data: null, error: null }) },
    fetchAllRows: vi.fn((t: string) => makeQuery(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerBorder: vi.fn(() => '#d97706'),
    beerText: vi.fn(() => '#000'),
    beerName: vi.fn((b: any) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/toast', async (puvodni) => ({ ...(await puvodni<any>()), volba: h.volba, potvrd: h.potvrd }));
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
  ...(await puvodni<any>()),
  businessDateISO: () => '2026-01-07',
}));
vi.mock('../components/WeeklyOrderSummaryCard', () => ({
  isoWeekKey: vi.fn(() => '2026-02'),
  weekRange: vi.fn(() => ({ start: new Date('2026-01-05T00:00:00Z'), end: new Date('2026-01-11T00:00:00Z'), label: '5. 1. – 11. 1.' })),
  shiftWeek: vi.fn((k: string) => k),
}));

const otevri = (zalozka: 'zapis' | 'prehled' = 'zapis') => render(<KeggingScreen mode="all" setPage={vi.fn()} initialSubTab={zalozka} />);
const pole = (panel: HTMLElement) => within(panel).getByRole('textbox') as HTMLInputElement;
const vlozeneStaceni = () => h.vlozeno.filter((r) => r.__tabulka === 'kegging');

/** Zapíše „počet × 30 l“ krokovým zadáváním a uloží. */
async function zapisTricitky(pocet: string) {
  fireEvent.click((await screen.findAllByRole('button', { name: /Světlý ležák 12°/ }))[0]);
  const panel = await screen.findByRole('dialog');
  fireEvent.click(within(panel).getByRole('radio', { name: /30 l/ }));
  fireEvent.change(pole(panel), { target: { value: pocet } });
  fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo — uložit' }));
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  h.DB = VYCHOZI();
  h.vlozeno.length = 0;
  h.upraveno.length = 0;
  h.potvrd.mockResolvedValue(true);
});

describe('Stáčení KEG — zápis do sudů odběratele (Duck and Dog)', () => {
  it('pivo a sud sedí na otevřenou objednávku DaD: appka se zeptá a „Do jejich sudů“ řádek rozdělí, připojí k položce a označí', async () => {
    h.volba.mockResolvedValue('jejich');
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(2));

    expect(h.volba).toHaveBeenCalledTimes(1);
    const [text, moznosti, opts] = h.volba.mock.calls[0];
    expect(text).toContain('Stáčelo se tohle do sudů odběratele?');
    // Jen 13 kusů objednaných DaD — ne všech 16, a ne objednávka běžné restaurace.
    expect(text).toContain('• Duck and Dog: 13× KEG 30l Světlý ležák 12°');
    expect(text).not.toContain('Restaurace U Zajíce');
    expect(text).toContain('v přehledu stočení jen litry');
    // DaD je odběratel s vlastními sudy: jeho naplněné sudy ostatní objednávky nepokryjí.
    expect(text).toContain('Na ostatní objednávky se nepoužijí a plán stáčení je vede zvlášť.');
    expect(moznosti.map((m: any) => m.label)).toEqual(['Do jejich sudů', 'Do našich sudů']);
    expect(opts).toEqual({ titulek: 'Sudy odběratele' });

    expect(vlozeneStaceni().map((r) => [r.package_id, r.quantity, r.note, r.order_item_id ?? null])).toEqual([
      ['pkg-30', 13, DAD, 'i-30'],
      ['pkg-30', 3, null, null],
    ]);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('„Do našich sudů“ uloží řádek celý a bez značky', async () => {
    h.volba.mockResolvedValue('nase');
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(1));
    expect(vlozeneStaceni().map((r) => [r.package_id, r.quantity, r.note])).toEqual([['pkg-30', 16, null]]);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('zavřené okno bez odpovědi nic neuloží', async () => {
    h.volba.mockResolvedValue(null);
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(h.volba).toHaveBeenCalledTimes(1));
    // Chvíli počkat, jestli se přece jen něco nezapíše.
    await new Promise((r) => setTimeout(r, 50));
    expect(vlozeneStaceni()).toHaveLength(0);
  });

  it('položka DaD, která už má připojený řádek stáčení, se nenabízí znovu (jeden řádek na položku)', async () => {
    h.DB.kegging.push({ id: 'k2', entry_date: '2026-01-06', created_at: '2026-01-06T09:00:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 13, note: DAD, order_item_id: 'i-30' });
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(1));
    expect(h.volba).not.toHaveBeenCalled();
    expect(vlozeneStaceni().map((r) => [r.package_id, r.quantity, r.note])).toEqual([['pkg-30', 16, null]]);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('dřívější zápis jen se značkou (bez vazby) appka nepovažuje za připojený: nabídne ho k připojení', async () => {
    h.DB.kegging.push({ id: 'k9', entry_date: '2026-01-06', created_at: '2026-01-06T10:00:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 13, note: 'ranní várka' });
    otevri();
    fireEvent.click(await screen.findByRole('button', { name: 'Přiřadit do jejich sudů' }));
    await waitFor(() => expect(h.upraveno.filter((r) => r.__tabulka === 'kegging')).toHaveLength(1));
    expect(h.potvrd.mock.calls[0][0]).toContain('• Duck and Dog: 13× KEG 30l Světlý ležák 12°');
    expect(h.upraveno[0]).toMatchObject({ order_item_id: 'i-30', note: `ranní várka; ${DAD}` });
  });

  it('objednávka zadaná týdny dopředu: appka se neptá, dokud nepřijde týden závozu', async () => {
    // Dnes je st 7. 1.; objednáno 5. 1. na út 20. 1. (15 dní předem, závoz až za dva týdny).
    h.DB.orders[0].delivery_date = '2026-01-20';
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(1));
    expect(h.volba).not.toHaveBeenCalled();
    expect(vlozeneStaceni().map((r) => [r.quantity, r.note])).toEqual([[16, null]]);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('objednávka zadaná týdny dopředu: ani tlačítko „Přiřadit do jejich sudů“ k ní nevisí, dokud nepřijde její týden', async () => {
    h.DB.orders[0].delivery_date = '2026-01-20';
    h.DB.kegging.push({ id: 'k9', entry_date: '2026-01-06', created_at: '2026-01-06T10:00:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 13, note: 'ranní várka' });
    otevri();
    await screen.findAllByRole('button', { name: /Světlý ležák 12°/ });
    expect(screen.queryByRole('button', { name: 'Přiřadit do jejich sudů' })).toBeNull();
  });

  it('zadaná týden dopředu, ale vozí se tento týden: ptá se normálně', async () => {
    // Objednáno 29. 12. na čt 8. 1. (10 dní předem) — týden závozu je ten dnešní.
    h.DB.orders[0].order_date = '2025-12-29';
    h.volba.mockResolvedValue('nase');
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(1));
    expect(h.volba).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('zavezená objednávka DaD se už nenabízí', async () => {
    h.DB.orders[0].is_delivered = true;
    otevri();
    await zapisTricitky('16');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(1));
    expect(h.volba).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });
});

describe('Stáčení KEG — dva odběratelé s vlastními sudy v jednom zápisu', () => {
  const FOJTOVICE = () => {
    // Jede o den dřív než DaD (čt 8. 1.) — nabízí se podle dne závozu, ne podle jména.
    h.DB.orders.push({ id: 'o-f', place_name: 'Michal Fojtovice', status: 'nova', is_delivered: false, order_date: '2026-01-05', delivery_date: '2026-01-07', note: null });
    h.DB.order_items.push({ id: 'i-f', order_id: 'o-f', beer_id: 'beer-12', package_id: 'pkg-30', quantity: 2 });
  };

  it('jeden zápis, dva odběratelé: 2 kusy a 13 kusů s vazbou a značkou, zbytek do sudů pivovaru', async () => {
    FOJTOVICE();
    h.volba.mockResolvedValue('jejich');
    otevri();
    await zapisTricitky('20');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(3));
    const text = h.volba.mock.calls[0][0];
    expect(text).toContain('• Michal Fojtovice: 2× KEG 30l Světlý ležák 12°');
    expect(text).toContain('• Duck and Dog: 13× KEG 30l Světlý ležák 12°');
    expect(text).toContain('Na ostatní objednávky se nepoužijí a plán stáčení je vede zvlášť.');
    expect(vlozeneStaceni().map((r) => [r.quantity, r.note, r.order_item_id ?? null])).toEqual([
      [2, 'do sudů odběratele (Michal Fojtovice)', 'i-f'],
      [13, DAD, 'i-30'],
      [5, null, null],
    ]);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('kusů je míň, než chtějí oba: dřívější závoz napřed, DaD dostane zbytek a součet sedí', async () => {
    FOJTOVICE();
    h.volba.mockResolvedValue('jejich');
    otevri();
    await zapisTricitky('14');
    await waitFor(() => expect(vlozeneStaceni()).toHaveLength(2));
    expect(h.volba.mock.calls[0][0]).toContain('• Duck and Dog: 12× KEG 30l Světlý ležák 12°');
    expect(vlozeneStaceni().map((r) => [r.quantity, r.note, r.order_item_id ?? null])).toEqual([
      [2, 'do sudů odběratele (Michal Fojtovice)', 'i-f'],
      [12, DAD, 'i-30'],
    ]);
    expect(vlozeneStaceni().reduce((s, r) => s + r.quantity, 0)).toBe(14);
    await waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());
  });

  it('dodatečné „Přiřadit do jejich sudů“ připíše k vazbě i značku a původní poznámku nechá', async () => {
    FOJTOVICE();
    h.DB.kegging.push({ id: 'k9', entry_date: '2026-01-06', created_at: '2026-01-06T10:00:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 2, note: 'ranní várka' });
    otevri();
    fireEvent.click(await screen.findByRole('button', { name: 'Přiřadit do jejich sudů' }));
    await waitFor(() => expect(h.upraveno.filter((r) => r.__tabulka === 'kegging')).toHaveLength(1));
    expect(h.potvrd.mock.calls[0][0]).toContain('v přehledu stočení jen litry');
    expect(h.upraveno[0]).toMatchObject({ order_item_id: 'i-f', note: 'ranní várka; do sudů odběratele (Michal Fojtovice)' });
  });
});

describe('Stáčení KEG — sudy odběratele v součtech', () => {
  const OZNACENE = () => [
    { id: 'k2', entry_date: '2026-01-06', created_at: '2026-01-06T09:00:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 13, note: DAD },
    { id: 'k3', entry_date: '2026-01-06', created_at: '2026-01-06T09:05:00Z', beer_id: 'beer-12', beer_name: 'Světlý ležák 12°', package_id: 'pkg-30', package_label: 'KEG 30l', quantity: 16, note: null },
  ];

  it('týdenní seznam pod zápisem: do kusů jen sudy pivovaru, sudy odběratele vedle a u řádku napsané', async () => {
    h.DB.kegging.push(...OZNACENE());
    otevri();
    // 12 + 16 našich, 13 odběratelových.
    await waitFor(() => expect(screen.getByTestId('tyden-celkem-ks').textContent).toBe('28 ks +13 odb.'));
    expect(screen.getByTestId('tyden-den-ks').textContent).toBe('28 ks +13 odb.');
    // Řádek v seznamu na telefonu: čas zápisu a za ním, čí sudy to byly.
    expect(screen.getByText(/^\d{1,2}:\d{2} · sudy odběratele \(Duck and Dog\)$/)).toBeTruthy();
  });

  it('Přehled: štítek nahoře i Celkem dole počítají jen sudy pivovaru; litry jsou celé', async () => {
    h.DB.kegging.push(...OZNACENE());
    otevri('prehled');
    await waitFor(() => expect(screen.getByTestId('kusy-obdobi-keg').textContent).toBe('28 ks +13 odb.'));
    expect(screen.getByTestId('celkem-ks-keg').textContent).toBe('28 ks');
    expect(screen.getByTestId('celkem-odberatele-keg').textContent).toBe('V sudech odběratele (do kusů se nepočítají)+13 ks');
    // 12×50 + 29×30 = 1 470 l — i s pivem v sudech odběratele.
    expect(screen.getByTestId('celkem-litry-keg').textContent).toBe('1\u00a0470 L');
    expect(screen.getByTestId('soucet-dne-keg').textContent).toBe('28 ks +13 odb. · 1\u00a0470 L');
  });

  it('bez označených řádků se v součtech nic nemění', async () => {
    otevri('prehled');
    await waitFor(() => expect(screen.getByTestId('kusy-obdobi-keg').textContent).toBe('12 ks'));
    expect(screen.getByTestId('celkem-ks-keg').textContent).toBe('12 ks');
    expect(screen.queryByTestId('celkem-odberatele-keg')).toBeNull();
  });
});

describe('Stáčení KEG — ruční označení v úpravě záznamu', () => {
  it('zaškrtnutí „Stočeno do sudů odběratele“ připíše značku do poznámky a uloží ji', async () => {
    otevri('prehled');
    fireEvent.click(await screen.findByRole('button', { name: 'Podrobnosti: Světlý ležák 12°' }));
    fireEvent.click(within(screen.getByTestId('zaznamy-davky')).getByRole('button', { name: 'Upravit záznam' }));
    const zaskrtavatko = await screen.findByRole('checkbox', { name: /Stočeno do sudů odběratele/ }) as HTMLInputElement;
    expect(zaskrtavatko.checked).toBe(false);
    fireEvent.click(zaskrtavatko);
    expect(zaskrtavatko.checked).toBe(true);
    expect(screen.getByDisplayValue('do sudů odběratele')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Uložit změny' }));
    await waitFor(() => expect(h.upraveno.filter((r) => r.__tabulka === 'kegging')).toHaveLength(1));
    expect(h.upraveno[0].note).toBe('do sudů odběratele');
    expect(h.upraveno[0].quantity).toBe(12);
  });

  it('odškrtnutí značku z poznámky odebere a zbytek poznámky nechá', async () => {
    h.DB.kegging[0].note = `ranní várka; ${DAD}`;
    otevri('prehled');
    fireEvent.click(await screen.findByRole('button', { name: 'Podrobnosti: Světlý ležák 12°' }));
    fireEvent.click(within(screen.getByTestId('zaznamy-davky')).getByRole('button', { name: 'Upravit záznam' }));
    const zaskrtavatko = await screen.findByRole('checkbox', { name: /Stočeno do sudů odběratele/ }) as HTMLInputElement;
    expect(zaskrtavatko.checked).toBe(true);
    fireEvent.click(zaskrtavatko);
    expect(zaskrtavatko.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Uložit změny' }));
    await waitFor(() => expect(h.upraveno.filter((r) => r.__tabulka === 'kegging')).toHaveLength(1));
    expect(h.upraveno[0].note).toBe('ranní várka');
  });
});
