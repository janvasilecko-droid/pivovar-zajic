// ↩️ Fasování: vrácení na sklad u každého řádku zvlášť (majitel 7. 12. 2026, „Vrácení u každého řádku").
//
// 4. 12. chtěl v jednom uložení fasovat a jeden řádek (12× 12° Světlá 1 l) vrátit na sklad. Zaškrtávátko
// „Odfasovat" ale platilo pro celé uložení, takže se i ten řádek zapsal jako fasování (+) a sklad se místo
// přičtení odečetl. Teď má každý řádek vlastní přepínač „↩ Vrátit"; zaškrtávátko je zkratka pro všechny.
//
// Hlídá se to jediné, na čem u skladu záleží: ZNAMÉNKO KAŽDÉHO ŘÁDKU zvlášť v tom, co se zapíše do databáze —
// a že se před uložením směsi (fasuje se i vrací) člověk zeptá, s oběma skupinami vypsanými zvlášť.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import ProdejnaScreen from './ProdejnaScreen';

vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<Record<string, unknown>>()),
  businessDateISO: () => '2026-01-07',
}));

type Radek = Record<string, unknown>;
type FotoRadek = { beerId: string; pkgId: string; qty: string; datum?: string | null };

const h = vi.hoisted(() => ({
  zapisy: [] as Record<string, unknown>[],
  potvrd: vi.fn(),
  toastZpet: vi.fn(),
  fotoRadky: [] as { beerId: string; pkgId: string; qty: string; datum?: string | null }[],
  /** Text, který „řekne" nahrazené hlasové okno. */
  hlas: '',
  /** První zápis selže jako u databáze bez sloupce `who` (obrazovka pak zkusí záložní zápis bez něj). */
  selheniWho: false,
  pokusyZapisu: 0,
  DB: {
    fasovani_private: [], fasovani: [], writeoffs: [],
    beers: [
      { id: 'beer-12', name: '12° Světlá', is_active: true, sort_order: 1 },
      { id: 'beer-10', name: '10° Desítka', is_active: true, sort_order: 2 },
    ],
    packages: [
      { id: 'pkg-1', label: '1 l', kind: 'bottle', volume_l: 1, sort_order: 1 },
      { id: 'pkg-05', label: '0,5 l', kind: 'bottle', volume_l: 0.5, sort_order: 2 },
      { id: 'pkg-30', label: '30l', kind: 'keg', volume_l: 30, sort_order: 3 },
    ],
    inventory: [], parser_aliases: [],
  } as Record<string, Record<string, unknown>[]>,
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
    q.insert = vi.fn((payload: Radek | Radek[]) => {
      const radky = Array.isArray(payload) ? payload : [payload];
      h.pokusyZapisu += 1;
      if (h.selheniWho) {
        h.selheniWho = false;
        const selhani: any = Promise.resolve({ data: null, error: { message: "Could not find the 'who' column of 'fasovani_private' in the schema cache" } });
        selhani.select = vi.fn(() => selhani);
        return selhani;
      }
      h.zapisy.push(...radky.map((r) => ({ ...r, __tabulka: table })));
      const vlozeno: any = Promise.resolve({ data: radky.map((_, i) => ({ id: `novy-${i}` })), error: null });
      vlozeno.select = vi.fn(() => vlozeno);
      return vlozeno;
    });
    q.update = vi.fn(() => q);
    q.delete = vi.fn(() => q);
    return q;
  }
  return {
    supabase: { from: vi.fn((t: string) => makeQuery(t)) },
    fetchAllRows: vi.fn((t: string) => makeQuery(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerText: vi.fn(() => '#000'),
    beerInk: vi.fn(() => '#000'),
    beerName: vi.fn((b: { name?: string } | null) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/toast', () => ({
  chyba: vi.fn(),
  uspech: vi.fn(),
  oznam: vi.fn(),
  potvrd: h.potvrd,
  toastZpet: h.toastZpet,
}));
// Okno čtení z fotky se nahrazuje tlačítkem, které „přečtené“ řádky rovnou předá obrazovce.
vi.mock('../components/ProdejnaFromImage', async () => {
  const React = await import('react');
  return {
    ProdejnaFromImage: (props: { onImport: (r: FotoRadek[], d?: string) => void; onClose: () => void }) =>
      React.createElement('button', { type: 'button', onClick: () => { props.onImport(h.fotoRadky, undefined); props.onClose(); } }, 'Vložit z fotky (test)'),
  };
});

// Hlasové okno se nahrazuje tlačítkem, které „řečený" text rovnou předá obrazovce.
vi.mock('../components/VoiceRecorder', async () => {
  const React = await import('react');
  return {
    VoiceRecorder: (props: { onResult: (text: string) => void }) =>
      React.createElement('button', { type: 'button', onClick: () => props.onResult(h.hlas) }, 'Říct (test)'),
  };
});

const KLIC = 'rozdelany_vydej_fasovani_private';
const otevri = (table = 'fasovani_private', title = 'Fasování') => render(<ProdejnaScreen table={table} title={title} />);

/** Zadá řádek tak, jak to dělá člověk: klepne na pivo, vybere obal, napíše počet a dá Hotovo. */
async function zadej(pivo: string, obal: string, kusu: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${pivo}`) }));
  const panel = await screen.findByRole('dialog');
  fireEvent.click(within(panel).getByRole('radio', { name: obal }));
  fireEvent.change(within(panel).getByRole('textbox', { name: 'Kolik kusů?' }), { target: { value: kusu } });
  fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

/** Řádek v seznamu „Zapsáno" (nebo v seznamu z fotky) podle kousku jeho textu. */
const radek = (text: string) => {
  const nalezeny = Array.from(document.querySelectorAll<HTMLElement>('[data-vraceni]')).find((el) => el.textContent?.includes(text));
  if (!nalezeny) throw new Error(`Řádek „${text}" není vidět.`);
  return nalezeny;
};
const prepinac = (text: string) => within(radek(text)).getByRole('button', { name: /↩/ });
const vraci = (text: string) => radek(text).getAttribute('data-vraceni') === 'ano';
const zaskrtavatko = () => screen.getByLabelText(/Odfasovat vše/) as HTMLInputElement;
const ulozit = (jmeno: RegExp) => fireEvent.click(screen.getByRole('button', { name: jmeno }));
const zapsano = () => h.zapisy.map((r) => [r.package_id, r.quantity, r.note ?? null]);

const VZOR = { vycep: false, who: '' };
const koncept = (entryRows: Radek[]) => localStorage.setItem(KLIC, JSON.stringify({ entryRows, who: '', note: '', date: '2026-01-07' }));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  h.zapisy.length = 0;
  h.hlas = '';
  h.selheniWho = false;
  h.pokusyZapisu = 0;
  h.potvrd.mockReset();
  h.potvrd.mockResolvedValue(true);
});

describe('Fasování: v jednom uložení fasovat i vracet (každý řádek zvlášť)', () => {
  it('případ majitele: 20× 0,5 l se fasuje a 12× 1 l se vrací — dva zápisy s opačným znaménkem', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    expect(vraci('0,5 l')).toBe(false);
    expect(vraci('1 l')).toBe(false);

    fireEvent.click(prepinac('1 l'));
    expect(vraci('1 l')).toBe(true);
    expect(vraci('0,5 l')).toBe(false);
    // Vrácený řádek je vidět nahlas: mínus před počtem a „Vrací se" na přepínači.
    expect(radek('1 l').textContent).toContain('−12 ks');
    expect(within(radek('1 l')).getByRole('button', { name: /Vrací se/ }).getAttribute('aria-pressed')).toBe('true');
    expect(radek('0,5 l').textContent).toContain('20 ks');
    expect(radek('0,5 l').textContent).not.toContain('−');
    // Hlavní tlačítko i pruh řeknou, co se uloží.
    expect(screen.getByText('Fasuje se 20 ks (10 L) · vrací se 12 ks (12 L)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Uložit fasování' })).toBeNull();

    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano()).toEqual([
      ['pkg-05', 20, null],
      ['pkg-1', -12, 'Vráceno na sklad'],
    ]);
    // Před uložením se zeptá a obě skupiny vypíše zvlášť.
    expect(h.potvrd).toHaveBeenCalledTimes(1);
    const otazka = h.potvrd.mock.calls[0][0] as string;
    expect(otazka).toContain('FASUJE SE (ze skladu ubude):\n• 12° Světlá · 0,5 l × 20 ks');
    expect(otazka).toContain('VRACÍ SE NA SKLAD (na sklad přibude):\n• 12° Světlá · 1 l × 12 ks');
    expect(h.potvrd.mock.calls[0][1]).toMatchObject({ titulek: 'Fasuje se i vrací', potvrdit: 'Ano, uložit takhle' });
    // Hláška po uložení říká obojí.
    expect(h.toastZpet.mock.calls[0][0]).toBe('Uloženo 2 řádky — fasováno 20 ks, vráceno 12 ks.');
  });

  it('když člověk směs odmítne, nic se nezapíše a řádky zůstanou rozepsané', async () => {
    h.potvrd.mockResolvedValue(false);
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.potvrd).toHaveBeenCalled());
    await new Promise((hotovo) => setTimeout(hotovo, 30));
    expect(h.zapisy).toHaveLength(0);
    expect(vraci('1 l')).toBe(true);
    expect(radek('0,5 l').textContent).toContain('20 ks');
  });

  it('samé fasování se neptá a zapisuje kladně jako dosud', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('10° Desítka', '30 l', '2');
    ulozit(/^Uložit fasování$/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano()).toEqual([['pkg-05', 20, null], ['pkg-30', 2, null]]);
    expect(h.potvrd).not.toHaveBeenCalled();
    expect(h.toastZpet.mock.calls[0][0]).toBe('Uloženo 2 řádky — 22 ks.');
  });

  it('všechny řádky přepnuté na vrácení: tlačítko „↩ Vrátit na sklad", žádná otázka, vše záporně; zaškrtávátko je zaškrtnuté samo', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    expect(zaskrtavatko().checked).toBe(false);
    fireEvent.click(prepinac('0,5 l'));
    expect(zaskrtavatko().checked).toBe(false);
    fireEvent.click(prepinac('1 l'));
    expect(zaskrtavatko().checked).toBe(true);
    expect(screen.getByText('Zapíše se záporný řádek — kusy se vrátí na sklad.')).toBeTruthy();

    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano()).toEqual([['pkg-05', -20, 'Vráceno na sklad'], ['pkg-1', -12, 'Vráceno na sklad']]);
    expect(h.potvrd).not.toHaveBeenCalled();
    // Dosavadní text hlášky u samých vrácení zůstává.
    expect(h.toastZpet.mock.calls[0][0]).toBe('Uloženo 2 řádky — 32 ks.');
  });

  it('poznámka člověka jde za předponu u vráceného řádku; fasovaný nese jen poznámku', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    fireEvent.change(screen.getByPlaceholderText('nepovinná poznámka'), { target: { value: 'z tabulky' } });
    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano()).toEqual([['pkg-05', 20, 'z tabulky'], ['pkg-1', -12, 'Vráceno na sklad — z tabulky']]);
  });

  it('přepínač jde vrátit zpět: řádek se zase fasuje a po jeho vypnutí se na nic neptá', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    fireEvent.click(prepinac('1 l'));
    expect(vraci('1 l')).toBe(false);
    ulozit(/^Uložit fasování$/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano().map((r) => r[1])).toEqual([20, 12]);
    expect(h.potvrd).not.toHaveBeenCalled();
  });

  it('Odpis: vrácený řádek je záporný a tabulka writeoffs nedostane sloupec note', async () => {
    otevri('writeoffs', 'Odpis');
    await zadej('12° Světlá', '0,5 l', '3');
    await zadej('12° Světlá', '1 l', '2');
    fireEvent.click(prepinac('1 l'));
    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(h.zapisy.map((z) => [z.package_id, z.quantity, 'note' in z])).toEqual([['pkg-05', 3, false], ['pkg-1', -2, false]]);
  });

  it('záložní zápis (databáze bez sloupce „who") zachová znaménko i předponu vrácení', async () => {
    h.selheniWho = true;
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    // První pokus selhal, zapsalo až druhé volání — a to bez sloupce `who`.
    expect(h.pokusyZapisu).toBe(2);
    expect(h.zapisy.some((z) => 'who' in z)).toBe(false);
    expect(zapsano()).toEqual([['pkg-05', 20, null], ['pkg-1', -12, 'Vráceno na sklad']]);
  });

  it('pruh u směsi počítá litry podle obalu: 20× 0,5 l se fasuje (10 L), 4× 0,5 l jiného piva se vrací (2 L)', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('10° Desítka', '0,5 l', '4');
    fireEvent.click(prepinac('10° Desítka'));
    expect(screen.getByText('Fasuje se 20 ks (10 L) · vrací se 4 ks (2 L)')).toBeTruthy();
  });
});

