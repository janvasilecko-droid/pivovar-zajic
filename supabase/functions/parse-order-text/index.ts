import { createClient } from "npm:@supabase/supabase-js@2";
import { readJsonWithLimit, requireApprovedUser } from "../_shared/require-user.ts";
import { vlastniJmenaPiv } from "../_shared/beer-match.ts";
import { radkyDoPokynu } from "../_shared/naucene-opravy.ts";
import { ctiPresGemini, dostupneModelyGemini, planPokusuText, planyFotky, type PokusGemini } from "../_shared/gemini-cteni.ts";
import { ctiSPoradim, NEPRECTENO, signalSCasem, type DrahaCteni } from "../_shared/cteni-poradi.ts";
import { REZERVA_PRO_ZALOHY_MS, stropCteni } from "../_shared/cas-cteni.ts";
import { PRAVIDLA_CTENI_OBJEDNAVEK, RUKOPIS_LISTKU } from "../_shared/order-rules.ts";
import { prepisFotkyGoogle, sekceOcr, textSOcr } from "../_shared/google-ocr.ts";
import { otazkaOKartonech, rozpocitejKartony } from "../_shared/kartony-mix.ts";

// ⏱️ Časové stropy pro jednotlivé AI poskytovatele.
// ---------------------------------------------------------------------------
// Čte se jen zdarma (12. 10. 2026 majitel: „chci to zadarmo"; placené OpenAI
// a Claude se nevolají): Gemini, Groq, Mistral, OpenRouter. Každé volání má
// vlastní strop — poskytovatel, který se zasekne a neodpoví vůbec, by jinak
// držel čtení až do konce a ostatní by se nedostali na řadu.
//
// CELÉ čtení se musí vejít do času, který server jednomu volání dá — a to je
// jistých jen 75 s, ne 150 (viz _shared/cas-cteni.ts). Do 17. 11. 2026 se tu
// počítalo se 140 s a pokusy šly za sebou; ten den byl Gemini přetížený, čtení
// fotky trvalo přes dvě minuty a skončilo HTTP 546 — zpráva se nepřečetla
// vůbec. Proto teď pokusy běží SOUBĚŽNĚ s pořadím (_shared/cteni-poradi.ts)
// a celek hlídá stropCteni() (58 s, volající může poslat míň).
const AI_TIMEOUT_MS = {
  gemini: 30_000,
  // Ručně psaná fotka trvá Gemini déle než 30 s — 12. 10. 2026 při 30 s
  // spadla na gpt-4o-mini, který vynechal půlku řádků; Gemini sám ji
  // přečetl celou (21/21). U fotky hlídá celek stropCteni().
  geminiFoto: 55_000,
  groq: 25_000,
  mistral: 25_000,
  openrouter: 40_000,
};

// Fotku umí z bezplatných poskytovatelů jen modely s obrazem. Groq je
// průběžně mění (12. 10. 2026 neměl žádný — Llama 4 vyřazena), proto se
// u fotky čte jeho aktuální seznam. Neexistující model vrátí rychle 4xx → další.
const GROQ_MODELY_FOTO = [
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
];
// pixtral-large-latest Mistral 12. 10. 2026 už nezná („Invalid model").
const MISTRAL_MODELY_FOTO = ["mistral-large-latest", "mistral-medium-latest", "mistral-small-latest"];
// Text: mistral-large-latest 12. 10. 2026 „not available in your subscription
// tier" (403) — bezplatný tarif bere menší modely.
const MISTRAL_MODELY_TEXT = ["mistral-medium-latest", "mistral-small-latest", "mistral-large-latest", "open-mistral-nemo"];

// OpenRouter: bezplatné modely v pořadí preference (doplní se z jejich
// aktuálního seznamu). Gemma 4 a Inkling umí i obrázek.
const OPENROUTER_FOTO = ["google/gemma-4-31b-it:free", "thinkingmachines/inkling:free", "google/gemma-4-26b-a4b-it:free"];
const OPENROUTER_TEXT = ["google/gemma-4-31b-it:free", "nvidia/nemotron-3-super-120b-a12b:free", "thinkingmachines/inkling:free", "nvidia/nemotron-3-ultra-550b-a55b:free"];

// Groq modely v pořadí preference — první, který odpoví, se použije.
// Seznam existuje proto, že Groq modely vyřazuje bez náhrady (viz komentář
// u volání Groqu níže). Neexistující model vrátí 404 do ~200 ms.
const GROQ_MODELY = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "openai/gpt-oss-120b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface OrderItem {
  quantity: number | null;
  degree: string | null;
  beer_name: string | null;
  package_label: string | null;
  raw_line: string;
  place_name: string | null;
  date: string | null;
}

interface WhatsAppMessageHint {
  sender: string | null;
  date: string | null;
  text: string;
  fromMe?: boolean;
  // Text zprávy, na kterou tahle odpovídá (WhatsApp "reply"/citace) — když je
  // vyplněný, je to JISTOTA (ne odhad), které dřívější zprávy/objednávky se
  // tahle týká.
  quotedText?: string | null;
}

interface AiResponse {
  /** Otázky pro obsluhu, když si model není jistý (viz KDYŽ NEVÍŠ v pravidlech). */
  otazky?: string[];
  items?: OrderItem[];
  raw_text?: string;
  place_name?: string | null;
  error?: string;
}

// 🧹 Pokud AI přečetlo tu samou objednávku víckrát (duplicitní řádky v odpovědi),
// ponecháme ji jen jednou. Deduplikace probíhá podle toho, co je pro objednávku
// podstatné (odběratel, pivo, obal, stupeň, množství, datum).
function dedupeItems(items: OrderItem[]): OrderItem[] {
  const seen = new Set<string>();
  const out: OrderItem[] = [];
  for (const it of items) {
    const key = [
      it.place_name || "",
      it.beer_name || "",
      it.package_label || "",
      it.degree || "",
      it.quantity ?? "",
      it.date || "",
    ].join("|").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

// ============================================================
// Validace výstupu LLM + auto-fallback.
// Když provider odpoví HTTP 200, ale výstup je zjevně rozbitý
// (nejde o JSON, chybí items, položky nesedí na katalog), bere se
// to jako neúspěch a automaticky se zkouší další provider.
// ============================================================

function normKey(s: string): string {
  return (s ?? "")
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

// Vyčistí surový text odpovědi (``` fency, text okolo {}) a zkusí JSON.parse.
function cleanJson(text: string): { ok: boolean; cleaned: string; parsed: AiResponse | null } {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  }
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart > 0 && jsonEnd > jsonStart) {
    cleaned = cleaned.slice(jsonStart, jsonEnd + 1);
  }
  try {
    const parsed = JSON.parse(cleaned) as AiResponse;
    return { ok: true, cleaned, parsed };
  } catch {
    return { ok: false, cleaned, parsed: null };
  }
}

// Kontrola struktury odpovědi + shody s katalogem piva/obalů.
// Toleruje: prázdné items, chybějící/null pole. Odmítá: rozbité schéma,
// špatné typy a odpověď, která zjevně ignorovala katalog.
function validateOutput(
  parsed: AiResponse,
  beerNameKeys: Set<string>,
  pkgLabelKeys: Set<string>,
): { ok: boolean; reason?: string } {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, reason: "odpověď není objekt" };
  }
  if (!Array.isArray(parsed.items)) {
    return { ok: false, reason: "items není pole" };
  }
  if (parsed.items.length === 0) {
    return { ok: true }; // zpráva bez objednávky = platná prázdná odpověď
  }
  let checkable = 0;
  let matched = 0;
  for (const it of parsed.items) {
    if (typeof it !== "object" || it === null) {
      return { ok: false, reason: "položka není objekt" };
    }
    if (it.quantity !== null && it.quantity !== undefined && typeof it.quantity !== "number") {
      return { ok: false, reason: "quantity není číslo/null" };
    }
    for (const f of ["degree", "beer_name", "package_label", "place_name", "date"] as const) {
      const v = (it as any)[f];
      if (v !== null && v !== undefined && typeof v !== "string") {
        return { ok: false, reason: `${f} není string/null` };
      }
    }
    // Obal musí sedět na katalog (porovnáváme jen pokud katalog obalů existuje).
    // ⚠️ Prompt po modelu chce obaly ve tvaru "KEG 30l" / "PET 1.5l" /
    // "Lahve 0.5l", zatímco v katalogu jsou holé popisky "30l", "1.5l",
    // "0.5l". Dokud se druh obalu neodstraňoval, správná odpověď se tady
    // vyhodnotila jako NEshoda — a protože stačí, aby polovina polí nesedla,
    // padaly kvůli tomu celé odpovědi záložních providerů. Gemini procházel
    // jen proto, že mu shodu vytáhl název piva přesně na hranici 0,5.
    const pkg = (it as any).package_label;
    if (pkg != null && String(pkg).trim() !== "" && pkgLabelKeys.size > 0) {
      checkable++;
      const pk = normKey(String(pkg).replace(/^\s*(keg|pet|lahve|lahev|sud|sudy|petka|petky)\s+/i, ""));
      if (pkgLabelKeys.has(pk) || [...pkgLabelKeys].some((k) => k.includes(pk) || pk.includes(k))) matched++;
    }
    // Pivo musí sedět na katalog (tolerance na chybějící stupeň, "Světlá" vs "12° Světlá").
    const beer = (it as any).beer_name;
    if (beer != null && String(beer).trim() !== "" && beerNameKeys.size > 0) {
      checkable++;
      const bk = normKey(String(beer));
      if (beerNameKeys.has(bk) || [...beerNameKeys].some((k) => k.includes(bk) || bk.includes(k))) matched++;
    }
  }
  // Alespoň polovina rozpoznaných pivo/obal polí musí sedět na katalog,
  // jinak provider zjevně katalog ignoroval.
  if (checkable > 0 && matched / checkable < 0.5) {
    return { ok: false, reason: `jen ${matched}/${checkable} pivo/obal polí odpovídá katalogu` };
  }
  return { ok: true };
}

