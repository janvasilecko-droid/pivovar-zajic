// 🛢️ Řádek STÁČENÍ, který šel do sudů ODBĚRATELE — ne do sudů pivovaru.
// ---------------------------------------------------------------------------
// Majitel 27. 11. 2026: „DaD nepočítat do malých sudů, má svoje sudy, ani do počtu stočených sudů, myšleno
// jako počet obalů, jen se počítá objem, ale ne obaly.“ Statistika malých sudů to uměla hned (bere to
// z objednávek), Přehled stočení ne — řádek stáčení neříkal, čí sud to je. 29. 11. 2026 majitel potvrdil,
// že to chce i tam a že se to při stáčení označí.
//
// Označení je ZNAČKA NA KONCI POZNÁMKY řádku stáčení: „do sudů odběratele (Duck and Dog)“.
//  • Bez úpravy databáze — poznámku má řádek odjakživa, takže to platí hned po nasazení i bez signálu.
//  • Je vidět (Sklad → Pohyby, úprava záznamu) a jde ručně přidat i odebrat.
//  • Stojí na KONCI: začátek poznámky čtou jiná pravidla („Řez: …“, „Doplněno z inventury …“,
//    zaškrtnuté „Stočeno“ u objednávky) a ta se nesmí rozbít.
//
// Co značka MĚNÍ: jen počet OBALŮ v přehledech stáčení — kusy takového řádku se nepočítají mezi sudy
// pivovaru, litry se počítají dál. Sklad, inventura ani plán stáčení se podle ní neřídí (o tom, jestli
// sudy patří do zásoby, rozhoduje vazba na položku objednávky a lib/vlastniSudy.ts).
//
// ⚠️ Pozná se jen PŘESNÁ značka jako samostatná část poznámky. Volný text („nalil jsem to do jejich
// sudů“) appka nevykládá — nehádá. Kdo to chce označit, zaškrtne to v úpravě záznamu.

/** Text značky. Jméno odběratele se píše za ni do závorky. */
export const ZNACKA_SUDY_ODBERATELE = 'do sudů odběratele';

/** Čím se v poznámkách oddělují části („Řez: … · poznámka“, „krok | krok“, „text; text“). */
const ODDELOVAC = /([;|·\n])/;

/** Jedna část poznámky, která je značkou: „do sudů odběratele“ nebo „do sudů odběratele (Jméno)“. */
const CAST_ZNACKA = /^\s*do\s+sud[ůu]\s+odb[ěe]ratele\s*(?:\(([^)]*)\))?\s*$/i;

/** Poznámka rozložená na části a oddělovače: [část, oddělovač, část, …]. */
function rozloz(note: string | null | undefined): string[] {
  return (note ?? '').split(ODDELOVAC);
}

/** Šel řádek stáčení do sudů odběratele? (Rozhoduje jen značka v poznámce.) */
export function jeDoSuduOdberatele(note: string | null | undefined): boolean {
  if (!note) return false;
  // Oddělovač je jediný znak, značkou být nemůže — stačí projít všechny části.
  return rozloz(note).some((cast) => CAST_ZNACKA.test(cast));
}

/** Jméno odběratele ze značky, když ho značka nese. */
export function odberatelZeZnacky(note: string | null | undefined): string | null {
  const casti = rozloz(note);
  for (let i = 0; i < casti.length; i += 2) {
    const m = casti[i].match(CAST_ZNACKA);
    if (m) return (m[1] ?? '').trim() || null;
  }
  return null;
}

/** Jméno tak, aby značku nerozbilo: bez závorek a oddělovačů, na jednom řádku, nejvýš 60 znaků. */
function jmenoDoZnacky(odberatel: string | null | undefined): string {
  return (odberatel ?? '').replace(/[()[\];|·\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
}

/** „do sudů odběratele (Duck and Dog)“ — bez jména jen „do sudů odběratele“. */
export function znackaSuduOdberatele(odberatel?: string | null): string {
  const jmeno = jmenoDoZnacky(odberatel);
  return jmeno ? `${ZNACKA_SUDY_ODBERATELE} (${jmeno})` : ZNACKA_SUDY_ODBERATELE;
}

/**
 * Poznámka doplněná o značku (na konec). Když už ji řádek má, nemění se nic —
 * ani jméno, které u ní stojí.
 */
export function oznacDoSuduOdberatele(note: string | null | undefined, odberatel?: string | null): string {
  const stara = (note ?? '').trim();
  if (jeDoSuduOdberatele(stara)) return stara;
  const znacka = znackaSuduOdberatele(odberatel);
  return stara ? `${stara}; ${znacka}` : znacka;
}

/**
 * Poznámka BEZ značky — zbytek zůstává, jak byl. `null`, když v poznámce nic jiného nebylo.
 * Slouží k odznačení i k zobrazení (značku ukazuje štítek, ne text poznámky).
 */
export function bezZnackySuduOdberatele(note: string | null | undefined): string | null {
  if (!jeDoSuduOdberatele(note)) return (note ?? '').trim() || null;
  const casti = rozloz(note);
  const zbyle: string[] = [];
  // Oddělovač, který stál PŘED vypuštěnou značkou — spojí to, co zůstalo kolem ní („A; značka · B“ → „A; B“).
  let predZnackou: string | undefined;
  for (let i = 0; i < casti.length; i += 2) {
    const pred = i > 0 ? casti[i - 1] : undefined;
    if (CAST_ZNACKA.test(casti[i])) {
      if (predZnackou === undefined) predZnackou = pred;
      continue;
    }
    // Oddělovač se bere jen tehdy, když už před částí něco zůstalo.
    if (zbyle.length > 0) zbyle.push(predZnackou ?? pred ?? ';');
    predZnackou = undefined;
    zbyle.push(casti[i]);
  }
  // Oddělovače a mezery, které po značce zbyly na krajích, pryč.
  return zbyle.join('').replace(/^[\s;|·]+|[\s;|·]+$/g, '') || null;
}

/** Jméno k porovnání: malými, bez háčků, „&“ = „and“ (stejně jako lib/vlastniSudy.ts jeMimoNaseObaly). */
export const klicOdberatele = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();

/**
 * Patří značka řádku tomuhle odběrateli? `true` / `false`, když značka jméno nese;
 * `null`, když je beze jména (ruční označení) nebo řádek značku nemá.
 * Jméno se porovnává tak, jak ho značka ukládá (očištěné, bez ohledu na velikost písmen a háčky).
 */
export function jeZnackaOdberatele(note: string | null | undefined, odberatel: string | null | undefined): boolean | null {
  const veZnacce = odberatelZeZnacky(note);
  if (!veZnacce) return null;
  return klicOdberatele(veZnacce) === klicOdberatele(jmenoDoZnacky(odberatel));
}

/** Popisek do štítku: „sudy odběratele (Duck and Dog)“. */
export function popisSuduOdberatele(note: string | null | undefined): string {
  const jmeno = odberatelZeZnacky(note);
  return jmeno ? `sudy odběratele (${jmeno})` : 'sudy odběratele';
}

/** Kusy řádků rozdělené na sudy pivovaru a sudy odběratele (záporné opravy se sčítají tak, jak jsou). */
export function rozdelKusyPodleSudu(radky: { quantity?: number | string | null; note?: string | null }[]): { nase: number; odberatele: number } {
  let nase = 0;
  let odberatele = 0;
  for (const r of radky) {
    const ks = Number(r.quantity) || 0;
    if (jeDoSuduOdberatele(r.note)) odberatele += ks; else nase += ks;
  }
  return { nase, odberatele };
}
