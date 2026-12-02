// Fasování: datum jde změnit rovnou tam, kde se zadává (2. 12. 2026: „Když dávám
// fasování, dej tam možnost rovnou změnit datum, například ať můžu fasování
// napsat zpětně"). Pole s datem je ve formuláři i v okně s kusy a drží stejný
// den; jiný den než dnešek je vidět nahlas a zápis jde opravdu na něj.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import ProdejnaScreen from './ProdejnaScreen';

// Středa 7. 1. 2026.
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<any>()),
  businessDateISO: () => '2026-01-07',
}));

const h = vi.hoisted(() => {
  const zapisy: any[] = [];
  const otazky: { text: string; volby: any }[] = [];
  const hlasky: string[] = [];
  const stav = { odpoved: true };
  const DB: Record<string, any[]> = {
    fasovani_private: [],
    fasovani: [], writeoffs: [],
    beers: [{ id: 'beer-12', name: '12° Světlá', is_active: true, sort_order: 1 }],
    packages: [
      { id: 'pkg-1', label: '1 l', kind: 'bottle', volume_l: 1, sort_order: 1 },
      { id: 'pkg-05', label: '0,5 l', kind: 'bottle', volume_l: 0.5, sort_order: 2 },
      { id: 'pkg-50', label: 'KEG 50l', kind: 'keg', volume_l: 50, sort_order: 3 },
    ],
    inventory: [], parser_aliases: [],
  };
  return { DB, zapisy, otazky, hlasky, stav };
});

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
    beerName: vi.fn((b: any) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/toast', () => ({
  chyba: vi.fn(),
  uspech: vi.fn(),
  oznam: vi.fn(),
  potvrd: vi.fn(async (text: string, volby: any) => { h.otazky.push({ text, volby }); return h.stav.odpoved; }),
  toastZpet: vi.fn((text: string) => { h.hlasky.push(text); }),
}));

const UTERY = '2026-01-06';
const STREDA = '2026-01-07';

const otevri = (table = 'fasovani_private') => render(<ProdejnaScreen table={table} title="Fasování" />);
const datumFormulare = () => document.getElementById('den-zapisu-formular') as HTMLInputElement;
const radekFormulare = () => datumFormulare().closest('[data-testid="den-zapisu"]') as HTMLElement;
const pocet = (panel: HTMLElement) => within(panel).getByRole('textbox', { name: 'Kolik kusů?' }) as HTMLInputElement;
const ulozit = () => fireEvent.click(screen.getByRole('button', { name: 'Uložit fasování' }));

/** Klepne na pivo a vrátí okno s kusy. */
async function otevriOkno() {
  fireEvent.click(await screen.findByRole('button', { name: /^12° Světlá/ }));
  return screen.findByRole('dialog');
}
const datumOkna = (panel: HTMLElement) => within(panel).getByLabelText('Datum') as HTMLInputElement;

