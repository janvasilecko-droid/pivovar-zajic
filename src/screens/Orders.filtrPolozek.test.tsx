// 🔎 Objednávky: chipy piva a obalu vidět hned, jedno klepnutí = filtr.
// Majitel 8. 12. 2026: „to samý v objednávkách musím filtrovat jednotlivý obaly nebo piva". Chipy v seznamu
// objednávek dřív byly schované za tlačítkem „Filtry" a nabízely vždy všechna piva z katalogu. Teď jsou pod
// hledáním hned vidět a nabízejí jen to, co v právě zobrazených objednávkách je (s počtem kusů).
// Všechna jména a čísla jsou vymyšlená (repozitář je veřejný). Dnes je v testu úterý 8. 12. 2026.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ DB: {} as Record<string, any[]> }));

vi.mock('../lib/supabase', async (puvodni) => {
  const skutecny = await puvodni<typeof import('../lib/supabase')>();
  function dotaz(tabulka: string) {
    const filtry: ((r: any) => boolean)[] = [];
    const vysledek = () => ({ data: (h.DB[tabulka] ?? []).filter((r) => filtry.every((f) => f(r))), error: null });
    const q: any = {
      then: (ok: any, ko: any) => Promise.resolve(vysledek()).then(ok, ko),
      single: () => Promise.resolve({ data: vysledek().data[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: vysledek().data[0] ?? null, error: null }),
      eq: (k: string, v: unknown) => { filtry.push((r) => r[k] === v); return q; },
      in: (k: string, vs: unknown[]) => { filtry.push((r) => vs.includes(r[k])); return q; },
    };
    for (const m of ['select', 'order', 'limit', 'not', 'or', 'neq', 'gte', 'lte', 'gt', 'lt', 'is', 'filter']) q[m] = () => q;
    for (const m of ['insert', 'update', 'delete', 'upsert']) q[m] = () => q;
    return q;
  }
  return {
    ...skutecny,
    supabase: {
      from: vi.fn((t: string) => dotaz(t)),
      rpc: vi.fn(async () => ({ data: null, error: null })),
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) },
    },
    fetchAllRows: vi.fn((t: string) => dotaz(t)),
    useRealtime: vi.fn(),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async (t: string) => ({ data: [...(h.DB[t] ?? [])], error: null })),
}));
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/businessDate')>()),
  businessDateISO: () => '2026-12-08',
}));
vi.mock('../lib/useMaleSudy', () => ({
  useMaleSudy: () => ({ zasoba: {}, zapocitatPlne: new Set<string>(), umiZapocitatPlne: false, nacteno: true, chybiMigrace: false, ulozit: vi.fn(), nastavZapocitatPlne: vi.fn() }),
  useHlidaniMalychSudu: () => ({ souhrn: [], nadPoPolozce: new Map(), poPolozce: new Map(), nacteno: true, jmenaPiv: new Map() }),
}));
vi.mock('../lib/whatsappApi', () => ({
  subscribeToWhatsAppMessages: () => () => {},
  fetchPendingWhatsAppMessages: async () => [],
  fetchWhatsAppMessage: async () => null,
  ignoreWhatsAppMessage: vi.fn(),
  fetchWhatsAppSenders: async () => [],
  isSenderAllowed: () => true,
  triggerAutoParse: async () => {},
}));
vi.mock('../lib/tapReservations', () => ({
  autoReserveTapIfNeeded: vi.fn(async () => {}),
  isTapMentioned: () => false,
  detectTapType: () => null,
  propojRezervaciSObjednavkou: vi.fn(),
}));
vi.mock('../lib/vycepyData', () => ({ smazRezervaci: vi.fn() }));
vi.mock('../lib/reminders', () => ({ createReminder: vi.fn(async () => {}), getLocalReminders: () => [] }));

import Orders from './Orders';

const PIVA = [
  { id: 'b12', name: '12° Světlá', degree: 12, is_active: true, sort_order: 1, beer_color: '#e8b923' },
  { id: 'b11', name: '11° Světlá', degree: 11, is_active: true, sort_order: 2, beer_color: '#f0c850' },
  { id: 'bjan', name: 'Jantar', degree: null, is_active: true, sort_order: 3, beer_color: '#b5651d' },
];
const OBALY = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50, sort_order: 1 },
  { id: 'k30', label: '30l', kind: 'keg', volume_l: 30, sort_order: 2 },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1, sort_order: 3 },
];
const MISTA = [{ id: 'pA', name: 'Hospoda U Zajíce' }, { id: 'pB', name: 'Bistro Chmel' }, { id: 'pC', name: 'Pivnice Sud' }];
const objednavka = (id: string, place_id: string, delivery_date: string, delivery_day: string) => ({
  id, place_id, place_name: MISTA.find((m) => m.id === place_id)!.name, order_date: '2026-12-07', delivery_date, delivery_day,
  source: 'rucne', status: 'nova', note: null, created_at: '2026-12-07T08:00:00Z', is_prepared: false, is_packaged: false,
  is_delivered: false, delivered_at: null, no_delivery: false, zavoz_cislo: 1,
});
const polozka = (id: string, order_id: string, beer: string, obal: string, quantity: number) => ({
  id, order_id, beer_id: beer, beer_name: PIVA.find((p) => p.id === beer)!.name, package_id: obal,
  package_label: OBALY.find((o) => o.id === obal)!.label, quantity, is_prepared: false, is_bottled: false,
});

