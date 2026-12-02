// 🩺 Proč čtení fotky nevyšlo — věta pro člověka a krátký souhrn pro hledání příčiny.
// ---------------------------------------------------------------------------
// 30. 11. 2026, majitel poslal snímek: „Čtení z fotky selhalo: HTTP 502: Gemini
// nepřečetl fotku (ani po opakování) — zkus to za chvíli znovu." Z té věty nešlo
// poznat nic: jestli byl Gemini přetížený, jestli došel bezplatný limit, nebo
// jestli fotku jen nestihl přečíst do času, který server jednomu volání dá.
// Podrobnosti (`_chyby`) funkce vracela, ale appka je zahodila a nikam se
// nezapsaly — příčinu pak nešlo dohledat ani zpětně.
//
// Tady se ze zaznamenaných potíží (řádky „gemini <model>: …" z ctiPresGemini
// a „ocr: …" z přepisu fotky) udělá:
//   • `duvodNeprecteni` — jedna věta, co se stalo a co s tím,
//   • `souhrnPotizi` — krátký výčet „model: co ×kolikrát" bez dlouhých textů
//     služby, který se vejde do hlášení chyby appky (app_errors, 500 znaků).

export type DruhPotize = "cas" | "pretizeni" | "limit" | "odmitnuto" | "nepouzitelne" | "jine";

export type Potiz = { kdo: string; druh: DruhPotize; popis: string };

/**
 * Rozebere jeden řádek ze seznamu chyb čtení. `null` = není to potíž čtení
 * (cizí řádek, nebo jen zpráva přepisu „ocr: přepsáno 12 řádků").
 */
export function rozeberPotiz(radek: unknown): Potiz | null {
  const m = /^(gemini \S+|ocr): ([\s\S]*)$/.exec(String(radek ?? "").trim());
  if (!m) return null;
  const kdo = m[1].replace(/^gemini /, "");
  const co = m[2].trim();
  const http = /^HTTP (\d{3})\b/.exec(co);
  if (http) {
    const kod = Number(http[1]);
    const druh: DruhPotize = kod === 429 ? "limit" : kod >= 500 ? "pretizeni" : kod === 400 || kod === 401 || kod === 403 ? "odmitnuto" : "jine";
    return { kdo, druh, popis: `HTTP ${kod}` };
  }
  if (/^(TimeoutError|AbortError)\b/.test(co)) return { kdo, druh: "cas", popis: "nestihl" };
  if (co.startsWith("nepoužitelná odpověď")) return { kdo, druh: "nepouzitelne", popis: co.slice(0, 70) };
  if (kdo === "ocr" && /^(přepsáno |na fotce nenašel text)/.test(co)) return null;
  return { kdo, druh: "jine", popis: co.slice(0, 40) };
}

/** Co o fotce řekl přepis (OCR): „přepis 12 ř." / „přepis nenašel text"; "" když o něm v seznamu nic není. */
function zpravaPrepisu(chyby: readonly unknown[]): string {
  for (const radek of chyby) {
    const co = String(radek ?? "");
    const m = /^ocr: přepsáno (\d+) řádků/.exec(co);
    if (m) return `přepis ${m[1]} ř.`;
    if (co.startsWith("ocr: na fotce nenašel text")) return "přepis nenašel text";
  }
  return "";
}

/**
 * Krátký souhrn potíží: „gemini-3.5-flash: nestihl; gemini-flash-latest: HTTP 503 ×2, nestihl; přepis 12 ř."
 * Pořadí podle prvního výskytu; nejvýš `max` znaků.
 */
