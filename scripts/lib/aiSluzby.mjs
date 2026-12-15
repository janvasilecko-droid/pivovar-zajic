// 🤖 AI služby, na kterých appka stojí — jedno místo, kde je vidět, KTERÝ MODEL KDE BĚŽÍ.
// ---------------------------------------------------------------------------
// Prověrka 4.–5. 12. 2026 („jak appku udržet dlouhodobě stabilní"): poskytovatelé AI staré modely
// vypínají a klíče přestávají platit, a appka se o tom dozví až ve chvíli, kdy někdo něco čte.
// 26. 8. 2026 tak tiše nefungovala záloha přes Groq (model zrušen) a 30. 11. 2026 Anthropic vypnul
// model, který ještě volaly tři funkce — nikdo si toho nevšiml, protože je ten týden nikdo nepoužil.
//
// Tenhle soubor je seznam (jména modelů zůstávají napsaná v kódu funkcí, sem se jen opisují):
//  • čte ho týdenní kontrola `scripts/zkontroluj-ai-sluzby.mjs` (.github/workflows/ai-sluzby.yml) —
//    zeptá se každé služby, jestli klíč platí a jestli model ještě nabízí,
//  • hlídá ho test `src/lib/aiSluzby.test.ts`: jméno modelu ve funkci, které tu není, shodí testy;
//    stejně tak řádek tady, který v kódu už není. Seznam tak nemůže potichu zastarat.
//
// NOVÝ MODEL VE FUNKCI → řádek do MODELY (nebo do JINA_JMENA, když to není jméno, které se službě
// posílá). Nový poskytovatel → SLUZBY + kontrola v zkontroluj-ai-sluzby.mjs.

/**
 * Poskytovatelé. `klic` = řádek v tabulce `app_secrets` hlavního projektu (čte ho jen server).
 * `sprava` = kde se klíč u poskytovatele vyrobí nebo vymění.
 */
export const SLUZBY = {
  gemini: {
    nazev: 'Google Gemini',
    klic: 'GEMINI_API_KEY',
    kcemu: 'hlavní čtení objednávek ze zpráv a fotek, čtení uzávěrky',
    sprava: 'https://aistudio.google.com/apikey',
  },
  anthropic: {
    nazev: 'Anthropic (Claude)',
    klic: 'ANTHROPIC_API_KEY',
    kcemu: 'AI sládek a zpracování knih (bible), počítání z fotky, záloha čtení uzávěrky',
    sprava: 'https://platform.claude.com/settings/keys',
  },
  openai: {
    nazev: 'OpenAI',
    klic: 'OPENAI_API_KEY',
    kcemu: 'diktování (přepis hlasu), hledání v knihách podle významu, poslední záloha čtení uzávěrky',
    sprava: 'https://platform.openai.com/api-keys',
  },
  groq: {
    nazev: 'Groq',
    klic: 'GROQ_API_KEY',
    kcemu: 'záloha čtení objednávek',
    sprava: 'https://console.groq.com/keys',
  },
  mistral: {
    nazev: 'Mistral',
    klic: 'MISTRAL_API_KEY',
    kcemu: 'záloha čtení objednávek',
    sprava: 'https://console.mistral.ai/api-keys',
  },
  openrouter: {
    nazev: 'OpenRouter',
    klic: 'OPENROUTER_API_KEY',
    kcemu: 'záloha čtení objednávek (bezplatné modely)',
    sprava: 'https://openrouter.ai/settings/keys',
  },
  vision: {
    nazev: 'Google Vision',
    klic: 'GOOGLE_VISION_API_KEY',
    kcemu: 'přepis fotek objednávek a uzávěrek',
    sprava: 'https://console.cloud.google.com/apis/credentials',
  },
};

/** Kde se klíče ukládají (tabulka `app_secrets`, řádek podle `klic`). */
export const KDE_JSOU_KLICE = 'https://supabase.com/dashboard/project/sasqexjadvlqyticxwja/editor';

const CTENI_OBJEDNAVEK = 'supabase/functions/parse-order-text/index.ts';
const GEMINI_CTENI = 'supabase/functions/_shared/gemini-cteni.ts';
// Od 15. 12. 2026 funkci nikdo nevolá (Obchod je v úschově, archiv/obchod/); zůstává nasazená, proto je v seznamu.
const UZAVERKA = 'supabase/functions/parse-uzaverka-image/index.ts';
const BIBLE_WORKER = 'scripts/bible/zpracuj.py';

/**
 * Jména modelů, která kód posílá službám.
 *
 * `druh`:
 *  • 'pevny'       — funkce volá právě tenhle model. Když ho služba přestane nabízet, je to chyba.
 *  • 'preferovany' — funkce si ho vybírá z toho, co služba právě nabízí; když chybí, vezme jiný.
 *                    Chybějící se jen vypíše.
 *  • 'skupina'     — funkce zkouší jména za sebou (bez dotazu na nabídku). Chyba je, až když služba
 *                    nenabízí ŽÁDNÉ jméno ze skupiny (`skupina` = jméno skupiny).
 *
 * `soubory` = kde je jméno v kódu napsané (hlídá test). `kdyzZmizi` = co se stane v provozu.
 */