const karta = (id: string) => document.getElementById(`objednavka-${id}`) as HTMLElement | null;
const idVSeznamu = () => ['o1', 'o2', 'o3'].filter((id) => karta(id));
const chip = (zacatek: string) => screen.getByRole('button', { name: new RegExp(`^${zacatek} \\d`) });
const rada = (popis: string) => within(screen.getByRole('group', { name: popis })).getAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  h.DB = {
    orders: [objednavka('o1', 'pA', '2026-12-10', 'ct'), objednavka('o2', 'pB', '2026-12-10', 'ct'), objednavka('o3', 'pC', '2026-12-09', 'st')],
    order_items: [
      polozka('i1', 'o1', 'b12', 'k30', 4), polozka('i2', 'o1', 'b11', 'k50', 2),
      polozka('i3', 'o2', 'b12', 'k50', 1), polozka('i4', 'o2', 'bjan', 'k30', 3),
      polozka('i5', 'o3', 'b11', 'k30', 5), polozka('i6', 'o3', 'b12', 'l1', 12),
    ],
    places: MISTA.map((m) => ({ ...m })),
    beers: PIVA.map((p) => ({ ...p })),
    packages: OBALY.map((p) => ({ ...p })),
    price_list: [], bottling: [], kegging: [], inventory: [], writeoffs: [], zavoz_deductions: [],
    fasovani: [], fasovani_private: [], akce: [], keg_prefuk: [], inventory_adjustments: [],
  };
});

async function otevriPrehled() {
  render(<Orders initialViewMode="detail" />);
  await screen.findByTestId('objednavky-se-zavozem');
}

describe('Objednávky — chipy piva a obalu jsou vidět hned', () => {
  it('bez klepnutí na „Filtry": řada piv a řada obalů jen s tím, co v týdnu je, s počtem kusů', async () => {
    await otevriPrehled();
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 17 ks', '11° Světlá 7 ks', 'Jantar 3 ks']);
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 3 ks', '30l 12 ks', '1l 12 ks']);
    // Odběratelé se v Objednávkách nenabízejí — na to je hledání a dny.
    expect(screen.queryByRole('group', { name: 'Filtr podle odběratele' })).toBeNull();
    expect(screen.getByRole('button', { name: /Filtry/ }).getAttribute('aria-expanded')).toBe('false');
    // Chipy nejsou ve schovaném panelu (jsdom CSS nepočítá, proto se hlídá třída).
    expect(screen.getByTestId('filtr-polozek').closest('.hidden')).toBeNull();
  });

  it('klepnutí na pivo a obal: jen objednávky s tím pivem v tom obalu na jednom řádku (případ „12sv 30")', async () => {
    await otevriPrehled();
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    fireEvent.click(chip('12° Světlá'));
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    fireEvent.click(chip('30l'));
    expect(idVSeznamu()).toEqual(['o1']);
    expect(screen.getByTestId('filtr-polozek-souhrn').textContent).toBe('12° Světlá · 30lZrušit filtr');
    expect(screen.getByTestId('souhrn-zobrazenych').textContent).toContain('4 ks');
  });

  it('na kartě zůstanou jen vyhovující řádky (odznak „chybí skladem" je o celé objednávce a řádky neovlivňuje)', async () => {
    await otevriPrehled();
    const radky = () => within(karta('o1')!).getByTestId('sloupec-sudy');
    expect(within(radky()).queryAllByText('11° Světlá')).toHaveLength(1);
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    expect(within(radky()).queryAllByText('11° Světlá')).toHaveLength(0);
    expect(within(radky()).queryAllByText('12° Světlá')).toHaveLength(1);
    expect(within(karta('o1')!).getByText('Filtr schoval 1 položku.')).toBeTruthy();
  });

  it('vybrané pivo zúží nabídku obalů; klepnutí na vybraný chip filtr zruší', async () => {
    await otevriPrehled();
    fireEvent.click(chip('Jantar'));
    expect(idVSeznamu()).toEqual(['o2']);
    // Jantar je jen v 30l → v obalech není z čeho vybírat, řada se neukazuje.
    expect(screen.queryByRole('group', { name: 'Filtr podle obalu' })).toBeNull();
    fireEvent.click(chip('Jantar'));
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 3 ks', '30l 12 ks', '1l 12 ks']);
  });

  it('jen obal: objednávky s tím obalem', async () => {
    await otevriPrehled();
    fireEvent.click(chip('1l'));
    expect(idVSeznamu()).toEqual(['o3']);
  });

  it('„Zrušit filtr" u chipů vrátí všechny objednávky', async () => {
    await otevriPrehled();
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    expect(idVSeznamu()).toEqual(['o1']);
    fireEvent.click(within(screen.getByTestId('filtr-polozek-souhrn')).getByRole('button', { name: 'Zrušit filtr' }));
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    expect(screen.queryByTestId('filtr-polozek-souhrn')).toBeNull();
  });

  it('druh obalu v „Filtry" (jen sudy) zúží i nabídku chipů — lahve v ní nejsou', async () => {
    await otevriPrehled();
    fireEvent.click(screen.getByRole('button', { name: /Filtry/ }));
    fireEvent.change(screen.getByDisplayValue('Všechny druhy obalů'), { target: { value: 'keg' } });
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 3 ks', '30l 12 ks']);
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 5 ks', '11° Světlá 7 ks', 'Jantar 3 ks']);
  });

  it('klepnutí na filtr neotevírá ani nezavírá panel „Filtry" a ten už pivo ani obal nepočítá', async () => {
    await otevriPrehled();
    fireEvent.click(chip('Jantar'));
    const tlacitko = screen.getByRole('button', { name: /Filtry/ });
    expect(tlacitko.getAttribute('aria-expanded')).toBe('false');
    expect(tlacitko.textContent).not.toMatch(/\d/);
  });
});

