// 🚶 Odběratel si pivo vyzvedne sám → objednávka je „Bez závozu".
// ---------------------------------------------------------------------------
// Majitel 4. 12. 2026 ke zprávě ze 3. 12. „… Vyzvedne pan … v příštím týdnu": appka ji dala do závozu
// (a ještě na špatný den). Na otázku „má ‚vyzvedne‘ zaškrtnout Bez závozu?" odpověděl „Ano, oprav i den".
//
// Bere se jen to, co jednoznačně říká, že si pro pivo přijde odběratel:
//  • „vyzvedne / vyzvednou" (někdo od odběratele: „Vyzvedne pan Novák"),
//  • se zvratným „si": „vyzvednu si", „si to vyzvedneme", „přijede si pro to", „přijedou si",
//  • „osobní odběr", „osobně vyzvedneme".
// „Osobně si …" samo nestačí — „osobně si myslím" o odběru nic neříká.
// Nebere se rozkaz ani neurčitek („vyzvedněte", „vyzvednout") — to bývá úkol pro řidiče — a nic, kde jde
// o prázdné sudy, lahve nebo přepravky („řidič vyzvedne prázdné sudy"): to je úkol k závozu
// (src/lib/zavozUkoly.ts), ne osobní odběr. Zápor („nevyzvedne") se nebere. Když si appka není jistá,
// nechá políčko, jak bylo — obsluha ho v kontrole zaškrtne sama.
//
// Soubor je bez závislostí: běží v Deno (edge funkce) i v prohlížeči a ve vitestu.

const bezHacku = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const FRAZE_ODBERU = [
  /(?<![a-z])vyzvedn(?:e|ou)(?![a-z])/,
  // „vyzvedne / vyzvednou" se „si" bere už první vzor; tady zbývá 1. osoba („si to vyzvednu / vyzvedneme").
  // Bez zvratného „si" to může psát řidič („asi to zítra vyzvednu u …") — to se nebere.
  /(?<![a-z])si\s+(?:[a-z]+\s+){0,2}vyzvedn(?:u|eme)(?![a-z])/,
  /(?<![a-z])vyzvedn(?:u|eme)\s+si/, // i „vyzvedneme sice až v pátek"
  /(?<![a-z])si\s+(?:[a-z]+\s+){0,2}prijed(?:e|u|eme|ou)(?![a-z])/,
  /(?<![a-z])prijed(?:e|u|eme|ou)\s+si(?![a-z])/,
  /osobn(?:i|e)\s+(?:odber|vyzved)/,
];
// Prázdné obaly ve stejné větě → úkol k závozu, ne osobní odběr.
const PRAZDNE_OBALY = /(?<![a-z])(?:sud|keg|prazdn|lahv|prepravk|bedn|obal)/;
const HRANICE_VETY = /[\n.!?;]+/;

/** Říká zpráva, že si odběratel pivo vyzvedne sám? */
export function jeOsobniOdber(text: string | null | undefined): boolean {
  if (!text) return false;
  return bezHacku(text)
    .split(HRANICE_VETY)
    .some((veta) => FRAZE_ODBERU.some((re) => re.test(veta)) && !PRAZDNE_OBALY.test(veta));
}
