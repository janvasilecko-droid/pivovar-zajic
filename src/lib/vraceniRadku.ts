// ↩️ Vrácení na sklad u jednotlivých řádků výdeje (Fasování, Prodejna, Personál, Odpis).
// ---------------------------------------------------------------------------
// Majitel 4. 12. 2026 chtěl v jednom uložení fasovat a jeden řádek (12× 12° Světlá 1 l) vrátit na
// sklad. Zaškrtávátko „Odfasovat" ale platilo pro CELÉ uložení, takže se i ten řádek zapsal jako
// fasování (+) a sklad se místo přičtení odečetl. 7. 12. 2026 vybral „Vrácení u každého řádku":
// každý řádek má vlastní přepínač ↩ a v jednom uložení jde fasovat i vracet. Zaškrtávátko zůstává
// jako zkratka „vrať všechno".
//
// Co se nemění: vrácení je pořád ZÁPORNÝ řádek do téže tabulky. Původní výdej se nemaže ani
// nepřepisuje — co se vydalo, se doopravdy vydalo, a smazáním by se ztratila stopa a rozhýbal
// by se měsíc, který už může být napočítaný.
//
// Tady je jen čistá logika (znaménko, poznámka, přepínání, souhrny, text otázky); obrazovka
// ProdejnaScreen jen volá. Soubor obrazovky má přes 1 400 řádků, nová pravidla proto sem.

export type RadekVydeje = { beerId: string; pkgId: string; qty: string; vrat?: boolean };

/** Předpona poznámky u vráceného řádku — podle ní se vrácení pozná i v přehledech a exportech. */
export const PREDPONA_VRACENI = 'Vráceno na sklad';

/** Řádek, který se opravdu zapíše: pivo, obal i počet (jinak se přeskočí). */
export const jeKZapisu = (r: Pick<RadekVydeje, 'beerId' | 'pkgId' | 'qty'>): boolean =>
  !!r.beerId && !!r.pkgId && Number(r.qty) > 0;

/** Vrací se řádek na sklad? Cokoli jiného než výslovné `true` (i chybějící pole ze starého konceptu) = fasuje se. */
export const vraci = (r: { vrat?: boolean }): boolean => r.vrat === true;

/** Množství pro uložení: vrácení je záporný protizápis, výdej kladné číslo. */
export const znamenko = (n: number, vrat: boolean): number => (vrat ? -n : n);

/**
 * Poznámka zápisu. Vrácení dostane předponu „Vráceno na sklad" (s poznámkou člověka za pomlčkou);
 * výdej nese jen poznámku člověka, nebo nic (`null`).
 */
export function poznamkaZapisu(poznamka: string, vrat: boolean): string | null {
  if (vrat) return poznamka ? `${PREDPONA_VRACENI} — ${poznamka}` : PREDPONA_VRACENI;
  return poznamka || null;
}

/** Všem řádkům stejně — zkratka „vrať všechno" (a zpět). Vrací nové pole, původní se nemění. */
export function nastavVsem<T extends { vrat?: boolean }>(radky: T[], vrat: boolean): T[] {
  return radky.map((r) => ({ ...r, vrat }));
}

/** Přepne jediný řádek (podle pozice). Neexistující pozice nic nemění. */
export function prepniRadek<T extends { vrat?: boolean }>(radky: T[], index: number): T[] {
  return radky.map((r, i) => (i === index ? { ...r, vrat: !vraci(r) } : r));
}

/**
 * Vrací se VŠECHNY řádky, které se zapíšou? Bez jediného takového řádku nemá z čeho vycházet
 * a platí `vychozi` (zaškrtávátko odškrtnuté napřed: „další řádky se budou vracet").
 */
export function vsechnyVraci(radky: RadekVydeje[], vychozi: boolean): boolean {
  const kZapisu = radky.filter(jeKZapisu);
  return kZapisu.length > 0 ? kZapisu.every(vraci) : vychozi;
}

export type Smery<T> = { vydej: T[]; vraceni: T[] };

/** Řádky k zapsání rozdělené podle směru: co se fasuje a co se vrací na sklad. */
export function rozdelSmery<T extends RadekVydeje>(radky: T[]): Smery<T> {
  const kZapisu = radky.filter(jeKZapisu);
  return { vydej: kZapisu.filter((r) => !vraci(r)), vraceni: kZapisu.filter(vraci) };
}

/** Obojí v jednom uložení? Jen tehdy se před uložením ptá. */
export const jeSmes = (s: Smery<unknown>): boolean => s.vydej.length > 0 && s.vraceni.length > 0;

export type SmerUlozeni = 'vydej' | 'vraceni' | 'smes';

/** Čemu se uložení věnuje: samé výdeje, samá vrácení, nebo obojí. */
export function smerUlozeni(s: Smery<unknown>): SmerUlozeni {
  if (jeSmes(s)) return 'smes';
  return s.vraceni.length > 0 ? 'vraceni' : 'vydej';
}

/** Jméno úkonu, který hlavní tlačítko udělá (i ve větách typu „uloží se tlačítkem …"). */
export function nazevUlozeni(smer: SmerUlozeni): string {
  if (smer === 'vraceni') return 'Vrátit na sklad';
  if (smer === 'smes') return 'Uložit fasování i vrácení';
  return 'Uložit fasování';
}

/** Nápis hlavního tlačítka — řekne, co se uloží, ať se vrácení neuloží omylem místo výdeje (a naopak). */
export function textUlozeni(smer: SmerUlozeni): string {
  return smer === 'vraceni' ? `↩ ${nazevUlozeni(smer)}` : nazevUlozeni(smer);
}

const litru = (l: number) => l.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });

/**
 * Věta v pruhu uložení. Bez vrácení, nebo když se vrací všechno, zůstává „Zatím zapsáno …" jako dosud;
 * při směsi se řekne zvlášť, kolik se fasuje a kolik vrací. Bez jediného kusu `null`.
 */
export function souhrnPruhu(o: { kusu: number; litru: number; vraceneKusu: number; vraceneLitru: number }): string | null {
  if (o.kusu <= 0) return null;
  if (o.vraceneKusu <= 0 || o.vraceneKusu >= o.kusu) return `Zatím zapsáno ${o.kusu} ks · ${litru(o.litru)} L`;
  return `Fasuje se ${o.kusu - o.vraceneKusu} ks (${litru(o.litru - o.vraceneLitru)} L) · vrací se ${o.vraceneKusu} ks (${litru(o.vraceneLitru)} L)`;
}

/** Otázka před uložením směsi: obě skupiny vypsané zvlášť (`popisky` už jsou lidsky čitelné řádky). */
export function otazkaSmeru(vydej: string[], vraceni: string[]): string {
  return [
    'V jednom uložení se fasuje i vrací na sklad. Zkontroluj, že to sedí:',
    '',
    'FASUJE SE (ze skladu ubude):',
    ...vydej.map((r) => `• ${r}`),
    '',
    'VRACÍ SE NA SKLAD (na sklad přibude):',
    ...vraceni.map((r) => `• ${r}`),
    '',
    'Uložit takhle?',
  ].join('\n');
}

/** Hláška po uložení směsi (u samých výdejů nebo samých vrácení zůstává dosavadní text obrazovky). */
export function hlaskaSmesi(pocetRadku: number, vydejKs: number, vraceneKs: number): string {
  const radku = pocetRadku >= 5 ? 'řádků' : 'řádky';
  return `Uloženo ${pocetRadku} ${radku} — fasováno ${vydejKs} ks, vráceno ${vraceneKs} ks`;
}
