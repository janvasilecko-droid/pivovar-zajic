// 📅 Den, na který se zapisuje výdej (fasování, odpis) — dnes, zpětně, nebo dopředu.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „Když dávám fasování, dej tam možnost rovnou změnit
// datum, například ať můžu fasování napsat zpětně." Pole s datem ve formuláři
// bylo už od 26. 10. 2026, ale v okně, kde se po klepnutí na pivo píšou kusy
// (na telefonu přes celou obrazovku), se den jen ukazoval a změnit nešel.
//
// Zpětný zápis je výjimka, a den po uložení ve formuláři zůstává (další pivo,
// další člověk téhož dne). Proto se tady počítá i to, JAK se o dni mluví:
// jiný den než dnešek musí být vidět nahlas, jinak by další zápis nenápadně
// skončil na starém dni.
import { platnyDen } from './zapisPoDnech';

export type VztahDne = 'dnes' | 'zpetne' | 'dopredu';

export type PopisDne = {
  vztah: VztahDne;
  /** O kolik dní je den před dneškem (kladné = zpětně, záporné = dopředu). */
  dniZpet: number;
  /** „pondělí 30. 11." — rok jen tehdy, když je jiný než letošní. */
  text: string;
  /** „dnes", „včera", „předevčírem", „před 5 dny", „zítra", „za 3 dny". */
  kdy: string;
};

const DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const DNY_KRATCE = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const DEN_MS = 86400000;

/** Půlnoc dne v UTC — počítá se v UTC, ať rozdíl dnů nerozhodí změna času. */
const pulnoc = (den: string) => new Date(`${den}T00:00:00Z`).getTime();

function kdyToBylo(dniZpet: number): string {
  if (dniZpet === 0) return 'dnes';
  if (dniZpet === 1) return 'včera';
  if (dniZpet === 2) return 'předevčírem';
  if (dniZpet > 2) return `před ${dniZpet} dny`;
  if (dniZpet === -1) return 'zítra';
  const za = -dniZpet;
  return `za ${za} ${za < 5 ? 'dny' : 'dní'}`;
}

/**
 * Jak se o dni zápisu mluví vůči dnešku. Neplatné datum (prázdné pole,
 * 31. 2.) vrací `null` — volající pak nic nehádá.
 */
export function popisDne(den: string | null | undefined, dnes: string): PopisDne | null {
  const d = platnyDen(den);
  const dnesek = platnyDen(dnes);
  if (!d || !dnesek) return null;
  const dniZpet = Math.round((pulnoc(dnesek) - pulnoc(d)) / DEN_MS);
  const cas = new Date(`${d}T00:00:00Z`);
  const rok = d.slice(0, 4);
  const text = `${DNY[cas.getUTCDay()]} ${cas.getUTCDate()}. ${cas.getUTCMonth() + 1}.${rok !== dnesek.slice(0, 4) ? ` ${Number(rok)}` : ''}`;
  return {
    vztah: dniZpet === 0 ? 'dnes' : dniZpet > 0 ? 'zpetne' : 'dopredu',
    dniZpet,
    text,
    kdy: kdyToBylo(dniZpet),
  };
}

/**
 * Krátce na tlačítko: „út 1. 12." (rok jen tehdy, když je jiný než letošní).
 * Tlačítko „Jiné" ve stáčení (2. 12. 2026) nemá místo na celé jméno dne.
 * Neplatné datum vrací `null`.
 */
export function kratkyPopisDne(den: string | null | undefined, dnes: string): string | null {
  const d = platnyDen(den);
  const dnesek = platnyDen(dnes);
  if (!d || !dnesek) return null;
  const cas = new Date(`${d}T00:00:00Z`);
  const rok = d.slice(0, 4);
  return `${DNY_KRATCE[cas.getUTCDay()]} ${cas.getUTCDate()}. ${cas.getUTCMonth() + 1}.${rok !== dnesek.slice(0, 4) ? ` ${Number(rok)}` : ''}`;
}

/**
 * Dovětek k hlášce, když den zápisu není dnešek: „zpětně: středa 25. 11.",
 * „dopředu: pátek 4. 12.". Pro dnešek (a neplatné datum) je prázdný. Den stojí
 * za dvojtečkou v prvním pádě schválně — „na středu / na sobotu" by se muselo
 * skloňovat.
 */
