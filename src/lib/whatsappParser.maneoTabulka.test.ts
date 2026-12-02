// Z provozu 1. 12. 2026, majitel: „To Maneo to najednou čte úplně divně."
//
// Fotku objednávky Manea (tabulka: název zboží | poznámka | množství) četlo
// ten den záložní čtení — přepis z něj přišel PO SLOUPCÍCH: napřed 13 názvů
// („ajíc 12 světlý ležák 20L keg"), pak zvlášť sloupec množství. AI si je
// spárovala správně (2, 2, 3, 3, 3, 3, 12, 3, 2, 12, 3, 2, 12).
//
// Po „Přečíst znovu" ale v okně přibylo 11 řádků navíc: záchranná síť
// (lokální parser nad přepisem) vzala z řádku bez množství první číslo —
// STUPEŇ piva — jako počet kusů. Vzniklo „12× 12° Světlá 20l", „10× 10°
// Desítka 30l", „11× 11° Světlá 1l" … a protože se množství lišilo od toho,
// co přečetla AI, řádky se přidaly jako chybějící.
//
// Přepis níž je ten skutečný, jen bez hlavičky odběratele (repo je veřejné).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./supabase', () => {
  const b: any = {
    select: vi.fn(() => b), eq: vi.fn(() => b), lt: vi.fn(() => b), gte: vi.fn(() => b), order: vi.fn(() => b),
    limit: vi.fn(() => Promise.resolve({ data: [], error: null })),
    maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
    single: vi.fn(() => Promise.resolve({ data: null, error: null })),
  };
  return { supabase: { from: vi.fn(() => b), auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 't' } }, error: null }) } } };
});

const hlaseni = vi.hoisted(() => ({ nahlasChybu: vi.fn() }));
vi.mock('./chybyHlaseni', async (puvodni) => ({
  ...(await puvodni<typeof import('./chybyHlaseni')>()),
  nahlasChybu: hlaseni.nahlasChybu,
}));

import { parseWhatsAppOrderMessageWithAI } from './whatsappParser';
import { parseOrderText } from './orderParser';

// Katalog jako v provozu (názvy, stupně a popisky obalů včetně mezer).
const BEERS = [
  { id: 'b12', name: '12° Světlá', degree: '12°', color: 'světlé' },
  { id: 'b11', name: '11° Světlá', degree: '11°', color: 'světlé' },
  { id: 'b10', name: '10° Desítka', degree: '10°', color: 'světlé' },
  { id: 'b12t', name: '12° Tmavá', degree: '12°', color: 'tmavé' },
  { id: 'bj', name: 'Jantar', degree: null, color: 'jantarové' },
  { id: 'bw', name: 'winter', degree: '12', color: 'nefiltrované' },
  { id: 'b8', name: 'Osma', degree: '8', color: null },
] as any[];
const PACKAGES = [
  { id: 'k50', label: ' 50l', volume_l: 50, kind: 'keg' },
  { id: 'k30', label: '30l', volume_l: 30, kind: 'keg' },
  { id: 'k20', label: '20l', volume_l: 20, kind: 'keg' },
  { id: 'k15', label: ' 15l', volume_l: 15, kind: 'keg' },
  { id: 'k10', label: ' 10l', volume_l: 10, kind: 'keg' },
  { id: 'l05', label: '0.5l', volume_l: 0.5, kind: 'bottle' },
  { id: 'p1', label: '1l', volume_l: 1, kind: 'bottle' },
  { id: 'p15', label: '1.5l', volume_l: 1.5, kind: 'bottle' },
] as any[];
const PLACES = [{ id: 'p-maneo', name: 'Maneo' }] as any[];

/** Řádky tabulky tak, jak je přepsalo záložní čtení: název bez množství. */
const NAZVY = [
  'ajíc 12 světlý ležák 20L keg',
  'ajic 12 světlý ležák 30L keg',
  'ajic 10 světlé výčepni 15L keg',
  'ajíc 11 světlý ležák 15L keg',
  'ajíc 10 světlé výčepní 10L keg',
  'ajic 11 světlý ležák 10L keg',
  'ajic 12 Winter Hazy Day 1L pet',
  'ajíc 11 světlý ležák 30L keg',
  'ajíc 11 světlý ležák 20L keg',
  'ajic 12 jantarový ležák 1L',
  'ajíc 12 světlý ležák 15L keg',
  'ajíc 10 světlé výčepní 30L keg',
  'ajíc 11 světlý ležák 1L',
];
const SLOUPEC_MNOZSTVI = '-\n2,000\n2,000\nwww\n3,000\n3,000\n3,000\n3,000\n12,000\n3,000\n2,000\n-\n12,000\nwww\n3,000\n2,000\n-\n---\n12,000';
const prepis = (nazvy: string[]) =>
  `Maneo\n01.12.2026\nNázev zboží\n${nazvy.join('\n')}\nNabidkový list:\n4G\n10:12\n25\n25\nPoznámka\nMnožství\n${SLOUPEC_MNOZSTVI}\nSTÁHNOUT`;