describe('Zaškrtávátko „Odfasovat vše" je zkratka pro všechny řádky', () => {
  it('zaškrtnutí převrátí všechny zapsané řádky, odškrtnutí je vrátí; přepínač u řádku pak mění jen ten řádek', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(zaskrtavatko());
    expect(vraci('0,5 l') && vraci('1 l')).toBe(true);
    fireEvent.click(zaskrtavatko());
    expect(vraci('0,5 l') || vraci('1 l')).toBe(false);

    fireEvent.click(zaskrtavatko());
    fireEvent.click(prepinac('0,5 l'));
    expect(vraci('0,5 l')).toBe(false);
    expect(vraci('1 l')).toBe(true);
    expect(zaskrtavatko().checked).toBe(false);
  });

  it('zaškrtnuté napřed: další řádky se pak vracejí (jako dosud)', async () => {
    otevri();
    await screen.findByRole('button', { name: /^12° Světlá/ });
    fireEvent.click(zaskrtavatko());
    await zadej('12° Světlá', '0,5 l', '5');
    expect(vraci('0,5 l')).toBe(true);
    await zadej('10° Desítka', '1 l', '3');
    expect(vraci('10° Desítka')).toBe(true);
    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano().map((r) => r[1])).toEqual([-5, -3]);
  });

  it('když se vrací jen část, další řádek se fasuje (zaškrtávátko je odškrtnuté)', async () => {
    otevri();
    await zadej('12° Světlá', '0,5 l', '20');
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    await zadej('10° Desítka', '30 l', '2');
    expect(vraci('1 l')).toBe(true);
    expect(vraci('30l')).toBe(false);
    expect(zaskrtavatko().checked).toBe(false);
  });

  it('po uložení je vše zase na fasování: další zápis nenápadně nevrací', async () => {
    otevri();
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('Zapsáno')).toBeNull());
    expect(zaskrtavatko().checked).toBe(false);
    await zadej('12° Světlá', '0,5 l', '4');
    expect(vraci('0,5 l')).toBe(false);
    ulozit(/^Uložit fasování$/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(h.zapisy[1].quantity).toBe(4);
  });
});

