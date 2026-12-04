// 📦 Kartony s mixem piv: „55 kartonů na 4x0,33l — do kartonu mix druhů po jednom: 12sv, 12tm, Osma, …".
// ---------------------------------------------------------------------------
// Majitel 4. 12. 2026 (snímek okna „Čtení objednávky"): „Vždyť je tam napsáno 55 kartonů po 4 ks, to
// znamená každý pivo 55×1 0.33". AI tehdy vrátila zvlášť „55 × 0,33 l" bez piva, čtyři piva bez počtu
// a otázku „jak je rozdělit?". Pravidla čtení (order-rules.ts) kartony s mixem neznají a platí v nich
// „množství nikdy nehádej" — proto se to dopočítá tady, napevno a jen tehdy, když zpráva řekne všechno:
//  • kolik kartonů, kolik lahví v kartonu a jaký objem („55 kartonů na 4x0,33l", jediný takový údaj),
//  • že je to mix („mix", „míchané", „od každého", „druhů") po kolika kusech („po jednom/dvou/třech"),
//  • a počet piv krát „po kolika" dá přesně počet lahví v kartonu (4 piva po jednom = 4 lahve).
// Každé pivo pak dostane kartony × „po kolika" kusů. Když cokoli nesedí, nic se nemění a otázka AI zůstane.
// Majitel týž den: „No, jsou kartony i po 3 nebo 2 lahvích… to tam máš vždy napsaný" — velikost kartonu se
// proto bere vždy ze zprávy (2, 3, 4… lahve), nikdy napevno. Stejně jednoznačné jsou ještě dva tvary:
//  • „mix" bez „po jednom": piv je přesně tolik, kolik lahví má karton → od každého jedna,
//  • karton bez mixu s jedním pivem („10 kartonů na 2x0,5l 12sv"): celý karton je to pivo → kartony × lahve.
// Je to jen čtení — uložené zprávy ani objednávky se tím neopravují.

/** Položka, jak ji vrací AI (parse-order-text) — ostatní pole se nechávají beze změny. */
export type PolozkaCteni = {
  quantity: number | null;
  degree: string | null;
  beer_name: string | null;
  package_label: string | null;
  raw_line: string;
};

export type Karton = { kartonu: number; kusuVKartonu: number; objemL: number };

const bezHacku = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// „55 kartonu na 4x0,33l", „20 kartonů 6 x 0,5 l", „10 krabic po 12ks 0,33l" (text už bez háčků).
const RE_KARTON = /(\d{1,4})\s*(?:x\s*)?(?:kartonu|kartony|karton|kartonku|kartonky|kartonek|krabic|krabice|krabicek|krabicky)\b[^\d\n]{0,25}?(\d{1,2})\s*(?:x|×|ks|kusu|kusech|kusy|kus)?\s*(?:po\s+)?(\d(?:[.,]\d{1,2})?)\s*l\b/g;
// „po jednom" / „po dvou" / „po třech" (číslem jen když za ním nestojí kusy — „po 4 kusech" je velikost kartonu).
const RE_PO_KOLIKA = /\bpo\s+(jednom|jedne|jednu|jedna|1|dvou|2|trech|3)\b(?!\s*(?:kus|ks|lahv|x|l\b))/;
const RE_MIX = /\b(mix\w*|michan\w*|namichan\w*|kazdeho|druhu|druhy)\b/;

const PO_KOLIKA: Record<string, number> = { jednom: 1, jedne: 1, jednu: 1, jedna: 1, '1': 1, dvou: 2, '2': 2, trech: 3, '3': 3 };

/** Údaj o kartonech ze zprávy — jen když je ve zprávě právě jeden a dává smysl. */
export function kartonyZTextu(text: string): Karton | null {
  const t = bezHacku(text ?? '');
  const nalezy = [...t.matchAll(RE_KARTON)];
  if (nalezy.length !== 1) return null;
  const [, n, k, v] = nalezy[0];
  const kartonu = Number(n);
  const kusuVKartonu = Number(k);
  const objemL = Number(v.replace(',', '.'));
  if (!(kartonu > 0) || !(kusuVKartonu >= 2 && kusuVKartonu <= 24) || !(objemL >= 0.2 && objemL <= 2)) return null;
  return { kartonu, kusuVKartonu, objemL };
}

