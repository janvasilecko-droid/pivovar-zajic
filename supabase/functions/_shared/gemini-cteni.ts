// 📷 Čtení fotky objednávky přes Gemini — opakovaně a jen zdarma.
// ---------------------------------------------------------------------------
// 12. 10. 2026: lístek (Radek, 21 řádků) Gemini přečte celý a správně, ale
// ten den byl často přetížený (HTTP 503 „high demand") nebo nestihl limit.
// Čtení pak spadlo na placenou zálohu, která vynechala půlku řádků a „1l"
// psala jako „11". Majitel: „chci to zadarmo… ať to Gemini zkouší víckrát,
// po nějaké době, nebo najdi jiný zadarmo."
//
// Proto se u fotky Gemini zkouší několikrát s pauzami, mezi tím i jiný
// bezplatný model ze stejného klíče (jiná „flash" verze, Gemma 3 — má vlastní
// kvótu a umí obrázky). Všechno jde přes jeden bezplatný klíč GEMINI_API_KEY.

import { pauza, signalSCasem } from "./cteni-poradi.ts";

export type PokusGemini = {
  model: string;
  /** Nativní JSON režim — Gemma ho nemá, výstup se pak čistí z textu. */
  json: boolean;
  /** Pauza před pokusem (přetížení bývá krátké). */
  pauzaMs: number;
};

const HLAVNI = "gemini-3.5-flash";
const GEMMA = "gemma-3-27b-it";

/**
 * Nastavení generování s vypnutým „přemýšlením" modelu (jde do `extra`
 * v ctiPresGemini). Čtení tabulky tak trvá 3–15 s místo ~50 s (změřeno
 * 15. 10. 2026); model, který to nastavení odmítne, se zkusí bez něj.
 */
export const BEZ_PREMYSLENI = { thinkingConfig: { thinkingBudget: 0 } };

/**
 * Pořadí pokusů pro fotku. `dostupne` = názvy modelů, které klíč právě
 * nabízí (bez prefixu „models/"); null = seznam se nepodařilo načíst.
 */
export function planPokusuFoto(dostupne: string[] | null): PokusGemini[] {
  const ma = (m: string) => !dostupne || dostupne.includes(m);
  // Jiná „flash" verze jako záloha při přetížení hlavní (ne lite — ta čte hůř,
  // ne image/tts/live varianty, které obyčejný dotaz neberou).
  // Každá verze má vlastní bezplatnou kvótu (12. 10. 2026: gemini-3.5-flash
  // vyčerpal denní limit, gemini-flash-latest přečetl lístek 21/21).
  const jineFlash = jineFlashVerze(dostupne).slice(0, 2);
  const plan: PokusGemini[] = [
    { model: HLAVNI, json: true, pauzaMs: 0 },
    { model: HLAVNI, json: true, pauzaMs: 3_000 },
  ];
  for (const m of jineFlash) plan.push({ model: m, json: true, pauzaMs: 0 });
  plan.push({ model: HLAVNI, json: true, pauzaMs: 8_000 });
  // Gemma s obrazem: preferovaná 27B, jinak největší nabízená (1B obraz neumí).
  const velikost = (m: string) => Number(m.match(/-(\d+)b-it$/)?.[1] ?? 0);
  const gemma = ma(GEMMA)
    ? GEMMA
    : (dostupne ?? []).filter((m) => /^gemma-[\d.]+n?-(?:e)?\d+b-it$/.test(m) && velikost(m) >= 4)
      .sort((a, b) => velikost(b) - velikost(a) || b.localeCompare(a, "en", { numeric: true }))[0];
  if (gemma) plan.push({ model: gemma, json: false, pauzaMs: 0 });
  // Poslední záchrana: lite (čte rukopis hůř, ale má velkou bezplatnou kvótu).
  for (const m of liteVerze(dostupne).slice(0, 1)) plan.push({ model: m, json: true, pauzaMs: 0 });
  return plan;
}

/**
 * Jiné plné „flash" verze než hlavní model (ne lite, ne image/tts/live) —
 * „gemini-flash-latest" první, pak od nejnovější. Každá má vlastní kvótu.
 */
export function jineFlashVerze(dostupne: string[] | null): string[] {
  return (dostupne ?? [])
    .filter((m) => /^gemini-[\d.]+-flash(-latest|-\d+)?$|^gemini-flash-latest$/.test(m) && m !== HLAVNI)
    .sort((a, b) => (a === "gemini-flash-latest" ? -1 : b === "gemini-flash-latest" ? 1 : b.localeCompare(a, "en", { numeric: true })));
}