describe('Zaškrtnuté napřed: řádky přidané hlasem a z fotky se rovnou vracejí', () => {
  it('řádek z hlasu dostane směr zaškrtávátka', async () => {
    h.hlas = '3x 30 desitka';
    otevri();
    fireEvent.click(zaskrtavatko());
    fireEvent.click(await screen.findByRole('button', { name: 'Říct (test)' }));
    await waitFor(() => expect(radek('10° Desítka · 30l').getAttribute('data-vraceni')).toBe('ano'));
    expect(zaskrtavatko().checked).toBe(true);
    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(zapsano()).toEqual([['pkg-30', -3, 'Vráceno na sklad']]);
  });

  it('bez zaškrtnutí se řádek z hlasu fasuje jako dosud', async () => {
    h.hlas = '3x 30 desitka';
    otevri();
    fireEvent.click(await screen.findByRole('button', { name: 'Říct (test)' }));
    await waitFor(() => expect(radek('10° Desítka · 30l').getAttribute('data-vraceni')).toBe('ne'));
    ulozit(/^Uložit fasování$/);
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(zapsano()).toEqual([['pkg-30', 3, null]]);
  });

  it('řádek z fotky jednoho dne (jde do formuláře) dostane směr zaškrtávátka', async () => {
    h.fotoRadky = [{ beerId: 'beer-10', pkgId: 'pkg-05', qty: '6', datum: null }];
    otevri();
    fireEvent.click(zaskrtavatko());
    fireEvent.click(await screen.findByRole('button', { name: /Číst z fotky/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vložit z fotky (test)' }));
    await waitFor(() => expect(radek('10° Desítka · 0,5 l').getAttribute('data-vraceni')).toBe('ano'));
    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(zapsano()).toEqual([['pkg-05', -6, 'Vráceno na sklad']]);
  });
});

describe('Rozepsaný zápis nese směr každého řádku', () => {
  it('koncept s vráceným řádkem se obnoví i se směrem a uloží jako směs', async () => {
    koncept([
      { beerId: 'beer-12', pkgId: 'pkg-05', qty: '20', ...VZOR, vrat: false },
      { beerId: 'beer-12', pkgId: 'pkg-1', qty: '12', ...VZOR, vrat: true },
    ]);
    otevri();
    await screen.findByTestId('rozepsany-zapis-pruh');
    expect(vraci('1 l')).toBe(true);
    expect(vraci('0,5 l')).toBe(false);
    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(2));
    expect(zapsano().map((r) => r[1])).toEqual([20, -12]);
  });

  it('starší koncept bez pole směru se fasuje, jako dřív', async () => {
    koncept([{ beerId: 'beer-12', pkgId: 'pkg-05', qty: '20', ...VZOR }]);
    otevri();
    await screen.findByTestId('rozepsany-zapis-pruh');
    expect(vraci('0,5 l')).toBe(false);
    ulozit(/^Uložit fasování$/);
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(h.zapisy[0].quantity).toBe(20);
  });

  it('přepnutý řádek se ukládá do konceptu (přežije zavření aplikace)', async () => {
    otevri();
    await zadej('12° Světlá', '1 l', '12');
    fireEvent.click(prepinac('1 l'));
    await waitFor(() => {
      const ulozeny = JSON.parse(localStorage.getItem(KLIC) as string);
      expect(ulozeny.entryRows.filter((r: Radek) => Number(r.qty) > 0)).toMatchObject([{ pkgId: 'pkg-1', vrat: true }]);
    });
  });
});

describe('Řádky z fotky po dnech mají přepínač taky', () => {
  const TRI_DNY: FotoRadek[] = [
    { beerId: 'beer-10', pkgId: 'pkg-30', qty: '2', datum: '2026-01-02' },
    { beerId: 'beer-12', pkgId: 'pkg-05', qty: '20', datum: '2026-01-05' },
    { beerId: 'beer-10', pkgId: 'pkg-05', qty: '10', datum: '2026-01-05' },
  ];

  async function vlozZFotky() {
    h.fotoRadky = TRI_DNY;
    otevri();
    fireEvent.click(await screen.findByRole('button', { name: /Číst z fotky/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vložit z fotky (test)' }));
    return screen.findByTestId('radky-z-fotky-po-dnech');
  }

  it('jeden řádek z fotky jde vrátit a ostatní se fasují; otázka vypíše i den řádku', async () => {
    const panel = await vlozZFotky();
    const radekFoto = within(panel).getAllByRole('listitem').find((li) => li.textContent?.includes('12° Světlá · 0,5 l')) as HTMLElement;
    fireEvent.click(within(radekFoto).getByRole('button', { name: /↩ Vrátit/ }));
    expect(radekFoto.getAttribute('data-vraceni')).toBe('ano');
    expect(screen.getByText(/tlačítkem „Uložit fasování i vrácení“/)).toBeTruthy();

    ulozit(/Uložit fasování i vrácení/);
    await waitFor(() => expect(h.zapisy).toHaveLength(3));
    expect(h.zapisy.map((z) => [z.entry_date, z.package_id, z.quantity])).toEqual([
      ['2026-01-02', 'pkg-30', 2],
      ['2026-01-05', 'pkg-05', -20],
      ['2026-01-05', 'pkg-05', 10],
    ]);
    const otazka = h.potvrd.mock.calls[0][0] as string;
    expect(otazka).toMatch(/VRACÍ SE NA SKLAD \(na sklad přibude\):\n• 12° Světlá · 0,5 l × 20 ks — /);
    expect(otazka).toMatch(/FASUJE SE \(ze skladu ubude\):\n• 10° Desítka · 30l × 2 ks — /);
  });

  it('zaškrtnuté napřed: řádky z fotky po dnech se rovnou vracejí', async () => {
    h.fotoRadky = TRI_DNY;
    otevri();
    fireEvent.click(zaskrtavatko());
    fireEvent.click(await screen.findByRole('button', { name: /Číst z fotky/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vložit z fotky (test)' }));
    const panel = await screen.findByTestId('radky-z-fotky-po-dnech');
    expect(within(panel).getAllByRole('listitem').map((li) => li.getAttribute('data-vraceni'))).toEqual(['ano', 'ano', 'ano']);
    ulozit(/↩ Vrátit na sklad/);
    await waitFor(() => expect(h.zapisy).toHaveLength(3));
    expect(h.zapisy.map((z) => z.quantity)).toEqual([-2, -20, -10]);
  });

  it('zaškrtávátko „Odfasovat vše" převrátí i řádky z fotky (jako dosud) a přepínač pak jen jeden', async () => {
    const panel = await vlozZFotky();
    fireEvent.click(zaskrtavatko());
    const radky = within(panel).getAllByRole('listitem');
    expect(radky.every((li) => li.getAttribute('data-vraceni') === 'ano')).toBe(true);
    expect(screen.getByText(/tlačítkem „Vrátit na sklad“/)).toBeTruthy();
    fireEvent.click(within(radky[0]).getByRole('button', { name: /Vrací se/ }));
    expect(radky.map((li) => li.getAttribute('data-vraceni'))).toEqual(['ne', 'ano', 'ano']);
    expect(zaskrtavatko().checked).toBe(false);
  });
});
