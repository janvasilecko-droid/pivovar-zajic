// Určení odběratele (place) ze zprávy/objednávky — vytažené z
// whatsapp-auto-parse/index.ts, aby šlo testovat (stejný důvod jako u
// beer-match.ts: dokud tahle logika seděla uvnitř edge funkce, nedala se
// z testů vůbec zavolat).
//
// ⚠️ Odesílatel zprávy (posel) se tu NIKDY nepoužívá jako odběratel — jméno
// odesílatele se z textu odstraňuje (`stripSenderName`) a kandidáti, kteří
// mu odpovídají, se vyřazují ještě před voláním `resolvePlace` (viz
// whatsapp-auto-parse/index.ts, výjimka je jen „pro mě"/„mi"/„mně").
import { bestFuzzyScoreInText } from "./beer-match.ts";
import type { OdberatelZVety } from "./odberatel-z-vety.ts";

export function normPlaceName(s: string | null | undefined): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Text říká, že objednávka je pro PISATELE zprávy — "pro mě"/"mi"/"mně"/
 * "pro mne"/"pro sebe". Pak je odběratelem odesílatel této zprávy, ne nikdo
 * jmenovaný v textu (viz `matchOwnOrderPlace` níž a `resolvePlace`).
 * Jedno místo pro tuhle detekci — používá ji whatsapp-auto-parse (server)
 * i whatsappParser.ts (klient, "Přečíst znovu"), aby se oba chovaly stejně.
 */
export function wantsOwnOrder(text: string): boolean {
  // ⚠️ NE `\b` na konci — `\b` v JS regexu rozhoduje podle `\w`, který
  // neznámkovaná písmena bez diakritiky (á, č, ě, ř, š, ž…) NEPOVAŽUJE za
  // znak slova. Tvar "mně" (běžný, dativ zájmena "já") tak končí písmenem,
  // které `\b` po sobě NEVIDÍ jako hranici — celá skupina "mn[eě]\b" u "mně"
  // před mezerou/čárkou nikdy nesedla (z provozu 16. 9. 2026, chyceno až
  // testem: "posli mně 2x30" se nepoznalo jako "pro mě").
  return /(?:^|\s)pro\s+(?:m[eě]|mne|mn[eě])(?![a-záčďéěíňóřšťúůýž])|(?:^|\s)(?:mi|mn[eě])(?![a-záčďéěíňóřšťúůýž])|pro\s+sebe/i.test(bezMiUSdeleni(text));
}

// „Teď mi píše Míla z Lokálky, že by chtěl 7x50l 12sv" (2. 12. 2026): „mi" tu
// patří ke slovesu SDĚLENÍ — někdo pisateli píše, volá, říká — a neznamená, že
// je objednávka pro pisatele. Zpráva se četla jako objednávka pro Petra, který
// ji jen předával; majitel: „Když je ta zpráva takhle, tak je odběratel Míla,
// Lokálka."
//
// Záměrně úzké: jen tvary „(on/ona) píše, psal, napsal, odepsal, volá, volal,
// zavolal, říká, říkal, řekl, hlásí, hlásil, ozval se". Rozkazy zůstávají
// objednávkou pro pisatele — „připiš mi", „napiš mi 2x30", „pošli mi",
// „zavolej mi" sem nepatří (za kmenem „píš/pis" musí být samohláska).
const PISMENO = "a-záčďéěíňóřšťúůýž";
const SLOVESO_SDELENI = [
  `p[ií][sš][eaáiíuú][${PISMENO}]*`, // píše, pise, pisa, píšou
  `(?:na|ode?)?psal[aiy]?`, // psal, napsala, odepsali
  `(?:za)?vol[aá](?:l[aiy]?|j[ií])?`, // volá, volal, zavolala, volají
  `[řr][ií]k[aá](?:l[aiy]?|j[ií])?`, // říká, říkal, říkají
  `[řr]ekl[aiy]?`, // řekl, řekla
  `hl[aá]s[ií](?:l[aiy]?)?`, // hlásí, hlásil
  `ozval[aiy]?\\s+se`, // ozval se
].join("|");
const MI = `(?:mi|mn[eě])(?![${PISMENO}])`;
// „mi píše", „mi teď píše" (nejvýš dvě slova mezi) a „píše mi", „ozval se mi".
const MI_PRED_SLOVESEM = new RegExp(`(^|\\s)${MI}((?:\\s+[^\\s,.;:!?]+){0,2}?\\s+(?:${SLOVESO_SDELENI})(?![${PISMENO}]))`, "gi");
const MI_ZA_SLOVESEM = new RegExp(`((?:^|[^${PISMENO}])(?:${SLOVESO_SDELENI}))\\s+${MI}`, "gi");