export const MODELY = [
  // --- Google Gemini ---------------------------------------------------------
  {
    sluzba: 'gemini', model: 'gemini-3.5-flash', druh: 'pevny',
    soubory: [GEMINI_CTENI, CTENI_OBJEDNAVEK, UZAVERKA],
    kcemu: 'hlavní model čtení objednávek (WhatsApp i fotka) a první AI u čtení uzávěrky',
    kdyzZmizi: 'objednávky přečtou jiné verze, které služba nabízí, a pak zálohy — pomaleji a hůř; uzávěrku čte další AI v pořadí',
  },
  {
    sluzba: 'gemini', model: 'gemma-3-27b-it', druh: 'preferovany',
    soubory: [GEMINI_CTENI],
    kcemu: 'slabší záloha čtení fotky',
    kdyzZmizi: 'funkce vezme největší Gemmu s obrazem, kterou služba nabízí',
  },

  // --- Anthropic (Claude) ----------------------------------------------------
  {
    // 5. 12. 2026: nástupce modelu claude-sonnet-4-5-20250929, který Anthropic 30. 11. 2026 vypnul.
    sluzba: 'anthropic', model: 'claude-sonnet-5-5', druh: 'pevny',
    soubory: ['supabase/functions/_shared/claude-zprava.ts', BIBLE_WORKER],
    kcemu: 'počítání lahví a sudů z fotky, rozbor recenzí, druhá AI u čtení uzávěrky; v bibli výchozí model překladu knih',
    kdyzZmizi: 'počítání z fotky a rozbor recenzí skončí chybou; uzávěrku čte další AI v pořadí; překlad knih se zastaví, dokud se v nastavení bible nenastaví jiný model',
  },
  {
    sluzba: 'anthropic', model: 'claude-opus-5-5', druh: 'pevny',
    soubory: ['bible/supabase/functions/_shared/chat.ts', BIBLE_WORKER],
    kcemu: 'AI sládek (výchozí model chatu) a přehledy témat v bibli; model jde změnit v nastavení bible',
    kdyzZmizi: 'AI sládek neodpoví, dokud se v nastavení bible nenastaví jiný model',
  },
  {
    sluzba: 'anthropic', model: 'claude-haiku-5-5', druh: 'pevny',
    soubory: [BIBLE_WORKER],
    kcemu: 'přepis naskenovaných stran knih (výchozí model OCR v bibli)',
    kdyzZmizi: 'zpracování naskenovaných knih se zastaví',
  },

  // --- OpenAI ----------------------------------------------------------------
  {
    sluzba: 'openai', model: 'gpt-4o-transcribe', druh: 'pevny',
    soubory: ['supabase/functions/transcribe-audio/index.ts'],
    kcemu: 'diktování — přepis hlasu u stáčení a v prodejně',
    kdyzZmizi: 'diktování skončí chybou (psát jde dál)',
  },
  {
    sluzba: 'openai', model: 'gpt-4o', druh: 'pevny',
    soubory: [UZAVERKA],
    kcemu: 'poslední AI v pořadí u čtení uzávěrky',
    kdyzZmizi: 'uzávěrku přečtou AI před ním; chybí jen poslední záloha',
  },
  {
    sluzba: 'openai', model: 'text-embedding-3-large', druh: 'pevny',
    soubory: ['bible/supabase/functions/_shared/vektory.ts', 'scripts/bible/vektory.py'],
    kcemu: 'hledání v knihách podle významu (vektory)',
    kdyzZmizi: 'v knihách se hledá jen podle slov; jiný model znamená přepočítat všechny vektory',
  },

  // --- Groq: funkce si čte nabídku a bere, co je k mání ----------------------
  ...['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'meta-llama/llama-4-scout-17b-16e-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct'].map((model) => ({
    sluzba: 'groq', model, druh: 'preferovany',
    soubory: [CTENI_OBJEDNAVEK],
    kcemu: 'záloha čtení objednávek (známé dobré modely napřed)',
    kdyzZmizi: 'funkce vezme jiný model z nabídky Groqu',
  })),

  // --- Mistral: funkce zkouší jména za sebou ---------------------------------
  ...['mistral-medium-latest', 'mistral-small-latest', 'mistral-large-latest', 'open-mistral-nemo'].map((model) => ({
    sluzba: 'mistral', model, druh: 'skupina', skupina: 'čtení objednávek',
    soubory: [CTENI_OBJEDNAVEK],
    kcemu: 'záloha čtení objednávek (text i fotka)',
    kdyzZmizi: 'funkce zkusí další jméno ze seznamu; bez jediného funkčního záloha přes Mistral nečte',
  })),

  // --- OpenRouter: funkce si čte nabídku bezplatných modelů ------------------
  ...['google/gemma-4-31b-it:free', 'thinkingmachines/inkling:free', 'google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3-super-120b-a12b:free', 'nvidia/nemotron-3-ultra-550b-a55b:free'].map((model) => ({
    sluzba: 'openrouter', model, druh: 'preferovany',
    soubory: [CTENI_OBJEDNAVEK],
    kcemu: 'záloha čtení objednávek (bezplatné modely, známé napřed)',
    kdyzZmizi: 'funkce vezme jiný bezplatný model z nabídky OpenRouteru',
  })),
];

