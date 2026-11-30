// @vitest-environment node
// Celý běh funkce parse-order-image („Načíst z fotky" v appce, tabulka stáčení)
// s napodobeným Gemini a přepisem fotky — hlídá, že se čtení vejde do času,
// který server jednomu volání dá (viz cas-cteni.ts). Do 17. 11. 2026 se
// počítalo se 140 s a přetížený Gemini čtení protáhl až k HTTP 546.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Chovani = { ms?: number; status?: number; text?: string; visi?: boolean };

const TAJNE = 'tajny-cron';
const JSON_OK = JSON.stringify({ items: [{ quantity: 2, degree: '12°', beer_name: '12° Světlá', package_label: 'KEG 30l', raw_line: '2x 30l 12° sv', place_name: 'Sklad' }], place_name: 'Sklad', raw_text: 'SKLAD\n2x 30l 12° sv' });
const NABIDKA = ['gemini-2.5-flash', 'gemma-4-31b-it', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite',
  'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.8-flash'];

vi.mock('npm:@supabase/supabase-js@2', () => {
  const dotaz = (radky: unknown, jeden: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in']) q[m] = () => q;
    q.maybeSingle = () => Promise.resolve({ data: jeden, error: null });
    q.then = (ok: (v: unknown) => unknown, chyba: (e: unknown) => unknown) => Promise.resolve({ data: radky, error: null }).then(ok, chyba);
    return q;
  };
  return {
    createClient: () => ({
      from: () => dotaz(['GEMINI_API_KEY', 'GOOGLE_VISION_API_KEY'].map((key) => ({ key, value: `klic-${key}` })), { value: 'tajny-cron' }),
      rpc: () => Promise.resolve({ data: 15, error: null }),
    }),
  };
});

let obsluha: (req: Request) => Promise<Response>;
const napodobDeno = () => vi.stubGlobal('Deno', {
  env: { get: () => 'https://projekt.supabase.co' },
  serve: (h: (req: Request) => Promise<Response>) => { obsluha = h; },
});
beforeAll(async () => {
  napodobDeno();
  await import('../parse-order-image/index.ts');
});

/** Napodobený Gemini a přepis fotky. `gemini(model, sFotkou)` říká, jak model odpoví. */
/** Těla požadavků poslaných Gemini (tedy i celý pokyn) — plní se v `sluzby`. */
const pokyny: string[] = [];

/** `bezPremysleni` = požadavek má vypnuté přemýšlení (rychlé čtení, tabulka stáčení). */
function sluzby(gemini: (model: string, sFotkou: boolean, bezPremysleni: boolean) => Chovani | undefined, ocrMs = 3_000) {
  const volani: string[] = [];
  pokyny.length = 0;
  const odpovez = (ch: Chovani | undefined, signal: AbortSignal | undefined, telo: (text: string) => unknown) =>
    new Promise<Response>((ok, chyba) => {
      if (signal?.aborted) return chyba(signal.reason);
      const c = ch ?? { status: 404, text: 'neznámý model' };
      const priZruseni = () => { clearTimeout(casovac); chyba(signal!.reason); };
      const casovac = c.visi ? undefined : setTimeout(() => {
        signal?.removeEventListener('abort', priZruseni);
        ok(c.status && c.status !== 200
          ? new Response(JSON.stringify({ error: { message: c.text ?? 'chyba' } }), { status: c.status })
          : new Response(JSON.stringify(telo(c.text ?? JSON_OK)), { status: 200 }));
      }, c.ms ?? 100);
      signal?.addEventListener('abort', priZruseni, { once: true });
    });
  vi.stubGlobal('fetch', (url: string, init: { signal?: AbortSignal; body?: string } = {}) => {
    const u = String(url);
    if (u.includes('vision.googleapis.com')) {
      volani.push('ocr');
      return odpovez({ ms: ocrMs }, init.signal, () => ({ responses: [{ fullTextAnnotation: { text: 'SKLAD\n2x 30l 12° sv' } }] }));
    }
    if (u.includes('/models?')) return odpovez({ ms: 300 }, init.signal, () => ({ models: NABIDKA.map((m) => ({ name: `models/${m}` })) }));
    const model = u.match(/models\/([^:]+):generateContent/)![1];
    const sFotkou = (init.body ?? '').includes('inline_data');
    const bezPremysleni = (init.body ?? '').includes('"thinkingBudget":0');
    volani.push(`${model}${sFotkou ? '' : ' (z přepisu)'}${bezPremysleni ? ' (rychle)' : ''}`);
    pokyny.push(init.body ?? '');
    return odpovez(gemini(model, sFotkou, bezPremysleni), init.signal, (text) => ({ candidates: [{ content: { parts: [{ text }] } }] }));
  });
  return volani;
}

