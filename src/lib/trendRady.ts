// 📈 Trend řady — roste, klesá, nebo se drží?
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026 ke grafům ve Statistice: „ať to ukazuje trend, jestli to
// roste nebo klesá". Sloupce vedle sebe to samy neřeknou — týdny skáčou
// (43, 24, 20, 44, 21 hl…) a oko vidí jen poslední sloupec.
//
// Trend je přímka proložená ukončenými obdobími (metoda nejmenších čtverců):
// jedna definice pro čáru v grafu i pro větu nad ním, takže si nemůžou
// protiřečit. Dvě věci se do něj NEPOČÍTAJÍ a volající je předá jako `null`:
//   • období, které ještě běží (v pondělí by rozjetý týden ukázal propad),
//   • období před prvním zápisem (tam není nula, tam nejsou data).
// Nula uprostřed se počítá — týden, kdy se nestáčelo, je skutečná nula.

export type SmerTrendu = 'roste' | 'klesa' | 'drzi';

export type TrendRady = {
  smer: SmerTrendu;
  /** Kolik období se do trendu počítalo. */
  obdobi: number;
  /** O kolik se hodnota v průměru mění za jedno období (sklon přímky; záporné = ubývá). */
  zaObdobi: number;
  /** Průměr počítaných období. */
  prumer: number;
  /** Změna přes celý počítaný úsek v procentech průměru (záporné = pokles). */
  procentCelkem: number;
  /** Hodnota přímky pro každý vstup — `null` mimo počítaný úsek. Pod nulu nejde. */
  primka: (number | null)[];
};

/** Pod kolik procent průměru (přes celý úsek) se změna bere jako „drží se". */
export const PRAH_TRENDU = 10;
/** Z míň bodů se směr neurčuje — dva body spojí přímka vždycky. */
export const MIN_OBDOBI_TRENDU = 3;

const jeCislo = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Trend řady hodnot v časovém pořadí. `null` = období se nepočítá (běží,
 * nebo je před prvním zápisem). Vrací `null`, když není z čeho soudit:
 * míň než tři období, nebo samé nuly.
 */
export function trendRady(hodnoty: (number | null | undefined)[]): TrendRady | null {
  const body: { x: number; y: number }[] = [];
  hodnoty.forEach((v, i) => { if (jeCislo(v)) body.push({ x: i, y: v }); });
  if (body.length < MIN_OBDOBI_TRENDU) return null;

  const n = body.length;
  const prumerX = body.reduce((s, b) => s + b.x, 0) / n;
  const prumer = body.reduce((s, b) => s + b.y, 0) / n;
  if (!(prumer > 0)) return null;

  let citatel = 0;
  let jmenovatel = 0;
  for (const b of body) {
    citatel += (b.x - prumerX) * (b.y - prumer);
    jmenovatel += (b.x - prumerX) * (b.x - prumerX);
  }
  const zaObdobi = jmenovatel > 0 ? citatel / jmenovatel : 0;
  const posun = prumer - zaObdobi * prumerX;

  const prvni = body[0].x;
  const posledni = body[n - 1].x;
  const procentCelkem = ((zaObdobi * (posledni - prvni)) / prumer) * 100;
  const smer: SmerTrendu = Math.abs(procentCelkem) < PRAH_TRENDU ? 'drzi' : procentCelkem > 0 ? 'roste' : 'klesa';

  const primka = hodnoty.map((_, i) => (i >= prvni && i <= posledni ? Math.max(0, posun + zaObdobi * i) : null));
  return { smer, obdobi: n, zaObdobi, prumer, procentCelkem, primka };
}

/**
 * Řada připravená pro trend: období před prvním zápisem a běžící období
 * se vyřadí (`null`), ostatní zůstanou — i nuly.
 *
 * @param maData  Má smysl období počítat? (false = končí dřív, než existuje první zápis)
 * @param bezi    Index období, které ještě běží (−1 nebo mimo rozsah = žádné).
 * @param okno    Kolik POSLEDNÍCH ukončených období se bere (bez zadání všechna).
 *   U měsíců je okno nutné: přímka přes celý rok měří hlavně sezónu — od ledna
 *   do listopadu „roste" skoro vždycky, i když se od léta propadá. Krátké okno
 *   odpovídá na to, na co se člověk ptá: co se děje TEĎ.
 */
export function radaProTrend(hodnoty: number[], maData: boolean[], bezi: number, okno?: number): (number | null)[] {
  const rada: (number | null)[] = hodnoty.map((v, i) => (i === bezi || !maData[i] ? null : v));
  if (okno === undefined) return rada;
  let zbyva = okno;
  for (let i = rada.length - 1; i >= 0; i--) {
    if (rada[i] === null) continue;
    if (zbyva > 0) zbyva--;
    else rada[i] = null;
  }
  return rada;
}

/** Kolik posledních ukončených měsíců tvoří trend v grafu po měsících. */
export const OKNO_TRENDU_MESICE = 6;

export type SlovaObdobi = {
  /** „týden" / „měsíc" — za jedno období. */
  jedno: string;
  /** „týdně" / „měsíčně". */
  prislovce: string;
  /** „ukončené týdny" (2–4). */
  malo: string;
  /** „ukončených týdnů" (5 a víc). */
  mnoho: string;
};

export const SLOVA_TYDNY: SlovaObdobi = { jedno: 'týden', prislovce: 'týdně', malo: 'ukončené týdny', mnoho: 'ukončených týdnů' };
export const SLOVA_MESICE: SlovaObdobi = { jedno: 'měsíc', prislovce: 'měsíčně', malo: 'ukončené měsíce', mnoho: 'ukončených měsíců' };

const cislo = (v: number) => v.toLocaleString('cs-CZ', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 });

/**
 * Věta k trendu — slovo, které odpovídá na „roste, nebo klesá?", a k němu
 * o kolik. Barva a šipka jsou až navíc (obrazovka), informaci nese text.
 */
export function popisTrendu(t: TrendRady | null, slova: SlovaObdobi, jednotka = 'hl'): { slovo: string; veta: string } {
  if (!t) {
    return {
      slovo: 'Trend zatím nejde určit',
      veta: `Je potřeba aspoň ${MIN_OBDOBI_TRENDU} ${slova.malo} se zápisem.`,
    };
  }
  const kolik = `${t.obdobi < 5 ? 'poslední' : 'posledních'} ${t.obdobi} ${t.obdobi < 5 ? slova.malo : slova.mnoho}`;
  if (t.smer === 'drzi') {
    return { slovo: 'Drží se', veta: `za ${kolik} zhruba stejně, kolem ${cislo(t.prumer)} ${jednotka} ${slova.prislovce}.` };
  }
  // K přírůstku patří průměr — „1,6 hl týdně" samo neřekne, jestli je to hodně.
  const zaJedno = cislo(Math.abs(t.zaObdobi));
  const prumer = `průměr je ${cislo(t.prumer)} ${jednotka} ${slova.prislovce}`;
  return t.smer === 'roste'
    ? { slovo: 'Roste', veta: `za ${kolik} přibývá v průměru ${zaJedno} ${jednotka} ${slova.prislovce} (${prumer}).` }
    : { slovo: 'Klesá', veta: `za ${kolik} ubývá v průměru ${zaJedno} ${jednotka} ${slova.prislovce} (${prumer}).` };
}