// Zpracuje odpověď providera: vyčistí, zvaliduje a vrátí vyčištěný JSON.
// Vrátí "" když je výstup nepřijatelný — pak pokračujeme na dalšího providera.
function acceptOutput(
  provider: string,
  candidate: string,
  beerNameKeys: Set<string>,
  pkgLabelKeys: Set<string>,
): string {
  if (!candidate) return "";
  const clean = cleanJson(candidate);
  if (!clean.ok) {
    console.warn(`parse-order-text: PROVIDER=${provider} → nevalidní JSON, zkouším dalšího providera`);
    return "";
  }
  const v = validateOutput(clean.parsed!, beerNameKeys, pkgLabelKeys);
  if (!v.ok) {
    console.warn(`parse-order-text: PROVIDER=${provider} → nevalidní výstup (${v.reason}), zkouším dalšího providera`);
    return "";
  }
  console.log(`parse-order-text: PROVIDER=${provider}`);
  return clean.cleaned;
}


Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const auth = await requireApprovedUser(req, supabase, corsHeaders, {
      bucket: "parse-order-text",
      limit: 20,
      windowSeconds: 60,
    });
    if (!auth.ok) return auth.response;

    const { data: secretRows, error: secretsErr } = await supabase
      .from("app_secrets")
      .select("key, value")
      .in("key", ["GEMINI_API_KEY", "GROQ_API_KEY", "MISTRAL_API_KEY", "OPENROUTER_API_KEY", "GOOGLE_VISION_API_KEY"]);

    const secretsMap = new Map((secretRows ?? []).map((s) => [s.key, s.value]));
    const geminiKey = secretsMap.get("GEMINI_API_KEY");
    const groqKey = secretsMap.get("GROQ_API_KEY");
    const mistralKey = secretsMap.get("MISTRAL_API_KEY");
    // Volitelný 4. bezplatný poskytovatel — jen modely „:free" (12. 10. 2026).
    const openrouterKey = secretsMap.get("OPENROUTER_API_KEY");
    // Přepis fotky na text (Google Vision) — viz _shared/google-ocr.ts.
    const visionKey = secretsMap.get("GOOGLE_VISION_API_KEY");

    if (secretsErr || (!geminiKey && !groqKey && !mistralKey && !openrouterKey)) {
      return new Response(
        JSON.stringify({ error: "Neither GEMINI_API_KEY nor GROQ_API_KEY nor MISTRAL_API_KEY is configured in app_secrets" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = await readJsonWithLimit<Record<string, any>>(req, 15 * 1024 * 1024);
    const rawText: string | undefined = body.rawText;
    const imageBase64: string | undefined = body.imageBase64;
    const imageMimeType: string | undefined = body.imageMimeType || "image/jpeg";
    const beers: { id: string; name: string; degree: string }[] = body.beers ?? [];
    const packages: { id: string; label: string }[] = body.packages ?? [];
    // Katalogové klíče (normalizované) pro validaci výstupu LLM.
    const beerNameKeys = new Set((beers ?? []).map((b) => normKey(b?.name ?? "")));
    const pkgLabelKeys = new Set((packages ?? []).map((p) => normKey(p?.label ?? "")));
    const isSenderName = (s: string) => {
      const norm = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return ['bednar', 'petr', 'sladek', 'gabina', 'ucetni', 'pojmi', 'bendat'].some((x) => norm.includes(x));
    };
    const places: string[] = (body.places ?? []).filter((p: string) => !isSenderName(p));
    // 🧠 Do pokynu jdou jen opravy, které uživatel výslovně potvrdil („Naučit",
    // tabulka naucene_opravy) — volající je posílá jako `opravy`. Staré „naučené
    // zkratky" (`aliases`, tabulka parser_aliases) se NEČTOU, ani když je pošle
    // starší verze appky: ukládaly se potichu z každé ruční změny a AI se jimi
    // řídila i proti tomu, co v řádku stojí („15l → 20l" u Manea 6. 10. 2026).
    const naucene = radkyDoPokynu(body.opravy);
    const placeAliases: { wrong_name: string; correct_name: string }[] = (body.placeAliases ?? []).filter((a: any) => !isSenderName(a.wrong_name) && !isSenderName(a.correct_name));
    const messages: WhatsAppMessageHint[] = body.messages ?? [];

    if ((!rawText || !rawText.trim()) && !imageBase64) {
      return new Response(
        JSON.stringify({ error: "Missing rawText or imageBase64" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Build a catalog hint so the model returns ids we can match directly.
    const beerList = beers.map((b) => `${b.id}: ${b.name} (${b.degree})`).join("\n")
      + (vlastniJmenaPiv(beers).size ? `\nVLASTNÍ NÁZVY PIV (slovo v textu = přesně toto pivo, NE stupeň ani 12° světlá; např. u nově přidaného piva): ${[...vlastniJmenaPiv(beers).keys()].join(", ")}` : "");
    const pkgList = packages.map((p) => `${p.id}: ${p.label}`).join("\n");
    const placesList = places.length ? places.join(", ") : "(žádní uložení odběratelé zatím)";
    const beerAliasList = naucene.piva.length ? naucene.piva.join("\n") : "(žádné naučené zkratky zatím)";
    const pkgAliasList = naucene.obaly.length ? naucene.obaly.join("\n") : "(žádné naučené zkratky zatím)";
    const placeAliasList = placeAliases.length
      ? placeAliases.map((a) => `"${a.wrong_name}" → ${a.correct_name}`).join("\n")
      : "(žádné naučené aliasy odběratelů zatím)";

    // Sestav seznam rozpoznaných zpráv (odesílatel + datum + PLNÝ TEXT) jako
    // kontext pro AI. Plný text každé zprávy je důležitý, protože uživatel často
    // na předchozí objednávku ODPOVÍDÁ — odpověď navazuje na předešlou zprávu a
    // bez plného znění AI nemůže doplnit chybějící informace.
    // Odesílatel slouží k rozlišení zpráv a dat. VÝJIMKA: když text zprávy říká
    // "pro mě"/"mi"/"mně"/"pro mne" (objednávka pro pisatele), je odběratelem
    // (place_name) PRÁVĚ ODESÍLATEL té zprávy.
    const messagesList = messages.length
      ? messages
          .map((m, i) => {
            const sender = m.sender
              ? `Odesílatel: "${m.sender}" (když text zprávy říká "pro mě"/"mi"/"mně"/"pro mne", je TOHLE jméno odběratelem)${m.fromMe ? " — tato zpráva je od VÁS (pivovar), ne od zákazníka" : ""}`
              : "Odesílatel: (neznámý)";
            const date = m.date ? `, datum: ${m.date}` : "";
            const fullText = m.text.replace(/\s+/g, " ").trim();
            const quoted = m.quotedText
              ? `\n  ⭐ TOHLE JE ODPOVĚĎ (WhatsApp reply) NA ZPRÁVU S TÍMTO TEXTEM: "${m.quotedText.replace(/\s+/g, " ").trim()}" — najdi tuhle zprávu výše v seznamu (mezi Zprávami 1..${i}) a POUZE k NÍ tuhle odpověď připoj/uprav (viz pravidlo o citovaných odpovědích níže). Je to JISTOTA, ne odhad. ⚠️ Text citace uvedený zde SLOUŽÍ JEN K DOHLEDÁNÍ té zprávy v seznamu výše — NIKDY z něj samotného nečti/nevytvářej žádnou položku navíc. Pokud odpovídající zprávu v seznamu výše nenajdeš, přečti JEN samotný obsah téhle odpovědi (fullText) a nic nevymýšlej z textu citace.`
              : "";
            return `Zpráva ${i + 1}: ${sender}${date}\n  Celý obsah zprávy: "${fullText}"${quoted}`;
          })
          .join("\n")
      : "(žádné rozpoznané zprávy — text nebyl rozdělen na jednotlivé zprávy)";

    // ↩️ Zpráva je ODPOVĚĎ, která upravuje už existující objednávku. AI dostane
    // její SOUČASNÝ obsah a má vrátit VÝSLEDNÝ stav po zapracování odpovědi —
    // ne jen to, co je v odpovědi napsané. Bez toho by z „Bez summera" vyšla
    // prázdná objednávka a z „nakonec 9x30" objednávka jen na jednu položku.
    const amendOrder = body.amendOrder as
      | { place_name: string | null; items: { beer_name: string | null; package_label: string | null; quantity: number }[] }
      | undefined;
    // 🧠 Historie objednávek (sestavuje whatsapp-auto-parse, viz
    // _shared/historie-objednavek.ts). Prázdné = není co říct; prázdný nadpis
    // v promptu jen ubere pozornost od pravidel, která něco znamenají.
    const historieSection = typeof body.historie === "string" && body.historie.trim()
      ? body.historie
      : "";

    const amendSection = amendOrder
      ? `

↩️ TATO ZPRÁVA UPRAVUJE UŽ EXISTUJÍCÍ OBJEDNÁVKU — TOHLE JE NEJDŮLEŽITĚJŠÍ POKYN:
Odběratel: ${amendOrder.place_name ?? "(neurčen)"}
Objednávka OBSAHUJE TEĎ:
${amendOrder.items.length
  ? amendOrder.items.map((i) => `  • ${i.quantity}× ${i.beer_name ?? "(neurčené pivo)"} ${i.package_label ?? ""}`.trimEnd()).join("\n")
  : "  (zatím žádné položky)"}

Vrať do "items" VÝSLEDNOU PODOBU CELÉ OBJEDNÁVKY po zapracování téhle zprávy —
tedy VŠECHNY položky, které v ní mají po úpravě zůstat, ne jen to, co je
napsané v odpovědi. Postupuj takto:
  • "Bez summera", "summer neber", "zruš jantar" → tu položku VYNECH,
    ostatní zopakuj beze změny.
  • "nakonec 9x30", "místo 15 dej 9", "sudů bude 5" → u TÉ položky uprav
    množství, ostatní zopakuj beze změny.
  • "30 litrů, ne 20??", "místo 12sv chci 11sv" → u TÉ položky uprav obal
    nebo pivo, ostatní zopakuj beze změny.
  • "plus 3x10 11sv", "ještě 5 kryglí" → PŘIDEJ novou položku a všechny
    dosavadní zopakuj beze změny. Když už v objednávce stejné pivo + obal
    je, množství se SEČTE: u 2x50l 12° a zprávy „ještě plus 1x50l 12sv"
    vrať JEDNU položku 3x50l 12° (ne dvě, ne 5).
  • Číslo BEZ „plus"/„ještě"/„navíc" u položky, která v objednávce už je
    („1x50" při 2x50), je NOVÉ množství — původní se přepíše: výsledek je
    1x50, ne 3x50.
  • „bez 50", „bez padesátek", „50ky nebudou" → VYNECH všechny položky
    v obalu 50l (u všech piv), ostatní zopakuj beze změny.
  • Když zpráva objednávku vůbec nemění (je to dotaz nebo poznámka — např.
    "Je nějaký Summer navíc nebo nebude?", "To je ten foodtruck?"), vrať
    objednávku PŘESNĚ TAK, JAK JE TEĎ, beze změny.
⚠️ NIKDY nevynechej položku jen proto, že v odpovědi není zmíněná — co se
nemění, se doslova zopakuje.

POČET POLOŽEK VE VÝSTUPU si po sobě zkontroluj. Objednávka má teď
${amendOrder.items.length} ${amendOrder.items.length === 1 ? "položku" : amendOrder.items.length < 5 ? "položky" : "položek"}, takže:
  • přidání → ${amendOrder.items.length + 1} položek
  • změna množství/obalu → ${amendOrder.items.length} položek (stejně)
  • odebrání → ${Math.max(0, amendOrder.items.length - 1)} položek
  • dotaz/poznámka bez úpravy → ${amendOrder.items.length} položek (stejně)
Když ti vyjde míň, něco jsi zapomněl zopakovat — vrať se a doplň to.

PŘÍKLAD PŘIDÁNÍ (přesně tenhle případ se v provozu spletl):
  Objednávka teď: 2× 10° Desítka KEG 20l
  Zpráva:         "Plus 3x10 11sv"
  SPRÁVNĚ items:  [2× 10° Desítka KEG 20l, 3× 11° Světlá KEG 10l]
  ŠPATNĚ:         [3× 11° Světlá KEG 10l]  ← původní položka chybí!
  („3x10" je 3 kusy sudu 10l, „11sv" je pivo 11° Světlá — viz tabulka
  stupeň vs. objem výše.)`
      : "";

    // Jen pro interní volání (pg_cron secret): vynechat vybrané providery —
    // slouží k ověření záložních čtení fotky, když Gemini zrovna funguje.
    const vynechat = new Set<string>(
      auth.user.id === "system-cron" && Array.isArray(body._vynechat) ? body._vynechat : [],
    );
    const zacatekCteni = Date.now();
    // Kolik času tohle čtení má (viz _shared/cas-cteni.ts); volající může
    // poslat míň (whatsapp-auto-parse hlídá i svůj vlastní čas).
    const stropMs = stropCteni(body.maxMs);
    // 📷 „Jen nejlepší čtení": u čerstvé fotky z WhatsAppu se slabší čtení
    // (menší modely, čtení z přepisu) vůbec nezkouší — když Gemini zrovna
    // nemůže, zpráva počká a za pár minut se zkusí znovu (whatsapp-auto-parse).
    // 12. 10. 2026 majitel: „ať to Gemini zkouší víckrát, po nějaké době".
    const jenNejlepsi = !!imageBase64 && body.cteniFotky === "nejlepsi";
    // „Vším hned": fotka, kterou Gemini nepřečetl ani po několika minutách —
    // zálohy startují zároveň s ním (jinak až při potížích, viz cteni-poradi.ts).
    const zalohyHned = !!imageBase64 && body.cteniFotky === "vse";
    // Kolikáté čtení téže zprávy to je — střídá náhradní verze Gemini.
    const kolo = Number.isFinite(Number(body.kolo)) ? Math.max(0, Math.floor(Number(body.kolo))) : 0;

    // 🔎 Fotka se nejdřív přepíše na text (Google Vision, 12. 10. 2026 majitel:
    // „ať to rovnou udělá Google Vision a pak teprve AI čte ten text"). Gemini
    // pak dostane fotku i přepis, ostatní AI čtou přepis jako text.
    const chybyOcr: string[] = [];
    const ocrText = imageBase64 && visionKey && !vynechat.has("ocr")
      ? await prepisFotkyGoogle({ klic: visionKey, imageBase64, admin: supabase, chyby: chybyOcr, timeoutMs: Math.min(12_000, Math.round(stropMs / 4)) })
      : "";

    // Když je ke zprávě přiložená i FOTKA, AI ji přečte taky (Gemini vision).
    // Fotka je zdrojová objednávka; text zprávy je jen doplněk (popisek).
    const photoSection = !imageBase64 ? "" : ocrText ? sekceOcr(true) : `

📷 FOTKA OBJEDNÁVKY Z WHATSAPP:
K této objednávce je přiložená i FOTKA (viz obrázek v požadavku). Přečti objednávku PŘEDEVŠÍM Z FOTKY.
- raw_text = doslovný přepis CELÉHO textu z fotky, řádek po řádku, v pořadí jako na fotce (i nečitelné části).
- Ke KAŽDÉMU řádku fotky s objednávkovým údajem MUSÍ existovat položka v items (viz pravidla výše).
- Čísla čti VELMI POZORNĚ (5x30 ≠ 5x50, 3 vs 5 vs 8, 0 vs 6).
- Text zprávy níže je jen doplněk k fotce — má přednost to, co je na fotce.
${RUKOPIS_LISTKU}`;

    const prompt = `Jsi asistent pro pivovar. Níže je text objednávky piva z WhatsApp (může to být celý měsíc konverzace od VÍCE odběratelů).
Přečti VŠECHNY objednávky a vrať je jako strukturovaná data. NIKDY nevynechávej žádnou položku objednávky — i když si nejsi jistý, vrať ji s tím, co jsi rozpoznal, a nech neznámé hodnoty jako null.
${PRAVIDLA_CTENI_OBJEDNAVEK}
KRITICKÉ POKYNY PRO ČTENÍ TEXTU:
1. ČTI POZORNĚ každý řádek textu — nespěchej, nevynechávej řádky.
2. ČÍSLA čti VELMI POZORNĚ — "5x30" NENÍ "5x50", "10x50" NENÍ "10x30". Rozdíl mezi 3 a 5, 0 a 8, 1 a 7 je kritický.
3. Pokud si nejsi jistý číslem, zkus ho odvodit z kontextu (např. "12sv 5x30" — 30 je objem kegu, 5 je počet).
4. ČTI CELÝ TEXT, ne jen první řádky. Objednávky často pokračují na více řádcích.
5. Věnuj zvláštní pozornost JMÉNU ODBĚRATELE — obvykle je v hlavičce zprávy, v oslovení, nebo v podpisu.
6. ČÍSLA OBJEMU (50, 30, 20, 15, 10, 1.5, 1, 0.5, 0.33) jsou KRITICKÁ — špatné přečtení objemu znamená špatný obal (KEG vs. lahev vs. PET).
 7. Pokud je číslo napsané jako "0,5" nebo "0.5", je to VŽDY skleněná lahev 0.5l — nikdy to nečti jako "05" nebo "5".
 8. Pokud je číslo napsané jako "1,5" nebo "1.5", je to VŽDY PET 1.5l.
 9. KRITICKÉ — NEPLÉTEJ SI OBJEM A MNOŽSTVÍ! Zápis "20l 1x" znamená OBJEM 20 litrů (KEG 20l) a MNOŽSTVÍ 1 kus. NIKDY to nečti jako "1l 20x" (PET 1l, 20 kusů). Stejně tak "30l 2x" = 2× KEG 30l, NE 30× PET 1l. Číslo s "l" (litr) je VŽDY OBJEM/obal, číslo s "x" nebo "ks" je VŽDY MNOŽSTVÍ. Pokud je na řádku "20l 1x", quantity=1 a package_label="KEG 20l".
10. Pokud je na řádku objem s "l" (např. "20l", "30l", "50l", "1,5l") a zvlášť množství s "x" (např. "1x", "2x", "5x"), přiřaď je SPRÁVNĚ: objem → package_label, množství → quantity. NIKDY je neprohoď.
11. KRITICKÉ — "VŠE [stupeň]" NA KONCI OBJEDNÁVKY: Pokud je na konci objednávky napsáno "vše 11sv", "vse 11sv", "vše 11", "vse 11", "všechno 11sv" apod., znamená to, že VŠECHNY položky v objednávce jsou TOHO STUPNĚ. Např. "2x30 10x50 vše 11sv" = 2× KEG 30l piva 11° světlé A 10× KEG 50l piva 11° světlé. Přiřaď tento stupeň VŠEM položkám objednávky, i když u nich není explicitně napsaný.
12. Pokud je na konci objednávky "vše [stupeň]" (např. "vše 12sv", "vše tmavá", "vše 10"), aplikuj tento stupeň/barvu na VŠECHNY položky v objednávce. NIKDY nenechávej položky bez stupně, pokud je na konci "vše [stupeň]".
13. KRITICKÉ — STUPEŇ NA ZAČÁTKU ŘÁDKU SE APLIKUJE NA VŠECHNY POLOŽKY NA TOM ŘÁDKU: Pokud řádek začíná stupněm (např. "11sv 3x30 3x20 15x1"), platí tento stupeň pro VŠECHNY položky na tom řádku, i když u nich není explicitně napsaný. Příklad: "11sv 3x30 3x20 15x1" = 3× KEG 30l piva 11° světlé, 3× KEG 20l piva 11° světlé, 15× PET 1l piva 11° světlé. Přiřaď tento stupeň VŠEM položkám na řádku.
14. Pokud řádek začíná stupněm (např. "12sv 2x50 1x30"), aplikuj tento stupeň na VŠECHNY položky na tom řádku. NIKDY nenechávej položky bez stupně, pokud řádek začíná stupněm.
15. KRITICKÉ — ROZLIŠUJ "1l" OD "1,5l": "1l" (1 litr) a "1,5l" (1,5 litru) jsou RŮZNÉ objemy. "1l" = PET 1l, "1,5l" = PET 1.5l. NIKDY nezaměňuj "1l" za "1,5l" a naopak. Pokud je napsáno "1l" (bez čárky/tečky), je to PET 1l. Pokud je napsáno "1,5l" nebo "1.5l", je to PET 1.5l.
16. POZNÁMKY K OBJEDNÁVCE: Pokud je v objednávce napsáno "(bez etiket)", "bez etiket", "bez etikety" apod., zahrň tento text do raw_line příslušné položky, aby aplikace mohla poznámku automaticky přidat k objednávce. Stejně tak pro "sklo", "výčep", "podtácky", "vrácení lahví" a další poznámky.
17. KRITICKÉ — ČÍSLO "1" A OBJEM: Pokud je u položky napsáno jen "1" (bez "l", bez "x"), může to znamenat buď MNOŽSTVÍ 1 kus, nebo OBJEM 1 litr (PET 1l). Rozhodni podle kontextu:
    - "1x30" → quantity=1, package="KEG 30l" (1 je množství, 30 je objem)
    - "12sv 1" → quantity=1, package="KEG 30l" (výchozí obal, 1 je množství)
    - "1l" nebo "1 l" → quantity=1, package="PET 1l" (1 je objem)
    - "PET 1" → quantity=1, package="PET 1l"
    - Pokud je "1" u objemu kegu (30/50/20/15/10), je to MNOŽSTVÍ. Pokud je "1" samostatně u piva bez jiného objemu, je to MNOŽSTVÍ 1 kus s výchozím obalem KEG 30l.
18. KRITICKÉ — BEDNY / BASY (PŘEPRAVKY) S LAHVEMI: Pokud je v objednávce napsáno "bedna", "bedny", "beden", "basa", "basy", "přepravka", "přepravky" apod., znamená to přepravku s lahvemi. JEDNA bedna (basa) = 20 ks lahví. Obal je VŽDY "Lahve 0.5l" — lahev 0,33 l (package_label="Lahve 0.33l") jen když je v textu výslovně 0,33 / třetinka. Postup:
    - "1 bedna tmavého" = 20 ks lahví 0.5l tmavého piva (quantity=20, package_label="Lahve 0.5l")
    - "2 bedny 12sv" = 2 × 20 = 40 ks lahví 0.5l piva 12° světlého (quantity=40, package_label="Lahve 0.5l")
    - "2 basy sklo 12sv" = 40 ks lahví 0.5l 12° (quantity=40, package_label="Lahve 0.5l")
    - "3 bedny 0,33 12sv" = 60 ks lahví 0.33l (quantity=60, package_label="Lahve 0.33l")
    VŽDY vynásob počet beden (bas) číslem 20 a výsledek zapiš jako quantity. Stupeň/barva piva se určí podle textu (např. "tmavého" = tmavé, "12sv" = 12° světlé).
19. KRITICKÉ — 50L SUDY: POKUD JE V OBJEDNÁVCE 50L, 50 L, 50, "VELKÝ SUD", "SUD 50" NEBO "KEG 50", PAK JE OBAL VŽDY "KEG 50l"! NIKDY NEPIŠ "KEG 30l" ANI "30l"! Pokud je u položky uvedeno "50l", "50 l", "50", "velký sud", "sud 50", "keg 50", Obal/package_label MUSÍ BÝT "KEG 50l"! NIKDY to nepiš jako "KEG 30l" ani nenechávej obal prázdný!
20. KRITICKÉ — VYHODNOCENÍ LAHVÍ 20x0,5 A 20x0,33: Pokud je v textu "20x0,5" nebo "20x0.5" nebo "20 ks 0,5l", jde o 20 ks lahví 0,5l (package_label: "Lahve 0.5l")! NIKDY to nepiš jako 0.33l! Pouze pokud je výslovně napsáno "0,33" nebo "0.33" (např. "20x0,33"), použij "Lahve 0.33l".
21. KRITICKÉ — STUPEŇ PATŘÍ K TÉ OBJEDNÁVCE, U KTERÉ JE NAPSANÝ: Stupeň/barva piva napsaná v konkrétní zprávě patří TÉ objednávce (položkám té zprávy), u které je napsaná. Pokud je u jiné objednávky (jiné zprávy/dne/odběratele) napsaný jiný stupeň, NEPŘENÁŠEJ ho mezi objednávkami. Pokud u objednávky stupeň napsaný není a nejde ho jednoznačně dovodit z kontextu odpovědi (viz pravidla u ODPOVĚDÍ), ponech degree=null a NEDOSAZUJ ho z jiné objednávky.
22. KRITICKÉ — NIKDY NEPŘEPISUJ "1,5" NA "15"! To jsou dva ÚPLNĚ JINÉ obaly: "1,5" (jeden a půl) = PET 1.5l, "15" (patnáct) = KEG/sud 15l. Slovo "PET" nebo "petka" u položky (i s překlepem — "peT", "pet.", "pETR", "peťky", "petky") ZARUČUJE, že číslo u něj je 1,5 nebo 1 (PET) — NIKDY 15. Kegy 15l jsou vzácné a vyskytují se JEN v kontextu ostatních objemů sudů (50/30/20/10) nebo se slovem "keg"/"sud" v blízkosti, NIKDY vedle slova "PET"/"petka". Pokud vidíš "PET 15" nebo "petka 15", je to skoro jistě ztracená čárka — správně je "PET 1,5".
23. KRITICKÉ — NADPIS SEZNAMU URČUJE OBAL VŠECH POLOŽEK POD NÍM: Objednávky často mají tvar "nadpis" (např. "PET:", "PET", "Petky:", "Lahve:", "Sudy:", "Kegy:") a POD ním seznam čísel/piv BEZ opakování obalu na každém řádku. Nadpis platí pro VŠECHNY položky pod ním, dokud se neobjeví jiný nadpis nebo jiný explicitní obal u konkrétní položky. Příklad:
    "PET
    12sv 1,5
    10° 1
    tmavé 1,5"
    → všechny 3 položky mají package_label PET (podle čísla u nich: 1.5l/1l/1.5l), NIKOLIV KEG — i kdyby číslo u položky bylo napsané jako holé "15" nebo "1" bez desetinné čárky, protože nadpis "PET" jednoznačně určuje kategorii obalu pro celý seznam pod ním.

ODPOVĚDI NA ZPRÁVY = KONTEXT (VELMI DŮLEŽITÉ):
V WhatsApp se na objednávku často ODPOVÍDÁ — další zpráva je pokračováním/doplněním té PŘEDCHOZÍ (stejný odběratel, stejný den), NE nová samostatná objednávka. Typicky může jít o: citaci původní zprávy, slova jako "ještě", "k tomu", "dále", "a", "do objednávky přidej", "pak taky", "jo a ještě", nebo odpověď obsahuje jen čísla/piva bez jména odběratele.

0a. KRITICKÉ — ⭐ OZNAČENÍ "TOHLE JE ODPOVĚĎ NA..." MÁ ABSOLUTNÍ PŘEDNOST PŘED POŘADÍM ZPRÁV: Pokud má zpráva v seznamu níže označení "⭐ TOHLE JE ODPOVĚĎ NA ZPRÁVU S TÍMTO TEXTEM", je to skutečná WhatsApp citace (uživatel klepnul na konkrétní starší zprávu a odpověděl na NI) — NE odhad. Najdi v seznamu zprávu, jejíž text odpovídá tomu citovanému, a doplnění/opravu z pravidel 1–11 níže aplikuj PRÁVĚ na TU zprávu/objednávku (jejího odběratele a den) — i kdyby mezitím v chatu přišly JINÉ, nesouvisející objednávky jiných odběratelů. Bez tohohle označení (zpráva ho nemá) postupuj podle pravidel 1–11 a bodu 13 níže (odhad podle pořadí a jazykových signálů, opatrně kvůli sdílenému chatu s více odběrateli).

POSTUP při čtení vícenásobné/odpověďové zprávy:
0. Pokud zpráva neobsahuje žádné konkrétní objednávkové údaje (množství, obal, pivo, stupeň) a obsahuje pouze obecná potvrzení („ok“, „ano“, „dobře“, „budem“, „jo“, „potvrzuji“, „+1“, „stejné“, emotikony ze sad 👍👌✅✔️), celou ji ignoruj, neextrahuj z ní žádné položky. Tím zabráníš přidávání duplicit nebo neúplných záznamů.


1. NEČTI řádky tupe, jeden vedle druhého, jako izolované položky. VŽDY vezmi v úvahu KONTEXT CELÉ konverzace (seznam ROZPOZNANÝCH ZPRÁV níže s plnými texty).
2. Když zpráva zjevně NAVAZUJE na předchozí zprávu od stejného odběratele ve stejný den (obsahuje "ještě", "k tomu", "přidej", "doplň", citaci, nebo jen doplňky), NESLUČUJ ji do samostatné částečné objednávky, ale DOPLŇ ji k původní objednávce toho odběratele a dne.
3. Chybějící informace v odpovědi DOBER z původní zprávy: pokud se odpověď zmiňuje o pivu/obalu jen částečně (např. "k tomu ještě 2x 30l"), doplň stupeň/balení/odbyvatele z původní (citované/předchozí) objednávky, ke které odpověď patří.
4. Pokud odpověď neobsahuje jméno odběratele, použij odběratele a datum z té předchozí/původní zprávy, na kterou odpovídá (stejné place_name i date).
5. Nech raw_line každé položky odpovídat tomu textu, ze kterého reaguje, aby bylo jasné, že patří do stejné objednávky, a místo aby se každý řádek bral jako jiná objednávka.
6. KRITICKÉ — IGNORUJ CITOVANÉ ZPRÁVY A REAKCE VE WHATSAPPU: Ve WhatsApp chatu se při odpovědi zobrazuje CITOVANÁ ZPRÁVA (v rámečku nahoře v bublině zprávy, kde je zopakované jméno odesílatele a text původní zprávy). NIKDY neextrahuj položky z CITOVANÉ ZPRÁVY jako novou samostatnou objednávku — je to jen zopakovaný text původní zprávy. Texty pod citací typu "3x30 čeho", "čeho?", "jaké pivo?", "ok", "platí", "příští týden", "díky" jsou CHATOVÉ DOTAZY/KOMENTÁŘE, NIKOLIV samostatné objednávky. Neextrahuj z nich nové položky.
   ⚠️ Tohle platí STEJNĚ i pro DOPLNĚNÍ (bod 2–3 výše, "Plus"/"ještě"/"k tomu")! Citovaný text ("⭐ TOHLE JE ODPOVĚĎ NA ZPRÁVU S TÍMTO TEXTEM") slouží JEN k tomu, abys našel/l tu původní zprávu v seznamu a věděl/a, ke kterému odběrateli/dni doplnění patří — NENÍ to zdroj položek. Vrať z citované zprávy JEN ty položky, které skutečně vidíš v jejím VLASTNÍM textu ve Zprávě výše v seznamu (ne z uvozovek u ⭐), plus to, co je NOVĚ napsané v aktuální odpovědi. Příklad chyby, kterou NESMÍŠ udělat: odpověď "Plus 3x10 11sv" (doplnění k objednávce Maneo) smí vrátit JEN položku 3× 10l 11° — pokud v aktuální odpovědi není napsaná žádná další položka, nevymýšlej/nepřidávej k ní žádnou další položku "navíc" jen proto, že se podobně formulovaná objevuje v citovaném textu.
7. KRITICKÉ — IGNORUJ CHATOVÝ TEXT, KTERÝ NEPATŘÍ K OBJEDNÁVCE (ZBYTEK JINÉ KONVERZACE):
   Do zprávy se občas připlete kousek textu, který s objednávkou NESOUVISÍ — zbytek
   předchozí/jiné konverzace nebo odpověď na otázku jiného odesílatele (jiné téma).
   Takový text NEPARSUJ jako položky a NEDOPLŇUJ k němu pivo/obal/stupeň z předchozích
   řádků (dědění kontextu platí JEN pro skutečné řádky objednávky, ne pro tento text).
   Poznáš ho takto:
   - je to za ukončením objednávky („Děkuji moc.", „Díky moc.", „Díky.", „Moc děkuji")
     a NEnavazuje na objednávku (chybí „ještě", „k tomu", „přidej", „doplň", „a taky"),
   - nemá odrážku (•/‑/–), neobsahuje název odběratele a nezačíná konkrétní položkou
     (množství + pivo/objem),
   - typicky obsahuje chatové obraty typu „Ty máme", „my máme", „Tak ...", „tohle",
     „to k tomu nepatří", „mimo objednávku".
   PŘÍKLAD:
   Text: „Malesice\n• SV 12 = 3x50l KEG + 24x1,5l PET (bez etikety) + 20x0,5l lahev (etiketa MM)\n• Jantar 12 = 3x30l KEG + 12x1,5l PET…..Děkuji moc.\nTy máme 3x\nTak 1x15 + 1x20l"
   → VRAŤ JEN položky objednávky Malešice (SV 12: 3× KEG 50l + 24× PET 1.5l + 20× Lahve 0.5l, pivo 12° Světlá; Jantar: 3× KEG 30l + 12× PET 1.5l, pivo Jantar). Řádky „Ty máme 3x" a „Tak 1x15 + 1x20l" IGNORUJ — nepatří k objednávce, nepřidávej z nich žádné položky a nedoplňuj je pivem z předchozích řádků.

8. KRITICKÉ — DEDUPLIKACE STEJNÉ OBJEDNÁVKY: Pokud je stejný odběratel a stejná položka zmíněna/zopakována vícekrát (např. v původní zprávě a následně v citaci nebo v otázce), VYTVOŘ TUTO POLOŽKU POUZE JEDNOU!
9. KRITICKÉ — KDYŽ OBJEDNÁVKA NEMÁ STUPEŇ, HLEDEJ HO V KONTEXTU ODPOVĚDI; POKUD HO NENAJDEŠ, NECH HO PRÁZDNÝ: Stává se, že objednávka je napsaná JEN jako objem: např. "Terasa 2x50" = 2× KEG 50l, ale STUPEŇ/DRUH PIVA v tom řádku není. Pod ní může být dotaz a odpověď, která stupeň dodá — např. dotaz účetní "co to je?" a odpověď "8" (znamená 8°). POSTUP:
   1) Pokud položka NEMÁ stupeň/beer_name ve svém vlastním řádku, podívej se do KONTEXTU té konverzace (navazující odpověď/upřesnění). Pokud je v odpovědi jednoznačný stupeň (např. "8" = 8°, "10", "12sv", "11"), DOPLŇ ho k té objednávce → např. "Terasa 2x50" + odpověď "8" = 2× KEG 50l piva 8° (beer_name i degree upřesni podle katalogu).
   2) Odpověď patří TÉ objednávce, ze které/s níž komunikace pokračuje (stejný odběratel, stejný den). Nesmíš použít stupeň z jiné objednávky jiného odběratele/dne.
10. KRITICKÉ — ODPOVĚĎ MŮŽE PŮVODNÍ OBJEDNÁVKU I UPRAVIT (NEJEN DOPLNIT): Pokud odpověď na předchozí zprávu OPRAVUJE/UPRAVUJE původní data (např. "těch 2x50 neber, dej 3x50", "místo 12sv chci 11sv", "sudů místo 2 bude 5", "k tomu 2x30 NE, jen 1x20"), pak na základě odpovědi UPRAV počet/obal/stupeň TÉ PŮVODNÍ položky v původní objednávce — ne jen přidej nový řádek. Výsledná objednávka = původní záměr PO spotřebování úprav z odpovědi.
11. Rozlišení „doplň" vs „oprav": slova jako "ještě", "k tomu dod"/"přidej", "a ještě", "budu brát i" = DOPLNĚNÍ (přidej nové položky k téže objednávce). Slova jako "ne", "neber", "místo", "oprav", "změ", "bude 3x", "radši", "jen 1x" = OPRAVA (uprav existující položku původní objednávky). Vypočítej výslednou objednávku PO všech úpravách a nevytvářej duplicitní/staré řádky.
12. KRITICKÉ — SEZNAM ZPRÁV JE CHRONOLOGICKÝ, POSLEDNÍ ZPRÁVA JE NEJNOVĚJŠÍ: Zprávy v seznamu níže jsou seřazené od NEJSTARŠÍ po NEJNOVĚJŠÍ. Poslední zpráva v seznamu je ta, kterou právě zpracováváš. Když je to odpověď na předchozí zprávu, může obsahovat FINÁLNÍ ÚPRAVU objednávky (doplnění NEBO opravu). VÝSLEDKEM je objednávka PO všech úpravách z poslední zprávy — nikdy nevracej zároveň starou i upravenou verzi téže položky/objednávky. Datum (date) a odběratele (place_name) vezmi z původní zprávy, ke které odpověď patří (doplnění/oprava sama je obvykle neobsahuje).
13. KRITICKÉ — STEJNÝ CHAT/ODESÍLATEL ČASTO PŘEPOSÍLÁ OBJEDNÁVKY VÍCE RŮZNÝCH ODBĚRATELŮ! Odesílatel/participant v tomto chatu bývá jedna osoba (např. řidič/dispečer), která do JEDNOHO chatu postupně přeposílá objednávky od RŮZNÝCH, VZÁJEMNĚ NESOUVISEJÍCÍCH zákazníků. Stejný odesílatel/participant tedy NENÍ důkaz, že jde o stejnou objednávku — rozhoduje POUZE to, jestli zpráva zjevně NAVAZUJE na tu předchozí (viz body 1–11: obsahuje "ještě"/"k tomu"/"přidej"/citaci/jen doplňky BEZE jména odběratele) NEBO uvádí SVÉHO VLASTNÍHO, jinak pojmenovaného odběratele.
    - Pokud poslední zpráva (nebo k ní přiložená FOTKA) sama uvádí KONKRÉTNÍHO odběratele — jméno firmy/osoby v textu, oslovení "pro [jméno]", nebo hlavičku/logo na faktuře/nabídkovém listu na fotce (např. "Maneo, s.r.o.") — je to VŽDY SAMOSTATNÁ, KOMPLETNÍ objednávka TOHOTO odběratele.
    - V takovém případě NIKDY nepřidávej položky z jiných zpráv v kontextu, i kdyby byly od téhož odesílatele/participanta a i kdyby byly z téhož dne — patří jinému odběrateli.
    - Kontext (předchozí zprávy) použij k DOPLNĚNÍ jen tehdy, když poslední zpráva SAMA žádného vlastního odběratele needuje a zjevně navazuje na tu bezprostředně předchozí (viz body 1–4).
    PŘÍKLAD: Zpráva 1 "Pivní Kvelb\n10° - 8x30l KEG..." (odběratel Pivní Kvelb), zpráva 2 "Pro Romana Šonku... 2x50l 12sv" (odběratel Roman Šonka), zpráva 3 fotka faktury s hlavičkou "Maneo, s.r.o." (odběratel Maneo) — i když jsou všechny tři od stejného odesílatele ve stejném chatu, jde o TŘI ZCELA SAMOSTATNÉ objednávky tří různých odběratelů. Při zpracování zprávy 3 vrať POUZE položky z faktury Maneo — položky Pivní Kvelbu ani Romana Šonky do ní NIKDY nepřidávej.
14. KRITICKÉ — I JEDNA ZPRÁVA MŮŽE OBSAHOVAT VÍCE RŮZNÝCH MÍST DODÁNÍ NAJEDNOU: Pokud JEDNA zpráva vyjmenuje víc různých míst/odběratelů (např. víc adres, "sklad", konkrétní čtvrť/lokalitu), přiřaď KAŽDÉ položce vlastní place_name podle toho místa, ke kterému se v textu vztahuje — NIKDY nepřiřazuj všem položkám ze zprávy jen první zmíněné místo. Zvlášť "Žižkov"/"Zizkov": bývá to samostatná dodávka, která jezdí JINDY než zbytek objednávky ve stejné zprávě (i od stejného odesílatele jako Radek) — i když je psaná ve stejné zprávě jako jiná místa (např. "Dadali", "Sklad"), VŽDY jí dej vlastní place_name "Žižkov" (nebo přesný název z textu) a NIKDY ji neslučuj do položek jiného místa ze stejné zprávy.








KRITICKÉ PRAVIDLO PRO CELÝ MĚSÍC KONVERZACE:
Text může obsahovat objednávky od VÍCE odběratelů v RŮZNÝCH dnech. Každá zpráva má časové razítko (např. "[12:00, 1.1.2026]") a jméno odesílatele. Postup:
1. ROZDĚL text na jednotlivé zprávy podle časových razítek.
2. Pro KAŽDOU zprávu urči odběratele (place_name) podle jména odesílatele (kontakt v WhatsApp).
3. Pro KAŽDOU položku urči datum (date) z časového razítka té zprávy, ve které se nachází.
4. Pokud stejný odběratel poslal objednávky v RŮZNÝCH dnech, vytvoř SAMOSTATNÉ položky pro každý den (každá s vlastním date).
5. NIKDY neslučuj objednávky od stejného odběratele z různých dnů do jedné.
6. NIKDY nevynechávej položky jen proto, že se opakují — každá objednávka v jiný den je samostatná.

DŮLEŽITÉ: ROZDĚLENÍ NA JEDNOTLIVÉ POLOŽKY
Pokud je na jednom řádku více položek oddělených slovem "a" (např. "Seeberg 4x30 12sv a 2x30 12sv"), ROZDĚL je na SAMOSTATNÉ položky:
- První položka: quantity=4, package_label="KEG 30l", beer_name=12° světlé, place_name="Seeberg"
- Druhá položka: quantity=2, package_label="KEG 30l", beer_name=12° světlé, place_name="Seeberg"
Obě položky mají stejného odběratele (place_name) a stejný raw_line.

KRITICKÉ PRAVIDLO PRO ROZDĚLENÍ POLOŽEK SE SLOVEM "a":
Pokud řádek obsahuje slovo "a" mezi dvěma objednávkovými vzory (např. "2x50 12sv a 2x50 vosma"), MUSÍŠ ho rozdělit na DVA samostatné items:
- "2x50 12sv a 2x50 vosma" → item 1: quantity=2, package_label="KEG 50l", beer_name=12° světlé; item 2: quantity=2, package_label="KEG 50l", beer_name=8° (vosma)
- "4x30 12sv a 2x30 12sv" → item 1: quantity=4, package_label="KEG 30l", beer_name=12° světlé; item 2: quantity=2, package_label="KEG 30l", beer_name=12° světlé
- "3x20 tmava a 1x20 12sv" → item 1: quantity=3, package_label="KEG 20l", beer_name=12° tmavé; item 2: quantity=1, package_label="KEG 20l", beer_name=12° světlé
NIKDY neslučuj dvě různé položky do jedné, i když jsou na stejném řádku. Každá položka s vlastním množstvím, pivem a obalem = SAMOSTATNÝ item.


KRITICKÉ PRAVIDLO PRO ODBĚRATELE (ODBĚRATEL JE VŽDY V TEXTU ZPRÁVY):
1. JMÉNO ODBĚRATELE JE VŽDY NAPSÁNO PŘÍMO V TEXTU OBJEDNÁVKY / ZPRÁVY (např. "Naseb", "Malesice", "Žižkov", "Seeberg", "Lokálka", "U Zajíce", "U Labutě").
2. ODESÍLATELÉ ZPRÁV V HLAVIČCE WHATSAPP jako "Pojmi", "Bednář", "Bendat", "Gábina účetní", "Gábina", "Účetní" JSOU POUZE ODESÍLATELÉ (předávají nebo posílají zprávy z telefonu), NIKOLIV ODBĚRATELE! NIKDY nepoužívej tato jména odesílatelů jako place_name!
3. VŽDY hledej název odběratele / hospody V TEXTU ZPRÁVY (tělo zprávy):
   - Může být na začátku řádku nebo před objednávkou (např. "Naseb 2x50", "Malesice 5x30 12sv", "Žižkov 3x50")
   - Může být uveden jako "pro [odběratel]", "na [odběratel]", "do [odběratel]" (např. "pro Naseb", "do Malesic", "na Žižkov")
   - Může být samostatně v textu zprávy stejným písmem
4. Pokud je v textu zprávy napsáno "Lokálka 10x50", place_name = "Lokálka" (z textu). I kdyby byl odesílatel zprávy "Petr Bednář" nebo "Pojmi" nebo "Gábina", VŽDY má přednost název odběratele z textu zprávy!
5. Seznam "ZNÁMÍ ODBĚRATELÉ" níže obsahuje existující odběratele. Pokud text v zprávy odpovídá byť i přibližně (překlep, OCR šum) některému z nich, POUŽIJ PŘESNÝ NÁZEV ze seznamu.
6. NIKDY nepoužívej jako place_name: "Pojmi", "Bednář", "Bendat", "Gábina", "Gábina účetní", "Účetní", "WhatsApp", "Pivovar", "Zajíc", "Dnes", "Včera".
7. Pokud NELZE z textu zprávy určit žádného odběratele ani po porovnání se ZNÁMÍ ODBĚRATELÉ, projdi nejdřív obecný vzorec v bodě 13 níže — teprve pak, pokud opravdu nic nenajdeš, vrať null.
8. Pokud je v textu objednávky napsáno "pro [jméno]" nebo "do [jméno]" nebo "na [jméno]", použij toto jméno jako place_name (má přednost i před jménem z hlavičky WhatsApp). PŘÍKLAD: i když je odesílatel zprávy "Petr Bednář", ale v textu objednávky je "pro Lukase", place_name = "Lukas" (jméno z textu). VŽDY hledej jméno odběratele v textu NEJDŘÍV a dej mu přednost před hlavičkou WhatsApp.
9. NIKDY nepoužívej jako place_name název piva, objem kegu, nebo jiné údaje o objednávce (např. "10x50", "KEG 30l", "12sv"). Pokud je napsáno "Lokálka Říčany 10x50", place_name = "Lokálka Říčany" a "10x50" je objednávka (10× KEG 50l).
10. ODESÍLATEL MŮŽE BÝT ODBĚRATEL — POUZE jako záloha, když text žádného odběratele neobsahuje: Pokud v textu zprávy NENÍ žádné jméno odběratele, můžeš jako place_name použít JMÉNO ODESÍLATELE (kontakt v WhatsApp), ALE POUZE pokud je to skutečný odběratel (hospoda/restaurace/osoba objednávající pivo), NE zaměstnanec pivovaru ("Pojmi", "Bednář", "Gábina", "Účetní", "Petr") a NE pivovar samotný ("Zajíc", "Hospoda U Zajíce", "Pivovar").
11. PŘÍSNĚ ZAKÁZÁNO — NEVYMÝŠLEJ ODBĚRATELE: Nikdy nepoužívej jako place_name název ze seznamu ZNÁMÍ ODBĚRATELÉ, který se NEVYSKYTUJE v textu zprávy ani ve jméně odesílatele — to je vymýšlení a vede k objednávce u špatného zákazníka. (Tohle NENÍ v rozporu s bodem 13 — tam nejde o vymýšlení, ale o použití jména/místa, které v textu SKUTEČNĚ JE, jen nesedí přesně na žádného ze ZNÁMÍ ODBĚRATELÉ.)
12. MÍSTO/ADRESA JE TAKY ODBĚRATEL — NEVRACEJ null JEN PROTO, ŽE NÁZEV ZNÍ JAKO ADRESA NEBO MÍSTO KONÁNÍ: Tenhle pivovar běžně dováží i na jednorázové akce (svatby, hrady, zámky, sportoviště, soukromé pozemky) a takovou objednávku eviduje POD NÁZVEM TOHO MÍSTA/AKCE — to je odběratel, i když zní jako adresa, ne jako firma nebo hospoda. Pokud zpráva používá vzorec "na [místo]", "pro [místo]" nebo "do [místo]" (viz bod 3) a jiný kandidát na odběratele v textu není, POUŽIJ TO MÍSTO jako place_name — i kdyby to bylo jméno hradu, obce, ulice nebo jiné adresy. NEVRACEJ null jen z opatrnosti, že "místo není totéž co zákazník" — pro tenhle pivovar TOTÉŽ JE. PŘÍKLAD: "Na Vildstejn, Skalná\n2x30l 12sv\n2x30l tmava" → place_name = "Vildstejn, Skalná" (NE null — "Vildstejn, Skalná" je jméno hradu/obce a zároveň jméno odběratele téhle objednávky).
13. OBECNÝ VZOREC — ODBĚRATEL JE TÉMĚŘ VŽDY NĚKDE V TEXTU, NEVZDÁVEJ SE NA null PŘEDČASNĚ: Než vrátíš place_name: null, projdi text ještě jednou a hledej JAKÉKOLIV jméno osoby, firmy, spolku, hospody nebo místa/akce, které v textu je a NENÍ to: název/stupeň piva (katalog), objem/obal ("10", "20", "30", "50", "l", "ks", "KEG", "PET", "lahev"...), datum/den, nebo obecné slovo/fráze ("prosím", "díky", "zítra", "dnes", "sklad", "vyzvedne", "faktura", "výdejka", "objednávka") a NENÍ to jméno odesílatele/zaměstnance pivovaru (viz body 2, 6). Typické vzorce, kde bývá schovaný:
   - "pro [jméno]", "od [jméno]", "u [jméno]" — i ŘETĚZENÉ, např. "pro Tomáše od Marušky" → CELÉ "Tomáš od Marušky" je jméno odběratele, NE jen samotné křestní jméno "Tomáš".
   - "na [místo/akci]", "do [místo]" — název akce nebo místa konání (svatba, lázně, hrad, sportoviště…), viz bod 12.
   - Vlastní jméno psané s velkým písmenem uprostřed věty, i mimo výše uvedené vzorce (např. "z Koruna", "u Kropfa").
   - Cokoliv, co zpráva zmiňuje jen jednou a na co se dá napojit celá objednávka, i když to není klasický název hospody/firmy a i když to neodpovídá ničemu ze ZNÁMÍ ODBĚRATELÉ.
   Pokud najdeš byť jen jedno takové slovo/frázi, POUŽIJ JI jako place_name. Teprve když text opravdu NEOBSAHUJE VŮBEC ŽÁDNÉ takové jméno/místo/frázi (např. zpráva je jen "3x30 12sv" bez jediného dalšího slova), vrať null. PŘÍKLAD: "Pro Tomase od Marusky z koruna na akci do Frantiskovych lazni prosim 3x50l jantar" → place_name = "Tomáš od Marušky" (hlavní odběratel je pojmenovaná osoba za "pro"; "z koruna" a "do Frantiskovych lazni" jsou jen doplňkové údaje o původu/místě akce, ne samotný odběratel).

KAŽDÁ položka objednávky má:
- quantity: počet kusů (číslo)
- degree: stupeň piva jako text např. "10°", "11°", "12°", "13°" (pokud recognizable)
- beer_name: NÁZEV PIVA PŘESNĚ TAK, JAK JE V KATALOGU NÍŽE (viz "DOSTUPNÁ PIVA V KATALOGU"). VELMI DŮLEŽITÉ POŘADÍ POSTUPU:
  1) Nejprve zkontroluj NAUČENÉ ZKRATKY PRO PIVA níže — pokud text odpovídá byť jen přibližně/foneticky některé z nich, POUŽIJ PŘESNĚ ten namapovaný název piva.
  2) Pokud žádná naučená zkratka nesedí, porovnej text se seznamem DOSTUPNÁ PIVA V KATALOGU níže a najdi NEJBLIŽŠÍ SHODU (podle stupně/barvy/zkratky/překlepu) — vždy upřednostni existující položku z katalogu před vymýšlením vlastního názvu.
  3) Teprve pokud text opravdu neodpovídá ničemu z katalogu ani naučeným zkratkám, vrať null — nikdy nevymýšlej název, který v katalogu není.

  ROZPOZNÁVÁNÍ STUPNĚ/DRUHU PIVA — velmi časté zkratky a jejich význam (piš je i s překlepy):
  - ⚠️ KRITICKÉ PRAVIDLO — ČÍSLO (8–16) NAPSANÉ U ZKRATKY/STUPNĚ/BARVY URČUJE STUPEŇ, ZKRATKA URČUJE BARVU: Číslo napsané vedle barvy/zkratky VŽDY určuje stupeň — bez ohledu na pořadí. Platí v OBOJÍM pořadí: "11sl" i "sl 11" = 11° světlé, "sv 12" i "12sv" = 12° světlé, "tm 12" i "12tm" = 12° tmavé. Bez čísla = výchozí 12° ("sl"/"svetly"/"lezak" = 12° světlé, "tm"/"tmavy" = 12° tmavé). NIKDY nepřehazuj číslo mezi položkami — "11sl" je VŽDY 11° (ne 12°), "sv 12" je VŽDY 12° (ne 11°).
  - "8", "8°", "vosmička", "osmička", "cyklo", "cykloosma" → stupeň 8°
  - "10", "10°", "desítka", "10sv", "světlé výčepní", "svetle vcepni" → stupeň 10°, světlé
  - "11", "11°", "11sv", "11sl", "11 sl", "sl 11", "sv 11", "sv11", "svetly 11", "svetla 11", "jedenáctka", "jedenactka" → stupeň 11°, světlé
  - "12sv", "12sl", "12 sl", "sl 12", "sv 12", "sv12", "svetly 12", "svetla 12", "12 svetly lezak", "12 svetle lezak", "svetly lezak 12", "ležák", "lezak", "světlý", "svetly", "světlý ležák", "svetly lezak", "ležák světlý" (bez slova "tmavý/tmavy") → stupeň 12°, světlé (STUPEŇ = ČÍSLO nebo výchozí 12°)
  - "12tm", "12 tm", "tm 12", "tmavý", "tmavy", "tmavý ležák", "tmavy lezak" (bez čísla) → stupeň 12°, tmavé (STUPEŇ = ČÍSLO nebo výchozí 12°)
  - "13", "13°" → stupeň 13°
  - "Jantar", "Summer", "Hazy", "Bunny" a podobné vlastní názvy piv — pokud se objeví v textu, jde o KONKRÉTNÍ NÁZEV piva z katalogu, ne o stupeň — najdi v katalogu pivo s odpovídajícím názvem.
  - KRITICKÉ — "JANTAR": Pokud se v textu objeví "jantar", "jant", "jantar 12", "12 jantar", "12jantar" atd., VŽDY to znamená pivo s názvem "Jantar" (konkrétní pivo z katalogu), NIKDY NE 12° světlý ležák. Číslo "12" před/za slovem "jantar" NEoznačuje 12° světlé pivo — patří k názvu "Jantar" (zákazníci tak běžně zapisují). VŽDY použij beer_name = přesný název "Jantar" z katalogu. Stejně tak "jantarek" = Jantar.
  - "sv l", "svetle l", "svetly l", "světlé l", "sv l" → SVĚTLÉ pivo (12° Světlá / Světlý ležák) v KEG 30l (výchozí obal, když je jen "l" = litr/sud). quantity=null (množství není napsané).
  - "vycep", "výčep", "výčepní", "vycepni", "svetle vycepni", "světlé výčepní" → 10° výčepní pivo (Desítka), světlé. quantity=null (množství není napsané).
  - "tmave l", "tmavy l", "tmavé l", "tm l" → TMAVÉ pivo (12° Tmavá) v KEG 30l. quantity=null.
  Pokud text jasně neodpovídá žádnému z výše uvedených vzorů ani položce v katalogu, NEHÁDEJ — vrať beer_name: null, ať si to uživatel doplní ručně.
- package_label: obal — jeden z těchto: KEG 50l, KEG 30l, KEG 20l, KEG 15l, KEG 10l, Lahve 0.5l, Lahve 0.33l, PET 1.5l, PET 1l, sud 30l, sud 50l.

  ROZPOZNÁVÁNÍ OBALU — na objednávkách se typ obalu (KEG/lahev/PET) téměř nikdy nepíše slovem, pozná se PODLE ČÍSLA OBJEMU u položky:
  - Objem 50, 30, 20, 15 nebo 10 (litrů) → VŽDY sud/KEG s daným objemem (KEG 50l, KEG 30l, KEG 20l, KEG 15l, KEG 10l) — bez ohledu na to, jestli je u čísla napsáno slovo "keg", "sud", nebo jen holé číslo (např. "12sv 5x30" = 5× KEG 30l piva 12° světlé).
  - Objem 1.5 nebo 1 (litr) → VŽDY PET (PET 1.5l, PET 1l).
  - Objem 0.5 nebo 0.33 (litru) → VŽDY skleněná lahev (Lahve 0.5l, Lahve 0.33l). Pokud je v textu "0,5" nebo "0.5" (s čárkou nebo tečkou), VŽDY to znamená skleněnou lahev 0.5l — NIKDY to neinterpretuj jako KEG nebo PET.

  - Pokud je v textu explicitní slovo, které jasně odporuje výše uvedenému výchozímu odhadu (např. jasně napsáno "lahev 1l" nebo "PET 0.5l"), dej přednost tomu, co je NAPSANÉ SLOVEM.
  - Pokud u položky NENÍ uvedeno žádné číslo objemu ani slovo popisující obal, ale je jasné, že jde o objednávku sudů/kegů (typicky pivovar dodává pivo v kegu), VRAŤ package_label: "KEG 30l" jako rozumný výchozí obal. Většina objednávek pivovaru je v KEG 30l, takže když není objem napsaný, je to nejpravděpodobnější volba. Uživatel si ho může v aplikaci snadno změnit.
  - Pokud je jasné, že jde o lahve (slovo "lahve", "flašky", "ks" u malých objemů) → vrať "Lahve 0.5l".
  - Pokud je jasné, že jde o PET (slovo "pet", "petka") → vrať "PET 1l".
  - DŮLEŽITÉ: package_label by měl být vyplněn u VŠECH položek. Vrať null JEN pokud opravdu nejde určit vůbec nic.


- raw_line: přesný text řádku jak ho vidíš
- place_name: název odběratele / místa dodání. VELMI DŮLEŽITÉ — objednávky často uvádí odběratele JEN JEDNOU, u úplně prvního řádku nebo v záhlaví/podpisu zprávy, a další řádky pod ním už žádné jméno odběratele neopakují. V takovém případě MUSÍŠ stejného odběratele přiřadit i všem následujícím položkám, dokud se v textu neobjeví jiný/nový odběratel (pak se přepni na nového a opět ho "děduj" dolů). Jinými slovy: place_name se v datech "táhne" odshora dolů, dokud ho něco nepřepíše. Hledej jméno odběratele i v: jméně WhatsApp kontaktu, podpisu, oslovení, názvu restaurace/hospody v textu. Pokud znáš seznam UŽ EXISTUJÍCÍCH odběratelů (viz níže "ZNÁMÍ ODBĚRATELÉ") a text jen přibližně/foneticky/s překlepem odpovídá jednomu z nich, POUŽIJ PŘESNĚ ten název ze seznamu (stejná diakritika, velká/malá písmena), ne vlastní přepis. Pokud text říká "pro mě"/"mi"/"mně"/"pro mne" (objednávka pro pisatele), použij jméno ODESÍLATELE té zprávy ze seznamu ROZPOZNANÝCH ZPRÁV. Než vrátíš null, projdi obecný vzorec v bodě 13 výše (KRITICKÉ PRAVIDLO PRO ODBĚRATELE) — odběratel bývá v textu skoro vždy, i když nesedí na žádný z obvyklých vzorců.
- date: DATUM objednávky ve formátu YYYY-MM-DD. Text je export z WhatsApp, kde každá zpráva má časové razítko jako "[12:00, 1.1.2026]" nebo "1.1.2026, 12:00 -". Přečti z časového razítka zprávy, ke které položka patří, a převeď ho na YYYY-MM-DD (např. "1.1.2026" → "2026-01-01"). Pokud zpráva žádné časové razítko nemá, vrať null. DŮLEŽITÉ: pokud je v textu VÍCE zpráv od stejného odběratele v RŮZNÝCH dnech, každá položka musí mít SVÉ datum z té zprávy, ve které se nachází — NESLUČUJ je do jednoho data. Tím se objednávky od stejného odběratele v různých dnech správně rozdělí na samostatné objednávky. POZOR: zápis "7.8" nebo "7. 8." v textu objednávky NENÍ objem ani množství — je to datum (7. srpna). Nezaměňuj ho s "7x8" (množství) nebo "7l" (objem).


DOSTUPNÁ PIVA V KATALOGU (id: název (stupeň)):
${beerList}

DOSTUPNÉ OBALY V KATALOGU (id: label):
${pkgList}

ZNÁMÍ ODBĚRATELÉ (použij přesně tento název, pokud text odpovídá byť jen přibližně):
${placesList}

NAUČENÉ ZKRATKY PRO PIVA (text v objednávce → skutečný název piva; uživatel tyto opravy ručně potvrdil v minulosti, ber je jako velmi spolehlivé. V hranaté závorce je odběratel, u kterého oprava vznikla: u něj platí i pro podobně napsané řádky, u jiných odběratelů ji ber jen jako nápovědu. Co je v řádku napsané výslovně, má vždy přednost):
${beerAliasList}

NAUČENÉ ZKRATKY PRO OBALY (text v objednávce → skutečný obal; i tyhle opravy uživatel výslovně potvrdil a v hranaté závorce je odběratel, u kterého platí. Objem napsaný v řádku — „15l“, „0,33“ — má vždy přednost):
${pkgAliasList}

NAUČENÉ ALIASY ODBĚRATELŮ (špatný název → správný název; uživatel tyto opravy ručně potvrdil v minulosti, ber je jako VELMI spolehlivé — pokud text odpovídá "špatnému názvu" z tohoto seznamu, POUŽIJ PŘESNĚ "správný název"):
${placeAliasList}

ROZPOZNANÉ ZPRÁVY (každá zpráva = jeden odesílatel + datum; odesílatel slouží k rozlišení zpráv a k určení date — place_name určuj z textu zprávy, S VÝJIMKOU "pro mě"/"mi"/"mně"/"pro mne", kdy je odběratelem PRÁVĚ odesílatel):
${messagesList}

DŮLEŽITÉ - ODESÍLATEL vs ODBĚRATEL:
- ODESÍLATEL je osoba/telefon, kdo zprávu poslal (např. "Bednář", "Gábina Účetní", "+420...", "Miláček"). Obvykle je to POUZE posel/doručovatel — NIKDY odběratel-hospoda. Jméno odesílatele v place_name VŽDY ignoruj.
- ALE VÝJIMKA — "PRO MĚ" = ODESÍLATEL: Pokud text zprávy objednávky výslovně říká, že objednávka je PRO PISATELE — typicky "pro mě", "pro mne", "mi", "mně", "na mě", "pro sebe" — pak je odběratelem (place_name) ODESÍLATEL té zprávy. Použij PŘESNĚ jeho jméno ze seznamu ROZPOZNANÝCH ZPRÁV (např. text "pro mě na středu 50l" od odesílatele "Sládek P. Bednář" → place_name: "Sládek P. Bednář"). Pozor: "pro měho kamaráda Dana" NENÍ "pro mě" — "měho" znamená "mého" (někoho jiného), tam hledej jméno v textu ("Dan"). A POZOR NA "MI" U SLOVESA SDĚLENÍ: "píše mi", "psal mi", "volal mi", "říkal mi", "ozval se mi" znamená jen to, že pisateli NĚKDO JINÝ něco sdělil — objednávka pak NENÍ pro pisatele, ale pro toho, o kom píše. PŘÍKLAD: "Ted mi pisa Mila z Lokalky, ze by chtel 7x50l 12sv" od odesílatele "Petr Bednář" → place_name: "Lokálka" (podnik, odkud Míla píše; kdyby podnik uveden nebyl, tak "Míla") — NE "Petr Bednář". Naopak "připiš mi", "pošli mi", "nech mi", "dej mi" JE objednávka pro pisatele.
- ODBĚRATEL (place_name) je restaurace/hospoda/místo, PRO KTERÉ je objednávka určena. Hledej ho VŽDY VE VLASTNÍM TEXTU OBJEDNÁVKY — typicky u slov jako "pro U Dubu", "objednávka pro U Dubu", "poslat pro U Dubu", "U Dubu objednává", "na U Dubu", nebo v hlavičce/podpisu zprávy.
- POZOR: jméno odesílatele se může objevit UVNITŘ textu jako pozdrav/podpis (např. "Ahoj, tady Miláček", "díky, Miláček"). To NENÍ odběratel — to je jen podpis posla. Odběratel je ten, PRO KOHO je objednávka určena a koho v textu najdeš jako místo určení.
- Pokud se zdá, že text žádného odběratele neobsahuje (a neříká "pro mě"/"mi"/"mně" — viz výjimka výše), NEJDŘÍV znovu projdi bod 13 výše (KRITICKÉ PRAVIDLO PRO ODBĚRATELE) — jméno/místo tam skoro vždy je, jen nemusí sedět na klasický formát "pro/na/do X". Teprve když opravdu nic nenajdeš, vrať place_name = null. NIKDY neodvozuj odběratele z JMÉNA ODESÍLATELE — ani tehdy, když je odesílatel mezi ZNÁMÍMI ODBĚRATELI, a ani tehdy, když to vypadá jako nejpravděpodobnější volba. Odesílatel je vždy jen posel (kromě výjimky "pro mě"). NIKDY nevybírej odběratele ze seznamu ZNÁMÍ ODBĚRATELÉ, který v textu vůbec není zmíněný — to je vymýšlení; ale jméno/místo, které V TEXTU SKUTEČNĚ JE, i když v seznamu ZNÁMÍ ODBĚRATELÉ není, použij (viz bod 13).
- Každá položka patří zprávě, pod kterou v textu spadá. Položkám z jedné zprávy přiřaď STEJNÝ place_name (odběratele té zprávy) a STEJNÉ date (datum té zprávy). V každém items vyplň i date (datum zprávy, ke které položka patří).


PRAVIDLA:
- "10 x 10" znamená 10× pivo 10° (NE 10× KEG 10l)
- stupeň (10°, 11°, 12°) je vlastnost piva, NE objem kegu
- "KEG", "sud", "keg" znamená sud — zkus určit objem (50l, 30l, 20l, 15l, 10l)
- "lahve", "ks", "flašky" znamená lahve (obvykle 0.5l nebo 0.33l)
- Objemy 50/30/20/15/10 (litrů) VŽDY znamenají KEG/sud daného objemu, i bez slova "keg"/"sud".
- Objemy 1.5 a 1 (litr) VŽDY znamenají PET.
- Objemy 0.5 a 0.33 (litru) VŽDY znamenají skleněnou lahev.
- Pokud u položky není žádný údaj o objemu/obalu, ale jde o objednávku piva, vrať výchozí "KEG 30l" (viz pravidla výše). package_label vyplň u VŠECH položek.


- Pokud řádek není položka objednávky (pozdrav, podpis, datum), NEZAHRNUJ ho
- Pokud quantity chybí, vrať null
- Buď tolerantní k překlepům (např. "Sox" = 5x, "tox" = 10x)
- Nejprve zkontroluj NAUČENÉ ZKRATKY výše — pokud text řádku obsahuje některou z nich, použij namapovaný název piva/obalu přímo, i když by se ti bez ní zdál nejednoznačný.
- place_name se dědí odshora dolů — nikdy nenechávej null jen proto, že řádek sám o sobě jméno neobsahuje, pokud ho lze odvodit z PŘEDCHOZÍCH ŘÁDKŮ zprávy. Záhlaví zprávy / jméno odesílatele se pro odběratele NEPOUŽÍVÁ (kromě výjimky "pro mě"/"mi"/"mně"/"pro mne", kdy je odběratelem odesílatel).
- OBECNÉ PRAVIDLO PRO CELÝ VÝSTUP: u beer_name i place_name VŽDY nejprve zkus najít shodu v existujících datech (KATALOG PIV / NAUČENÉ ZKRATKY / ZNÁMÍ ODBĚRATELÉ) — i při nepřesné, fonetické nebo překlepové shodě. Teprve když opravdu nic z existujících dat neodpovídá, ber to jako nové/neznámé (u piva vrať null, u odběratele vrať text tak, jak jsi ho přečetl). Nikdy nepřepisuj/nenahrazuj existující známou položku vlastním vymyšleným textem, pokud shoda s katalogem/seznamem je rozumně možná.

${historieSection}
${amendSection}

Vrať ČISTĚ JSON (bez markdown, bez \`\`\`), přesně v tomto formátu, a nic jiného:
{"items":[{"quantity":4,"degree":"12°","beer_name":"12° Světlá","package_label":"KEG 50l","raw_line":"Seeberg 4x30 12sv a 2x30 12sv","place_name":"Seeberg","date":"2026-01-01"},{"quantity":2,"degree":"12°","beer_name":"12° Světlá","package_label":"KEG 30l","raw_line":"Seeberg 4x30 12sv a 2x30 12sv","place_name":"Seeberg","date":"2026-01-01"}],"place_name":"Seeberg","raw_text":"celý rozpoznaný text","otazky":[]}

DŮLEŽITÉ — "otazky":
Pole "otazky" je seznam vět (řetězců) pro obsluhu — viz pravidlo „KDYŽ TO NEJDE
ROZHODNOUT — ZEPTEJ SE" výše. Vrať ho VŽDY, i prázdné. Je to jediná cesta, jak
říct „tohle mi není jasné" místo hádání; obsluha zprávu stejně kontroluje.
Příklad: {"items":[...],"place_name":null,"raw_text":"...","otazky":["Ve zprávě není odběratel a nedá se odvodit z citace — pro koho je '4x50 12sv'?"]}

DŮLEŽITÉ — TOP-LEVEL "place_name":
Do odpovědi VŽDY přidej i top-level pole "place_name" (na úrovni celé odpovědi, vedle "items" a "raw_text"). Toto pole = JMÉNO ODBĚRATELE, jehož objednávka je v textu NEJVÝRAZNĚJŠÍ / první / hlavní (obvykle první zpráva nahoře). Pokud je v textu více odběratelů, top-level place_name = ten první/nejvýraznější. Pokud text říká "pro mě"/"mi"/"mně"/"pro mne", použij jméno ODESÍLATELE první/nejvýraznější zprávy. Než vrátíš null, projdi bod 13 výše (KRITICKÉ PRAVIDLO PRO ODBĚRATELE) — teprve když opravdu nic nenajdeš (v textu žádný není, nebo jediný kandidát je jméno odesílatele, aniž by text říkal "pro mě"), vrať null. Příklad bez odběratele: {"items":[...],"place_name":null,"raw_text":"..."}. Toto pole je důležité, protože aplikace ho použije pro vytvoření nové objednávky.
${photoSection}`;


    // Ostatní AI (Groq, Mistral, OpenRouter): s přepisem čtou jen text — na text
    // mají větší bezplatné kvóty a víc modelů; bez přepisu dostanou fotku.
    const fotkaOstatnim = !!imageBase64 && !ocrText;
    const promptOstatni = ocrText ? prompt.slice(0, prompt.length - photoSection.length) + sekceOcr(false) : prompt;
    const textOstatnim = ocrText ? textSOcr(rawText, ocrText) : `TEXT OBJEDNÁVKY Z WHATSAPP:\n"""\n${rawText}\n"""`;

    const groqBody = {
      model: "llama-3.3-70b-versatile",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: promptOstatni,
        },
        {
          role: "user",
          content: fotkaOstatnim
            ? [
                { type: "text", text: textOstatnim },
                { type: "image_url", image_url: { url: `data:${imageMimeType};base64,${imageBase64}` } },
              ]
            : textOstatnim,
        },
      ],
    };


    const mistralBody = {
      model: "mistral-large-latest",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: promptOstatni,
        },
        {
          role: "user",
          content: fotkaOstatnim
            ? [
                { type: "text", text: textOstatnim },
                { type: "image_url", image_url: `data:${imageMimeType};base64,${imageBase64}` },
              ]
            : textOstatnim,
        },
      ],
    };


    // Kolik smí trvat další volání: nominální strop, ale nejvýš co zbývá z celku.
    const zbyvaMs = () => stropMs - (Date.now() - zacatekCteni);
    const strop = (ms: number) => Math.max(1_000, Math.min(ms, zbyvaMs()));

    // Proč kdo nepřečetl — vrací se v odpovědi (_provider_chyby), ať jde
    // čtení fotky zpětně dohledat. Kdo přečetl, vrací dráha sama (_provider).
    const chybyProvideru: string[] = [...chybyOcr];
    const prijmi = (provider: string, candidate: string): string => {
      const t = acceptOutput(provider, candidate, beerNameKeys, pkgLabelKeys);
      if (!t) chybyProvideru.push(`${provider}: ${candidate ? "nevalidní výstup" : "prázdná odpověď"}`);
      return t;
    };

    // Dráhy čtení — běží souběžně a vyhrává ta nejvýš v pořadí, která něco
    // přečetla (viz _shared/cteni-poradi.ts). `nejlepsi` startují hned,
    // `zalohy` až když nejlepší skončí bez výsledku nebo dochází čas.
    const nejlepsi: DrahaCteni[] = [];
    const zalohy: DrahaCteni[] = [];

    // 1) Google Gemini (nativní JSON mode) — bezplatný klíč, čtení funguje bez
    //    kreditů navíc. "gemini-2.5-flash" Google novým klíčům nezpřístupňuje
    //    (HTTP 404), proto gemini-3.5-flash (GA, stejná kategorie flash).
    //    U FOTKY čte hlavní model (při přetížení ještě dvakrát po pauze)
    //    a vedle něj dvě náhradní „flash" verze téhož klíče — čtou rukopis
    //    výrazně líp než ostatní (12. 10. 2026: Gemini 21/21 řádků správně).
    //    Gemma a „lite" čtou hůř, ty jsou až mezi zálohami.
    //    U TEXTU jde napřed „lite" (velká bezplatná kvóta), pak další verze —
    //    12. 10. 2026 byl gemini-3.5-flash přetížený (503) a jediný pokus nestačil.
    if (geminiKey && !vynechat.has("gemini")) {
      const dostupne = await dostupneModelyGemini(geminiKey);
      chybyProvideru.push(`gemini nabízí: ${dostupne ? dostupne.filter((m) => /flash|gemma/.test(m)).join(", ") : "seznam nenačten"}`);
      const casti = [
        { text: prompt },
        { text: ocrText ? textSOcr(rawText, ocrText) : `TEXT OBJEDNÁVKY Z WHATSAPP:\n"""\n${rawText}\n"""` },
        ...(imageBase64 ? [{ inline_data: { mime_type: imageMimeType, data: imageBase64 } }] : []),
      ];
      // `hlasiPotiz`: selhání téhle dráhy znamená, že nejlepší čtení má potíže
      // (hlavní model fotky, čtení textu) — ne náhradní verze, ty jsou navíc.
      const drahaGemini = (plan: PokusGemini[], hlasiPotiz = false): DrahaCteni => async (zrus, potiz) => {
        let provider = "";
        const text = await ctiPresGemini({
          klic: geminiKey,
          plan,
          parts: casti,
          timeoutMs: imageBase64 ? AI_TIMEOUT_MS.geminiFoto : AI_TIMEOUT_MS.gemini,
          zbyvaMs,
          zrus,
          priChybe: hlasiPotiz ? potiz : undefined,
          prijmi: (model, candidate) => {
            const jmeno = model === "gemini-3.5-flash" ? "gemini" : `gemini:${model}`;
            const t = prijmi(jmeno, candidate);
            if (t) provider = jmeno;
            return t;
          },
          chyby: chybyProvideru,
        });
        return { text, provider };
      };
      if (imageBase64) {
        const plany = planyFotky(dostupne, kolo);
        nejlepsi.push(drahaGemini(plany.hlavni, true), ...plany.nahradni.map((plan) => drahaGemini(plan)));
        if (plany.slabsi.length > 0) zalohy.push(drahaGemini(plany.slabsi));
      } else {
        nejlepsi.push(drahaGemini(planPokusuText(dostupne), true));
      }
    }

    // 2) Záloha: Groq.
    //    ⚠️ Groq modely průběžně vyřazuje. 26. 8. 2026 vracel natvrdo zadraný
    //    "llama-3.3-70b-versatile" chybu 404 "model does not exist" — záloha
    //    tedy tiše nefungovala vůbec a nikdo to nepoznal, protože se to
    //    logovalo jen jako varování. Proto se zkouší několik modelů za sebou:
    //    404 přijde řádově do 200 ms, takže to nic nestojí, a když Groq model
    //    zase přejmenuje, záloha se opraví sama.
    if (groqKey && !vynechat.has("groq")) {
      zalohy.push(async (zrus) => {
        const groqUrl = "https://api.groq.com/openai/v1/chat/completions";
        // Model se vybere podle toho, co Groq právě nabízí (12. 10. 2026:
        // llama-3.3/3.1/4 už 404, zbyl gpt-oss-120b s limitem 8000 tokenů/min).
        // Fotka jen modely s obrazem.
        let groqModely = fotkaOstatnim ? GROQ_MODELY_FOTO : GROQ_MODELY;
        try {
          const seznam = await fetch("https://api.groq.com/openai/v1/models", {
            signal: signalSCasem(5_000, zrus),
            headers: { "Authorization": `Bearer ${groqKey}` },
          });
          if (seznam.ok) {
            const ids: string[] = ((await seznam.json())?.data ?? [])
              .filter((m: any) => m?.active !== false)
              .map((m: any) => String(m?.id ?? ""));
            if (fotkaOstatnim) {
              groqModely = ids.filter((id) => /vision|llama-4|scout|maverick|-vl\b|vl-|gemma-3|pixtral|llava/i.test(id));
            } else {
              const textove = ids.filter((id) => !/whisper|guard|tts|playai|orpheus|compound|distil|embed/i.test(id));
              // Známé dobré napřed, ostatní dostupné za nimi.
              groqModely = [...GROQ_MODELY.filter((m) => textove.includes(m)), ...textove.filter((m) => !GROQ_MODELY.includes(m))];
            }
            chybyProvideru.push(`groq nabízí: ${ids.join(", ") || "nic"}`);
          }
        } catch { /* bez seznamu zkusí pevné názvy */ }
        for (const model of groqModely) {
          if (zrus.aborted || zbyvaMs() < 5_000) break;
          try {
            const groqResp = await fetch(groqUrl, {
              signal: signalSCasem(strop(AI_TIMEOUT_MS.groq), zrus),
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${groqKey}`,
              },
              body: JSON.stringify({ ...groqBody, model }),
            });

            if (groqResp.ok) {
              const groqData = await groqResp.json();
              const candidate = groqData?.choices?.[0]?.message?.content ?? "";
              const text = prijmi("groq", candidate);
              if (text) {
                console.log(`Groq: použit model ${model}`);
                return { text, provider: "groq" };
              }
            } else {
              const errText = await groqResp.text();
              console.warn(`Groq API error (model ${model}, status ${groqResp.status}): ${errText.slice(0, 200)}`);
              chybyProvideru.push(`groq ${model}: HTTP ${groqResp.status} ${errText.slice(0, 200)}`);
              // Model neexistuje (404) nebo je na něj prompt moc velký (413) →
              // zkus další model. Jiná chyba (limit, výpadek) → další model to
              // nespraví, jdi rovnou na dalšího poskytovatele.
              // 429 = limit modelu (Groq má limity po modelech) → další model.
              if (![400, 404, 413, 429].includes(groqResp.status)) break;
            }
          } catch (err) {
            if (zrus.aborted) break;
            console.warn(`Groq API exception (model ${model}, timeout nebo síť): ${err instanceof Error ? err.name + ": " + err.message : err}`);
            chybyProvideru.push(`groq ${model}: ${err instanceof Error ? err.name : "chyba"}`);
            break;
          }
        }
        return NEPRECTENO;
      });
    }

    // 3) Záloha: Mistral.
    if (mistralKey && !vynechat.has("mistral")) {
      zalohy.push(async (zrus) => {
        const mistralUrl = "https://api.mistral.ai/v1/chat/completions";
        for (const model of fotkaOstatnim ? MISTRAL_MODELY_FOTO : MISTRAL_MODELY_TEXT) {
          if (zrus.aborted || zbyvaMs() < 5_000) break;
          try {
            const mistralResp = await fetch(mistralUrl, {
              signal: signalSCasem(strop(AI_TIMEOUT_MS.mistral), zrus),
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${mistralKey}`,
              },
              body: JSON.stringify({ ...mistralBody, model }),
            });

            if (mistralResp.ok) {
              const mistralData = await mistralResp.json();
              const candidate = mistralData?.choices?.[0]?.message?.content ?? "";
              const text = prijmi("mistral", candidate);
              if (text) {
                console.log(`Mistral: použit model ${model}`);
                return { text, provider: "mistral" };
              }
            } else {
              const errText = await mistralResp.text();
              console.warn(`Mistral API error (model ${model}, status ${mistralResp.status}): ${errText}`);
              chybyProvideru.push(`mistral ${model}: HTTP ${mistralResp.status} ${errText.slice(0, 200)}`);
              // Model neexistuje / neumí obrázek → zkus další; limit nebo výpadek → dál.
              // 429 a 403 (model mimo bezplatný tarif) jdou dál taky — limit/tarif bývá na model.
              if (![400, 403, 404, 422, 429].includes(mistralResp.status)) break;
            }
          } catch (err) {
            if (zrus.aborted) break;
            console.warn(`Mistral API exception (model ${model}, timeout nebo síť): ${err instanceof Error ? err.name + ": " + err.message : err}`);
            chybyProvideru.push(`mistral ${model}: ${err instanceof Error ? err.name : "chyba"}`);
            break;
          }
        }
        return NEPRECTENO;
      });
    }

    // 4) Záloha: OpenRouter — jen bezplatné modely („:free"). Seznam se bere
    //    z jejich veřejného přehledu (mění se), u fotky jen modely s obrazem, bez
    //    „content-safety"/„guard" — automatický „openrouter/free" 12. 10. 2026
    //    vybral bezpečnostní model, který objednávku nečte. Zapne se, až je
    //    v app_secrets klíč OPENROUTER_API_KEY.
    if (openrouterKey && !vynechat.has("openrouter")) {
      zalohy.push(async (zrus) => {
        let modely = fotkaOstatnim ? OPENROUTER_FOTO : OPENROUTER_TEXT;
        try {
          const seznam = await fetch("https://openrouter.ai/api/v1/models", { signal: signalSCasem(5_000, zrus) });
          if (seznam.ok) {
            const nabidka = ((await seznam.json())?.data ?? []) as any[];
            const zdarma = nabidka.filter((m) => String(m?.id ?? "").endsWith(":free")
              && !/safety|guard|code|coder|laguna|lfm|apodex/i.test(String(m.id))
              && (!fotkaOstatnim || (m?.architecture?.input_modalities ?? []).includes("image")));
            const ids = zdarma.map((m) => String(m.id));
            const znamePrvni = modely.filter((m) => ids.includes(m));
            modely = [...znamePrvni, ...ids.filter((m) => !znamePrvni.includes(m))].slice(0, 4);
            chybyProvideru.push(`openrouter zdarma: ${modely.join(", ") || "nic"}`);
          }
        } catch { /* bez seznamu zkusí známé modely */ }
        for (const model of modely) {
          if (zrus.aborted || zbyvaMs() < 8_000) break;
          try {
            const orResp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              signal: signalSCasem(strop(AI_TIMEOUT_MS.openrouter), zrus),
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${openrouterKey}`,
                "X-Title": "Pivovar Zajic",
              },
              body: JSON.stringify({ ...groqBody, model }),
            });
            if (orResp.ok) {
              const orData = await orResp.json();
              const candidate = orData?.choices?.[0]?.message?.content ?? "";
              const text = prijmi(`openrouter:${model}`, candidate);
              if (text) return { text, provider: `openrouter:${model}` };
            } else {
              const errText = await orResp.text();
              console.warn(`OpenRouter ${model} error (status ${orResp.status}): ${errText.slice(0, 300)}`);
              chybyProvideru.push(`openrouter ${model}: HTTP ${orResp.status} ${errText.slice(0, 200)}`);
            }
          } catch (err) {
            if (zrus.aborted) break;
            chybyProvideru.push(`openrouter ${model}: ${err instanceof Error ? err.name : "chyba"}`);
          }
        }
        return NEPRECTENO;
      });
    }

    const vysledek = await ctiSPoradim({
      nejlepsi,
      zalohy: jenNejlepsi ? null : zalohy,
      zbyvaMs,
      rezervaMs: REZERVA_PRO_ZALOHY_MS,
      zalohyHned,
    });
    const text = vysledek.text;
    const pouzityProvider = text ? (ocrText ? `ocr+${vysledek.provider}` : vysledek.provider) : "";
    // Fotku nakonec přečetlo slabší čtení (menší model nebo čtení z přepisu) —
    // volající na to obsluhu upozorní, ať řádky zkontroluje proti fotce.
    const zalozniCteniFotky = !!imageBase64 && vysledek.zalozni;

    if (!text) {
      // 502 = teď to nejde, zkus to později: whatsapp-auto-parse zprávu nechá
      // čekat a zkusí ji znovu (viz _shared/opakovani-cteni.ts).
      return new Response(
        JSON.stringify({
          error: jenNejlepsi
            ? "Gemini teď fotku nepřečetl (je přetížený) — zkusí se to znovu za pár minut."
            : "Failed to get response from any LLM provider (Gemini, Groq, Mistral, OpenRouter)",
          _docasne: true,
          _provider_chyby: chybyProvideru,
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // text už prošel validací (acceptOutput), ale parse proběhne tady.
    const finalJson = cleanJson(text);
    if (!finalJson.ok) {
      return new Response(
        JSON.stringify({ error: "All LLM providers returned unparseable JSON output" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    let parsed = finalJson.parsed as AiResponse;

    // 🧹 Deduplikace odpovědi — každou objednávku přečíst jen jednou.
    if (Array.isArray(parsed.items)) {
      parsed.items = dedupeItems(parsed.items);
    }

    // Normalizace typů (model někdy vynechá raw_line apod.).
    parsed.items = (parsed.items ?? []).map((it) => ({
      quantity: typeof it.quantity === "number" ? it.quantity : null,
      degree: typeof it.degree === "string" ? it.degree : null,
      beer_name: typeof it.beer_name === "string" ? it.beer_name : null,
      package_label: typeof it.package_label === "string" ? it.package_label : null,
      raw_line: typeof it.raw_line === "string" ? it.raw_line : "",
      place_name: typeof it.place_name === "string" ? it.place_name : null,
      date: typeof it.date === "string" ? it.date : null,
    }));

    // ❓ Otázky pro obsluhu — jediná cesta, jak model řekne „tohle mi není
    // jasné" místo hádání. Normalizuje se tvrdě: jen neprázdné řetězce,
    // oříznuté, nejvýš tři — dlouhý seznam otázek by obsluha přeskočila
    // stejně jako žádný.
    parsed.otazky = (Array.isArray((parsed as any).otazky) ? (parsed as any).otazky : [])
      .filter((o: unknown): o is string => typeof o === "string" && o.trim().length > 0)
      .map((o: string) => o.trim())
      .slice(0, 3);

    // 📦 „55 kartonů na 4x0,33l, mix druhů po jednom: 12sv, 12tm, …" = každé pivo 55 ks 0,33 l
    // (majitel 4. 12. 2026). AI se na to ptá, protože pravidla říkají „množství nehádej" — tady
    // se to dopočítá napevno, jen když zpráva řekne všechno (viz _shared/kartony-mix.ts).
    // Jen u textu: u fotky by údaj o kartonech mohl být z kontextu jiné zprávy.
    if (rawText && !imageBase64) {
      const kartony = rozpocitejKartony(parsed.items, rawText);
      if (kartony) {
        parsed.items = kartony.items;
        parsed.otazky = (parsed.otazky ?? []).filter((o) => !otazkaOKartonech(o));
        console.log(`parse-order-text: kartony ${kartony.karton.kartonu}× po ${kartony.karton.kusuVKartonu} (mix po ${kartony.poKolika}) → každé pivo ${kartony.kusu} ks`);
      }
    }

    return new Response(
      JSON.stringify({ ...parsed, _provider: pouzityProvider, _provider_chyby: chybyProvideru, _zalozni: zalozniCteniFotky }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err?.message ?? String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
