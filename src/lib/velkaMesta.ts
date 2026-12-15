// 🏙️ Poznání velkého města podle adresy nebo názvu zastávky.
// ---------------------------------------------------------------------------
// Používají to Místa závozu (lib/mistaZavozu.ts): krátký název hlavní adresy odběratele
// do přepínače („Praha", „Hradec Králové"). Dřív to bylo součástí pravidel Knihy jízd
// (+30 km za zastávku ve velkém městě); Kniha jízd je od 15. 12. 2026 v úschově
// (archiv/kniha-jizd/), tahle funkce zůstala, protože ji potřebují Místa závozu.

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Velká města — název s běžnými pády. Rozšíření = přidat řádek. */
const VELKA_MESTA: { mesto: string; vzor: RegExp }[] = [
  { mesto: 'Praha', vzor: /\bpra(ha|hy|ze|hu|hou)\b/ },
  { mesto: 'Hradec Králové', vzor: /\bhrad(ec|ce|ci|cem)\b/ },
  { mesto: 'Pardubice', vzor: /\bpardubic(e|ich|im|emi)\b/ },
  { mesto: 'Plzeň', vzor: /\bplzen\b|\bplzn(i|e|i)\b/ },
  { mesto: 'Brno', vzor: /\bbrn(o|a|e|u|em)\b/ },
  { mesto: 'Ostrava', vzor: /\bostrav(a|y|e|u|ou)\b/ },
  { mesto: 'Liberec', vzor: /\bliber(ec|ce|ci|cem)\b/ },
  { mesto: 'Olomouc', vzor: /\bolomou(c|ce|ci|cem)\b/ },
  { mesto: 'České Budějovice', vzor: /\bcesk(e|ych) budejovic(e|ich)\b/ },
  { mesto: 'Ústí nad Labem', vzor: /\busti nad labem\b/ },
  { mesto: 'Jihlava', vzor: /\bjihlav(a|y|e|u|ou)\b/ },
  { mesto: 'Zlín', vzor: /\bzlin\b|\bzlin(e|u|em)\b/ },
];

/** Město, do kterého zastávka patří (podle adresy, jinak podle názvu), nebo null. */
export function velkeMestoZastavky(nazev: string | null | undefined, adresa: string | null | undefined): string | null {
  for (const text of [norm(adresa), norm(nazev)]) {
    if (!text) continue;
    const m = VELKA_MESTA.find((v) => v.vzor.test(text));
    if (m) return m.mesto;
  }
  return null;
}