/** Text bez „mi/mně", které patří ke slovesu sdělení („píše mi", „mi volal"). */
function bezMiUSdeleni(text: string): string {
  return text.replace(MI_PRED_SLOVESEM, "$1$2").replace(MI_ZA_SLOVESEM, "$1");
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Odstraní jméno odesílatele (posla) z textu zprávy, aby nemohlo zastínit
// skutečného odběratele, který je uvedený UVNITŘ zprávy (např. pozdrav
// "Ahoj, tady Miláček" vs. odběratel "U Dubu").
export function stripSenderName(text: string, senderName: string | null | undefined): string {
  if (!senderName) return text;
  const words = senderName.split(/\s+/).filter((w) => w.length >= 3);
  if (words.length === 0) return text;
  let out = text;
  for (const w of words) {
    out = out.replace(new RegExp(`\\b${escapeRegExp(w)}\\b`, "gi"), " ");
  }
  return out.replace(/\s+/g, ' ').trim();
}

// Slova, která nenesou informaci o konkrétním odběrateli (druh provozovny,
// předložky…) — nesmí samy o sobě určovat shodu.
const PLACE_STOPWORDS = new Set([
  'u', 'na', 'pod', 've', 'v', 'za', 'nad', 'mezi',
  'hospoda', 'restaurace', 'pivnice', 'bar', 'vinarna', 'hostinec',
  'klub', 'kavarna', 'cukrarna', 'penzion', 'hotel', 'motel', 'pub',
  'lokalka', 'pivovar', 'minipivovar', 'stodola', 'sala', 'kulturni',
]);

export function placeSignificantWords(n: string): string[] {
  return n.split(/\s+/).filter((w) => w.length >= 3 && !PLACE_STOPWORDS.has(w));
}

// Druhy provozoven z PLACE_STOPWORDS, u kterých se pozná i jiný pád („z Lokálky",
// „do hospody", „v restauraci"). Krátká slova (bar, klub, pub, sála) jen přesně.
const DRUHY_PROVOZOVEN = [
  'hospoda', 'restaurace', 'pivnice', 'vinarna', 'hostinec', 'kavarna', 'cukrarna',
  'penzion', 'hotel', 'motel', 'lokalka', 'pivovar', 'minipivovar', 'stodola',
];
const SAMOHLASKA = /[aeiouy]$/;
/** Pádové koncovky za kmenem. „Hospodář" ani „pivovarský" jimi nekončí. */
const KONCOVKY = new Set(['a', 'e', 'i', 'o', 'u', 'y', 'ou', 'em']);

/**
 * Je `slovo` (bez diakritiky, malými) druh provozovny — i v jiném pádě?
 * Vrací základní tvar („lokalky" → „lokalka"), jinak null. Kmen = slovo bez
 * koncové samohlásky; za ním jen pádová koncovka („lokálkou", „hotelu").
 */
export function druhProvozovny(slovo: string): string | null {
  for (const druh of DRUHY_PROVOZOVEN) {
    if (slovo === druh) return druh;
    const kmen = SAMOHLASKA.test(druh) ? druh.slice(0, -1) : druh;
    if (slovo.startsWith(kmen) && KONCOVKY.has(slovo.slice(kmen.length))) return druh;
    // „v Lokálce", „o hospůdce": -ka se v 3. a 6. pádě mění na -ce.
    if (druh.endsWith('ka') && slovo === `${druh.slice(0, -2)}ce`) return druh;
  }
  return null;
}

// Ověří, že kandidát na odběratele je "ukotven" v textu zprávy. Jméno
// odesílatele se k ukotvení NEPOUŽÍVÁ — odesílatel je jen posel/doručovatel,
// odběratel musí být uvedený UVNITŘ textu zprávy. Brání tomu, aby AI vymyslelo
// odběratele, který v objednávce vůbec není (hallucinace ze seznamu známých
// odběratelů). Ukotvení je na úrovni podstatných slov (např. "Růžku" pro
// "Restaurace Na Růžku").
export function isPlaceGrounded(candidate: string, messageText: string): boolean {
  const c = normPlaceName(candidate);
  if (!c || c.length < 3) return false;
  const msg = normPlaceName(messageText);
  if (msg.includes(c)) return true;
  const words = placeSignificantWords(c);
  if (words.length > 0) {
    if (words.some((w) => msg.includes(w))) return true;
    // Ve zprávě stojí jméno v jiném pádě než v katalogu / u AI: „na Patejdovku"
    // × „Patejdovka", „pro Pohodu" × „Pohoda". Bez toho AI, která jméno
    // správně vrátila v 1. pádu, vypadala jako vymýšlející a jméno se zahodilo.
    // Jen delší slova (krátká by se potkávala s cizími) a jen koncovka do dvou
    // písmen za kmenem.
    const slovaZpravy = msg.split(' ');
    if (words.some((w) => w.length >= 6 && slovaZpravy.some((m) => {
      const kmen = w.slice(0, -1);
      return m.startsWith(kmen) && m.length - kmen.length >= 1 && m.length - kmen.length <= 2;
    }))) return true;
    return false;
  }
  // Jméno, ve kterém je JEN druh provozovny („Lokálka" — AI ho vrátí v 1. pádu,
  // ve zprávě stojí „z Lokálky"): žádné podstatné slovo nemá, takže by nikdy
  // ukotvené nebylo. Stačí, když ve zprávě stojí tentýž druh provozovny.
  // Jestli to některého odběratele opravdu určuje, rozhodne až katalog
  // (jedinySDruhemProvozovny) — musí ho mít v názvu právě jeden.
  const druhy = c.split(' ').map(druhProvozovny).filter((d): d is string => d !== null);
  if (druhy.length > 0) {
    const veZprave = new Set(msg.split(' ').map(druhProvozovny));
    return druhy.some((d) => veZprave.has(d));
  }
  return false;
}

/** Předložky, za kterými stojí provozovna, odkud někdo píše („Míla z Lokálky", „Honza od Labutě"). */
const ODKUD = new Set(['z', 'ze', 'od']);

/**
 * Jediný odběratel, který má v názvu daný druh provozovny.
 *
 * „Lokálka", „hospoda", „pivnice" samy odběratele neurčují, proto jsou mezi
 * PLACE_STOPWORDS. Když ale takové slovo má v názvu JEDINÝ odběratel v katalogu
 * („Lokálka Říčany"), je jím určený jednoznačně — a dřív se nenašel vůbec:
 * „Míla z Lokálky" skončilo jako neznámý odběratel (2. 12. 2026).
 *
 * Jen pro krátké jméno, které je celé druh provozovny („Lokálka"), nebo jím
 * končí za předložkou („Míla z Lokálky"). „Restaurace U Dubu" sem nepatří —
 * tam je jméno za druhem a jiná restaurace v katalogu s ním nemá nic společného.
 * Dva odběratelé s tímtéž slovem = nejednoznačné = nic.
 */
function jedinySDruhemProvozovny(
  c: string,
  places: { id: string; name: string }[],
): { id: string; name: string } | null {
  const slova = c.split(' ').filter(Boolean);
  if (slova.length === 0 || slova.length > 4) return null;
  const posledni = druhProvozovny(slova[slova.length - 1]);
  if (!posledni) return null;
  if (slova.length > 1 && !ODKUD.has(slova[slova.length - 2])) return null;
  const kandidati = places.filter((p) => normPlaceName(p.name).split(' ').includes(posledni));
  return kandidati.length === 1 ? kandidati[0] : null;
}

// Bezpečné přiřazení odběratele Z KATALOGU: kandidát musí být ukotven v textu
// zprávy a odpovídat skutečnému místu z DATABÁZE odběratelů. Přednost má
// databáze — přesná shoda, obsažení, shoda podstatných slov, fuzzy shoda.
// Kandidát, který katalogu neodpovídá, vrátí { id: null, name: null } — i
// kdyby byl v textu jasně napsaný. Na to je `resolvePlace` níže.
/**
 * Prohledá katalog odběratelů pro `candidate` — naučené aliasy, přesná
 * shoda, obsažení, shoda podstatných slov, fuzzy shoda (v tomhle pořadí).
 * Vytažené z `matchPlaceSafely` níže, aby šlo použít i BEZ požadavku na
 * ukotvení v textu zprávy — pro odesílatele u "pro mě" (viz
 * `matchOwnOrderPlace`), kde ukotvením není výskyt jména v textu, ale sama
 * fráze "pro mě"/"mi"/"mně". Taky pro znovu-vyhledání ID k jménu, které je
 * UŽ VYBRANÉ (ne syrový text zprávy k ukotvení) — např. modál objednávky
 * po otevření zná jen `parsed_place_name`, ne ID (viz
 * WhatsAppOrderReviewModal.tsx). Tam by ukotvení nedávalo smysl a stará
 * cesta přes `matchPlaceFromText` (orderParser.ts) navíc jméno typu "petr"
 * napevno vyřazovala jako zaměstnance — i když jde o zákazníka, který se
 * tak jmenuje (z provozu 16. 9. 2026).
 */
export function matchAgainstCatalog(
  candidate: string,
  places: { id: string; name: string }[],
  placeAliases: { wrong_name: string; correct_name: string }[]
): { id: string | null; name: string | null } {
  const c = normPlaceName(candidate);
  if (!c || c.length < 3) return { id: null, name: null };

  // 1) Naučené aliasy odběratelů (zkomolený název → správný název).
  for (const a of placeAliases) {
    const wrong = normPlaceName(a.wrong_name);
    if (wrong && (wrong === c || (c.length >= 4 && wrong.includes(c)) || (wrong.length >= 4 && c.includes(wrong)))) {
      const correct = places.find((p) => normPlaceName(p.name) === normPlaceName(a.correct_name));
      if (correct) return { id: correct.id, name: correct.name };
    }
  }

  // 2) Přesná normalizovaná shoda s odběratelem v katalogu.
  const exact = places.find((p) => normPlaceName(p.name) === c);
  if (exact) return { id: exact.id, name: exact.name };

  // 3) Kandidát je součástí názvu odběratele (např. AI vrátí jen "Naseb",
  //    v katalogu je "Na Seb"). Jen pro dostatečně dlouhé kandidáty.
  if (c.length >= 5) {
    const contained = places.find((p) => {
      const np = normPlaceName(p.name);
      return np.length >= 4 && np.includes(c);
    });
    if (contained) return { id: contained.id, name: contained.name };
  }

  // 4) Shoda podle podstatných slov názvu z katalogu: "Růžku" → "Restaurace
  //    Na Růžku", "Malesice" → "Malešice". Přednost má databáze odběratelů.
  const cWords = placeSignificantWords(c);
  if (cWords.length > 0) {
    let wordBest: { place: { id: string; name: string }; score: number } | null = null;
    for (const p of places) {
      const np = normPlaceName(p.name);
      const pWords = placeSignificantWords(np);
      if (pWords.length === 0) continue;
      const matched = pWords.filter((w) =>
        cWords.some((cw) => cw === w || cw.includes(w) || (cw.length >= 4 && w.includes(cw)))
      ).length;
      const score = matched / pWords.length;
      if (score >= 0.6 && (!wordBest || score > wordBest.score)) {
        wordBest = { place: p, score };
      }
    }
    if (wordBest) return { id: wordBest.place.id, name: wordBest.place.name };
  }

  // 5) Fuzzy shoda s názvy z katalogu (překlepy, OCR šum) — jen pro dostatečně
  //    dlouhé názvy, aby nevznikaly falešné shody jako "patek" → "Radek".
  if (c.length >= 5) {
    let fuzzyBest: { id: string; name: string; score: number } | null = null;
    for (const p of places) {
      const np = normPlaceName(p.name);
      if (np.length < 5) continue;
      const s = bestFuzzyScoreInText(np, c);
      if (s > (fuzzyBest?.score ?? 0)) fuzzyBest = { id: p.id, name: p.name, score: s };
    }
    if (fuzzyBest && fuzzyBest.score >= 0.8) return { id: fuzzyBest.id, name: fuzzyBest.name };
  }

  // 6) Až když nic z toho: druh provozovny, který má v názvu jediný odběratel
  //    („Lokálka" / „Míla z Lokálky" → „Lokálka Říčany").
  const jediny = jedinySDruhemProvozovny(c, places);
  if (jediny) return { id: jediny.id, name: jediny.name };

  return { id: null, name: null };
}

export function matchPlaceSafely(
  candidate: string,
  messageText: string,
  places: { id: string; name: string }[],
  placeAliases: { wrong_name: string; correct_name: string }[]
): { id: string | null; name: string | null } {
  if (!isPlaceGrounded(candidate, messageText)) return celyNazevPodleDruhu(candidate, messageText, places) ?? { id: null, name: null };
  return matchAgainstCatalog(candidate, places, placeAliases);
}

/**
 * AI vrátila CELÝ název odběratele z katalogu („Lokálka Říčany"), ale ve zprávě
 * z něj stojí jen druh provozovny („píše Míla z Lokálky"). Ukotvením neprojde —
 * „Říčany" ve zprávě nejsou. Platí, jen když ten druh provozovny má v názvu
 * jediný odběratel v katalogu: pak nejde o hádání mezi dvěma podniky.
 */
function celyNazevPodleDruhu(
  candidate: string,
  messageText: string,
  places: { id: string; name: string }[],
): { id: string; name: string } | null {
  const c = normPlaceName(candidate);
  const presny = places.filter((p) => normPlaceName(p.name) === c);
  if (presny.length !== 1) return null;
  const veZprave = new Set(normPlaceName(messageText).split(' ').map(druhProvozovny));
  for (const slovo of c.split(' ')) {
    const druh = druhProvozovny(slovo);
    if (!druh || !veZprave.has(druh)) continue;
    const sDruhem = places.filter((p) => normPlaceName(p.name).split(' ').includes(druh));
    if (sDruhem.length === 1 && sDruhem[0].id === presny[0].id) return { id: presny[0].id, name: presny[0].name };
  }
  return null;
}

/**
 * Odběratel je ODESÍLATEL zprávy — výjimka "pro mě"/"mi"/"mně"/"pro mne"
 * (viz `wantsOwnOrder` v parse-order-text a whatsapp-auto-parse). Ukotvením
 * tu není výskyt jména v textu (to by u vlastního jména odesílatele skoro
 * nikdy nebyl — jméno se z textu naopak odstraňuje, viz `stripSenderName`),
 * ale sama fráze "pro mě": ta je silnější důkaz, kdo je odběratel, než
 * cokoliv v textu. Katalog se prohledává stejně jako u `matchPlaceSafely`
 * (naučené aliasy, přesná shoda, podstatná slova, fuzzy) — díky tomu
 * odesílatel "Petr Bednář" najde odběratele "petr", i když se v textu
 * zprávy vůbec nevyskytuje.
 */
export function matchOwnOrderPlace(
  senderName: string | null | undefined,
  places: { id: string; name: string }[],
  placeAliases: { wrong_name: string; correct_name: string }[]
): { id: string | null; name: string | null } {
  if (!senderName) return { id: null, name: null };
  return matchAgainstCatalog(senderName, places, placeAliases);
}

/**
 * Odběratel z HISTORIE objednávek odesílatele — poslední nápověda, když ho
 * nenajdeme ani v textu, ani v citované zprávě.
 *
 * Zadání z 19. 9. 2026: „nauč aplikaci na základě i předchozích objednávek
 * pořádně číst kontexty a odpovědi na zprávy." Posel posílá objednávky pořád
 * pro tytéž hospody, takže když v textu odběratel není, historie ho skoro
 * vždycky určí — prompt na to AI instruuje (ODBERATEL_A_HISTORIE v
 * ../_shared/order-rules.ts).
 *
 * ⚠️ Proč to nestačí nechat na AI: `matchPlaceSafely` výš vyžaduje, aby jméno
 * bylo UKOTVENÉ v textu zprávy — jméno z historie tam z podstaty věci není a
 * spadlo by pod stůl. Ukotvením je tady místo textu SEZNAM ODBĚRATELŬ, pro
 * které tenhle odesílatel už objednával: kandidát musí být jeden z nich, jinak
 * se zahodí. AI si tak nemůže „vzpomenout" na někoho, kdo v historii není —
 * objednávka odeslaná špatnému zákazníkovi je horší než neznámý odběratel.
 */
export function odberatelZHistorie(
  candidates: (string | null | undefined)[],
  historieOdberatelu: string[],
  places: { id: string; name: string }[],
  placeAliases: { wrong_name: string; correct_name: string }[]
): ResolvedPlace {
  const zHistorie = historieOdberatelu.map((h) => normPlaceName(h)).filter(Boolean);
  if (zHistorie.length === 0) return { id: null, name: null };

  for (const candidate of candidates) {
    if (!candidate) continue;
    const c = normPlaceName(candidate);
    if (!c || c.length < 3) continue;
    // Ukotvení v historii: přesná shoda, nebo obsažení (AI vrátí „Růžku"
    // a v historii je „Restaurace Na Růžku"). Fuzzy tady schválně není —
    // nápověda bez opory v textu musí být přísnější než ta s ní.
    const sedi = zHistorie.find((h) => h === c || (c.length >= 4 && h.includes(c)) || (h.length >= 4 && c.includes(h)));
    if (!sedi) continue;
    const vKatalogu = matchAgainstCatalog(candidate, places, placeAliases);
    if (vKatalogu.id) return vKatalogu;
    // V historii je, v katalogu už ne (odběratel byl mezitím smazaný) — aspoň
    // nezávazný název, ať obsluha nemusí zprávu otvírat znovu.
    const trimmed = candidate.trim();
    if (trimmed && trimmed.length <= MAX_FREEFORM_PLACE_LEN) return { id: null, name: trimmed };
  }
  return { id: null, name: null };
}

/** Nejdelší jméno, které se ještě bere jako věrohodný název odběratele. */
const MAX_FREEFORM_PLACE_LEN = 60;

export type ResolvedPlace = { id: string | null; name: string | null };

/**
 * „Petr moravcik prodejna" není jiný odběratel než „petr" — majitel 12. a
 * 13. 10. 2026: „včera jsme řešili, že Petr Moravčík není, je to jen Petr,
 * tohle máš číst z objednávek, z kontextu."
 *
 * Když odesílatel má v katalogu odběratele přesně pod svým jménem (celým nebo
 * křestním) a vybraný odběratel je jen DLOUHÁ VARIANTA téhož jména („petr" →
 * „Petr moravcik prodejna"), platí ten přesný. Jinak by ho AI a historie
 * (v ní jsou starší objednávky pod oběma názvy) vybraly podle toho, co se jim
 * zrovna líbí. Výjimka: dlouhý název je ve zprávě napsaný celý.
 */
export function preferujExaktniOdberatele(
  vybrany: ResolvedPlace,
  odesilatel: string | null | undefined,
  places: { id: string; name: string }[],
  textZpravy: string,
): ResolvedPlace {
  if (!vybrany.name || !odesilatel) return vybrany;
  const exaktni = exaktniOdberatelOdesilatele(odesilatel, places);
  if (!exaktni || !exaktni.name || exaktni.id === vybrany.id) return vybrany;
  const kratky = normPlaceName(exaktni.name);
  const dlouhy = normPlaceName(vybrany.name);
  if (!kratky || dlouhy === kratky || dlouhy.split(" ")[0] !== kratky) return vybrany;
  if (normPlaceName(textZpravy).includes(dlouhy)) return vybrany;
  return exaktni;
}

/**
 * Odběratel, který se jmenuje PŘESNĚ jako odesílatel — celým jménem, nebo
 * křestním („Petr Bednář" → odběratel „petr"). Nejednoznačné shody (dva
 * odběratelé téhož názvu) se nevrací.
 */
export function exaktniOdberatelOdesilatele(
  sender: string,
  places: { id: string; name: string }[],
): ResolvedPlace | null {
  const cele = normPlaceName(sender);
  const krestni = cele.split(" ")[0] ?? "";
  for (const klic of [cele, krestni]) {
    if (klic.length < 3) continue;
    const shody = places.filter((p) => normPlaceName(p.name) === klic);
    if (shody.length === 1) return { id: shody[0].id, name: shody[0].name };
  }
  return null;
}

/**
 * Rozhodne, kdo je odběratel zprávy.
 *
 * `matchCandidates` (v pořadí důvěryhodnosti — typicky place_name z první
 * položky, top-level place_name z celé zprávy AI, pak celý vyčištěný text
 * zprávy jako poslední záchrana pro shodu podstatných slov katalogu) se
 * zkouší přes `matchPlaceSafely` proti katalogu odběratelů.
 *
 * Když katalog nic nenajde, ale AI přesto přečetla jméno PŘÍMO Z TEXTU
 * zprávy (parse-order-text ji na to instruuje: „u odběratele vrať text tak,
 * jak jsi ho přečetl" — viz bod 591 promptu), použije se tohle jméno jako
 * NEZÁVAZNÝ název (bez ID). `freeformCandidates` proto NESMÍ obsahovat celý
 * text zprávy — to není jméno, ale odstavec, a v poli "Odběratel" by
 * vypadalo jako chyba.
 *
 * Bez tohohle kroku zpráva s úplně novým odběratelem (žádná shoda v
 * katalogu) dopadla jako "Neznámý odběratel", i když jméno bylo přímo ve
 * zprávě napsané — z provozu 9. 9. 2026: "objednávka pro Tomáše od Marušky"
 * (Maruška posílá, Tomáš objednává) skončila jako Neznámý odběratel, přestože
 * AI přečetla "Tomáš" správně a jen v katalogu ještě není. S nezávazným
 * jménem appka nabídne rovnou "Tomáš" k potvrzení/založení
 * (`getOrCreatePlace`), ne prázdné pole, do kterého musí obsluha zprávu
 * znovu otevřít a přečíst ručně.
 */
export function resolvePlace(
  matchCandidates: (string | null | undefined)[],
  freeformCandidates: (string | null | undefined)[],
  messageText: string,
  places: { id: string; name: string }[],
  placeAliases: { wrong_name: string; correct_name: string }[],
  /** Odesílatel zprávy, když text říká "pro mě"/"mi"/"mně"/"pro mne" — jinak `null`. */
  ownOrderCandidate?: string | null,
  /**
   * Jméno přímo z VLASTNÍHO textu zprávy („Na Patejdovku:", „pro Pohodu") —
   * záloha, když ho AI nevrátila (viz odberatel-z-vety.ts, z provozu 5. 11. 2026).
   * Smí se předat jen z textu této zprávy, ne z citace.
   */
  zVety?: OdberatelZVety | null,
): ResolvedPlace {
  // „Pro mě"/„mi" a odesílatel má v katalogu odběratele PŘESNĚ pod svým jménem
  // (celé, nebo křestní) — z provozu 12. 10. 2026: Petr Bednář napsal „Gabi
  // připiš mi k tomu sudu petky…", a objednávka skončila u „Petr moravcik
  // prodejna" místo u „petr". Majitel: „kontext té zprávy jasně říká, že to
  // píše Petr, takže objednávka je Petr, ne Petr Moravčík nebo jiný." Takový
  // odběratel vyhrává nad hádáním z katalogu; přebít ho smí jen jiný odběratel
  // výslovně jmenovaný v textu zprávy (celým názvem).
  const vlastniExaktni = ownOrderCandidate ? exaktniOdberatelOdesilatele(ownOrderCandidate, places) : null;
  const vTextu = normPlaceName(messageText);
  for (const candidate of matchCandidates) {
    if (!candidate) continue;
    const matched = matchPlaceSafely(candidate, messageText, places, placeAliases);
    if (!matched.id) continue;
    if (vlastniExaktni && matched.id !== vlastniExaktni.id
      && !(normPlaceName(matched.name).length >= 3 && vTextu.includes(normPlaceName(matched.name)))) continue;
    return matched;
  }
  if (vlastniExaktni) return vlastniExaktni;
  if (ownOrderCandidate) {
    const matched = matchOwnOrderPlace(ownOrderCandidate, places, placeAliases);
    if (matched.id) return matched;
  }
  for (const candidate of freeformCandidates) {
    if (!candidate) continue;
    const trimmed = candidate.trim();
    if (!trimmed || trimmed.length > MAX_FREEFORM_PLACE_LEN) continue;
    if (isPlaceGrounded(trimmed, messageText)) {
      // AI jméno přečetla tak, jak je napsané („Patejdovku" po „na") — odběratel
      // se nabízí v 1. pádu, ne ve 4.
      if (zVety && !ownOrderCandidate && normPlaceName(trimmed) === normPlaceName(zVety.zapsano)) {
        return { id: null, name: zVety.nominativ };
      }
      return { id: null, name: trimmed };
    }
  }
  // 🗣️ AI žádné (ukotvené) jméno nevrátila, ale věta ho jmenuje („Na pristi tyden na
  // Patejdovku:") — odberatel-z-vety.ts. Napřed katalog (tak, jak je ve zprávě i
  // v 1. pádu), potom nový odběratel. „Pro mě" má přednost: tam odběratele určuje
  // odesílatel, ne věta.
  if (zVety && !ownOrderCandidate) {
    for (const c of [zVety.zapsano, zVety.nominativ]) {
      const matched = matchAgainstCatalog(c, places, placeAliases);
      if (matched.id) return matched;
    }
    if (zVety.nominativ.length <= MAX_FREEFORM_PLACE_LEN) return { id: null, name: zVety.nominativ };
  }
  // Odesílatel z "pro mě" katalogu neodpovídá (nový zákazník, ještě
  // nezaložený) — nabídnout aspoň jeho jméno jako nezávazný název, ať
  // obsluha nemusí zprávu znovu otevírat a přepisovat ručně.
  if (ownOrderCandidate) {
    const trimmed = ownOrderCandidate.trim();
    if (trimmed && trimmed.length <= MAX_FREEFORM_PLACE_LEN) return { id: null, name: trimmed };
  }
  return { id: null, name: null };
}
