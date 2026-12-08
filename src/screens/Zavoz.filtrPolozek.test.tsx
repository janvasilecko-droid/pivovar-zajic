// 🔎 Rozvoz: filtr jedním klepnutím — pivo, obal, odběratel.
// Majitel 8. 12. 2026: „já si musím jednoduše filtrovat jednotlivý pivo, odběratele — kliknu na 12sv 30
// a uvidím všechny objednávky, kde jsou 12sv 30 l". Do té doby šlo jen hledat textem a hledání nehledalo obal.
// Všechna jména a čísla jsou vymyšlená (repozitář je veřejný). Dnes je v testu úterý 8. 12. 2026.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ otevriWa: vi.fn() }));

const PIVA = [
  { id: 'b12', name: '12° Světlá', sort_order: 1, is_active: true, beer_color: '#e8b923' },
  { id: 'b11', name: '11° Světlá', sort_order: 2, is_active: true, beer_color: '#f0c850' },
  { id: 'bjan', name: 'Jantar', sort_order: 3, is_active: true, beer_color: '#b5651d' },
];
const OBALY = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50, sort_order: 1 },
  { id: 'k30', label: '30l', kind: 'keg', volume_l: 30, sort_order: 2 },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1, sort_order: 3 },
];
const MISTA: { id: string; name: string; delivery_group?: string }[] = [
  { id: 'pA', name: 'Hospoda U Zajíce' }, { id: 'pB', name: 'Bistro Chmel' }, { id: 'pC', name: 'Pivnice Sud' },
];
const objednavka = (id: string, place_id: string, delivery_date: string, delivery_day: string) => ({
  id, place_id, place_name: MISTA.find((m) => m.id === place_id)!.name, order_date: '2026-12-07', delivery_date, delivery_day,
  status: 'nova', is_prepared: false, is_packaged: false, is_delivered: false, note: null, source: 'app', delivered_at: null, created_at: '2026-12-07T08:00:00Z',
});
const OBJEDNAVKY = [
  objednavka('o1', 'pA', '2026-12-10', 'ct'),
  objednavka('o2', 'pB', '2026-12-10', 'ct'),
  objednavka('o3', 'pC', '2026-12-09', 'st'),
];
const polozka = (id: string, order_id: string, beer: string, obal: string, quantity: number) => ({
  id, order_id, beer_id: beer, beer_name: PIVA.find((p) => p.id === beer)!.name, package_id: obal,
  package_label: OBALY.find((o) => o.id === obal)!.label, quantity, is_prepared: false, is_bottled: false,
});
const POLOZKY = [
  polozka('i1', 'o1', 'b12', 'k30', 4), polozka('i2', 'o1', 'b11', 'k50', 2),
  polozka('i3', 'o2', 'b12', 'k50', 1), polozka('i4', 'o2', 'bjan', 'k30', 3),
  polozka('i5', 'o3', 'b11', 'k30', 5), polozka('i6', 'o3', 'b12', 'l1', 12),
];

const TABULKY: Record<string, unknown[]> = { orders: OBJEDNAVKY, packages: OBALY, beers: PIVA, places: MISTA };

vi.mock('../lib/businessDate', async (orig) => ({
  ...(await orig<typeof import('../lib/businessDate')>()),
  businessDateISO: () => '2026-12-08',
}));
vi.mock('../lib/supabase', async (puvodni) => {
  const skutecny = await puvodni<typeof import('../lib/supabase')>();
  const dotaz = (tabulka: string) => {
    const q: any = {
      then: (ok: any, ko: any) => Promise.resolve({ data: TABULKY[tabulka] ?? [], error: null }).then(ok, ko),
      single: () => Promise.resolve({ data: null, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
    };
    for (const m of ['select', 'order', 'limit', 'not', 'or', 'neq', 'gte', 'lte', 'gt', 'lt', 'is', 'filter', 'eq', 'in', 'insert', 'update', 'delete', 'upsert', 'range']) q[m] = () => q;
    return q;
  };
  return {
    ...skutecny,
    supabase: {
      from: vi.fn((tabulka: string) => dotaz(tabulka)),
      rpc: vi.fn(async () => ({ data: null, error: null })),
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) },
    },
    fetchAllRows: vi.fn((tabulka: string) => dotaz(tabulka)),
    useRealtime: vi.fn(),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async (tabulka: string) => ({ data: tabulka === 'order_items' ? POLOZKY : [], error: null })),
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'u1', role: 'admin', home_layout: {} }, user: { id: 'u1', email: 'spravce@pivovar.test' }, patchProfile: vi.fn() }),
}));
vi.mock('../lib/navigation', async (orig) => ({ ...(await orig<typeof import('../lib/navigation')>()), openCustomerWhatsApp: h.otevriWa }));

