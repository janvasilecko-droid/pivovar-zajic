// 🎨 Barvy grafů — kategorická řada (která řada je která).
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026 ke Statistice: „ty grafy udělej barevnější přehlednější,
// ta hnědá splývá". Hlavní barva grafů byla hnědá — stejná jako tlačítka
// a záložky kolem, takže sloupce splývaly s ovládáním a celá obrazovka byla
// jednobarevná.
//
// Řada je OVĚŘENÁ výpočtem, ne okem (2. 12. 2026, validátor barevných řad):
//   světlý režim na #ffffff   — sousední dvojice při barvosleposti ΔE ≥ 11,8,
//                                při plném vidění ΔE ≥ 20,5
//   tmavý režim na #172033    — ΔE ≥ 10,1 / ≥ 21,1, všech osm ≥ 3:1 proti podkladu
// Ve světlém režimu mají oranžová, tyrkysová, žlutá a růžová kontrast pod 3:1
// — proto je u každého grafu vedle barvy vždy i text (legenda, tabulka).
//
// POŘADÍ je součást ověření (sousedé se musí dát rozeznat i barvoslepému):
// nepřehazovat a nepřidávat devátou barvu. Tmavá řada jsou tytéž odstíny
// o krok světlejší / sytější pro tmavý podklad, ne jiná paleta.
//
// Hodnoty žijí v index.css jako proměnné --graf-1 … --graf-8 (světlý i tmavý
// režim); tady je jejich záloha pro místa bez stylů (testy) a test hlídá, že
// se obojí nerozešlo.
export const RADA_SVETLA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] as const;
export const RADA_TMAVA = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] as const;

/** „#257de0" → „37 125 224" — tvar, v jakém jsou barvy v index.css (kvůli průhlednosti). */
export function hexNaTrojici(hex: string): string {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
}
