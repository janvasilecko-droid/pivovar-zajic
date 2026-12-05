// 🤖 AI služby: seznam modelů (scripts/lib/aiSluzby.mjs) a týdenní kontrola klíčů a modelů
// (scripts/zkontroluj-ai-sluzby.mjs). Dvě věci se tu hlídají:
//  1. seznam modelů odpovídá kódu — model ve funkci, který v seznamu není (nebo naopak), shodí test;
//  2. kontrola pozná neplatný klíč a vypnutý model, nic neplaší zbytečně a NIKDY nevypíše klíč.
// Síť je napodobenina — žádný dotaz nikam neodejde a žádný skutečný klíč se nepoužívá.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  bezKomentaru, jeZapsane, jmenaModeluVeZdroji, sluzbaModelu,
  JINA_JMENA, KORENY_ZDROJU, MODELY, NASTAVENI_BIBLE_S_MODELEM, SLUZBY,
  // @ts-expect-error — seznam je čistý JavaScript bez typů (čte ho i skript v GitHub Actions)
} from '../../scripts/lib/aiSluzby.mjs';
import {
  bezKlicu, modelyZNastaveniBible, nactiKlice, souhrn, vyrobDotaz, zkontrolujAiSluzby,
  // @ts-expect-error — skript kontroly je čistý JavaScript bez typů
} from '../../scripts/zkontroluj-ai-sluzby.mjs';

const KOREN = resolve(__dirname, '../..');
const cti = (cesta: string) => readFileSync(join(KOREN, cesta), 'utf8');

type Model = { sluzba: string; model: string; druh: 'pevny' | 'preferovany' | 'skupina'; skupina?: string; soubory: string[]; kcemu: string; kdyzZmizi: string; nastaveni?: string };
type Sluzba = { nazev: string; klic: string; kcemu: string; sprava: string };
type Radek = { uroven: 'chyba' | 'neovereno' | 'ok' | 'info'; text: string };
type VysledekSluzby = { id: string; stav: 'ok' | 'chyba' | 'neovereno'; radky: Radek[] };

// ---------------------------------------------------------------------------
// 1) Seznam modelů × kód
// ---------------------------------------------------------------------------

function zdroje(dir: string, out: string[] = []): string[] {
  for (const jmeno of readdirSync(join(KOREN, dir))) {
    if (jmeno === 'node_modules' || jmeno.startsWith('.')) continue;
    const cesta = `${dir}/${jmeno}`;
    if (statSync(join(KOREN, cesta)).isDirectory()) { if (jmeno !== 'tests') zdroje(cesta, out); continue; }
    if (/\.(ts|py)$/.test(jmeno) && !/\.test\.ts$/.test(jmeno) && !/^test_/.test(jmeno)) out.push(cesta);
  }
  return out;
}
const VSECHNY_ZDROJE: string[] = (KORENY_ZDROJU as string[]).flatMap((k) => zdroje(k));
const jmenaV = (soubor: string): string[] => jmenaModeluVeZdroji(cti(soubor), soubor.endsWith('.py'));