/**
 * Plány pro čtení fotky VÍC MODELY NAJEDNOU (viz _shared/cteni-poradi.ts) —
 * jedno volání má jistých jen 75 s, pokusy za sebou se do nich nevešly
 * (17. 11. 2026: hlavní model 503, dvě náhradní verze po sobě nestihly
 * odpovědět, čtení trvalo 123 s).
 *  • `hlavni` — hlavní model, při přetížení ještě dvakrát po pauze,
 *  • `nahradni` — dvě jiné plné flash verze, každá jako vlastní dráha vedle
 *    hlavního modelu. `kolo` (kolikáté čtení téže zprávy) je střídá: když
 *    dvojice z minulého kola neodpověděla, další kolo zkusí jiné verze,
 *  • `slabsi` — Gemma s obrazem a lite verze: čtou rukopis hůř, proto až
 *    jako záloha,
 *  • `rychle` — hlavní model a tytéž náhradní verze, každý jednou a bez pauz.
 *    Volá se s vypnutým přemýšlením (BEZ_PREMYSLENI) jako první záloha, když
 *    důkladné čtení nestíhá čas serveru (30. 11. 2026: ručně psaná výdejka,
 *    důkladné čtení přes 58 s → HTTP 502). Čte líp než Gemma a lite — je to
 *    tentýž model, jen bez rozmýšlení.
 */
export function planyFotky(dostupne: string[] | null, kolo = 0): {
  hlavni: PokusGemini[];
  nahradni: PokusGemini[][];
  slabsi: PokusGemini[];
  rychle: PokusGemini[];
} {
  const jine = jineFlashVerze(dostupne);
  const od = jine.length > 2 ? ((Math.max(0, Math.floor(kolo)) * 2) % jine.length) : 0;
  const vybrane = jine.length > 2 ? [jine[od], jine[(od + 1) % jine.length]] : jine;
  const cely = planPokusuFoto(dostupne);
  return {
    hlavni: cely.filter((p) => p.model === HLAVNI),
    nahradni: vybrane.map((model) => [{ model, json: true, pauzaMs: 0 }]),
    slabsi: cely.filter((p) => p.model !== HLAVNI && !jine.includes(p.model)),
    rychle: [HLAVNI, ...vybrane].map((model) => ({ model, json: true, pauzaMs: 0 })),
  };
}

/** Bezplatné „flash-lite" verze, které klíč nabízí (nejnovější první). */
function liteVerze(dostupne: string[] | null): string[] {
  return (dostupne ?? [])
    .filter((m) => /^gemini-flash-lite-latest$|^gemini-[\d.]+-flash-lite$/.test(m))
    .sort((a, b) => (a === "gemini-flash-lite-latest" ? -1 : b === "gemini-flash-lite-latest" ? 1 : b.localeCompare(a, "en", { numeric: true })));
}

/**
 * Plán pro text. Bezplatný Gemini Flash má jen ~20 dotazů denně (12. 10. 2026
 * vyčerpaný), „flash-lite" řádově stovky — text ho čte stejně dobře. Proto
 * text jde napřed na lite verze a plné flash verze šetří pro fotky.
 */
export function planPokusuText(dostupne: string[] | null = null): PokusGemini[] {
  const lite = liteVerze(dostupne).map((model) => ({ model, json: true, pauzaMs: 0 }));
  const jine = planPokusuFoto(dostupne).filter((p) => p.pauzaMs === 0 && p.json && !lite.some((l) => l.model === p.model));
  return [...lite, ...jine];
}