describe('Objednávky — chipy spolu s filtrem druhu obalu', () => {
  it('„Pouze sudy" + pivo: pivo se hledá jen v sudech — objednávka, která má 12° jen v lahvi, nevyhoví', async () => {
    await otevriPrehled();
    fireEvent.click(screen.getByRole('button', { name: /Filtry/ }));
    fireEvent.change(screen.getByDisplayValue('Všechny druhy obalů'), { target: { value: 'keg' } });
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    fireEvent.click(chip('12° Světlá'));
    // o3 má 11° v 30l sudu a 12° jen v lahvi 1 l.
    expect(idVSeznamu()).toEqual(['o1', 'o2']);
  });

  it('„Pouze sudy": objednávka jen s lahvemi ze seznamu zmizí, objednávka se sudem i lahví zůstane s jedním řádkem', async () => {
    h.DB.places = [...h.DB.places, { id: 'pD', name: 'Kavárna Slad' }];
    h.DB.orders = [...h.DB.orders, { ...objednavka('o3', 'pC', '2026-12-10', 'ct'), id: 'o4', place_id: 'pD', place_name: 'Kavárna Slad' }];
    h.DB.order_items = [...h.DB.order_items, polozka('i7', 'o4', 'bjan', 'l1', 6)];
    await otevriPrehled();
    expect(document.getElementById('objednavka-o4')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Filtry/ }));
    fireEvent.change(screen.getByDisplayValue('Všechny druhy obalů'), { target: { value: 'keg' } });
    expect(document.getElementById('objednavka-o4')).toBeNull();
    expect(idVSeznamu()).toEqual(['o1', 'o2', 'o3']);
    expect(within(karta('o3')!).queryAllByText('1 L').length + within(karta('o3')!).queryAllByText(/^1 ?L$/).length).toBe(0);
  });

  it('vybrané pivo se po přepnutí druhu obalu, ve kterém není, drží jako chip s nulou a jde zrušit', async () => {
    await otevriPrehled();
    fireEvent.click(chip('Jantar'));
    expect(idVSeznamu()).toEqual(['o2']);
    fireEvent.click(screen.getByRole('button', { name: /Filtry/ }));
    // Lahev 1 l je petka (lib/druhObalu.ts): ze všech tří objednávek ji má jen o3 a Jantar tam není.
    fireEvent.change(screen.getByDisplayValue('Všechny druhy obalů'), { target: { value: 'pet' } });
    expect(idVSeznamu()).toEqual([]);
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 12 ks', 'Jantar 0 ks']);
    fireEvent.click(chip('Jantar'));
    expect(idVSeznamu()).toEqual(['o3']);
  });
});
