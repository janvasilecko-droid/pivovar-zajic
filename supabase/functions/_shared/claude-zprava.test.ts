// Dotaz na Claude pro počítání z fotky, rozbor recenzí a čtení uzávěrky (5. 12. 2026 — přechod
// z modelu, který Anthropic vypnul). Naostro se odsud volat nedá; hlídá se tvar dotazu podle
// návodu Anthropic a čtení odpovědi. Síť je napodobenina.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MODEL_CLAUDE, URL_ZPRAV, VERZE_API, mysleniProModel, teloDotazu, textZOdpovedi, zeptejSeClaude, type BlokObsahu } from './claude-zprava';

const OBSAH: BlokObsahu[] = [
  { type: 'text', text: 'Spočítej lahve.' },
  { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
];

type Volani = { url: string; init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } };

function sit(odpoved: { status: number; telo: unknown } | Error) {
  const volani: Volani[] = [];
  const fetchFn = (async (url: string, init: Volani['init']) => {
    volani.push({ url, init });
    if (odpoved instanceof Error) throw odpoved;
    const text = typeof odpoved.telo === 'string' ? odpoved.telo : JSON.stringify(odpoved.telo);
    return { ok: odpoved.status >= 200 && odpoved.status < 300, status: odpoved.status, text: async () => text, json: async () => JSON.parse(text) };
  }) as unknown as typeof fetch;
  return { fetchFn, volani };
}

describe('teloDotazu — tvar dotazu pro nový model', () => {
  it('model, limit, vypnuté přemýšlení (between_tools), effort low a jedna zpráva uživatele', () => {
    expect(teloDotazu(OBSAH, 8192)).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: 8192,
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: OBSAH }],
    });
    expect(MODEL_CLAUDE).toBe('claude-sonnet-5-5');
  });

  it('neposílá nic, co nový model odmítne: temperature, top_p, top_k, budget_tokens, předvyplněnou odpověď, vynucený nástroj', () => {
    const telo = teloDotazu(OBSAH, 4096);
    const text = JSON.stringify(telo);
    for (const zakazane of ['temperature', 'top_p', 'top_k', 'budget_tokens', 'tool_choice', '"disabled"', '"enabled"', '"assistant"']) {
      expect(text, zakazane).not.toContain(zakazane);
    }
    expect(Object.keys(telo).sort()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'thinking']);
  });

  it('nastavení přemýšlení jde s modelem: Sonnet 5.5 between_tools, Opus 5.5 a Fable nic, ostatní disabled', () => {
    expect(mysleniProModel('claude-sonnet-5-5')).toEqual({ type: 'between_tools' });
    expect(mysleniProModel('claude-opus-5-5')).toBeNull();
    expect(mysleniProModel('claude-fable-5-2')).toBeNull();
    expect(mysleniProModel('claude-haiku-5-5')).toEqual({ type: 'disabled' });
    // „between_tools" zná jen Sonnet 5.5 — jinému modelu se poslat nesmí (HTTP 400).
    expect(teloDotazu(OBSAH, 100, 'claude-haiku-5-5').thinking).toEqual({ type: 'disabled' });
    expect('thinking' in teloDotazu(OBSAH, 100, 'claude-opus-5-5')).toBe(false);
  });

  it('pravidlo přemýšlení je stejné jako u zpracování knih (scripts/bible/ocr.py)', () => {
    const py = readFileSync(resolve(__dirname, '../../../scripts/bible/ocr.py'), 'utf8');
    const funkce = py.slice(py.indexOf('def mysleni_pro_model'), py.indexOf('def _zavolej'));
    expect(funkce).toContain("if model.startswith(('claude-opus-5-5', 'claude-fable')):\n        return None");
    expect(funkce).toContain("if model.startswith('claude-sonnet-5-5'):\n        return {'type': 'between_tools'}");
    expect(funkce).toContain("return {'type': 'disabled'}");
  });
});