/** Modely, které klíč nabízí (pro planPokusuFoto); null při chybě. */
export async function dostupneModelyGemini(klic: string): Promise<string[] | null> {
  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(klic)}`,
      { signal: AbortSignal.timeout(5_000) },
    );
    if (!r.ok) return null;
    const data = await r.json();
    return (data?.models ?? []).map((m: any) => String(m?.name ?? "").replace(/^models\//, "")).filter(Boolean);
  } catch {
    return null;
  }
}

/** Proč odpověď modelu nešla použít: důvod ukončení od Gemini a délka textu (ne text sám). */
// deno-lint-ignore no-explicit-any
function popisNepouzitelne(data: any, candidate: string): string {
  const duvod = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason;
  const casti = [
    typeof duvod === "string" && duvod && duvod !== "STOP" ? duvod.slice(0, 40) : "",
    candidate ? `${candidate.length} znaků` : "prázdná",
  ];
  return casti.filter(Boolean).join(", ");
}

/**
 * Projde plán pokusů. Vrací text první odpovědi, kterou `prijmi` přijme
 * (vrátí neprázdný řetězec), jinak "". Končí, když dojde čas (`zbyvaMs`).
 */
export async function ctiPresGemini(opts: {
  klic: string;
  plan: PokusGemini[];
  // deno-lint-ignore no-explicit-any
  parts: any[];
  timeoutMs: number;
  zbyvaMs: () => number;
  prijmi: (model: string, candidate: string) => string;
  chyby: string[];
  /** Další nastavení generování (např. vypnuté přemýšlení pro rychlé čtení tabulky); model, který ho odmítne, se zkusí bez něj. */
  extra?: Record<string, unknown>;
  /** Zrušení zvenku (čtení už vyhrála jiná dráha) — plán skončí a nic nehlásí. */
  zrus?: AbortSignal;
  /** Zavolá se, když pokus selže (přetížení, chyba, nepoužitelná odpověď, čas). */
  priChybe?: () => void;
}): Promise<string> {
  // Model s vyčerpanou kvótou (429) se už v tomhle čtení nezkouší znovu.
  const vycerpane = new Set<string>();
  plan: for (const pokus of opts.plan) {
    if (opts.zrus?.aborted) break;
    if (vycerpane.has(pokus.model)) continue;
    if (pokus.pauzaMs) {
      if (opts.zbyvaMs() < pokus.pauzaMs + 15_000) break;
      await pauza(pokus.pauzaMs, opts.zrus);
      if (opts.zrus?.aborted) break;
    }
    if (opts.zbyvaMs() < 15_000) break;
    // Další nastavení generování (opts.extra) dostane jen model s JSON režimem.
    // Když ho model odmítne (HTTP 400 — „lite" verze třeba neumí vypnout
    // přemýšlení), zkusí se ještě jednou bez něj: kvůli zrychlení, které je
    // jen bonus, nesmí propadnout celý pokus.
    for (const sExtra of opts.extra && pokus.json ? [true, false] : [false]) {
      let odmitnutoExtra = false;
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${pokus.model}:generateContent?key=${encodeURIComponent(opts.klic)}`,
          {
            signal: signalSCasem(Math.max(5_000, Math.min(opts.timeoutMs, opts.zbyvaMs())), opts.zrus),
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: opts.parts }],
              generationConfig: pokus.json
                ? { temperature: 0.1, responseMimeType: "application/json", ...(sExtra ? opts.extra : {}) }
                : { temperature: 0.1 },
            }),
          },
        );
        if (resp.ok) {
          const data = await resp.json();
          const candidate = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") ?? "";
          const text = opts.prijmi(pokus.model, candidate);
          if (text) return text;
          // Odpověď přišla, ale nedá se použít (prázdná, bez JSON, useknutá,
          // zablokovaná). Do 30. 11. 2026 po ní nezůstala žádná stopa — z chyby
          // čtení pak nešlo poznat, že model odpověděl a proč to nestačilo.
          opts.chyby.push(`gemini ${pokus.model}: nepoužitelná odpověď (${popisNepouzitelne(data, candidate)})`);
          opts.priChybe?.();
          continue plan; // nepoužitelný výstup → další pokus
        }
        const errText = await resp.text();
        console.warn(`Gemini ${pokus.model} error (status ${resp.status}): ${errText.slice(0, 300)}`);
        opts.chyby.push(`gemini ${pokus.model}: HTTP ${resp.status} ${errText.slice(0, 200)}`);
        opts.priChybe?.();
        if (resp.status === 429) vycerpane.add(pokus.model);
        if (resp.status === 400 && sExtra) {
          odmitnutoExtra = true;
        } else if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
          // Špatný klíč/požadavek se opakováním nespraví; neznámý model ano (další v plánu).
          if (pokus.model === HLAVNI) break plan;
        }
      } catch (err) {
        // Zrušeno zvenku (vyhrála jiná dráha) není chyba modelu.
        if (opts.zrus?.aborted) break plan;
        console.warn(`Gemini ${pokus.model} exception: ${err instanceof Error ? err.name + ": " + err.message : err}`);
        opts.chyby.push(`gemini ${pokus.model}: ${err instanceof Error ? err.name : "chyba"}`);
        opts.priChybe?.();
      }
      if (!odmitnutoExtra) break;
    }
  }
  return "";
}