import Zavoz from './Zavoz';

/** Jména odběratelů na kartách objednávek (ne v chipech). */
const karty = () => screen.queryAllByTitle('Zobrazit detail objednávky').map((a) => a.textContent?.trim());
const chip = (zacatek: string) => screen.getByRole('button', { name: new RegExp(`^${zacatek} \\d`) });
const nakladka = () => screen.getByText('Co naložit do auta').closest('div.bg-white')!.parentElement as HTMLElement;
const otevri = async () => {
  render(<Zavoz />);
  await waitFor(() => expect(karty().length).toBe(3));
};

beforeEach(() => {
  localStorage.clear();
  h.otevriWa.mockClear();
  TABULKY.places = MISTA;
});

describe('Rozvoz — chipy piva, obalu a odběratele', () => {
  it('nabídka je to, co v týdnu je, s počtem kusů; seřazená jako katalog (odběratelé podle abecedy)', async () => {
    await otevri();
    const rada = (popis: string) => within(screen.getByRole('group', { name: popis })).getAllByRole('button').map((b) => b.textContent);
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 17 ks', '11° Světlá 7 ks', 'Jantar 3 ks']);
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 3 ks', '30l 12 ks', '1l 12 ks']);
    expect(rada('Filtr podle odběratele')).toEqual(['Všichni odběratelé', 'Bistro Chmel 4 ks', 'Hospoda U Zajíce 6 ks', 'Pivnice Sud 17 ks']);
  });

  it('bez filtru jsou vidět všechny objednávky a žádný souhrn filtru', async () => {
    await otevri();
    expect(karty().sort()).toEqual(['Bistro Chmel', 'Hospoda U Zajíce', 'Pivnice Sud']);
    expect(screen.queryByTestId('filtr-polozek-souhrn')).toBeNull();
  });

  it('klepnutí na pivo a obal: jen objednávky, které mají to pivo v tom obalu na jednom řádku (případ „12sv 30")', async () => {
    await otevri();
    fireEvent.click(chip('12° Světlá'));
    expect(karty().sort()).toEqual(['Bistro Chmel', 'Hospoda U Zajíce', 'Pivnice Sud']);
    // Po výběru piva zbydou v obalech jen ty, ve kterých ho někdo objednal.
    fireEvent.click(chip('30l'));
    expect(karty()).toEqual(['Hospoda U Zajíce']);
    expect(screen.getByTestId('filtr-polozek-souhrn').textContent).toContain('12° Světlá · 30l — 1 objednávka, 4 ks');
  });

  it('po výběru piva i obalu se ostatní řady dál počítají ze všech objednávek — jde přepnout na jiné pivo jedním klepnutím', async () => {
    await otevri();
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    expect(karty()).toEqual(['Hospoda U Zajíce']);
    const rada = (popis: string) => within(screen.getByRole('group', { name: popis })).getAllByRole('button').map((b) => b.textContent);
    // Piva s obalem 30l ze všech objednávek, obaly s pivem 12° ze všech objednávek; odběratel vyhovuje jediný,
    // takže z něj není co vybírat a řada se neukazuje.
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 4 ks', '11° Světlá 5 ks', 'Jantar 3 ks']);
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 1 ks', '30l 4 ks', '1l 12 ks']);
    expect(screen.queryByRole('group', { name: 'Filtr podle odběratele' })).toBeNull();
    fireEvent.click(chip('Jantar'));
    expect(karty()).toEqual(['Bistro Chmel']);
  });

  it('na kartě zůstanou jen vyhovující řádky; ostatní řádky objednávky se neukazují', async () => {
    await otevri();
    expect(screen.getAllByText('11° Světlá').length).toBeGreaterThan(0);
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    // Hospoda U Zajíce má vedle 12° ve 30l ještě 11° v 50l — to se neukazuje.
    const karta = screen.getByTitle('Zobrazit detail objednávky').closest('div.border-2') as HTMLElement;
    expect(within(karta).queryByText('11° Světlá')).toBeNull();
    expect(within(karta).getByText('12° Světlá')).toBeTruthy();
  });

  it('Co naložit ukáže jen vyfiltrované řádky a jejich součet', async () => {
    await otevri();
    expect(within(nakladka()).getByText('50 L 11° Světlá')).toBeTruthy();
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    expect(within(nakladka()).getByText('30 L 12° Světlá')).toBeTruthy();
    expect(within(nakladka()).queryByText('50 L 11° Světlá')).toBeNull();
    expect(within(nakladka()).getByText('4 ks', { selector: 'span.rounded-full' })).toBeTruthy();
  });

  it('jen obal: objednávky s tím obalem a jen jeho řádky', async () => {
    await otevri();
    fireEvent.click(chip('50l'));
    expect(karty().sort()).toEqual(['Bistro Chmel', 'Hospoda U Zajíce']);
    expect(within(nakladka()).queryByText('30 L 12° Světlá')).toBeNull();
  });

  it('klepnutí na odběratele: jen jeho objednávka; piva a obaly se zúží na to, co objednal', async () => {
    await otevri();
    fireEvent.click(chip('Bistro Chmel'));
    expect(karty()).toEqual(['Bistro Chmel']);
    const rada = (popis: string) => within(screen.getByRole('group', { name: popis })).getAllByRole('button').map((b) => b.textContent);
    expect(rada('Filtr podle piva')).toEqual(['Všechna piva', '12° Světlá 1 ks', 'Jantar 3 ks']);
    expect(rada('Filtr podle obalu')).toEqual(['Všechny obaly', '50l 1 ks', '30l 3 ks']);
  });

  it('klepnutí na vybraný chip filtr zruší; „Zrušit filtr" zruší všechno', async () => {
    await otevri();
    fireEvent.click(chip('Jantar'));
    expect(karty()).toEqual(['Bistro Chmel']);
    fireEvent.click(chip('Jantar'));
    expect(karty().length).toBe(3);
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('Hospoda U Zajíce'));
    expect(karty()).toEqual(['Hospoda U Zajíce']);
    fireEvent.click(screen.getByRole('button', { name: 'Zrušit filtr' }));
    expect(karty().length).toBe(3);
    expect(screen.queryByTestId('filtr-polozek-souhrn')).toBeNull();
  });

  it('chip je označený jako vybraný (aria-pressed) a „Všechna piva" je vybraná jen bez výběru', async () => {
    await otevri();
    const vsechna = screen.getByRole('button', { name: 'Všechna piva' });
    expect(vsechna.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip('Jantar'));
    expect(chip('Jantar').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Všechna piva' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Všechna piva' }));
    expect(screen.getByRole('button', { name: 'Všechna piva' }).getAttribute('aria-pressed')).toBe('true');
    expect(karty().length).toBe(3);
  });

  it('filtr se nepamatuje: po znovuotevření Rozvozu je bez filtru', async () => {
    const prvni = render(<Zavoz />);
    await waitFor(() => expect(karty().length).toBe(3));
    fireEvent.click(chip('Jantar'));
    expect(karty().length).toBe(1);
    prvni.unmount();
    await otevri();
    expect(karty().length).toBe(3);
  });

  it('když hledání a filtr nenechají nic, je to řečeno a jde to jedním klepnutím vrátit', async () => {
    await otevri();
    fireEvent.click(chip('Jantar'));
    fireEvent.change(screen.getByPlaceholderText('Hledat hospodu, pivo nebo obal...'), { target: { value: 'pivnice' } });
    expect(karty()).toEqual([]);
    expect(screen.getByText('Žádná objednávka nevyhovuje filtrům.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Zrušit filtry' }));
    expect(karty().length).toBe(3);
    expect((screen.getByPlaceholderText('Hledat hospodu, pivo nebo obal...') as HTMLInputElement).value).toBe('');
  });
});

