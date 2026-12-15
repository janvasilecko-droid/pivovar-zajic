// 📏 Odhad šířky textu v grafu (SVG) podle písma aplikace — aby se dlouhá jména odběratelů zalomila nebo zkrátila PŘESNĚ
// tam, kde přestanou být vidět celá. Recharts text neměří a v prohlížeči se po vykreslení měřit nedá bez blikání (a v testech
// vůbec), proto tabulka: šířky znaků v em naměřil prohlížeč na skutečném písmu aplikace (Plus Jakarta Sans, řez 800 — nejtučnější,
// který existuje; tučnější 900 prohlížeč dopočítá stejným řezem; 700 je jen o ~2 % užší). Písmo je součástí aplikace
// (public/fonts), takže na každém telefonu je stejné; kerning se nezapočítává, v tomhle písmu jen zužuje, takže odhad je
// o chlup širší než skutečnost — na bezpečnou stranu.
//
// Proč: jména se dřív krátila na 18 znaků. „Restaurace a penzion U Zlatého Lva“ pak byla vlevo uříznutá (písmena mimo plátno),
// u velkých písmen o třicet pixelů (revize 14. 12. 2026). Znaky nejsou stejně široké: „i“ je 0,26 em, „W“ 1,03 em.

/** [šířka v em při velikosti písma 1 em, znaky té šířky]. */
const SKUPINY: ReadonlyArray<readonly [number, string]> = [
  [0.18, ' '],
  [0.24, 'íîï'],
  [0.26, 'ijlĺ'],
  [0.29, 'IÍÎÏ'],
  [0.33, '\'‑'],
  [0.39, ',`rřŕ’‘'],
  [0.40, '!J'],
  [0.41, '1().:f·'],
  [0.42, 't{}'],
  [0.43, ';|'],
  [0.45, '[]'],
  [0.48, 'ľ'],
  [0.49, 'zž'],
  [0.51, 'sš'],
  [0.53, '"/\\ť§'],
  [0.55, 'LTŤĹĽ°'],
  [0.56, '7*'],
  [0.57, 'ZŽ'],
  [0.58, 'avxáäàâ'],
  [0.59, 'EFkÉĚÈÊË'],
  [0.60, '269hnuyňúůýüùûñ'],
  [0.61, '35?cečéěèêëç„“”'],
  [0.63, '8-'],
  [0.65, '$PSgoŠóôöß'],
  [0.66, '4'],
  [0.67, 'RYbdpqŘÝŔ'],
  [0.68, '+<=>X^_~–×±'],
  [0.69, 'BK'],
  [0.70, '0•'],
  [0.71, 'V'],
  [0.72, 'UÚŮÜÙÛ'],
  [0.73, 'AHÁÄÀÂ'],
  [0.74, 'DNĎŇÑ'],
  [0.77, 'CČÇ€'],
  [0.80, 'G'],
  [0.81, '&…'],
  [0.82, '½'],
  [0.88, 'OQÓÔÖ¼'],
  [0.89, 'ď'],
  [0.91, 'Mw'],
  [0.93, '@m'],
  [0.94, '¾'],
  [0.96, '#'],
  [1.01, '—'],
  [1.03, 'W'],
  [1.07, '%'],
];
/** Znak, který tabulka nezná (písmo cizí abecedy, emoji…): počítá se jako široké velké písmeno, ať se spíš zkrátí než přeteče. */
const NEZNAMY_ZNAK_EM = 0.9;

const SIRKY = new Map<string, number>();
for (const [em, znaky] of SKUPINY) for (const z of znaky) SIRKY.set(z, em);
// Pevná mezera (U+00A0, v popiscích „47 %“, ať se číslo se znakem nezalomí) je stejně široká jako obyčejná. Píše se kódem, ne
// znakem: nepravidelné mezery ve zdrojáku hlásí eslint a v editoru se nedají odlišit.
SIRKY.set(String.fromCharCode(160), SIRKY.get(' ') ?? 0.18);

/** Šířka textu v pixelech při velikosti písma `px` (jedna řádka, bez zalamování). */
export function sirkaTextu(text: string, px: number): number {
  let em = 0;
  for (const z of text) em += SIRKY.get(z) ?? NEZNAMY_ZNAK_EM;
  return em * px;
}

const TRI_TECKY = '…';

/** Zkrátí text na nejvýš `maxPx` a připojí „…“; co se vejde celé, vrátí beze změny. */
export function zkratText(text: string, maxPx: number, px: number): string {
  if (sirkaTextu(text, px) <= maxPx) return text;
  const znaky = [...text];
  const tecky = sirkaTextu(TRI_TECKY, px);
  let konec = znaky.length;
  while (konec > 0 && sirkaTextu(znaky.slice(0, konec).join('').trimEnd(), px) + tecky > maxPx) konec -= 1;
  return konec > 0 ? `${znaky.slice(0, konec).join('').trimEnd()}${TRI_TECKY}` : TRI_TECKY;
}

/**
 * Rozdělí jméno na nejvýš `maxRadku` řádků široké nejvýš `maxPx` (zalamuje jen na mezerách, slova nerozděluje). Co se
 * nevejde ani do posledního řádku, se zkrátí na „…“; slovo delší než řádek se zkrátí taky. Celé jméno je vždy v bublině
 * a v tabulce pod grafem.
 */
export function zalomJmeno(text: string, maxPx: number, px: number, maxRadku = 2): string[] {
  const cele = text.replace(/\s+/g, ' ').trim();
  if (sirkaTextu(cele, px) <= maxPx) return [cele];
  if (maxRadku <= 1) return [zkratText(cele, maxPx, px)];
  const slova = cele.split(' ');
  const radky: string[] = [];
  let radek = '';
  for (let i = 0; i < slova.length; i++) {
    const zkus = radek ? `${radek} ${slova[i]}` : slova[i];
    if (sirkaTextu(zkus, px) <= maxPx) {
      radek = zkus;
      continue;
    }
    if (radek) radky.push(zkratText(radek, maxPx, px)); // dokončený řádek (slovo delší než řádek se zkrátí)
    if (radky.length === maxRadku - 1) {
      // poslední povolený řádek: zbytek jména dohromady, zkrácený
      return [...radky, zkratText(slova.slice(i).join(' '), maxPx, px)];
    }
    radek = slova[i];
  }
  if (radek) radky.push(zkratText(radek, maxPx, px));
  return radky.slice(0, maxRadku);
}