export function dovetekDne(den: string | null | undefined, dnes: string): string {
  const p = popisDne(den, dnes);
  if (!p || p.vztah === 'dnes') return '';
  return `${p.vztah === 'zpetne' ? 'zpětně' : 'dopředu'}: ${p.text}`;
}

/**
 * Dovětek k hlášce o víc řádcích najednou — jen když jdou všechny na jeden
 * a tentýž den. Řádky z fotky z víc dnů mají každý svůj den; jeden dovětek by
 * o nich lhal, tak se nepíše žádný.
 */
export function dovetekDnu(dny: (string | null | undefined)[], dnes: string): string {
  const ruzne = [...new Set(dny)];
  return ruzne.length === 1 ? dovetekDne(ruzne[0], dnes) : '';
}

/** Dny zápisu, které teprve budou — vzestupně, každý jednou. */
export function dnyDopredu(dny: (string | null | undefined)[], dnes: string): string[] {
  const dnesek = platnyDen(dnes);
  if (!dnesek) return [];
  const budouci = dny.map((d) => platnyDen(d)).filter((d): d is string => d !== null && d > dnesek);
  return [...new Set(budouci)].sort();
}

/** Co se zapisuje — podle toho se mění věta v otázce o dni, který teprve bude. */
export type CoSeZapisuje = 'vydej' | 'staceni';

/**
 * Otázka před zápisem na den, který teprve bude. Výdej i stáčení se zapisují,
 * až když se staly — datum dopředu je skoro vždy přehmat v kalendáři (jiný
 * měsíc, jiný rok, středa tohoto týdne místo středy minulého). Nezakazuje se,
 * jen se na to nahlas zeptá.
 *
 * U stáčení otázka říká i následek: Sklad počítá jen do dneška, takže zápis
 * na budoucí den ve Skladu nepřibude, dokud ten den nenastane (majitel
 * 14. 12. 2026: „zadal sem stáčení na minulý týden, ale furt mi Sklad
 * ukazuje stejný data" — šest zápisů mělo den, který teprve měl nastat,
 * a appka se při uložení na nic neptala).
 */
export function otazkaDnuDopredu(dny: string[], dnes: string, co: CoSeZapisuje = 'vydej'): string {
  const popisy = dny.map((d) => {
    const p = popisDne(d, dnes);
    return p ? `${p.text} (${p.kdy})` : d;
  });
  const uvod = popisy.length === 1
    ? `Den ${popisy[0]} teprve bude.`
    : `Tyhle dny teprve budou: ${popisy.join(', ')}.`;
  const veta = co === 'staceni'
    ? 'Stáčení se zapisuje, až když proběhlo — nejde o přehmat v datu? Sklad ho započítá až v ten den.'
    : 'Výdej se zapisuje, až když se stal — nejde o přehmat v datu?';
  return `${uvod} ${veta}\n\nOpravdu zapsat dopředu?`;
}

/**
 * Otázka před uložením, když některý z dnů zápisu teprve bude. Pro samé dnešní
 * a minulé dny je `null` — nic se neptá. Řádky z fotky mají každý svůj den,
 * proto bere víc dnů najednou a ptá se jednou.
 */
export function dotazZapisuDopredu(dny: (string | null | undefined)[], dnes: string, co: CoSeZapisuje = 'vydej'): string | null {
  const dopredu = dnyDopredu(dny, dnes);
  return dopredu.length > 0 ? otazkaDnuDopredu(dopredu, dnes, co) : null;
}

/**
 * Den pro popisek u uložených zápisů: „dnes", jinak den krátce („st 9. 12.").
 * Dřív tam stálo vždy „dnes" (dlaždice piva) nebo holé „2026-12-09" (nadpis
 * seznamu) — zápis na jiný den se tvářil jako dnešní a den z kalendáře šel
 * špatně přečíst. Neplatné datum se vrací tak, jak je.
 */
export function dnesNeboDen(den: string, dnes: string): string {
  return den === dnes ? 'dnes' : (kratkyPopisDne(den, dnes) ?? den);
}