describe('seznam modelů odpovídá kódu', () => {
  it('prohledává zdroje funkcí hlavního projektu, bible i zpracování knih', () => {
    expect(VSECHNY_ZDROJE.length).toBeGreaterThan(40);
    for (const musi of ['supabase/functions/parse-order-text/index.ts', 'bible/supabase/functions/_shared/chat.ts', 'scripts/bible/zpracuj.py']) {
      expect(VSECHNY_ZDROJE).toContain(musi);
    }
  });

  it('každé jméno modelu v kódu je v seznamu (MODELY) nebo má důvod, proč tam není (JINA_JMENA)', () => {
    const nezapsane: string[] = [];
    for (const soubor of VSECHNY_ZDROJE) {
      for (const jmeno of jmenaV(soubor)) if (!jeZapsane(soubor, jmeno)) nezapsane.push(`${soubor}: ${jmeno}`);
    }
    // Když tohle spadne: doplň model do scripts/lib/aiSluzby.mjs — jinak ho týdenní kontrola nehlídá.
    expect(nezapsane).toEqual([]);
  });

  it('každý řádek seznamu v kódu opravdu je (žádný zapomenutý model po výměně)', () => {
    const zastarale: string[] = [];
    for (const m of MODELY as Model[]) {
      expect(m.soubory.length).toBeGreaterThan(0);
      for (const soubor of m.soubory) {
        if (!existsSync(join(KOREN, soubor))) { zastarale.push(`${m.model}: soubor ${soubor} neexistuje`); continue; }
        if (!bezKomentaru(cti(soubor), soubor.endsWith('.py')).includes(m.model)) zastarale.push(`${m.model}: v ${soubor} není`);
      }
    }
    for (const j of JINA_JMENA as { soubor: string; jmena: string[]; proc: string }[]) {
      expect(j.proc.length).toBeGreaterThan(10);
      const nalezena = existsSync(join(KOREN, j.soubor)) ? jmenaV(j.soubor) : [];
      for (const jmeno of j.jmena) if (!nalezena.includes(jmeno)) zastarale.push(`JINA_JMENA ${jmeno}: v ${j.soubor} není`);
    }
    expect(zastarale).toEqual([]);
  });

  it('řádky seznamu jsou úplné: služba existuje, druh je známý, skupina má jméno, popis pro člověka nechybí', () => {
    for (const m of MODELY as Model[]) {
      expect(Object.keys(SLUZBY), m.model).toContain(m.sluzba);
      expect(['pevny', 'preferovany', 'skupina'], m.model).toContain(m.druh);
      if (m.druh === 'skupina') expect(m.skupina, m.model).toBeTruthy();
      expect(m.kcemu.length, m.model).toBeGreaterThan(10);
      expect(m.kdyzZmizi.length, m.model).toBeGreaterThan(10);
    }
    const dvojice = (MODELY as Model[]).map((m) => `${m.sluzba}|${m.model}`);
    expect(new Set(dvojice).size).toBe(dvojice.length);
  });

  it('klíče služeb jsou ty, které kód opravdu čte z app_secrets, a správa má adresu', () => {
    const vsechno = VSECHNY_ZDROJE.map(cti).join('\n');
    for (const [id, s] of Object.entries(SLUZBY as Record<string, Sluzba>)) {
      expect(vsechno, id).toContain(s.klic);
      expect(s.sprava, id).toMatch(/^https:\/\/[a-z0-9.-]+\//);
      expect(s.kcemu.length, id).toBeGreaterThan(10);
    }
    // Do kontroly nepatří nic jiného než klíče AI služeb (heslo e-mailu, tajemství cronu…).
    expect(Object.values(SLUZBY as Record<string, Sluzba>).map((s) => s.klic).sort()).toEqual([
      'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_VISION_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY',
    ]);
  });

  it('nastavení bible s modelem jsou ta, která zakládají migrace bible', () => {
    const migrace = readdirSync(join(KOREN, 'bible/supabase/migrations')).map((f) => cti(`bible/supabase/migrations/${f}`)).join('\n');
    const vMigracich = [...new Set([...migrace.matchAll(/\('(model_[a-z_]+)',\s*'"/g)].map((m) => m[1]))].sort();
    expect([...(NASTAVENI_BIBLE_S_MODELEM as string[])].sort()).toEqual(vMigracich);
  });
});

describe('hledání jmen modelů ve zdroji', () => {
  it('najde jméno v řetězci, v adrese i v seznamu; jméno s výrobcem a „:free"', () => {
    const zdroj = `
      const HLAVNI = "gemini-3.5-flash";
      const url = \`https://x.example/v1beta/models/gemini-9-flash:generateContent?key=\${k}\`;
      const SEZNAM = ["meta-llama/llama-4-scout-17b-16e-instruct", "thinkingmachines/inkling:free", 'open-mistral-nemo'];
      form.append("model", "gpt-4o-transcribe");
    `;
    expect(jmenaModeluVeZdroji(zdroj).sort()).toEqual([
      'gemini-3.5-flash', 'gemini-9-flash', 'gpt-4o-transcribe', 'llama-4-scout-17b-16e-instruct', 'open-mistral-nemo', 'thinkingmachines/inkling:free',
    ]);
  });

  it('jméno jen v komentáři není závislost; adresa s // v řetězci komentář není', () => {
    const zdroj = `
      // dřív tu byl "claude-sonnet-4-5-20250929"
      /* a taky gpt-4o-mini */
      const u = "https://api.example.com/v1/x"; const m = "gpt-4o";
    `;
    expect(jmenaModeluVeZdroji(zdroj)).toEqual(['gpt-4o']);
    expect(bezKomentaru(zdroj)).toContain('https://api.example.com/v1/x');
  });

  it('Python: komentář # a dokumentační řetězec se nepočítají; název souboru není model', () => {
    const zdroj = `
"""Dřív claude-opus-4-1."""
import x  # claude-haiku-4-5 už ne
model = str(nastaveni.get('model_ocr') or 'claude-haiku-5-5')
`;
    expect(jmenaModeluVeZdroji(zdroj, true)).toEqual(['claude-haiku-5-5']);
    expect(jmenaModeluVeZdroji('import { a } from "../_shared/gemini-cteni.ts";')).toEqual([]);
  });

  it('jeZapsane: jméno platí jen pro soubor, u kterého je v seznamu; neznámé jméno neprojde', () => {
    const objednavky = 'supabase/functions/parse-order-text/index.ts';
    const diktovani = 'supabase/functions/transcribe-audio/index.ts';
    expect(jeZapsane(diktovani, 'gpt-4o-transcribe')).toBe(true);
    // Zapsané u jiného souboru nestačí — nové místo v kódu musí do seznamu taky.
    expect(jeZapsane(objednavky, 'gpt-4o-transcribe')).toBe(false);
    expect(jeZapsane(diktovani, 'gpt-9-neznamy')).toBe(false);
    expect(jeZapsane('supabase/functions/novy-soubor/index.ts', 'gemini-3.5-flash')).toBe(false);
    // Jméno s výrobcem pokrývá i holé jméno, které hledání ve zdroji najde; „:free" taky.
    expect(jeZapsane(objednavky, 'gpt-oss-120b')).toBe(true);
    expect(jeZapsane(objednavky, 'openai/gpt-oss-120b')).toBe(true);
    expect(jeZapsane(objednavky, 'gemma-4-31b-it')).toBe(true);
    expect(jeZapsane(objednavky, 'google/gemma-4-31b-it:free')).toBe(true);
    expect(jeZapsane(objednavky, 'oss-120b')).toBe(false);
    // Jméno s důvodem (JINA_JMENA) platí zase jen pro svůj soubor.
    expect(jeZapsane(objednavky, 'llama-4')).toBe(true);
    expect(jeZapsane(diktovani, 'llama-4')).toBe(false);
  });

  it('ke které službě model patří (modely z nastavení bible)', () => {
    expect(sluzbaModelu('claude-opus-5-5')).toBe('anthropic');
    expect(sluzbaModelu('text-embedding-3-large')).toBe('openai');
    expect(sluzbaModelu('gpt-4o')).toBe('openai');
    expect(sluzbaModelu('gemini-3.5-flash')).toBe('gemini');
    expect(sluzbaModelu('neco-jineho')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2) Kontrola nad napodobeninou sítě
// ---------------------------------------------------------------------------

type Odpoved = { status: number; telo?: unknown; hodit?: string };
type Volani = { url: string; metoda: string; hlavicky: Record<string, string>; telo: string | null };
type Pravidlo = [string | RegExp, Odpoved | Odpoved[]];

/** Napodobenina sítě: první pravidlo, které sedí na adresu. Pole odpovědí se vydává postupně (poslední se opakuje). */
function sit(pravidla: Pravidlo[]) {
  const volani: Volani[] = [];
  const pauzy: number[] = [];
  const fetchFn = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    volani.push({ url, metoda: init?.method ?? 'GET', hlavicky: { ...(init?.headers ?? {}) }, telo: init?.body ?? null });
    const pravidlo = pravidla.find(([vzor]) => (typeof vzor === 'string' ? url.includes(vzor) : vzor.test(url)));
    if (!pravidlo) throw new Error(`napodobenina sítě nezná adresu ${url}`);
    const o = Array.isArray(pravidlo[1]) ? (pravidlo[1].length > 1 ? pravidlo[1].shift()! : pravidlo[1][0]) : pravidlo[1];
    if (o.hodit) { const e = new Error('spojení selhalo na tajné adrese'); e.name = o.hodit; throw e; }
    return { status: o.status, json: async () => { if (o.telo === undefined) throw new Error('prázdná odpověď'); return o.telo; } };
  };
  const dotaz = vyrobDotaz(fetchFn, async (ms: number) => { pauzy.push(ms); });
  return { dotaz, volani, pauzy };
}

const TAJNE: Record<string, string> = {
  GEMINI_API_KEY: 'tajny-gemini-AAAA1111', ANTHROPIC_API_KEY: 'tajny-anthropic-BBBB2222', OPENAI_API_KEY: 'tajny-openai-CCCC3333',
  GROQ_API_KEY: 'tajny-groq-DDDD4444', MISTRAL_API_KEY: 'tajny-mistral-EEEE5555', OPENROUTER_API_KEY: 'tajny-openrouter-FFFF6666',
  GOOGLE_VISION_API_KEY: 'tajny-vision-GGGG7777',
};
const klice = (bez: string[] = []) => new Map(Object.entries(TAJNE).filter(([k]) => !bez.includes(k)));

/** Malý vymyšlený seznam modelů — zkoušky tak nezávisí na tom, co je zrovna v opravdovém seznamu. */
const MALY_SEZNAM: Model[] = [
  { sluzba: 'gemini', model: 'gemini-hlavni', druh: 'pevny', soubory: ['funkce/cteni.ts'], kcemu: 'hlavní čtení objednávek', kdyzZmizi: 'čtou zálohy' },
  { sluzba: 'anthropic', model: 'claude-pevny', druh: 'pevny', soubory: ['funkce/pocitani.ts', 'funkce/uzaverka.ts'], kcemu: 'počítání z fotky', kdyzZmizi: 'počítání skončí chybou' },
  { sluzba: 'openai', model: 'gpt-pevny', druh: 'pevny', soubory: ['funkce/diktovani.ts'], kcemu: 'diktování hlasem', kdyzZmizi: 'diktování skončí chybou' },
  { sluzba: 'groq', model: 'llama-oblibena', druh: 'preferovany', soubory: ['funkce/cteni.ts'], kcemu: 'záloha čtení', kdyzZmizi: 'vezme se jiný' },
  { sluzba: 'mistral', model: 'mistral-prvni', druh: 'skupina', skupina: 'čtení objednávek', soubory: ['funkce/cteni.ts'], kcemu: 'záloha čtení', kdyzZmizi: 'záloha přes Mistral nečte' },
  { sluzba: 'mistral', model: 'mistral-druhy-latest', druh: 'skupina', skupina: 'čtení objednávek', soubory: ['funkce/cteni.ts'], kcemu: 'záloha čtení', kdyzZmizi: 'záloha přes Mistral nečte' },
  { sluzba: 'openrouter', model: 'vyrobce/oblibeny:free', druh: 'preferovany', soubory: ['funkce/cteni.ts'], kcemu: 'záloha čtení', kdyzZmizi: 'vezme se jiný bezplatný' },
];

/** Svět, kde všechno funguje. `zmeny` se zkoušejí PŘED zdravými odpověďmi. */
const zdravySvet = (zmeny: Pravidlo[] = []): Pravidlo[] => [
  ...zmeny,
  ['generativelanguage.googleapis.com/v1beta/models', { status: 200, telo: { models: [{ name: 'models/gemini-hlavni' }, { name: 'models/gemini-jiny' }] } }],
  [/api\.anthropic\.com\/v1\/models\?/, { status: 200, telo: { data: [{ type: 'model', id: 'claude-pevny' }, { type: 'model', id: 'claude-jiny' }], has_more: false, last_id: 'claude-jiny' } }],
  [/api\.anthropic\.com\/v1\/models\//, { status: 404, telo: { type: 'error', error: { type: 'not_found_error' } } }],
  [/api\.openai\.com\/v1\/models$/, { status: 200, telo: { object: 'list', data: [{ id: 'gpt-pevny' }, { id: 'gpt-jiny' }] } }],
  [/api\.openai\.com\/v1\/models\//, { status: 404, telo: { error: { code: 'model_not_found' } } }],
  ['api.groq.com/openai/v1/models', { status: 200, telo: { data: [{ id: 'llama-oblibena', active: true }, { id: 'llama-jina', active: true }] } }],
  ['api.mistral.ai/v1/models', { status: 200, telo: { object: 'list', data: [{ id: 'mistral-prvni' }, { id: 'mistral-druhy-2511', aliases: ['mistral-druhy-latest'] }] } }],
  ['openrouter.ai/api/v1/key', { status: 200, telo: { data: { label: 'klíč', is_free_tier: true } } }],
  ['openrouter.ai/api/v1/models', { status: 200, telo: { data: [{ id: 'vyrobce/oblibeny:free' }, { id: 'vyrobce/placeny' }] } }],
  ['vision.googleapis.com/v1/images:annotate', { status: 200, telo: {} }],
];

async function zkontroluj(zmeny: Pravidlo[] = [], volby: { klice?: Map<string, string>; modely?: Model[]; modelyBible?: Model[] } = {}) {
  const s = sit(zdravySvet(zmeny));
  const pouziteKlice = volby.klice ?? klice();
  const vysledky: VysledekSluzby[] = await zkontrolujAiSluzby({ dotaz: s.dotaz, klice: pouziteKlice, modely: volby.modely ?? MALY_SEZNAM, modelyBible: volby.modelyBible ?? [] });
  const sh: { kod: number; radky: string[]; otisk: string } = souhrn({ vysledky, tajne: [...pouziteKlice.values()] });
  const sluzba = (id: string) => vysledky.find((v) => v.id === id)!;
  return { ...s, vysledky, souhrn: sh, sluzba, text: sh.radky.join('\n') };
}

describe('kontrola AI služeb — všechno funguje', () => {
  it('sedm služeb v pořádku, kód 0 a jedna věta navrch', async () => {
    const v = await zkontroluj();
    expect(v.vysledky.map((s) => `${s.id}:${s.stav}`)).toEqual(['gemini:ok', 'anthropic:ok', 'openai:ok', 'groq:ok', 'mistral:ok', 'openrouter:ok', 'vision:ok']);
    expect(v.souhrn.kod).toBe(0);
    expect(v.souhrn.radky[0]).toContain('AI služby v pořádku');
    expect(v.souhrn.radky[0]).toContain('ověřeno 7 služeb');
    expect(v.text).toContain('`gemini-hlavni`');
    expect(v.text).not.toMatch(/🚨|⚠️/);
    expect(v.pauzy).toEqual([]);
  });

  it('nevolá žádnou AI: jen seznamy modelů, klíč OpenRouteru a prázdný dotaz na Vision', async () => {
    const v = await zkontroluj();
    for (const d of v.volani) {
      expect(d.url, d.url).not.toMatch(/generateContent|\/messages|chat\/completions|embeddings|transcriptions|responses/);
      if (d.metoda !== 'GET') {
        expect(d.url).toBe('https://vision.googleapis.com/v1/images:annotate');
        expect(JSON.parse(d.telo!)).toEqual({ requests: [] });
      }
    }
    expect(v.volani.filter((d) => d.metoda !== 'GET')).toHaveLength(1);
  });

  it('klíč jde jen v hlavičce a jen na adresu služby, které patří — nikdy do adresy', async () => {
    const v = await zkontroluj([[/api\.anthropic\.com\/v1\/models\//, { status: 200, telo: { id: 'x' } }]], {
      modely: [...MALY_SEZNAM, { sluzba: 'anthropic', model: 'claude-zkraceny', druh: 'pevny', soubory: ['f.ts'], kcemu: 'cokoli dalšího', kdyzZmizi: 'něco přestane' }],
    });
    const komu: Record<string, string> = {
      GEMINI_API_KEY: 'generativelanguage.googleapis.com', ANTHROPIC_API_KEY: 'api.anthropic.com', OPENAI_API_KEY: 'api.openai.com',
      GROQ_API_KEY: 'api.groq.com', MISTRAL_API_KEY: 'api.mistral.ai', OPENROUTER_API_KEY: 'openrouter.ai', GOOGLE_VISION_API_KEY: 'vision.googleapis.com',
    };
    const dostali = new Set<string>();
    for (const d of v.volani) {
      const hostitel = new URL(d.url).hostname;
      for (const [jmeno, hodnota] of Object.entries(TAJNE)) {
        expect(d.url, `${jmeno} v adrese`).not.toContain(hodnota);
        expect(d.telo ?? '', `${jmeno} v těle`).not.toContain(hodnota);
        if (Object.values(d.hlavicky).some((h) => h.includes(hodnota))) {
          expect(hostitel, `${jmeno} poslán jinam`).toBe(komu[jmeno]);
          dostali.add(jmeno);
        }
      }
    }
    expect([...dostali].sort()).toEqual(Object.keys(TAJNE).sort());
    // Veřejný seznam OpenRouteru se čte bez klíče.
    expect(v.volani.find((d) => d.url === 'https://openrouter.ai/api/v1/models')!.hlavicky).toEqual({});
  });
});

describe('kontrola AI služeb — klíč', () => {
  it('neplatný klíč (401) je nález s odkazem, kde vzít nový a kam ho uložit', async () => {
    const v = await zkontroluj([[/api\.openai\.com\/v1\/models$/, { status: 401, telo: { error: { message: `Incorrect API key provided: tajny-op*****3333 a celý ${TAJNE.OPENAI_API_KEY}`, code: 'invalid_api_key' } } }]]);
    expect(v.sluzba('openai').stav).toBe('chyba');
    expect(v.souhrn.kod).toBe(1);
    const radek = v.sluzba('openai').radky[0].text;
    expect(radek).toContain('🚨 **OpenAI**');
    expect(radek).toContain('HTTP 401');
    expect(radek).toContain('https://platform.openai.com/api-keys');
    expect(radek).toContain('`OPENAI_API_KEY`');
    expect(radek).toContain('supabase.com/dashboard/project/');
    // Ostatní služby tím netrpí.
    expect(v.vysledky.filter((s) => s.stav === 'ok')).toHaveLength(6);
  });

  it('do výstupu se nedostane klíč ani text odpovědi služby — ani když ho služba v chybě vrátí', async () => {
    const ozvena = (klic: string) => ({ error: { message: `Bad key ${klic}`, details: [{ reason: `LEAK_${klic}` }], type: klic } });
    const v = await zkontroluj([
      ['generativelanguage', { status: 403, telo: ozvena(TAJNE.GEMINI_API_KEY) }],
      [/api\.anthropic\.com\/v1\/models\?/, { status: 401, telo: ozvena(TAJNE.ANTHROPIC_API_KEY) }],
      [/api\.openai\.com\/v1\/models$/, { status: 401, telo: ozvena(TAJNE.OPENAI_API_KEY) }],
      ['api.groq.com', { status: 403, telo: ozvena(TAJNE.GROQ_API_KEY) }],
      ['api.mistral.ai', { status: 401, telo: ozvena(TAJNE.MISTRAL_API_KEY) }],
      ['openrouter.ai/api/v1/key', { status: 401, telo: ozvena(TAJNE.OPENROUTER_API_KEY) }],
      ['vision.googleapis.com', { status: 403, telo: ozvena(TAJNE.GOOGLE_VISION_API_KEY) }],
    ]);
    expect(v.vysledky.every((s) => s.stav === 'chyba')).toBe(true);
    const vsechno = JSON.stringify(v.souhrn) + JSON.stringify(v.vysledky);
    for (const hodnota of Object.values(TAJNE)) expect(vsechno).not.toContain(hodnota);
    expect(vsechno).not.toContain('Bad key');
    expect(vsechno).not.toContain('LEAK_');
    expect(vsechno).not.toContain('tajny-');
  });

  it('chybějící řádek v app_secrets je nález se jménem řádku; služba se vůbec nevolá', async () => {
    const v = await zkontroluj([], { klice: klice(['GROQ_API_KEY']) });
    expect(v.sluzba('groq').stav).toBe('chyba');
    expect(v.sluzba('groq').radky[0].text).toContain('chybí řádek `GROQ_API_KEY`');
    expect(v.volani.some((d) => d.url.includes('api.groq.com'))).toBe(false);
    expect(v.souhrn.kod).toBe(1);
  });

  it('Google: neplatný klíč pozná podle kódu důvodu (HTTP 400), vypnutou službu podle 403 s kódem', async () => {
    const neplatny = { error: { code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
    const a = await zkontroluj([['generativelanguage', { status: 400, telo: neplatny }], ['vision.googleapis.com', { status: 400, telo: neplatny }]]);
    expect(a.sluzba('gemini').radky[0].text).toContain('klíč je neplatný');
    expect(a.sluzba('vision').radky[0].text).toContain('klíč je neplatný');

    const b = await zkontroluj([['vision.googleapis.com', { status: 403, telo: { error: { details: [{ reason: 'BILLING_DISABLED' }] } } }]]);
    expect(b.sluzba('vision').stav).toBe('chyba');
    expect(b.sluzba('vision').radky[0].text).toContain('HTTP 403, BILLING_DISABLED');
  });

  it('Vision: prázdný dotaz s platným klíčem smí skončit 200 i 400 bez důvodu „klíč"; jiná odpověď = nešlo ověřit', async () => {
    const spatnyDotaz = await zkontroluj([['vision.googleapis.com', { status: 400, telo: { error: { status: 'INVALID_ARGUMENT', details: [] } } }]]);
    expect(spatnyDotaz.sluzba('vision').stav).toBe('ok');
    const jinam = await zkontroluj([['vision.googleapis.com', { status: 404, telo: {} }]]);
    expect(jinam.sluzba('vision').stav).toBe('neovereno');
    expect(jinam.souhrn.kod).toBe(2);
  });

  it('OpenAI: klíč bez práva číst seznam modelů (403) není „neplatný klíč", jen nejde ověřit', async () => {
    const v = await zkontroluj([[/api\.openai\.com\/v1\/models$/, { status: 403, telo: { error: { message: 'Missing scopes' } } }]]);
    expect(v.sluzba('openai').stav).toBe('neovereno');
    expect(v.sluzba('openai').radky[0].text).toContain('nemá právo číst seznam modelů');
  });

  it('Anthropic: problém s platbou (402) je nález', async () => {
    const v = await zkontroluj([[/api\.anthropic\.com\/v1\/models\?/, { status: 402, telo: { type: 'error' } }]]);
    expect(v.sluzba('anthropic').stav).toBe('chyba');
    expect(v.sluzba('anthropic').radky[0].text).toContain('problém s platbou');
  });
});

describe('kontrola AI služeb — modely', () => {
  it('pevný model, který služba nenabízí, je nález: co nefunguje, co se děje a ve kterých souborech je', async () => {
    const v = await zkontroluj([[/api\.anthropic\.com\/v1\/models\?/, { status: 200, telo: { data: [{ id: 'claude-jiny' }], has_more: false } }]]);
    expect(v.sluzba('anthropic').stav).toBe('chyba');
    const radek = v.sluzba('anthropic').radky[0].text;
    expect(radek).toContain('model `claude-pevny` služba už nenabízí');
    expect(radek).toContain('počítání z fotky');
    expect(radek).toContain('počítání skončí chybou');
    expect(radek).toContain('`funkce/pocitani.ts`, `funkce/uzaverka.ts`');
    expect(radek).toContain('scripts/lib/aiSluzby.mjs');
    expect(v.souhrn.kod).toBe(1);
    // Zeptal se i na samotný model (služba může znát zkrácené jméno).
    expect(v.volani.some((d) => d.url === 'https://api.anthropic.com/v1/models/claude-pevny')).toBe(true);
  });

  it('model mimo seznam, který služba na přímý dotaz zná (zkrácené jméno), je v pořádku', async () => {
    const v = await zkontroluj([
      [/api\.anthropic\.com\/v1\/models\?/, { status: 200, telo: { data: [{ id: 'claude-pevny-20260101' }], has_more: false } }],
      ['api.anthropic.com/v1/models/claude-pevny', { status: 200, telo: { id: 'claude-pevny-20260101' } }],
    ]);
    expect(v.sluzba('anthropic').stav).toBe('ok');
  });

  it('když služba na dotaz na jeden model neodpoví, není to „model zmizel" — jen nešlo ověřit', async () => {
    const v = await zkontroluj([
      [/api\.openai\.com\/v1\/models$/, { status: 200, telo: { data: [{ id: 'gpt-jiny' }] } }],
      [/api\.openai\.com\/v1\/models\//, { status: 500, telo: {} }],
    ]);
    expect(v.sluzba('openai').stav).toBe('neovereno');
    expect(v.sluzba('openai').radky[0].text).toContain('model `gpt-pevny` nešlo ověřit');
    expect(v.souhrn.kod).toBe(2);
  });

  it('seznam modelů po stránkách: Gemini (nextPageToken) i Anthropic (after_id) se dočtou do konce', async () => {
    const v = await zkontroluj([
      [/generativelanguage.*pageToken=dal%C5%A1%C3%AD/, { status: 200, telo: { models: [{ name: 'models/gemini-hlavni' }] } }],
      ['generativelanguage', { status: 200, telo: { models: [{ name: 'models/gemini-jiny' }], nextPageToken: 'další' } }],
      [/api\.anthropic\.com\/v1\/models\?.*after_id=claude-jiny/, { status: 200, telo: { data: [{ id: 'claude-pevny' }], has_more: false } }],
      [/api\.anthropic\.com\/v1\/models\?/, { status: 200, telo: { data: [{ id: 'claude-jiny' }], has_more: true, last_id: 'claude-jiny' } }],
    ]);
    expect(v.sluzba('gemini').stav).toBe('ok');
    expect(v.sluzba('anthropic').stav).toBe('ok');
    expect(v.volani.filter((d) => d.url.includes('generativelanguage'))).toHaveLength(2);
    expect(v.volani.filter((d) => /api\.anthropic\.com\/v1\/models\?/.test(d.url))).toHaveLength(2);
  });

  it('skupina (Mistral): stačí jedno funkční jméno — i jako přezdívka; žádné = nález', async () => {
    const prezdivka = await zkontroluj([['api.mistral.ai', { status: 200, telo: { data: [{ id: 'mistral-druhy-2511', aliases: ['mistral-druhy-latest'] }] } }]]);
    expect(prezdivka.sluzba('mistral').stav).toBe('ok');
    const zadne = await zkontroluj([['api.mistral.ai', { status: 200, telo: { data: [{ id: 'mistral-uplne-jiny' }] } }]]);
    expect(zadne.sluzba('mistral').stav).toBe('chyba');
    expect(zadne.sluzba('mistral').radky[0].text).toContain('žádný z modelů pro „čtení objednávek"');
    expect(zadne.sluzba('mistral').radky[0].text).toContain('`mistral-prvni`, `mistral-druhy-latest`');
  });

  it('preferovaný model, který z nabídky zmizel, se jen vypíše (funkce bere jiný) — kód zůstává 0', async () => {
    const v = await zkontroluj([
      ['api.groq.com', { status: 200, telo: { data: [{ id: 'llama-jina', active: true }, { id: 'llama-oblibena', active: false }] } }],
      ['openrouter.ai/api/v1/models', { status: 200, telo: { data: [{ id: 'vyrobce/novy:free' }] } }],
    ]);
    expect(v.sluzba('groq').stav).toBe('ok');
    expect(v.sluzba('groq').radky.map((r) => r.uroven)).toEqual(['ok', 'info']);
    expect(v.sluzba('groq').radky[1].text).toContain('`llama-oblibena`');
    expect(v.sluzba('openrouter').radky[1].text).toContain('`vyrobce/oblibeny:free`');
    expect(v.souhrn.kod).toBe(0);
  });

  it('služba, ze které si funkce vybírá, s prázdnou nabídkou = nález (Groq bez modelů, OpenRouter bez bezplatných)', async () => {
    const v = await zkontroluj([
      ['api.groq.com', { status: 200, telo: { data: [{ id: 'llama-oblibena', active: false }] } }],
      ['openrouter.ai/api/v1/models', { status: 200, telo: { data: [{ id: 'vyrobce/placeny' }] } }],
    ]);
    expect(v.sluzba('groq').stav).toBe('chyba');
    expect(v.sluzba('groq').radky[0].text).toContain('nenabízí žádný model');
    expect(v.sluzba('openrouter').stav).toBe('chyba');
    expect(v.sluzba('openrouter').radky[0].text).toContain('žádný bezplatný model');
  });

  it('model z nastavení bible se ověřuje jako pevný a nález řekne, že je v nastavení bible', async () => {
    const zBible: Model = { sluzba: 'anthropic', model: 'claude-z-nastaveni', druh: 'pevny', soubory: [], nastaveni: 'model_odpovedi', kcemu: 'bible — nastavení `model_odpovedi`', kdyzZmizi: 'chat přestane fungovat' };
    const v = await zkontroluj([], { modelyBible: [zBible] });
    expect(v.sluzba('anthropic').stav).toBe('chyba');
    expect(v.sluzba('anthropic').radky[0].text).toContain('model `claude-z-nastaveni` služba už nenabízí');
    expect(v.sluzba('anthropic').radky[0].text).toContain('nastavení bible `model_odpovedi`');
    // Stejný model v kódu i v nastavení se ověřuje jednou a je v pořádku.
    const stejny = await zkontroluj([], { modelyBible: [{ ...zBible, model: 'claude-pevny' }] });
    expect(stejny.sluzba('anthropic').stav).toBe('ok');
  });
});

describe('kontrola AI služeb — když služba zrovna neodpovídá', () => {
  it('výpadek (503) se zkusí třikrát s pauzami; když trvá, je to „nešlo ověřit" a kód 2 — ne nález', async () => {
    const v = await zkontroluj([['api.mistral.ai', { status: 503, telo: {} }]]);
    expect(v.sluzba('mistral').stav).toBe('neovereno');
    expect(v.sluzba('mistral').radky[0].text).toContain('⚠️ **Mistral** — nešlo ověřit');
    expect(v.sluzba('mistral').radky[0].text).toContain('HTTP 503');
    expect(v.volani.filter((d) => d.url.includes('api.mistral.ai'))).toHaveLength(3);
    expect(v.pauzy).toEqual([2000, 8000]);
    expect(v.souhrn.kod).toBe(2);
  });

  it('krátký výpadek, který další pokus přejde, není vidět', async () => {
    const v = await zkontroluj([['api.groq.com', [{ status: 429, telo: {} }, { status: 200, telo: { data: [{ id: 'llama-oblibena', active: true }] } }]]]);
    expect(v.sluzba('groq').stav).toBe('ok');
    expect(v.pauzy).toEqual([2000]);
    expect(v.souhrn.kod).toBe(0);
  });

  it('chyba sítě: do výstupu jde jen druh chyby, ne její text', async () => {
    const v = await zkontroluj([['api.groq.com', { status: 0, hodit: 'TimeoutError' }]]);
    expect(v.sluzba('groq').stav).toBe('neovereno');
    expect(v.sluzba('groq').radky[0].text).toContain('síť: TimeoutError');
    expect(v.text).not.toContain('tajné adrese');
  });

  it('nález má přednost před „nešlo ověřit" (kód 1) a je v souhrnu první', async () => {
    const v = await zkontroluj([['api.mistral.ai', { status: 503, telo: {} }], [/api\.openai\.com\/v1\/models$/, { status: 401, telo: {} }]]);
    expect(v.souhrn.kod).toBe(1);
    expect(v.souhrn.radky[0]).toContain('🚨 **OpenAI**');
    expect(v.souhrn.radky[1]).toContain('⚠️ **Mistral**');
    expect(v.souhrn.radky.some((r) => r.includes('AI služby v pořádku'))).toBe(false);
  });
});

describe('klíče z app_secrets a nastavení bible', () => {
  it('čte jen řádky AI klíčů — nic jiného z app_secrets (heslo e-mailu, tajemství cronu)', async () => {
    const s = sit([['/rest/v1/app_secrets', { status: 200, telo: [{ key: 'GEMINI_API_KEY', value: ' abc-klic-1 ' }, { key: 'GROQ_API_KEY', value: '' }, { key: 'OPENAI_API_KEY', value: null }] }]]);
    const v = await nactiKlice({ dotaz: s.dotaz, url: 'https://projekt.example/', servisniKlic: 'servisni-klic-XYZ' });
    expect(v.duvod).toBeNull();
    expect([...v.klice.entries()]).toEqual([['GEMINI_API_KEY', 'abc-klic-1']]);
    const adresa = decodeURIComponent(s.volani[0].url);
    expect(adresa).toContain('https://projekt.example/rest/v1/app_secrets?select=key,value&key=in.(');
    const pozadovane = adresa.split('in.(')[1].replace(')', '').split(',').sort();
    expect(pozadovane).toEqual(Object.values(SLUZBY as Record<string, Sluzba>).map((x) => x.klic).sort());
    expect(adresa).not.toMatch(/EXPORT_EMAIL|WHATSAPP_CRON/);
    expect(s.volani[0].hlavicky).toEqual({ apikey: 'servisni-klic-XYZ', Authorization: 'Bearer servisni-klic-XYZ' });
  });

  it('když tabulka nejde přečíst, kontrola to řekne (kód 2) a žádnou službu nevolá', async () => {
    const s = sit([['/rest/v1/app_secrets', { status: 401, telo: { message: 'Invalid API key' } }]]);
    const v = await nactiKlice({ dotaz: s.dotaz, url: 'https://projekt.example', servisniKlic: 'spatny-servisni-klic' });
    expect(v.klice).toBeNull();
    expect(v.duvod).toContain('HTTP 401');
    const sh = souhrn({ nelzeProvest: `${v.duvod}.`, tajne: ['spatny-servisni-klic'] });
    expect(sh.kod).toBe(2);
    expect(sh.radky[0]).toContain('Kontrolu AI služeb nešlo provést');
    expect(s.volani).toHaveLength(1);
  });

  it('modely z nastavení bible: jen čitelná jména známých řad; divná hodnota se přeskočí', async () => {
    const s = sit([['/rest/v1/bible_nastaveni', { status: 200, telo: [
      { klic: 'model_odpovedi', hodnota: 'claude-opus-5-5' },
      { klic: 'model_prekladu', hodnota: ' claude-sonnet-5-5 ' },
      { klic: 'model_ocr', hodnota: { neco: 1 } },
      { klic: 'model_pomocny', hodnota: 'claude-opus 5 <b>tučně</b>' },
      { klic: 'model_prehledu', hodnota: 'neznama-rada-1' },
    ] }]]);
    const v = await modelyZNastaveniBible({ dotaz: s.dotaz, url: 'https://bible.example/', servisniKlic: 'klic-bible-123' });
    expect(v.duvod).toBeNull();
    expect(v.modely.map((m: Model) => `${m.sluzba}|${m.model}|${m.nastaveni}|${m.druh}`)).toEqual([
      'anthropic|claude-opus-5-5|model_odpovedi|pevny', 'anthropic|claude-sonnet-5-5|model_prekladu|pevny',
    ]);
    const adresa = decodeURIComponent(s.volani[0].url);
    for (const jmeno of NASTAVENI_BIBLE_S_MODELEM as string[]) expect(adresa).toContain(jmeno);
  });

  it('nastavení bible, které nejde přečíst, kontrolu nezastaví — jen se to řekne', async () => {
    const s = sit([['/rest/v1/bible_nastaveni', { status: 500, telo: {} }]]);
    const v = await modelyZNastaveniBible({ dotaz: s.dotaz, url: 'https://bible.example', servisniKlic: 'klic-bible-123' });
    expect(v.modely).toEqual([]);
    expect(v.duvod).toContain('HTTP 500');
  });
});

describe('souhrn a otisk', () => {
  const radek = (uroven: Radek['uroven'], text: string): Radek => ({ uroven, text });
  const sluzba = (id: string, ...radky: Radek[]): VysledekSluzby => ({ id, stav: 'ok', radky });

  it('otisk se mění s nálezem, ne s tím, co je v pořádku — workflow podle něj pozná „pořád totéž"', () => {
    const a = souhrn({ vysledky: [sluzba('x', radek('chyba', '🚨 model A zmizel')), sluzba('y', radek('ok', '✅ v pořádku, 12 modelů'))] });
    const b = souhrn({ vysledky: [sluzba('y', radek('ok', '✅ v pořádku, 15 modelů'), radek('info', 'ℹ️ něco')), sluzba('x', radek('chyba', '🚨 model A zmizel'))] });
    const c = souhrn({ vysledky: [sluzba('x', radek('chyba', '🚨 model B zmizel'))] });
    expect(a.otisk).toBe(b.otisk);
    expect(a.otisk).not.toBe(c.otisk);
    expect(a.otisk).toMatch(/^[0-9a-f]{12}$/);
  });

  it('poznámky jdou na konec a kód nemění', () => {
    const v = souhrn({ vysledky: [sluzba('x', radek('ok', '✅ v pořádku'))], poznamky: ['ℹ️ Bible: ověřeny i modely z nastavení'] });
    expect(v.kod).toBe(0);
    expect(v.radky[v.radky.length - 1]).toContain('Bible');
  });

  it('poslední pojistka: klíč, který by se do textu přece jen dostal, nahradí hvězdičky', () => {
    expect(bezKlicu('chyba u klíče sk-tajny-123456 a znovu sk-tajny-123456', ['sk-tajny-123456', undefined, 'abc'])).toBe('chyba u klíče *** a znovu ***');
    const v = souhrn({ vysledky: [sluzba('x', radek('chyba', '🚨 omylem sk-tajny-123456'))], poznamky: ['a tady taky sk-tajny-123456'], tajne: ['sk-tajny-123456'] });
    expect(JSON.stringify(v)).not.toContain('sk-tajny-123456');
  });
});

describe('opravdový seznam modelů projde kontrolou ve světě, kde služby nabízejí všechno', () => {
  it('každá služba ze seznamu má svou kontrolu a s úplnou nabídkou je výsledek čistý', async () => {
    const modely = MODELY as Model[];
    const nabidka = (sluzba: string) => modely.filter((m) => m.sluzba === sluzba).map((m) => m.model);
    const s = sit([
      ['generativelanguage', { status: 200, telo: { models: nabidka('gemini').map((m) => ({ name: `models/${m}` })) } }],
      [/api\.anthropic\.com\/v1\/models\?/, { status: 200, telo: { data: nabidka('anthropic').map((id) => ({ id })), has_more: false } }],
      [/api\.openai\.com\/v1\/models$/, { status: 200, telo: { data: nabidka('openai').map((id) => ({ id })) } }],
      ['api.groq.com', { status: 200, telo: { data: nabidka('groq').map((id) => ({ id, active: true })) } }],
      ['api.mistral.ai', { status: 200, telo: { data: nabidka('mistral').map((id) => ({ id })) } }],
      ['openrouter.ai/api/v1/key', { status: 200, telo: { data: {} } }],
      ['openrouter.ai/api/v1/models', { status: 200, telo: { data: nabidka('openrouter').map((id) => ({ id })) } }],
      ['vision.googleapis.com', { status: 200, telo: {} }],
    ]);
    const vysledky: VysledekSluzby[] = await zkontrolujAiSluzby({ dotaz: s.dotaz, klice: klice() });
    expect(vysledky.map((v) => v.id)).toEqual(Object.keys(SLUZBY));
    expect(vysledky.filter((v) => v.stav !== 'ok')).toEqual([]);
    expect(vysledky.flatMap((v) => v.radky).filter((r) => r.uroven !== 'ok')).toEqual([]);
    expect(souhrn({ vysledky }).kod).toBe(0);
  });
});

describe('spuštění skriptu a workflow', () => {
  it('mimo GitHub Actions se bez přepínače nespustí (pracuje s klíči majitele) a nikam se nepřipojí', () => {
    const beh = spawnSync(process.execPath, ['scripts/zkontroluj-ai-sluzby.mjs'], {
      cwd: KOREN, encoding: 'utf8',
      // Adresa, která neexistuje: kdyby se skript přece jen připojoval, skončil by jinak než kódem 2 hned.
      env: { PATH: process.env.PATH ?? '', VITE_SUPABASE_URL: 'https://neexistuje.invalid', SUPABASE_SERVICE_ROLE_KEY: 'zkusebni-servisni-klic' },
      timeout: 15_000,
    });
    expect(beh.status).toBe(2);
    expect(beh.stderr).toContain('--mimo-actions');
    expect(beh.stdout).toBe('');
  });

  it('workflow: běží týdně a ručně, čte tajemství z GitHubu, výsledek předává kroku s issue a přepínač mimo Actions nepoužívá', () => {
    const w = cti('.github/workflows/ai-sluzby.yml');
    expect(w).toMatch(/^name: /);
    expect(w).toMatch(/schedule:\s*\n(\s*#.*\n)*\s*- cron: '\d+ \d+ \* \* [0-6]'/);
    expect(w).toContain('workflow_dispatch:');
    expect(w).toContain('issues: write');
    expect(w).toContain('node scripts/zkontroluj-ai-sluzby.mjs');
    expect(w).not.toContain('--mimo-actions');
    expect(w).toContain('SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}');
    expect(w).toContain('VYSLEDEK_SOUBOR');
    // Nález i náprava: issue se zakládá, doplňuje jen při změně a po opravě samo zavírá.
    // Krok s issue běží i po spadlé kontrole (jinak by nález zůstal jen v červeném běhu).
    expect(w).toMatch(/- name: Založit, doplnit nebo zavřít issue\n\s+if: always\(\)/);
    expect(w).toContain('otisk');
    expect(w).toMatch(/state: 'closed'/);
  });
});

// ---------------------------------------------------------------------------
// 3) Krok workflow, který zakládá, doplňuje a zavírá issue — spuštěný nad napodobeninou GitHubu
// ---------------------------------------------------------------------------

type Issue = { number: number; title: string; body: string; state: 'open' | 'closed'; pull_request?: unknown };

/** Skript kroku „Založit, doplnit nebo zavřít issue" vytažený z workflow (odsazení pryč). */
function skriptIssue(): string {
  const w = cti('.github/workflows/ai-sluzby.yml');
  const od = w.indexOf('          script: |\n');
  expect(od).toBeGreaterThan(0);
  return w.slice(od + '          script: |\n'.length).split('\n').map((r) => r.replace(/^ {12}/, '')).join('\n');
}

async function spustIssue(vysledek: { kod: number; radky: string[]; otisk: string } | null, issues: Issue[], komentare: Record<number, string[]> = {}) {
  const udalosti: string[] = [];
  const github = {
    paginate: async (_co: unknown, kde: { issue_number: number }) => (komentare[kde.issue_number] ?? []).map((body) => ({ body })),
    rest: {
      issues: {
        listComments: 'listComments',
        listForRepo: async () => ({ data: issues.filter((i) => i.state === 'open') }),
        createComment: async (p: { issue_number: number; body: string }) => { udalosti.push(`komentář #${p.issue_number}: ${p.body}`); },
        update: async (p: { issue_number: number; state: string }) => { udalosti.push(`stav #${p.issue_number}: ${p.state}`); },
        create: async (p: { title: string; body: string }) => { udalosti.push(`nové issue: ${p.title}\n${p.body}`); },
      },
    },
  };
  const context = { serverUrl: 'https://github.example', repo: { owner: 'majitel', repo: 'pivovar' }, runId: 42 };
  const soubory: Record<string, string> = vysledek ? { '/tmp/vysledek.json': JSON.stringify(vysledek) } : {};
  const require = () => ({ readFileSync: (cesta: string) => { if (!(cesta in soubory)) throw new Error('soubor není'); return soubory[cesta]; } });
  const proces = { env: { VYSLEDEK_SOUBOR: '/tmp/vysledek.json' } };
  // Stejně jako actions/github-script: tělo skriptu je tělo asynchronní funkce.
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>;
  await new AsyncFunction('github', 'context', 'require', 'process', skriptIssue())(github, context, require, proces);
  return udalosti;
}

describe('workflow: issue odpovídá stavu kontroly', () => {
  const NADPIS = 'Kontrola AI služeb: klíč nebo model nefunguje (nebo kontrola neproběhla)';
  const nalez = { kod: 1, radky: ['🚨 **OpenAI** — klíč služba nepřijala (HTTP 401).', '✅ **Groq** — klíč platí.'], otisk: 'aaaaaaaaaaaa' };
  const otevrene = (body: string): Issue => ({ number: 7, title: NADPIS, body, state: 'open' });

  it('v pořádku a žádné otevřené issue: neudělá nic', async () => {
    expect(await spustIssue({ kod: 0, radky: ['✅ AI služby v pořádku'], otisk: 'e3b0c44298fc' }, [])).toEqual([]);
  });

  it('nález a žádné otevřené issue: založí ho se stavem, postupem, odkazem na běh a otiskem', async () => {
    const u = await spustIssue(nalez, [{ number: 3, title: 'Něco jiného', body: '', state: 'open' }]);
    expect(u).toHaveLength(1);
    expect(u[0]).toContain(`nové issue: ${NADPIS}`);
    expect(u[0]).toContain('- 🚨 **OpenAI** — klíč služba nepřijala (HTTP 401).');
    expect(u[0]).toContain('Co s tím');
    expect(u[0]).toContain('https://github.example/majitel/pivovar/actions/runs/42');
    expect(u[0]).toContain('<!-- otisk: aaaaaaaaaaaa -->');
  });

  it('stejný nález jako minule: žádný další komentář (ani když je otisk až v komentáři)', async () => {
    expect(await spustIssue(nalez, [otevrene('text\n<!-- otisk: aaaaaaaaaaaa -->')])).toEqual([]);
    expect(await spustIssue(nalez, [otevrene('text\n<!-- otisk: bbbbbbbbbbbb -->')], { 7: ['poznámka majitele', 'změna\n<!-- otisk: aaaaaaaaaaaa -->'] })).toEqual([]);
  });

  it('nález se změnil: přidá komentář s novým stavem a otiskem, nové issue nezakládá', async () => {
    const u = await spustIssue(nalez, [otevrene('text\n<!-- otisk: bbbbbbbbbbbb -->')], { 7: ['změna\n<!-- otisk: cccccccccccc -->'] });
    expect(u).toHaveLength(1);
    expect(u[0]).toContain('komentář #7: **Stav se změnil**');
    expect(u[0]).toContain('- 🚨 **OpenAI**');
    expect(u[0]).toContain('<!-- otisk: aaaaaaaaaaaa -->');
  });

  it('kontrola zase prošla: napíše to a issue zavře; cizí issue a pull requesty nechá být', async () => {
    const u = await spustIssue({ kod: 0, radky: ['✅ AI služby v pořádku'], otisk: 'e3b0c44298fc' }, [
      { number: 3, title: 'Něco jiného', body: '', state: 'open' },
      { number: 5, title: NADPIS, body: '', state: 'open', pull_request: {} },
      otevrene('text\n<!-- otisk: aaaaaaaaaaaa -->'),
    ]);
    expect(u).toEqual(['komentář #7: ✅ Kontrola znovu prošla (https://github.example/majitel/pivovar/actions/runs/42) — zavírám.', 'stav #7: closed']);
  });

  it('skript spadl dřív, než zapsal výsledek: issue vznikne i tak', async () => {
    const u = await spustIssue(null, []);
    expect(u).toHaveLength(1);
    expect(u[0]).toContain(`nové issue: ${NADPIS}`);
    expect(u[0]).toContain('Kontrola spadla dřív');
    expect(u[0]).toContain('<!-- otisk: kontrola-spadla -->');
  });
});