/**
 * Jména, která ve zdrojích vypadají jako model, ale službě se jako pevná volba neposílají —
 * každé s důvodem. Bez záznamu tady (nebo v MODELY) test spadne.
 */
export const JINA_JMENA = [
  {
    soubor: GEMINI_CTENI, jmena: ['gemini-flash-latest', 'gemini-flash-lite-latest'],
    proc: 'pořadí při výběru náhradních verzí z nabídky služby (když v nabídce nejsou, nepoužijí se)',
  },
  {
    soubor: CTENI_OBJEDNAVEK, jmena: ['llama-4', 'gemma-3'],
    proc: 'vzor, podle kterého se z nabídky Groqu vybírají modely s obrazem',
  },
  {
    soubor: 'supabase/functions/_shared/claude-zprava.ts', jmena: ['claude-opus-5-5', 'claude-fable'],
    proc: 'rozlišení, jaké nastavení přemýšlení která řada modelů přijme (volá se jen MODEL_CLAUDE)',
  },
  {
    soubor: 'scripts/bible/ocr.py', jmena: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable'],
    proc: 'rozlišení, jaké nastavení přemýšlení která řada modelů přijme (model sám přichází z nastavení bible)',
  },
];

/** Složky, ve kterých se jména modelů hledají (zdroje serverových funkcí a zpracování knih). */
export const KORENY_ZDROJU = ['supabase/functions', 'bible/supabase/functions', 'scripts/bible'];

/** Nastavení bible (tabulka `bible_nastaveni` v projektu bible), kde je uložený model — „výměna modelu bez nasazení". */
export const NASTAVENI_BIBLE_S_MODELEM = ['model_odpovedi', 'model_pomocny', 'model_ocr', 'model_prekladu', 'model_prehledu'];

/** Ke které službě jméno modelu patří (podle řady) — pro modely z nastavení bible. */
export function sluzbaModelu(model) {
  if (/^claude-/.test(model)) return 'anthropic';
  if (/^(gpt-|text-embedding-|whisper-|o\d)/.test(model)) return 'openai';
  if (/^(gemini-|gemma-)/.test(model)) return 'gemini';
  return null;
}

// ---------------------------------------------------------------------------
// Hledání jmen modelů ve zdrojích (pro pojistku v testech)
// ---------------------------------------------------------------------------

const RODINY = /(claude-(?:opus|sonnet|haiku|fable|mythos|instant|\d)[a-z0-9.-]*|gpt-[a-z0-9][a-z0-9.-]*|text-embedding-[a-z0-9-]+|whisper-[a-z0-9-]+|gemini-[a-z0-9][a-z0-9.-]*|gemma-[a-z0-9][a-z0-9.-]*|(?:open-)?mistral-[a-z0-9][a-z0-9-]*|pixtral-[a-z0-9-]+|llama-[a-z0-9][a-z0-9.-]*|nemotron-[a-z0-9.-]+)/g;
/** Bezplatné modely OpenRouteru: „výrobce/jméno:free" (jméno nemusí patřit do žádné známé řady). */
const ZDARMA = /([a-z0-9-]+\/[a-z0-9.-]+:free)/g;
const PRIPONA_ZDROJE = /\.(ts|tsx|mjs|js|py|json|md)$/;

/** Zdroj bez komentářů — jméno modelu zmíněné v komentáři není závislost. */
export function bezKomentaru(text, jePython = false) {
  if (jePython) return text.replace(/("""|''')[\s\S]*?\1/g, '').replace(/(^|\s)#.*$/gm, '$1');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1');
}

/** Všechna jména, která ve zdroji vypadají jako model (bez opakování, bez komentářů). */
export function jmenaModeluVeZdroji(text, jePython = false) {
  const cisty = bezKomentaru(text, jePython);
  const jmena = new Set();
  for (const m of cisty.matchAll(RODINY)) {
    const jmeno = m[1].replace(/[.-]+$/, '');
    if (!PRIPONA_ZDROJE.test(jmeno)) jmena.add(jmeno);
  }
  for (const m of cisty.matchAll(ZDARMA)) jmena.add(m[1]);
  return [...jmena];
}

/** Je jméno nalezené ve zdroji `soubor` zapsané v seznamu? (Jméno s výrobcem — „openai/gpt-oss-120b" — pokrývá i holé „gpt-oss-120b".) */
export function jeZapsane(soubor, jmeno) {
  const pokryva = (zapsane) => zapsane === jmeno || zapsane.endsWith(`/${jmeno}`) || zapsane.replace(/:free$/, '').endsWith(`/${jmeno}`);
  if (MODELY.some((m) => m.soubory.includes(soubor) && pokryva(m.model))) return true;
  return JINA_JMENA.some((j) => j.soubor === soubor && j.jmena.some(pokryva));
}