const PRETIZENY: Chovani = { ms: 1_200, status: 503, text: 'This model is currently experiencing high demand.' };

describe('parse-order-image: čtení fotky v appce se vejde do času serveru', () => {
  let start = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    start = Date.now();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException('čas vypršel', 'TimeoutError')), ms);
      return c.signal;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); napodobDeno(); });

  const zavolej = async (telo: Record<string, unknown> = {}) => {
    const slib = obsluha(new Request('https://projekt.supabase.co/functions/v1/parse-order-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Cron-Secret': TAJNE },
      body: JSON.stringify({
        imageBase64: 'AAAA', imageMimeType: 'image/jpeg',
        beers: [{ id: 'b1', name: '12° Světlá', degree: '12°' }], packages: [{ id: 'p1', label: '30l' }], places: ['Sklad'],
        ...telo,
      }),
    }));
    let trvalo = -1;
    void slib.then(() => { trvalo = Date.now() - start; });
    await vi.runAllTimersAsync();
    const odpoved = await slib;
    return { status: odpoved.status, json: await odpoved.json(), trvalo };
  };

  it('Gemini v pořádku a svižný: přečte hlavní model a žádná záloha se nevolá', async () => {
    const volani = sluzby((model) => (model === 'gemini-3.5-flash' ? { ms: 20_000 } : { visi: true }));
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json.items).toHaveLength(1);
    expect(json._zalozni).toBe(false);
    expect(json._cetl).toEqual({ model: 'gemini-3.5-flash', zpusob: 'dukladne' });
    expect(json._souhrn).toBeUndefined();
    // Přepis fotky (3 s) a seznam modelů (0,3 s) běží vedle sebe: 3 s + 20 s čtení, ne 23,3 s.
    expect(trvalo).toBeGreaterThanOrEqual(23_000);
    expect(trvalo).toBeLessThan(23_200);
    expect(json._trvalo_ms).toBe(trvalo);
    expect(volani).toEqual(['ocr', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.8-flash']);
  });

  // „Zkusit znovu" v appce: další pokus o tutéž fotku zkusí vedle hlavního modelu jiné náhradní verze.
  it('další pokus (`kolo`) čte jinými náhradními verzemi; nesmyslné kolo se bere jako první pokus', async () => {
    const jen = (v: string[]) => v.filter((x) => x !== 'ocr');
    const zdravy = (model: string): Chovani => (model === 'gemini-3.5-flash' ? { ms: 20_000 } : { visi: true });
    let volani = sluzby(zdravy);
    expect((await zavolej({ kolo: 1 })).status).toBe(200);
    expect(jen(volani)).toEqual(['gemini-3.5-flash', 'gemini-3.7-flash', 'gemini-3.6-flash']);
    start = Date.now();
    volani = sluzby(zdravy);
    await zavolej({ kolo: 2 });
    expect(jen(volani)).toEqual(['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-flash-latest']);
    for (const nesmysl of [-3, 'x', null, 0.9]) {
      start = Date.now();
      volani = sluzby(zdravy);
      await zavolej({ kolo: nesmysl });
      expect(jen(volani)).toEqual(['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.8-flash']);
    }
    // I rychlé čtení v rezervě bere náhradní verze téhož kola.
    start = Date.now();
    volani = sluzby((model, _sFotkou, bezPremysleni) => (bezPremysleni && model === 'gemini-3.5-flash' ? PRETIZENY : bezPremysleni && model === 'gemini-3.7-flash' ? { ms: 5_000 } : { visi: true }));
    const { json } = await zavolej({ kolo: 1 });
    expect(json._cetl).toEqual({ model: 'gemini-3.7-flash', zpusob: 'rychle' });
  });

  it('Gemini v pořádku, jen pomalejší (40 s): v rezervě se rozjedou zálohy, platí ale důkladné čtení a není označené jako záložní', async () => {
    const volani = sluzby((model, _sFotkou, bezPremysleni) => {
      if (model === 'gemini-3.5-flash') return bezPremysleni ? { ms: 5_000, text: JSON.stringify({ items: [], raw_text: 'rychlé čtení' }) } : { ms: 40_000 };
      return { visi: true };
    });
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json._zalozni).toBe(false);
    expect(json._cetl).toEqual({ model: 'gemini-3.5-flash', zpusob: 'dukladne' });
    expect(json.items).toHaveLength(1);
    expect(trvalo).toBeLessThan(45_000);
    // Zálohy startují 26 s před koncem (v 32. sekundě) — rychlé čtení, Gemma a čtení z přepisu.
    expect(volani.slice(4).sort()).toEqual(['gemini-3.5-flash (rychle)', 'gemini-flash-lite-latest (z přepisu)', 'gemma-4-31b-it'].sort());
  });

  // 30. 11. 2026, majitel: „Čtení z fotky selhalo: HTTP 502: Gemini nepřečetl fotku (ani po opakování)"
  // u fotky ručně psané výdejky. Gemini nehlásil chybu — jen fotku četl déle, než server dovolí.
  it('Gemini zdravý, ale fotku čte déle než minutu: v rezervě ji přečte tentýž model bez přemýšlení (dřív chyba 502)', async () => {
    const volani = sluzby((model, sFotkou, bezPremysleni) => {
      if (sFotkou && bezPremysleni && model === 'gemini-3.5-flash') return { ms: 12_000 };
      // Gemma odpoví dřív než rychlé čtení — to má ale v pořadí záloh přednost.
      if (model === 'gemma-4-31b-it') return { ms: 4_000, text: '{"items":[],"raw_text":"gemma"}' };
      if (model.startsWith('gemini-') && !model.includes('lite')) return { ms: 70_000 };
      return { visi: true };
    });
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json.items).toHaveLength(1);
    expect(json._zalozni).toBe(true);
    expect(json._cetl).toEqual({ model: 'gemini-3.5-flash', zpusob: 'rychle' });
    expect(trvalo).toBeLessThanOrEqual(58_500);
    expect(json._souhrn).toBe('gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl; gemini-3.8-flash: nestihl; přepis 2 ř.');
    expect(volani.filter((v) => v === 'gemini-3.5-flash (rychle)')).toHaveLength(1);
    // Rychlé čtení jde s fotkou a stejným pokynem, jen s vypnutým přemýšlením.
    const rychle = pokyny.find((t) => t.includes('"thinkingBudget":0'))!;
    expect(rychle).toContain('inline_data');
    expect(JSON.parse(rychle).generationConfig).toEqual({ temperature: 0.1, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } });
    // Důkladné čtení přemýšlení vypnuté nemá.
    expect(JSON.parse(pokyny[0]).generationConfig).toEqual({ temperature: 0.1, responseMimeType: 'application/json' });
  });

  it('důkladné čtení nestíhá a rychlé nejde (přetížené): přečte záloha z přepisu — pořadí záloh rozhoduje, ne rychlost', async () => {
    const volani = sluzby((model, sFotkou, bezPremysleni) => {
      if (bezPremysleni) return PRETIZENY;
      if (!sFotkou && model === 'gemini-flash-lite-latest') return { ms: 6_000 };
      if (model === 'gemma-4-31b-it') return { ms: 15_000, text: 'Tady je objednávka: {"items":[],"raw_text":"gemma"}' };
      return { ms: 70_000 };
    });
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json._zalozni).toBe(true);
    // Gemma (slabší čtení s fotkou) je v pořadí před čtením z přepisu, i když odpověděla později.
    expect(json._cetl).toEqual({ model: 'gemma-4-31b-it', zpusob: 'slabsi' });
    expect(json.raw_text).toBe('gemma');
    expect(trvalo).toBeLessThanOrEqual(58_500);
    expect(volani).toContain('gemini-flash-lite-latest (z přepisu)');
    expect(json._souhrn).toMatch(/HTTP 503/);
  });

  it('Gemini přetížený a náhradní verze mlčí: do 58 s přečte záloha z přepisu a je tak označená', async () => {
    const volani = sluzby((model, sFotkou) => {
      if (model === 'gemini-3.5-flash') return PRETIZENY;
      if (!sFotkou && model === 'gemini-flash-lite-latest') return { ms: 9_000 };
      return { visi: true };
    });
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json._zalozni).toBe(true);
    expect(json._cetl).toEqual({ model: 'gemini-flash-lite-latest', zpusob: 'prepis' });
    expect(json.items).toHaveLength(1);
    expect(trvalo).toBeLessThanOrEqual(58_500);
    // Třikrát důkladně (hned, po 3 s, po 8 s) a jednou rychle v rezervě.
    expect(volani.filter((v) => v === 'gemini-3.5-flash')).toHaveLength(3);
    expect(volani.filter((v) => v === 'gemini-3.5-flash (rychle)')).toHaveLength(1);
    expect(volani).toContain('gemini-flash-lite-latest (z přepisu)');
  });

  it('nečte nikdo: do 58 s přijde věta, co se stalo, a souhrn pro hledání příčiny (dřív se čekalo až 140 s a server volání ukončil)', async () => {
    sluzby((model) => (model === 'gemini-3.5-flash' ? PRETIZENY : { visi: true }));
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(502);
    expect(json.error).toBe('Gemini je teď přetížený a čtení se nestihlo včas. Zkus to za chvíli znovu; pomůže i fotku oříznout jen na řádky, které se mají přečíst.');
    expect(json._souhrn).toMatch(/^gemini-3\.5-flash: HTTP 503 ×4; /);
    expect(json._souhrn).toMatch(/nestihl/);
    expect(json._souhrn).toMatch(/přepis 2 ř\.$/);
    expect(Array.isArray(json._chyby)).toBe(true);
    expect(json._trvalo_ms).toBeGreaterThan(50_000);
    expect(trvalo).toBeLessThanOrEqual(58_500);
  });

  it('všechno jen mlčí (žádná chyba, žádná odpověď): do 58 s přijde „nestihl přečíst včas" s radou oříznout', async () => {
    sluzby(() => ({ visi: true }));
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(502);
    expect(json.error).toMatch(/^Gemini fotku nestihl přečíst včas/);
    expect(json.error).toMatch(/oříznout/);
    expect(json.error).not.toMatch(/přetížený/);
    expect(trvalo).toBeLessThanOrEqual(58_500);
  });

  it('náhradní verze přečte, když je hlavní model přetížený — a není to záložní čtení', async () => {
    sluzby((model) => (model === 'gemini-3.5-flash' ? PRETIZENY : model === 'gemini-3.8-flash' ? { ms: 30_000 } : { visi: true }));
    const { status, json, trvalo } = await zavolej();
    expect(status).toBe(200);
    expect(json._zalozni).toBe(false);
    expect(json._cetl).toEqual({ model: 'gemini-3.8-flash', zpusob: 'dukladne' });
    expect(trvalo).toBeLessThanOrEqual(58_500);
  });

  it('tabulka stáčení: přečte hlavní model s vypnutým přemýšlením; když nečte nikdo, do 58 s přijde chyba', async () => {
    const TABULKA = JSON.stringify({ radky: [{ radek: 1, datum: '3.11.', pivo: '12° Světlá', sudy: { '50': 5 }, lahve: null }] });
    const tela: string[] = [];
    const volani = sluzby((model) => (model === 'gemini-3.5-flash' ? { ms: 8_000, text: TABULKA } : { visi: true }));
    const puvodniFetch = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: { body?: string }) => {
      if (String(url).includes(':generateContent')) tela.push(init.body ?? '');
      return puvodniFetch(url, init as RequestInit);
    });
    const dobre = await zavolej({ rezim: 'tabulka', odData: '2026-11-01' });
    expect(dobre.status).toBe(200);
    expect(Array.isArray(dobre.json.tabulka.radky)).toBe(true); // co z řádků vyjde, hlídá tabulka-staceni.test.ts
    expect(dobre.trvalo).toBeLessThan(12_000);
    // Tabulka čte bez přemýšlení už v hlavním čtení (kulisa takové volání značí „(rychle)").
    expect(volani).toContain('gemini-3.5-flash (rychle)');
    expect(volani).not.toContain('gemini-3.5-flash');
    expect(JSON.parse(tela[0]).generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });

    start = Date.now();
    sluzby(() => ({ visi: true }));
    const spatne = await zavolej({ rezim: 'tabulka', odData: '2026-11-01' });
    expect(spatne.status).toBe(502);
    expect(spatne.trvalo).toBeLessThanOrEqual(58_500);
  });

  // 23. 11. 2026: potichu naučené zkratky („30l → 1l") se do pokynu neposílají,
  // ani když je pošle starší verze appky — viz parse-order-text.beh.test.ts.
  it('„naučené zkratky" z těla požadavku se do pokynu pro AI nedostanou', async () => {
    sluzby((model) => (model === 'gemini-3.5-flash' ? { ms: 2_000 } : { visi: true }));
    const { status } = await zavolej({
      aliases: [
        { alias_text: '30l', beer_name: null, package_label: 'PET 1l' },
        { alias_text: 'hazy spring day', beer_name: 'winter', package_label: null },
      ],
    });
    expect(status).toBe(200);
    expect(pokyny.length).toBeGreaterThan(0);
    const pokyn = pokyny.join('\n');
    expect(pokyn).not.toContain('→ PET 1l');
    expect(pokyn).not.toContain('hazy spring day');
    expect(pokyn).toContain('(žádné naučené zkratky zatím)');
  });

  // 🧠 Opravy, které uživatel výslovně potvrdil („Naučit"), do pokynu jdou —
  // s odběratelem, u kterého vznikly.
  it('naučené opravy (`opravy`) se do pokynu pro AI dostanou jako příklady s odběratelem', async () => {
    sluzby((model) => (model === 'gemini-3.5-flash' ? { ms: 2_000 } : { visi: true }));
    const { status } = await zavolej({
      opravy: [
        { odberatel: 'Lužec', radek: '5 beden světlého', pivo: null, obal: 'Lahve 0.33l' },
        { odberatel: 'Lužec', radek: 'Tm: 2x30l', pivo: '12° Tmavá', obal: null },
      ],
    });
    expect(status).toBe(200);
    const pokyn = pokyny.join('\n');
    expect(pokyn).toContain('[Lužec]');
    expect(pokyn).toContain('5 beden světlého');
    expect(pokyn).toContain('→ Lahve 0.33l');
    expect(pokyn).toContain('→ 12° Tmavá');
    expect(pokyn).not.toContain('(žádné naučené zkratky zatím)');
  });
});