describe('Rozvoz — hledání textem hledá i obal (jak slibuje pole)', () => {
  const hledej = (text: string) => fireEvent.change(screen.getByPlaceholderText('Hledat hospodu, pivo nebo obal...'), { target: { value: text } });

  it('„50l" najde objednávky s 50l sudem, „1l" tu s lahví', async () => {
    await otevri();
    hledej('50l');
    expect(karty().sort()).toEqual(['Bistro Chmel', 'Hospoda U Zajíce']);
    hledej('1l');
    expect(karty()).toEqual(['Pivnice Sud']);
  });

  it('odběratel a obal dohromady: „chmel 30l"', async () => {
    await otevri();
    hledej('chmel 30l');
    expect(karty()).toEqual(['Bistro Chmel']);
    hledej('zajice 1l');
    expect(karty()).toEqual([]);
  });

  it('obal zapsaný tak, jak se zobrazuje („30 L"), se najde taky', async () => {
    await otevri();
    hledej('jantar 30 l');
    expect(karty()).toEqual(['Bistro Chmel']);
  });
});

describe('Rozvoz — avízo zákazníkovi se vždy píše se všemi položkami', () => {
  it('i když je zapnutý filtr piva a obalu, WhatsApp avízo obsahuje celou objednávku', async () => {
    await otevri();
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    const karta = screen.getByTitle('Zobrazit detail objednávky').closest('div.border-2') as HTMLElement;
    fireEvent.click(within(karta).getByRole('button', { name: /WhatsApp/ }));
    expect(h.otevriWa).toHaveBeenCalledTimes(1);
    const text = String(h.otevriWa.mock.calls[0][1]);
    expect(text).toContain('4x 30l 12° Světlá');
    expect(text).toContain('2x 50l 11° Světlá');
  });
});

