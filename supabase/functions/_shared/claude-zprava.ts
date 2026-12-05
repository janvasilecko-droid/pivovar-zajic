// 🤖 Jeden dotaz na Claude (Anthropic Messages API) pro funkce hlavní appky:
// počítání lahví a sudů z fotky (count-bottles), rozbor recenzí (analyze-reviews)
// a druhá AI u čtení uzávěrky (parse-uzaverka-image).
// ---------------------------------------------------------------------------
// 5. 12. 2026: tyhle tři funkce volaly model claude-sonnet-4-5-20250929, který Anthropic
// 30. 11. 2026 vypnul (volání vrací 404) — přišlo se na to při psaní týdenní kontroly AI
// služeb (scripts/zkontroluj-ai-sluzby.mjs), nikdo je ten týden nepoužil. Každá měla vlastní
// kopii volání; teď je model, tvar dotazu i čtení odpovědi na jednom místě.
//
// Co se s nástupcem (claude-sonnet-5-5) mění proti starému modelu — podle návodu Anthropic
// k přechodu a stejně, jak tenhle model už volá zpracování knih (scripts/bible/ocr.py, preklad.py):
//  • `temperature` se neposílá — nový model jinou než výchozí hodnotu odmítne (HTTP 400),
//  • přemýšlení se vypíná hodnotou `between_tools` (`disabled` tenhle model odmítne) —
//    starý model taky nepřemýšlel a časové stropy funkcí jsou nastavené na odpověď bez přemýšlení,
//  • hloubku práce říká `output_config.effort` — „low" je doporučené pro čtení údajů z podkladu,
//  • odpověď se čte PODLE TYPU bloku, ne podle pořadí (první blok nemusí být text),
//  • model může dotaz odmítnout (`stop_reason: "refusal"`) — to je chyba čtení, ne prázdný výsledek,
//  • stejný text je asi o 30 % víc tokenů — volající proto dávají větší `maxTokenu` než dřív,
//    a useknutá odpověď (`max_tokens`) se nikdy nepoužije (useknutý JSON by se četl špatně).
//
// Naostro to odsud ověřit nejde (klíč majitele se z vývoje nepoužívá): tvar dotazu hlídají testy
// (claude-zprava.test.ts) a to, že služba model nabízí, týdenní kontrola AI služeb.
// MODEL MĚŇ I V scripts/lib/aiSluzby.mjs (hlídá test) a zkontroluj `mysleniProModel`.

/** Model pro čtení a rozbory v hlavní appce. */
export const MODEL_CLAUDE = "claude-sonnet-5-5";
/** Verze API, kterou funkce posílají odjakživa (novější verze mění jen věci, které tu nepoužíváme). */
export const VERZE_API = "2023-06-01";
export const URL_ZPRAV = "https://api.anthropic.com/v1/messages";

export type BlokObsahu =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

/**
 * Nejnižší přemýšlení, které model přijme (stejné pravidlo jako scripts/bible/ocr.py):
 * Sonnet 5.5 chce `between_tools` (`disabled` odmítne), Opus 5.5 a Fable vypnout nejdou
 * (pole se vynechá, hloubku řídí effort), ostatní berou `disabled`.
 */
export function mysleniProModel(model: string): { type: "between_tools" } | { type: "disabled" } | null {
  if (model.startsWith("claude-opus-5-5") || model.startsWith("claude-fable")) return null;
  if (model.startsWith("claude-sonnet-5-5")) return { type: "between_tools" };
  return { type: "disabled" };
}

/** Tělo dotazu: jedna zpráva uživatele (text a případně fotka), odpověď jako text. */
export function teloDotazu(obsah: BlokObsahu[], maxTokenu: number, model: string = MODEL_CLAUDE): Record<string, unknown> {
  const mysleni = mysleniProModel(model);
  return {
    model,
    max_tokens: maxTokenu,
    ...(mysleni ? { thinking: mysleni } : {}),
    output_config: { effort: "low" },
    messages: [{ role: "user", content: obsah }],
  };
}

export type OdpovedClaude =
  | { ok: true; text: string }
  /** `status` = stav HTTP od Anthropic (200 = služba odpověděla, ale odpověď nejde použít). */
  | { ok: false; status: number; chyba: string };

const kratce = (v: unknown): string => (typeof v === "string" && /^[a-z_]{1,40}$/.test(v) ? v : "");

/** Text z odpovědi služby (HTTP 200). Bloky se čtou podle typu; odmítnutí a useknutí jsou chyba. */
export function textZOdpovedi(data: unknown): OdpovedClaude {
  const d = (data ?? {}) as { stop_reason?: unknown; stop_details?: { category?: unknown } | null; content?: unknown };
  const duvod = kratce(d.stop_reason);
  if (duvod === "refusal") {
    const kategorie = kratce(d.stop_details?.category);
    return { ok: false, status: 200, chyba: `Claude dotaz odmítl (refusal${kategorie ? `: ${kategorie}` : ""})` };
  }
  if (duvod === "max_tokens") {
    return { ok: false, status: 200, chyba: "odpověď Claude se nevešla do limitu (max_tokens) — useknutý výsledek se nepoužije" };
  }
  const bloky = Array.isArray(d.content) ? d.content : [];
  const text = bloky
    .filter((b): b is { type: "text"; text: string } => !!b && typeof b === "object" && (b as { type?: unknown }).type === "text" && typeof (b as { text?: unknown }).text === "string")
    .map((b) => b.text)
    .join("");
  if (!text.trim()) return { ok: false, status: 200, chyba: `Claude nevrátil žádný text${duvod ? ` (stop_reason: ${duvod})` : ""}` };
  return { ok: true, text };
}

/**
 * Pošle dotaz a vrátí text odpovědi, nebo důvod, proč není. Síťová chyba a vypršení času se
 * NEPOLYKAJÍ — vyhodí se, jako když funkce volaly `fetch` samy (volající je už řeší).
 */
export async function zeptejSeClaude(o: {
  klic: string;
  obsah: BlokObsahu[];
  maxTokenu: number;
  timeoutMs: number;
  /** Jen pro testy. */
  fetch?: typeof fetch;
}): Promise<OdpovedClaude> {
  const posli = o.fetch ?? fetch;
  const resp = await posli(URL_ZPRAV, {
    signal: AbortSignal.timeout(o.timeoutMs),
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": o.klic, "anthropic-version": VERZE_API },
    body: JSON.stringify(teloDotazu(o.obsah, o.maxTokenu)),
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status, chyba: `Anthropic HTTP ${resp.status}: ${(await resp.text()).slice(0, 300)}` };
  }
  return textZOdpovedi(await resp.json());
}
