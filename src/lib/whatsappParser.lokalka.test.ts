// Z provozu 2. 12. 2026 (snímek okna „Čtení objednávky" v 8:14). Petr Bednář,
// který do skupiny předává objednávky, napsal:
//
//   Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv.
//   Miro prihodis please alespon neco kdyby nebylo uplne vse stoceno?
//
// Appka nabídla odběratele „petr" (slovo „mi" = „pro mě"). Majitel: „Když je
// ta zpráva takhle, tak je odběratel Míla, Lokálka." V katalogu „Lokálka Říčany".
//
// Tady celá cesta appky („Přečíst znovu") se skutečným kódem; napodobená je
// jen odpověď serveru. Pravidla sama hlídá place-match.lokalka.test.ts.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDb = vi.hoisted(() => ({ rows: new Map<string, Record<string, any>>() }));
vi.mock('./supabase', () => {
  function builderFor(table: string) {
    const filters: Record<string, any> = {};
    const b: any = {
      select: vi.fn(() => b), eq: vi.fn((c: string, v: any) => { filters[c] = v; return b; }),
      lt: vi.fn(() => b), gte: vi.fn(() => b), order: vi.fn(() => b), not: vi.fn(() => b), in: vi.fn(() => b),
      limit: vi.fn(() => Promise.resolve({ data: [], error: null })),
      maybeSingle: vi.fn(() => Promise.resolve({ data: table === 'whatsapp_incoming' && filters.id ? mockDb.rows.get(filters.id) ?? null : null, error: null })),
      single: vi.fn(() => Promise.resolve({ data: null, error: null })),
    };
    return b;
  }
  return { supabase: { from: vi.fn((t: string) => builderFor(t)), auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 't' } }, error: null }) } } };
});

import { parseWhatsAppOrderMessageWithAI } from './whatsappParser';

const ZPRAVA = 'Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv.\nMiro prihodis please alespon neco kdyby nebylo uplne vse stoceno?  Kdyztak zbytek dohodime pristi tyden';
const PLACES = [
  { id: 'p-petr', name: 'petr' },
  { id: 'p-mor', name: 'Petr moravcik prodejna' },
  { id: 'p-lok', name: 'Lokálka Říčany' },
  { id: 'p-mal', name: 'Malešice' },
] as any[];
const BEERS = [{ id: 'b12', name: '12° Světlá', degree: '12°' }, { id: 'b10', name: '10° Desítka', degree: '10°' }] as any[];
const PACKAGES = [
  { id: 'k50', label: ' 50l', volume_l: 50, kind: 'keg' },
  { id: 'k30', label: '30l', volume_l: 30, kind: 'keg' },
] as any[];

const POLOZKA = { beer_name: '12° Světlá', package_label: '50l', quantity: 7, raw_line: 'Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv.' };
const server = (place: string | null, polozkaPlace: string | null = place) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(
    JSON.stringify({ place_name: place, raw_text: ZPRAVA, items: [{ ...POLOZKA, place_name: polozkaPlace }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )));

async function precti(text = ZPRAVA, id = 'm-lok') {
  mockDb.rows.set(id, { chat_id: 'c', created_at: '2026-12-01T19:11:00Z', quoted_text: null, sender_name: 'Objednávky pivovar', participant_name: 'Petr Bednář' });
  return parseWhatsAppOrderMessageWithAI(text, BEERS, PACKAGES, PLACES, 'Objednávky pivovar', '2026-12-01T19:11:00Z', undefined, undefined, id);
}

describe('„Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv" od Petra Bednáře', () => {
  beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals(); mockDb.rows.clear(); });

  it.each([['Lokálka'], ['Míla z Lokálky'], ['Lokálka Říčany'], ['Mila z Lokalky']])('AI vrátí odběratele „%s" → Lokálka Říčany', async (odAi) => {
    server(odAi);
    const r = await precti();
    expect(r.placeName).toBe('Lokálka Říčany');
    expect(r.placeId).toBe('p-lok');
    expect(r.items.map((i) => [i.beer_name, i.quantity])).toEqual([['12° Světlá', 7]]);
  });

  it('AI vrátí odesílatele (staré čtení „mi" = „pro mě") → odběratel NENÍ petr', async () => {
    server('Petr Bednář');
    const r = await precti();
    expect(r.placeId).not.toBe('p-petr');
    expect(r.placeName).not.toBe('petr');
    // Nic se nehádá — odběratele vybere obsluha.
    expect(r.placeId).toBeNull();
  });

  it('AI vrátí odesílatele u celé zprávy, ale u položky Lokálku → Lokálka Říčany', async () => {
    server('Petr Bednář', 'Lokálka');
    const r = await precti();
    expect(r.placeName).toBe('Lokálka Říčany');
  });

  it('Petrova vlastní objednávka zůstává u něj', async () => {
    const text = 'Pro me beru 1x30l desitka';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ place_name: 'Petr Bednář', raw_text: text, items: [{ beer_name: '10° Desítka', package_label: '30l', quantity: 1, raw_line: text, place_name: 'Petr Bednář' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )));
    const r = await precti(text, 'm-petr');
    expect(r.placeName).toBe('petr');
    expect(r.placeId).toBe('p-petr');
  });

  it('„připiš mi k tomu…" od Petra je pořád objednávka pro Petra', async () => {
    const text = 'Gabi pripis mi k tomu sudu prosim 2x30l 12sv';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ place_name: 'Petr Bednář', raw_text: text, items: [{ beer_name: '12° Světlá', package_label: '30l', quantity: 2, raw_line: text, place_name: 'Petr Bednář' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )));
    const r = await precti(text, 'm-pripis');
    expect(r.placeName).toBe('petr');
  });
});
