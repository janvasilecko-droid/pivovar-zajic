// 🏷️ Které měsíce v grafu „Podíl vybraných po měsících“ dostanou popisek hodnoty — a aby se popisky nepřekrývaly.
// ---------------------------------------------------------------------------
// Pravidlo je stejné jako ve Výstavu (`indexyPopisku` v StatistikaVystav.tsx): popisek má nejvyšší ukončený měsíc, poslední
// ukončený a běžící. Tady navíc: popisek „62 %“ je při písmu 10 px široký asi 25 px a poslední ukončený měsíc leží vždy hned
// vedle běžícího — na telefonu 360 px (dvanáct měsíců, sloupec 25 px) se dva sousední popisky dotýkaly, u delšího období
// (přes dvacet měsíců, sloupec 11 px) ležely přes sebe a nešly přečíst (revize 14. 12. 2026). Popisky se proto zkoušejí podle
// důležitosti — nejvyšší, poslední ukončený, běžící — a ten, který by se s už přijatým dotýkal, se vynechá. Hodnota vynechaného
// měsíce je pořád v bublině a v tabulce pod grafem. Neznámý odstup sloupců (graf ještě nemá šířku, testy bez rozměrů) nic
// nevynechává — výsledek je pak přesně ten z `indexyPopisku` (hlídá test).
import { sirkaTextu } from './sirkaTextu';

/**
 * @param hodnoty     hodnota každého měsíce (jen k určení nejvyššího)
 * @param pocitane    má měsíc data (měsíc před začátkem zápisů ne)
 * @param bezi        index běžícího měsíce, nebo -1
 * @param text        popisek měsíce; bez textu (měsíc bez odběru) se měsíc nepopisuje a nikomu nebrání
 * @param odstupPx    vzdálenost středů sousedních sloupců v pixelech, nebo null, když ji neznáme
 * @param pismoPx     velikost písma popisku (šířka se odhaduje podle písma aplikace, `sirkaTextu`)
 * @param mezeraPx    nejmenší mezera mezi dvěma popisky (obrys kolem písmen se do ní počítá)
 */
export function indexyPopiskuBezPrekryvu(
  hodnoty: number[],
  pocitane: boolean[],
  bezi: number,
  text: (index: number) => string | undefined,
  odstupPx: number | null,
  pismoPx = 10,
  mezeraPx = 3,
): Set<number> {
  let nejvyssi = -1;
  let posledni = -1;
  hodnoty.forEach((v, i) => {
    if (!pocitane[i] || i === bezi) return;
    if (nejvyssi < 0 || v > hodnoty[nejvyssi]) nejvyssi = i;
    posledni = i;
  });
  // podle důležitosti; stejný měsíc dvakrát (nejvyšší je zároveň poslední) se zkouší jednou
  const poradi: number[] = [];
  for (const i of [nejvyssi, posledni, bezi]) if (i >= 0 && i < hodnoty.length && !poradi.includes(i)) poradi.push(i);

  const prijate: Array<{ index: number; sirka: number }> = [];
  for (const index of poradi) {
    const t = text(index);
    if (!t) continue;
    const sirka = sirkaTextu(t, pismoPx);
    const koliduje = odstupPx !== null && prijate.some((p) => Math.abs(index - p.index) * odstupPx < (sirka + p.sirka) / 2 + mezeraPx);
    if (!koliduje) prijate.push({ index, sirka });
  }
  return new Set(prijate.map((p) => p.index));
}