export function souhrnPotizi(chyby: readonly unknown[], max = 320): string {
  const podleKoho = new Map<string, Map<string, number>>();
  for (const radek of chyby) {
    const p = rozeberPotiz(radek);
    if (!p) continue;
    const co = podleKoho.get(p.kdo) ?? new Map<string, number>();
    co.set(p.popis, (co.get(p.popis) ?? 0) + 1);
    podleKoho.set(p.kdo, co);
  }
  const casti = [...podleKoho].map(([kdo, co]) =>
    `${kdo}: ${[...co].map(([popis, kolik]) => (kolik > 1 ? `${popis} ×${kolik}` : popis)).join(", ")}`);
  const prepis = zpravaPrepisu(chyby);
  if (prepis) casti.push(prepis);
  const text = casti.join("; ");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Při shodě počtu rozhoduje tohle pořadí: co se opakováním nespraví, jde napřed. */
const PORADI: DruhPotize[] = ["odmitnuto", "limit", "pretizeni", "cas", "nepouzitelne", "jine"];

/** Která potíž u Gemini převažovala (přepis fotky se nepočítá); `null` = nezaznamenala se žádná. */
export function prevazujiciPotiz(chyby: readonly unknown[]): DruhPotize | null {
  const pocty = new Map<DruhPotize, number>();
  for (const radek of chyby) {
    const p = rozeberPotiz(radek);
    if (!p || p.kdo === "ocr") continue;
    pocty.set(p.druh, (pocty.get(p.druh) ?? 0) + 1);
  }
  let nej: DruhPotize | null = null;
  for (const druh of PORADI) {
    const kolik = pocty.get(druh) ?? 0;
    if (kolik > 0 && (nej === null || kolik > (pocty.get(nej) ?? 0))) nej = druh;
  }
  return nej;
}

const VETY: Record<DruhPotize, string> = {
  cas: "Gemini fotku nestihl přečíst včas — server dává jednomu čtení asi minutu. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.",
  pretizeni: "Gemini je teď přetížený. Zkus to za chvíli znovu.",
  // Denní limit se u Gemini obnovuje o půlnoci tichomořského času, tedy v 9 ráno našeho (dokumentace Googlu, 30. 11. 2026).
  limit: "Bezplatný limit Gemini je teď vyčerpaný. Zkus to za pár minut; denní limit se obnovuje v 9 ráno.",
  odmitnuto: "Gemini čtení odmítl (chyba klíče nebo požadavku) — opakování to nespraví, dej vědět správci.",
  nepouzitelne: "Gemini odpověděl, ale položky z fotky nevyčetl. Zkus to znovu, případně s ostřejší nebo oříznutou fotkou.",
  jine: "Gemini fotku nepřečetl. Zkus to za chvíli znovu.",
};

/**
 * Přetížení a vypršený čas chodí spolu: hlavní model hlásí „vysoký provoz" a
 * ostatní pak neodpovědí včas. Vypršení bývá víc, ale příčina je přetížení —
 * rada „ořízni fotku" by sama nepomohla.
 */
const PRETIZENY_A_NESTIHL =
  "Gemini je teď přetížený a čtení se nestihlo včas. Zkus to za chvíli znovu; pomůže i fotku oříznout jen na řádky, které se mají přečíst.";

/** Jedna věta pro uživatele: proč se fotku nepodařilo přečíst a co s tím. */
export function duvodNeprecteni(chyby: readonly unknown[]): string {
  const hlavni = prevazujiciPotiz(chyby) ?? "jine";
  if (hlavni === "cas" && chyby.some((radek) => { const p = rozeberPotiz(radek); return p?.druh === "pretizeni" && p.kdo !== "ocr"; })) {
    return PRETIZENY_A_NESTIHL;
  }
  return VETY[hlavni];
}

/**
 * Text do hlášení chyb (app_errors), když fotku z WhatsAppu nepřečetl Gemini,
 * ale záloha: kdo ji četl a co se u Gemini stalo.
 *
 * 1. a 2. 12. 2026: obě fotky z WhatsAppu po 30. 11. četla záloha (do té doby
 * žádnou) a z přepisu po sloupcích pak vznikaly chyby v položkách. Proč Gemini
 * nečetl, nešlo zjistit — čtecí funkce to vrací (`_provider_chyby`), ale
 * u zpráv z WhatsAppu se to nikam nezapisovalo.
 *
 * Bez obsahu fotky i objednávky: jen názvy modelů, kódy a počty.
 */
export function hlaseniZaloznihoCteniFotky(
  vysledek: { _provider?: unknown; _provider_chyby?: unknown } | null | undefined,
  odkud = "WhatsApp",
): string {
  const kdo = typeof vysledek?._provider === "string" && vysledek._provider.trim() ? vysledek._provider.trim().slice(0, 60) : "neznámo kdo";
  const chyby = Array.isArray(vysledek?._provider_chyby) ? vysledek._provider_chyby : [];
  const proc = souhrnPotizi(chyby);
  return `Čtení fotky (${odkud}): četla záloha (${kdo}) | ${proc || "u Gemini se nezaznamenala žádná potíž"}`;
}