describe('textZOdpovedi — čtení odpovědi podle typu bloku', () => {
  it('text je v prvním bloku (jako u starého modelu)', () => {
    expect(textZOdpovedi({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"items":[]}' }] })).toEqual({ ok: true, text: '{"items":[]}' });
  });

  it('odpověď začíná blokem „thinking" (i prázdným): text se najde za ním a bloky textu se spojí', () => {
    const data = { stop_reason: 'end_turn', content: [
      { type: 'thinking', thinking: '', signature: 'x' },
      { type: 'text', text: '{"items":[' },
      { type: 'thinking', thinking: 'něco' },
      { type: 'text', text: ']}' },
    ] };
    expect(textZOdpovedi(data)).toEqual({ ok: true, text: '{"items":[]}' });
  });

  it('odmítnutí (refusal) je chyba s kategorií — ne prázdný výsledek', () => {
    expect(textZOdpovedi({ stop_reason: 'refusal', stop_details: { category: 'general_harms' }, content: [] }))
      .toEqual({ ok: false, status: 200, chyba: 'Claude dotaz odmítl (refusal: general_harms)' });
    expect(textZOdpovedi({ stop_reason: 'refusal', stop_details: null, content: [{ type: 'text', text: 'částečný text' }] }))
      .toEqual({ ok: false, status: 200, chyba: 'Claude dotaz odmítl (refusal)' });
    // Kategorie, která nevypadá jako krátký kód, se do hlášky nedostane.
    expect(textZOdpovedi({ stop_reason: 'refusal', stop_details: { category: 'Dlouhá věta <b>' } })).toEqual({ ok: false, status: 200, chyba: 'Claude dotaz odmítl (refusal)' });
  });

  it('useknutá odpověď (max_tokens) se nepoužije, i když nějaký text má', () => {
    const v = textZOdpovedi({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"items":[{"quantity":2' }] });
    expect(v.ok).toBe(false);
    expect(v).toMatchObject({ status: 200 });
    expect((v as { chyba: string }).chyba).toContain('max_tokens');
  });

  it('žádný text (jen přemýšlení, prázdný obsah, nesmysl) je chyba s důvodem ukončení', () => {
    expect(textZOdpovedi({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }] })).toEqual({ ok: false, status: 200, chyba: 'Claude nevrátil žádný text (stop_reason: end_turn)' });
    expect(textZOdpovedi({ content: [{ type: 'text', text: '   ' }] })).toEqual({ ok: false, status: 200, chyba: 'Claude nevrátil žádný text' });
    expect(textZOdpovedi(null)).toEqual({ ok: false, status: 200, chyba: 'Claude nevrátil žádný text' });
    expect(textZOdpovedi({ content: 'text', stop_reason: 5 })).toEqual({ ok: false, status: 200, chyba: 'Claude nevrátil žádný text' });
  });
});

describe('zeptejSeClaude — volání služby', () => {
  it('pošle POST na Messages API s klíčem v hlavičce, verzí API a tělem z teloDotazu', async () => {
    const s = sit({ status: 200, telo: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'hotovo' }] } });
    const v = await zeptejSeClaude({ klic: 'zkusebni-klic', obsah: OBSAH, maxTokenu: 8192, timeoutMs: 30_000, fetch: s.fetchFn });
    expect(v).toEqual({ ok: true, text: 'hotovo' });
    expect(s.volani).toHaveLength(1);
    expect(s.volani[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(URL_ZPRAV).toBe('https://api.anthropic.com/v1/messages');
    expect(s.volani[0].init.method).toBe('POST');
    expect(s.volani[0].init.headers).toEqual({ 'Content-Type': 'application/json', 'x-api-key': 'zkusebni-klic', 'anthropic-version': VERZE_API });
    expect(VERZE_API).toBe('2023-06-01');
    expect(JSON.parse(s.volani[0].init.body!)).toEqual(teloDotazu(OBSAH, 8192));
    expect(s.volani[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(s.volani[0].url).not.toContain('zkusebni-klic');
  });

  it('chyba služby (vypnutý model = 404) se vrátí se stavem a začátkem odpovědi', async () => {
    const telo = { type: 'error', error: { type: 'not_found_error', message: 'model: claude-neexistuje' } };
    const s = sit({ status: 404, telo });
    const v = await zeptejSeClaude({ klic: 'k', obsah: OBSAH, maxTokenu: 100, timeoutMs: 1000, fetch: s.fetchFn });
    expect(v).toEqual({ ok: false, status: 404, chyba: `Anthropic HTTP 404: ${JSON.stringify(telo)}` });
  });

  it('dlouhá chybová odpověď se zkrátí na 300 znaků', async () => {
    const s = sit({ status: 500, telo: 'x'.repeat(1000) });
    const v = await zeptejSeClaude({ klic: 'k', obsah: OBSAH, maxTokenu: 100, timeoutMs: 1000, fetch: s.fetchFn });
    expect(v).toEqual({ ok: false, status: 500, chyba: `Anthropic HTTP 500: ${'x'.repeat(300)}` });
  });

  it('odmítnutí a useknutí projdou z odpovědi služby až k volajícímu', async () => {
    const s = sit({ status: 200, telo: { stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] } });
    expect(await zeptejSeClaude({ klic: 'k', obsah: OBSAH, maxTokenu: 100, timeoutMs: 1000, fetch: s.fetchFn }))
      .toEqual({ ok: false, status: 200, chyba: 'Claude dotaz odmítl (refusal: cyber)' });
  });

  it('chyba sítě a vypršení času se nepolykají — vyhodí se volajícímu jako dřív', async () => {
    const chyba = new Error('The operation was aborted due to timeout');
    chyba.name = 'TimeoutError';
    await expect(zeptejSeClaude({ klic: 'k', obsah: OBSAH, maxTokenu: 100, timeoutMs: 1000, fetch: sit(chyba).fetchFn })).rejects.toBe(chyba);
  });
});

describe('funkce volají Claude jen přes společné volání', () => {
  const funkce = (jmeno: string) => readFileSync(resolve(__dirname, `../${jmeno}/index.ts`), 'utf8');
  // Limit odpovědi je větší než u starého modelu (4096 / 4000 / 8192) — stejný text je víc tokenů.
  const OCEKAVANO: Record<string, { maxTokenu: string; cas: string }> = {
    'count-bottles': { maxTokenu: 'maxTokenu: 8192', cas: 'timeoutMs: 30_000' },
    'analyze-reviews': { maxTokenu: 'maxTokenu: 8192', cas: 'timeoutMs: 30_000' },
    'parse-uzaverka-image': { maxTokenu: 'maxTokenu: 12_000', cas: 'timeoutMs: AI_TIMEOUT_MS.anthropic' },
  };

  for (const [jmeno, o] of Object.entries(OCEKAVANO)) {
    it(`${jmeno}: žádné vlastní volání api.anthropic.com, žádný model ani temperature pro Claude v kódu funkce`, () => {
      const zdroj = funkce(jmeno);
      expect(zdroj).toContain('import { zeptejSeClaude } from "../_shared/claude-zprava.ts";');
      expect(zdroj).toContain('await zeptejSeClaude({');
      expect(zdroj).not.toContain('api.anthropic.com');
      expect(zdroj).not.toContain('anthropic-version');
      expect(zdroj).not.toMatch(/claude-(sonnet|opus|haiku)-/);
      expect(zdroj).not.toContain('content?.[0]?.text');
      expect(zdroj).toContain(o.maxTokenu);
      expect(zdroj).toContain(o.cas);
      // Neúspěch se nezamlčí: funkce s ním něco udělá (vrátí chybu, nebo ji vyhodí dalšímu v pořadí).
      expect(zdroj).toContain('if (!odpoved.ok)');
    });
  }

  it('count-bottles a analyze-reviews vracejí při neúspěchu 502 s důvodem; uzávěrka důvod vyhodí (čte další AI)', () => {
    for (const jmeno of ['count-bottles', 'analyze-reviews']) {
      expect(funkce(jmeno)).toMatch(/if \(!odpoved\.ok\) \{\s+return new Response\(\s+JSON\.stringify\(\{ error: odpoved\.chyba \}\),\s+\{ status: 502,/);
    }
    expect(funkce('parse-uzaverka-image')).toContain('if (!odpoved.ok) throw new Error(odpoved.chyba);');
  });
});