/** Co k těm řádkům vrátila AI: pivo, obal a množství ze sloupce „Množství". */
const OD_AI: [pivo: string, obal: string, kusu: number][] = [
  ['12° Světlá', '20l', 2], ['12° Světlá', '30l', 2], ['10° Desítka', '15l', 3], ['11° Světlá', '15l', 3],
  ['10° Desítka', '10l', 3], ['11° Světlá', '10l', 3], ['winter', '1l', 12], ['11° Světlá', '30l', 3],
  ['11° Světlá', '20l', 2], ['Jantar', '1l', 12], ['12° Světlá', '15l', 3], ['10° Desítka', '30l', 2],
  ['11° Světlá', '1l', 12],
];
const polozkyAi = (vynech: number[] = []) => OD_AI
  .map(([beer_name, package_label, quantity], i) => ({
    beer_name, package_label, quantity, degree: null, place_name: 'Maneo',
    raw_line: `${NAZVY[i]} ${quantity},000`,
  }))
  .filter((_, i) => !vynech.includes(i));

const FOTKA = 'https://xyz.supabase.co/storage/v1/object/public/whatsapp-media/incoming/wa-maneo.png';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function server(odpoved: unknown) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === FOTKA) {
      const bin = atob(PNG);
      const bajty = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bajty[i] = bin.charCodeAt(i);
      return new Response(new Blob([bajty], { type: 'image/png' }), { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    return new Response(JSON.stringify(odpoved), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
}

const precti = () => parseWhatsAppOrderMessageWithAI(
  '📷 Fotka objednávky (bez popisu)', BEERS, PACKAGES, PLACES, 'Objednávky pivovar', '2026-12-01T09:14:17Z',
  undefined, undefined, 'm-maneo', FOTKA,
);
const jmenoPiva = (id: string | null) => BEERS.find((b) => b.id === id)?.name ?? null;
const popisObalu = (id: string | null) => String(PACKAGES.find((p) => p.id === id)?.label ?? '').trim();
const trojice = (items: { beer_id: string | null; package_id: string | null; quantity: number | null }[]) =>
  items.map((i) => [jmenoPiva(i.beer_id), popisObalu(i.package_id), i.quantity]);

describe('Maneo 1. 12. 2026 — přepis fotky po sloupcích (názvy zvlášť, množství zvlášť)', () => {
  beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals(); hlaseni.nahlasChybu.mockClear(); });

  it('lokální parser bere z řádku bez množství první číslo — a přizná, že je to odhad', () => {
    const [radek] = parseOrderText('ajíc 12 světlý ležák 20L keg', BEERS, PACKAGES);
    expect(radek).toMatchObject({ quantity: 12, beer_name: '12° Světlá', package_label: '20l', mnozstviOdhad: true });
    // Kde je počet napsaný („Nx", „N ks"), o odhad nejde.
    for (const text of ['2x 20l 12°', '3 ks 30l 11sv', '10x0,5l 12sv']) {
      const [napsane] = parseOrderText(text, BEERS, PACKAGES);
      expect(napsane.quantity, text).toBeGreaterThan(0);
      expect(napsane.mnozstviOdhad, text).toBeUndefined();
    }
  });

  it('13 řádků od AI zůstane 13 — nepřibude k nim 11 zdvojených s množstvím podle stupně', async () => {
    server({ place_name: 'Maneo', raw_text: prepis(NAZVY), items: polozkyAi(), _zalozni: true });
    const r = await precti();
    expect(trojice(r.items)).toEqual(OD_AI);
    expect(r.placeName).toBe('Maneo');
  });

  it('řádek, který AI vynechala úplně, záchranná síť doplní dál (množství je odhad → ke kontrole)', async () => {
    // AI nevrátila „ajíc 11 světlý ležák 30L keg" (osmý řádek).
    server({ place_name: 'Maneo', raw_text: prepis(NAZVY), items: polozkyAi([7]), _zalozni: true });
    const r = await precti();
    expect(r.items).toHaveLength(13);
    const doplneny = r.items.filter((i) => i.confidence === 'low');
    expect(trojice(doplneny)).toEqual([['11° Světlá', '30l', 11]]);
    // Ostatních 12 je přesně to, co přečetla AI.
    expect(trojice(r.items.filter((i) => i.confidence !== 'low'))).toEqual(OD_AI.filter((_, i) => i !== 7));
  });

  it('stejný řádek na fotce dvakrát a od AI jen jednou: druhý se doplní', async () => {
    const dvakrat = [...NAZVY, 'ajíc 11 světlý ležák 30L keg'];
    server({ place_name: 'Maneo', raw_text: prepis(dvakrat), items: polozkyAi(), _zalozni: true });
    const r = await precti();
    expect(r.items).toHaveLength(14);
    expect(trojice(r.items.slice(13))).toEqual([['11° Světlá', '30l', 11]]);
    expect(r.items[13].confidence).toBe('low');
  });

  it('položka od AI s JINÝM obalem řádek nepokryje — odhadnutý řádek se doplní ke kontrole', async () => {
    // V řádku je jen „keg" bez velikosti: AI vrátila 50l, lokální parser bere 30l.
    // O obalu se nehádá — obsluha uvidí oba řádky.
    const radek = 'ajíc 11 světlý ležák keg';
    server({
      place_name: 'Maneo', raw_text: `Maneo\n${radek}\nMnožství\n2,000`, _zalozni: true,
      items: [{ beer_name: '11° Světlá', package_label: '50l', quantity: 2, degree: null, place_name: 'Maneo', raw_line: `${radek} 2,000` }],
    });
    const r = await precti();
    expect(trojice(r.items)).toEqual([['11° Světlá', '50l', 2], ['11° Světlá', '30l', 11]]);
    expect(r.items[1].confidence).toBe('low');
  });

  it('napsaného množství se úprava netýká: neshoda s AI se dál ukáže jako řádek navíc', async () => {
    // V textu stojí 5×, AI vrátila 3× — tady nejde o odhad, obsluha má vidět obojí.
    server({ place_name: 'Maneo', raw_text: 'Maneo\n5x 30l 11°', items: [{ beer_name: '11° Světlá', package_label: '30l', quantity: 3, raw_line: '5x 30l 11°', place_name: 'Maneo' }] });
    const r = await parseWhatsAppOrderMessageWithAI('Maneo\n5x 30l 11°', BEERS, PACKAGES, PLACES, 'Objednávky pivovar', '2026-12-01T09:14:17Z', undefined, undefined, 'm-text');
    expect(trojice(r.items)).toEqual([['11° Světlá', '30l', 3], ['11° Světlá', '30l', 5]]);
  });

  it('když fotku čte záloha, appka zapíše do hlášení chyb, kdo četl a co se stalo u Gemini', async () => {
    // Do 2. 12. 2026 se to u čtení z WhatsAppu nikam nezapsalo a příčinu nešlo dohledat.
    server({
      place_name: 'Maneo', raw_text: prepis(NAZVY), items: polozkyAi(), _zalozni: true, _provider: 'ocr+mistral',
      _provider_chyby: ['ocr: přepsáno 44 řádků', 'gemini gemini-3.5-flash: HTTP 503 přetíženo', 'gemini gemini-flash-latest: TimeoutError'],
    });
    await precti();
    expect(hlaseni.nahlasChybu).toHaveBeenCalledTimes(1);
    const [druh, chyba] = hlaseni.nahlasChybu.mock.calls[0] as [string, Error];
    expect(druh).toBe('odchycena');
    expect(chyba.message).toBe('Čtení fotky (WhatsApp, Přečíst znovu): četla záloha (ocr+mistral) | gemini-3.5-flash: HTTP 503; gemini-flash-latest: nestihl; přepis 44 ř.');
  });

  it('fotku přečetl Gemini → do hlášení chyb nejde nic', async () => {
    server({ place_name: 'Maneo', raw_text: prepis(NAZVY), items: polozkyAi(), _zalozni: false, _provider: 'ocr+gemini' });
    await precti();
    expect(hlaseni.nahlasChybu).not.toHaveBeenCalled();
  });

  it('řádek se sloupcem množství přímo v sobě („… 20L keg 2,000") se taky nezdvojí', async () => {
    // Když přepis drží řádky tabulky pohromadě, lokální parser vezme zase první číslo (stupeň).
    const radky = NAZVY.map((n, i) => `${n} ${OD_AI[i][2]},000`);
    server({ place_name: 'Maneo', raw_text: `Maneo\nNázev zboží Poznámka Množství\n${radky.join('\n')}`, items: polozkyAi() });
    const r = await precti();
    expect(trojice(r.items)).toEqual(OD_AI);
  });
});