describe('Fasování — datum přímo při zadávání', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    h.zapisy.length = 0;
    h.otazky.length = 0;
    h.hlasky.length = 0;
    h.stav.odpoved = true;
    h.DB.inventory = [];
    h.DB.fasovani = [];
    h.DB.fasovani_private = [
      { id: 'f1', entry_date: STREDA, created_at: '2026-01-07T08:05:00Z', beer_id: 'beer-12', package_id: 'pkg-1', quantity: 10, who: 'Pavel' },
      { id: 'f2', entry_date: UTERY, created_at: '2026-01-06T08:05:00Z', beer_id: 'beer-12', package_id: 'pkg-1', quantity: 12, who: 'Pavel' },
    ];
  });

  it('formulář: pole s datem je předvyplněné dneškem a říká, čeho se den týká', async () => {
    otevri();
    await screen.findByRole('button', { name: /^12° Světlá/ });
    expect(datumFormulare().type).toBe('date');
    expect(datumFormulare().value).toBe(STREDA);
    expect(within(radekFormulare()).getByRole('status').textContent)
      .toBe('středa 7. 1. · dnes — platí pro všechny řádky. Už uložený den změníš v Přehledu.');
    expect(within(radekFormulare()).queryByRole('button', { name: 'Dnes' })).toBeNull();
    // Pod formulářem je dnešní zápis, úterní ne.
    expect(screen.getByRole('button', { name: 'Upravit uložené: 12° Světlá · 10× 1 l' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Upravit uložené: 12° Světlá · 12× 1 l' })).toBeNull();
  });

  it('v okně s kusy je pole s datem, předvyplněné dneškem; lišta den neopakuje', async () => {
    otevri();
    const panel = await otevriOkno();
    expect(datumOkna(panel).type).toBe('date');
    expect(datumOkna(panel).value).toBe(STREDA);
    expect(within(panel).getByTestId('den-zapisu').getAttribute('data-vztah')).toBe('dnes');
    // Lišta má jen název (přesná shoda — s dnem by tam stálo „Fasování · středa 7. 1.").
    expect(within(panel).getByText('Fasování')).toBeTruthy();
    expect(within(panel).getByText(/Už uloženo dnes u 12° Světlá/)).toBeTruthy();
  });

  it('zpětně: den změněný v okně platí i ve formuláři, je vidět nahlas a zápis jde na něj', async () => {
    otevri();
    const panel = await otevriOkno();
    fireEvent.change(pocet(panel), { target: { value: '5' } });
    fireEvent.change(datumOkna(panel), { target: { value: UTERY } });

    // Okno: žlutý řádek a pod polem to, co je uložené TEN den (ne dnes).
    expect(within(panel).getByRole('status').textContent).toBe('Zapisuješ zpětně: úterý 6. 1. (včera).');
    expect(within(panel).getByText(/Už uloženo 6\. 1\. u 12° Světlá/)).toBeTruthy();
    expect(within(panel).getByText('12× 1 l')).toBeTruthy();
    expect(within(panel).queryByText('10× 1 l')).toBeNull();
    // Rozepsaný počet změnu dne přežil.
    expect(pocet(panel).value).toBe('5');

    fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Formulář: stejný den, žlutě, a pruh s uložením to připomíná.
    expect(datumFormulare().value).toBe(UTERY);
    expect(radekFormulare().getAttribute('data-vztah')).toBe('zpetne');
    expect(screen.getByText(/Zatím zapsáno 5 ks · 5 L · zpětně: úterý 6\. 1\./)).toBeTruthy();
    expect(screen.getByText('Uloženo: úterý 6. 1. — Fasování')).toBeTruthy();
    // Seznam pod formulářem ukazuje zápisy TOHO dne (úterní 12 ks), ne dnešní (10 ks).
    expect(screen.getByRole('button', { name: 'Upravit uložené: 12° Světlá · 12× 1 l' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Upravit uložené: 12° Světlá · 10× 1 l' })).toBeNull();

    ulozit();
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(h.zapisy[0]).toMatchObject({ __tabulka: 'fasovani_private', entry_date: UTERY, beer_id: 'beer-12', package_id: 'pkg-1', quantity: 5 });
    expect(h.otazky).toEqual([]);
    await waitFor(() => expect(h.hlasky).toEqual(['Uloženo 1 řádek — 5 ks (zpětně: úterý 6. 1.).']));

    // Den po uložení zůstává (další pivo téhož dne) — pořád žlutě a s tlačítkem „Dnes".
    expect(datumFormulare().value).toBe(UTERY);
    expect(radekFormulare().getAttribute('data-vztah')).toBe('zpetne');
    fireEvent.click(within(radekFormulare()).getByRole('button', { name: 'Dnes' }));
    expect(datumFormulare().value).toBe(STREDA);
    expect(radekFormulare().getAttribute('data-vztah')).toBe('dnes');
  });

  it('dnešní zápis se nezměnil: jde na dnešek, hláška je bez dovětku a appka se na nic neptá', async () => {
    otevri();
    const panel = await otevriOkno();
    fireEvent.change(pocet(panel), { target: { value: '5' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Zatím zapsáno 5 ks · 5 L')).toBeTruthy();
    expect(screen.getByText('Dnes uloženo — Fasování')).toBeTruthy();
    ulozit();
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(h.zapisy[0]).toMatchObject({ entry_date: STREDA, quantity: 5 });
    expect(h.otazky).toEqual([]);
    await waitFor(() => expect(h.hlasky).toEqual(['Uloženo 1 řádek — 5 ks.']));
  });

  it('den změněný ve formuláři platí i v okně; „Dnes" v okně vrátí obojí na dnešek', async () => {
    otevri();
    await screen.findByRole('button', { name: /^12° Světlá/ });
    fireEvent.change(datumFormulare(), { target: { value: '2026-01-02' } });
    expect(within(radekFormulare()).getByRole('status').textContent).toBe('Zapisuješ zpětně: pátek 2. 1. (před 5 dny).');

    const panel = await otevriOkno();
    expect(datumOkna(panel).value).toBe('2026-01-02');
    expect(within(panel).getByRole('status').textContent).toBe('Zapisuješ zpětně: pátek 2. 1. (před 5 dny).');
    fireEvent.click(within(panel).getByRole('button', { name: 'Dnes' }));
    expect(datumOkna(panel).value).toBe(STREDA);
    expect(datumFormulare().value).toBe(STREDA);
    expect(within(panel).queryByRole('button', { name: 'Dnes' })).toBeNull();
  });

  it('fasování personálu a odpis mají pole s datem v okně taky (je to jedna obrazovka)', async () => {
    for (const table of ['fasovani', 'writeoffs']) {
      const { unmount } = otevri(table);
      const panel = await otevriOkno();
      fireEvent.change(pocet(panel), { target: { value: '3' } });
      fireEvent.change(datumOkna(panel), { target: { value: UTERY } });
      fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      ulozit();
      await waitFor(() => expect(h.zapisy.filter((z) => z.__tabulka === table)).toHaveLength(1));
      expect(h.zapisy.filter((z) => z.__tabulka === table)[0]).toMatchObject({ entry_date: UTERY, quantity: 3 });
      unmount();
    }
  });

  it('den, který teprve bude: appka se zeptá; po „ne" nic nezapíše, po „ano" zapíše a řekne to v hlášce', async () => {
    otevri();
    const panel = await otevriOkno();
    fireEvent.change(pocet(panel), { target: { value: '4' } });
    fireEvent.change(datumOkna(panel), { target: { value: '2026-01-20' } });
    expect(within(panel).getByRole('status').textContent).toBe('Pozor, tenhle den teprve bude: úterý 20. 1. (za 13 dní).');
    fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    h.stav.odpoved = false;
    ulozit();
    await waitFor(() => expect(h.otazky).toHaveLength(1));
    expect(h.otazky[0].text).toContain('Den úterý 20. 1. (za 13 dní) teprve bude.');
    expect(h.otazky[0].volby).toMatchObject({ titulek: 'Datum je v budoucnu', potvrdit: 'Ano, zapsat dopředu' });
    expect(h.zapisy).toHaveLength(0);
    // Rozepsané po „ne" zůstává — dá se opravit datum a uložit znovu.
    expect(screen.getByText(/Zatím zapsáno 4 ks/)).toBeTruthy();

    h.stav.odpoved = true;
    ulozit();
    await waitFor(() => expect(h.zapisy).toHaveLength(1));
    expect(h.zapisy[0]).toMatchObject({ entry_date: '2026-01-20', quantity: 4 });
    await waitFor(() => expect(h.hlasky).toEqual(['Uloženo 1 řádek — 4 ks (dopředu: úterý 20. 1.).']));
  });

  it('napočítaný měsíc: řádek s datem to řekne předem a před uložením se appka zeptá jako dosud', async () => {
    h.DB.inventory = [{ entry_date: '2025-12-31', note: 'Fyzická inventura' }];
    otevri();
    const panel = await otevriOkno();
    fireEvent.change(pocet(panel), { target: { value: '2' } });
    expect(within(panel).queryByText(/je už napočítaný/)).toBeNull();
    fireEvent.change(datumOkna(panel), { target: { value: '2025-12-30' } });
    expect(within(panel).getByRole('status').textContent).toBe('Zapisuješ zpětně: úterý 30. 12. 2025 (před 8 dny).');
    expect(within(panel).getByText('Měsíc 12/2025 je už napočítaný — před uložením se appka zeptá.')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Hotovo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(radekFormulare()).getByText('Měsíc 12/2025 je už napočítaný — před uložením se appka zeptá.')).toBeTruthy();

    h.stav.odpoved = false;
    ulozit();
    await waitFor(() => expect(h.otazky).toHaveLength(1));
    expect(h.otazky[0].text).toMatch(/^Měsíc 2025-12 už má napočítanou inventuru/);
    expect(h.zapisy).toHaveLength(0);
  });

  it('rozepsaný zápis se vrátí i se zpětným dnem — a ten je hned vidět', async () => {
    localStorage.setItem('rozdelany_vydej_fasovani_private', JSON.stringify({
      entryRows: [{ beerId: 'beer-12', pkgId: 'pkg-05', qty: '6', vycep: false, who: '' }], who: '', note: '', date: '2026-01-05',
    }));
    otevri();
    await screen.findByTestId('rozepsany-zapis-pruh');
    await waitFor(() => expect(datumFormulare().value).toBe('2026-01-05'));
    expect(within(radekFormulare()).getByRole('status').textContent).toBe('Zapisuješ zpětně: pondělí 5. 1. (předevčírem).');
  });
});