describe('Rozvoz — filtr spolu s Váhou, Sudy / Lahve a společným závozem', () => {
  const vaha = () => screen.getByText('Váha:').textContent;
  const druh = (nazev: string) => within(screen.getByRole('group', { name: 'Co chystám' })).getByRole('button', { name: new RegExp(nazev) });

  it('Váha nahoře je váha toho, co je na kartách vidět (pivo + obal → jen 4× 30l sud = 160 kg)', async () => {
    await otevri();
    // Bez filtru: 4×40 + 2×62 + 1×62 + 3×40 + 5×40 + 12×1 = 678 kg (30l sud 40 kg, 50l sud 62 kg, lahev 1 l 1 kg).
    expect(vaha()).toBe('Váha: 678 kg');
    fireEvent.click(chip('12° Světlá'));
    fireEvent.click(chip('30l'));
    expect(vaha()).toBe('Váha: 160 kg');
  });

  it('Lahve + pivo: pivo se hledá jen v zobrazených položkách — lahve s 11° nejsou, tak objednávka zmizí', async () => {
    await otevri();
    fireEvent.click(chip('11° Světlá'));
    expect(karty().sort()).toEqual(['Hospoda U Zajíce', 'Pivnice Sud']);
    // Pivnice Sud má 11° jen v 30l sudu a v lahvi má 12° — v režimu Lahve nevyhoví.
    fireEvent.click(druh('Lahve'));
    expect(karty()).toEqual([]);
    expect(screen.getByText('Žádná objednávka nevyhovuje filtrům.')).toBeTruthy();
    fireEvent.click(druh('Vše'));
    expect(karty().sort()).toEqual(['Hospoda U Zajíce', 'Pivnice Sud']);
  });

  it('Lahve: nabídka chipů je jen z lahví (jedno pivo, jeden obal, jeden odběratel → žádná řada)', async () => {
    await otevri();
    fireEvent.click(druh('Lahve'));
    expect(karty()).toEqual(['Pivnice Sud']);
    expect(screen.queryByTestId('filtr-polozek')).toBeNull();
  });

  it('společný závoz: součet v hlavičce je z vyfiltrovaných řádků (jen 12° → 4 + 1 ks, ne všech 10)', async () => {
    TABULKY.places = MISTA.map((m) => (m.id === 'pC' ? m : { ...m, delivery_group: 'Trasa Sever' }));
    render(<Zavoz />);
    await screen.findByText('SPOLEČNÝ ZÁVOZ:');
    const hlavicka = () => screen.getByText('SPOLEČNÝ ZÁVOZ:').closest('div.border-2') as HTMLElement;
    expect(within(hlavicka()).getByText('Celkem: 10 ks')).toBeTruthy();
    fireEvent.click(chip('12° Světlá'));
    expect(within(hlavicka()).getByText('Celkem: 5 ks')).toBeTruthy();
  });
});