/** „po jednom" → 1 (po dvou 2, po třech 3); null, když zpráva neříká, že jde o mix po kusech. */
export function poKolikaZTextu(text: string): number | null {
  const t = bezHacku(text ?? '');
  if (!RE_MIX.test(t)) return null;
  const m = t.match(RE_PO_KOLIKA);
  return m ? PO_KOLIKA[m[1]] ?? null : null;
}

const maPivo = (p: PolozkaCteni) => !!(p.beer_name && p.beer_name.trim()) || !!(p.degree && p.degree.trim());
const objemPopis = (l: number) => `Lahve ${String(l)}l`;
/** Obal položky nevylučuje karton: žádný, nebo lahev stejného objemu (sud ani jiná lahev do mixu nepatří). */
function obalSedi(p: PolozkaCteni, k: Karton): boolean {
  const t = bezHacku(p.package_label ?? '').trim();
  if (!t) return true;
  if (/keg|sud/.test(t)) return false;
  const m = t.match(/(\d+(?:[.,]\d+)?)/);
  return !m || Math.abs(Number(m[1].replace(',', '.')) - k.objemL) < 0.001;
}

export type VysledekKartonu = {
  items: PolozkaCteni[];
  karton: Karton;
  poKolika: number;
  /** Kusů každého piva (kartony × po kolika). */
  kusu: number;
};

/**
 * Rozpočítá kartony s mixem na jednotlivá piva. Vrací null, když zpráva není přesně tenhle případ
 * (pak se položky ani otázky nemění). Položky s jiným počtem (např. sudy ve stejné zprávě) zůstávají.
 */
export function rozpocitejKartony<T extends PolozkaCteni>(items: T[], text: string): (VysledekKartonu & { items: T[] }) | null {
  const karton = kartonyZTextu(text);
  if (!karton) return null;
  const { kartonu: n, kusuVKartonu: k } = karton;
  const mix = RE_MIX.test(bezHacku(text ?? ''));
  const poX = poKolikaZTextu(text);
  // Jak se karton skládá (vždy jen podle toho, co zpráva říká):
  //  • mix „po X" → od každého piva X lahví, piv je k / X,
  //  • mix bez „po X" → od každého jedna, piv je přesně k,
  //  • bez mixu → jedno pivo, celý karton (k lahví).
  const poKolika = poX ?? (mix ? 1 : k);
  const pocetPiv = k / poKolika; // bez mixu je poKolika = k → jedno pivo
  const kusu = n * poKolika;
  // Piva kartonu: s pivem, s obalem kartonu (nebo bez obalu) a bez počtu — nebo s počtem „po kolika"
  // (AI vzala „po jednom" jako 1 kus), s počtem kartonů (AI ho vzala jako počet lahví) nebo už
  // s dopočteným počtem (AI to někdy spočítá sama).
  const piva = items.filter((p) => maPivo(p) && obalSedi(p, karton)
    && (p.quantity == null || p.quantity === poKolika || p.quantity === kusu || p.quantity === n));
  if (piva.length !== pocetPiv) return null;
  const kDopocteni = piva.filter((p) => p.quantity !== kusu);
  const out = items
    .filter((p) => !jeRadekKartonu(p, karton))
    .map((p) => (kDopocteni.includes(p)
      ? { ...p, quantity: kusu, package_label: p.package_label && p.package_label.trim() ? p.package_label : objemPopis(karton.objemL) }
      : p));
  // Počty už seděly a „karton" bez piva AI nevrátila → není co měnit.
  if (!kDopocteni.length && out.length === items.length) return null;
  return { items: out, karton, poKolika, kusu };
}

/** Řádek „55 kartonů" bez piva: počet kartonů, nebo všech lahví (AI to někdy sečte). */
function jeRadekKartonu(p: PolozkaCteni, k: Karton): boolean {
  return !maPivo(p) && (p.quantity === k.kartonu || p.quantity === k.kartonu * k.kusuVKartonu);
}

/** Otázka AI, kterou rozpočítání kartonů vyřešilo („jak rozdělit mix v kartonech…"). */
export function otazkaOKartonech(otazka: string): boolean {
  const t = bezHacku(otazka ?? '');
  return /karton|krabic|mix/.test(t) && /mnozstv|rozdel|kolik|pocet|pocty|lahv/.test(t);
}
