// 🍺 Nadpis piva nad řádky bez piva („Winter" a pod ním „3x 30l keg").
// ---------------------------------------------------------------------------
// Majitel 8. 12. 2026: zpráva ve tvaru
//
//     název odběratele
//     Winter
//     3x 30l keg
//     (prázdný řádek)
//     Ležák 12°
//     1x30l keg
//     24x 1l PET
//
// se přečetla tak, že všechny tři položky byly 12° Světlá. „Winter" stál na vlastním řádku NAD
// řádkem, který pivo vůbec nejmenuje, a skončil jen v poznámce objednávky. Párování piv
// (beer-match.ts) vychází z řádku položky (raw_line) a ze stupně od AI: u „3x 30l keg" našlo jen
// stupeň 12° — a Winter (v katalogu taky 12°) tak přebila výchozí světlá dvanáctka.
//
// Tady je pravidlo, které se opírá o TEXT zprávy, ne o hádání AI:
//   • NADPIS PIVA = řádek bez množství, který je celý jen označením piva — jméno z katalogu
//     („Winter", „Jantar:"), stupeň s barvou („Ležák 12°", „12 tm"), barva („Tmavé"). Cokoli navíc
//     („Hospoda Jantar", „Winter prosím") nadpis není.
//   • Řádek položky BEZ vlastního piva (počet a obal, žádné jméno, stupeň ani barva) patří pod
//     nejbližší nadpis nad ním. Nadpis platí, dokud se nepřeruší: prázdným řádkem, jiným textem
//     nebo řádkem, který pivo jmenuje sám (to je položka, ne nadpis — tam rozhoduje její řádek).
//   • Nic jiného se nedomýšlí. Co do tohoto tvaru nepatří, čte se jako dosud (beer-match.ts).
//
// Modul je čistý (bez Deno API), ať ho používá server (whatsapp-auto-parse) i kontrola čtení
// v appce (src/lib/kontrolaCteniWhatsApp.ts) — obě musí přiřazovat stejně.
import { matchBeerId, matchBeerInText, normText } from "./beer-match.ts";

type Pivo = { id: string; name: string; degree?: string | null; short_name?: string | null };
type AliasMap = { beer: Map<string, string>; package: Map<string, string> };

// Odrážky na začátku řádku a neviditelné znaky kolem nich (WhatsApp vkládá U+2060) se nečistí: porovnává se
// vždycky přes normText (ten vše kromě písmen a číslic změní na mezeru) a množství hledá znak před číslem.
// Množství: „3x", „24x 1l", „10xpet", „5 ks", „2 bedny", „4 sudy". Záměrně velkorysé — řádek s počtem
// nesmí být nikdy vzat za nadpis. Číslo uvnitř desetinného („0,33x24", „1.5x") počet není.
const MNOZSTVI = /(?:^|[^0-9.,])\d{1,4}\s*(?:x|×|\*)|(?:^|[^0-9.,])\d{1,4}\s*(?:ks|kus\w*|bed\w*|bas\w*|sud\w*|keg\w*|karton\w*|pet)\b/i;
const STUPEN = /^(?:8|9|1[0-6])(?:°|\.)?$/;

/** Je řádek položkou — má počet? */
export const maMnozstvi = (radek: string): boolean => MNOZSTVI.test(radek);

/**
 * Pivo, které řádek jmenuje (jméno, stupeň + barva, barva…) — přesně tím párováním, kterým se čtou
 * položky (matchBeerId), včetně opravy barvy: „12 tm" je 12° Tmavá. null = řádek o pivu neříká nic.
 */
function pivoVRadku(radek: string, beers: Pivo[], aliasMap: AliasMap): string | null {
  return matchBeerId({ raw_line: radek, degree: null, beer_name: null }, beers, aliasMap);
}

/**
 * Pivo z NADPISU: řádek, který je celý označením piva. Každé slovo musí být stupeň (8–16) nebo něco, co
 * párování piv pozná (jméno z katalogu, naučená zkratka, „ležák", „tmavé", „sv"); a celek musí určit pivo.
 * Řádek s počtem nebo objemem („3x", „5 ks", „30l") sem nedojde sám: tahle slova o pivu nic neříkají.
 * null = řádek není nadpis piva.
 */
export function pivoNadpisu(radek: string, beers: Pivo[], aliasMap: AliasMap): string | null {
  const cisty = radek.trim();
  const slova = normText(cisty).split(" ").filter(Boolean);
  if (slova.length > 5) return null;
  for (const slovo of slova) {
    if (STUPEN.test(slovo) || matchBeerInText(slovo, beers, aliasMap, null)) continue;
    return null; // slovo, které o pivu neříká nic („hospoda", „prosim", „kvelb")
  }
  return pivoVRadku(cisty, beers, aliasMap);
}

/** Řádek položky bez vlastního piva: má počet, ale žádné jméno, stupeň ani barvu. */
export function jePolozkaBezPiva(radek: string, beers: Pivo[], aliasMap: AliasMap): boolean {
  const cisty = radek.trim();
  return maMnozstvi(cisty) && !pivoVRadku(cisty, beers, aliasMap);
}

/**
 * Pro každou položku (ve stejném pořadí) pivo z nadpisu nad jejím řádkem, nebo null.
 * Položka se najde podle `raw_line`, která musí být přesně jedním řádkem zprávy; když zpráva
 * obsahuje stejný řádek víckrát (pod různými nadpisy), páruje se podle pořadí položek.
 */
export function pivaZNadpisu(
  polozky: { raw_line?: string | null }[],
  text: string | null | undefined,
  beers: Pivo[],
  aliasMap: AliasMap,
): (string | null)[] {
  const radky = String(text ?? "").split("\n").map((r) => r.trim());
  const klic = (r: string) => normText(r);
  const poradi = new Map<string, number>();
  return polozky.map((p) => {
    const hledany = klic(String(p?.raw_line ?? ""));
    const kdeJe: number[] = [];
    radky.forEach((r, i) => { if (klic(r) === hledany) kdeJe.push(i); });
    if (!kdeJe.length) return null;
    const kolikata = poradi.get(hledany) ?? 0;
    poradi.set(hledany, kolikata + 1);
    const index = kdeJe[Math.min(kolikata, kdeJe.length - 1)];
    if (!jePolozkaBezPiva(radky[index], beers, aliasMap)) return null;
    // Nahoru přes řádky bez piva téže skupiny až k nadpisu; cokoli jiného skupinu přerušuje.
    for (let i = index - 1; i >= 0; i--) {
      const r = radky[i];
      if (!r) return null;
      if (jePolozkaBezPiva(r, beers, aliasMap)) continue;
      return pivoNadpisu(r, beers, aliasMap);
    }
    return null;
  });
}
