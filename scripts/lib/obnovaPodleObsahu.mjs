// 🧩 Obnova tabulky, kterou nejde spárovat podle klíče (OBNOVA_PODLE_OBSAHU v zalohaTabulky.mjs):
// klíč přiděluje databáze (GENERATED ALWAYS AS IDENTITY), nebo tabulka žádný nemá. Řádky se
// proto párují PODLE OBSAHU — stejný řádek v záloze i v databázi se nechá být, co v databázi
// chybí, se vloží (bez sloupců, které přiděluje databáze), a co je v ní navíc, se vrátí
// i s databázovým klíčem (smazat jde jen podle něj).
//
// Shodné řádky se počítají na kusy: dva stejné řádky v záloze a jeden v databázi = jeden chybí.
// Díky tomu je obnova opakovatelná — druhé spuštění už nic nevloží.

/** Řádek bez sloupců, které přiděluje databáze. */
export function bezPridelovanych(radek, prideluje) {
  if (!prideluje?.length) return radek;
  const kopie = { ...radek };
  for (const s of prideluje) delete kopie[s];
  return kopie;
}

/** Otisk obsahu řádku nezávislý na pořadí sloupců; chybějící sloupec = null. */
export function otiskObsahu(radek) {
  return JSON.stringify(Object.keys(radek).sort().filter((k) => radek[k] != null).map((k) => [k, radek[k]]));
}

/**
 * @param {object[]} zalohaRadky řádky ze zálohy
 * @param {object[]} dbRadky     řádky z databáze (i s databázovým klíčem)
 * @param {string[]} prideluje   sloupce, které přiděluje databáze (neporovnávají se, nezapisují)
 * @returns {{ chybi: object[], navic: object[] }} chybi = k vložení (bez přidělovaných sloupců), navic = řádky databáze
 */
export function porovnejPodleObsahu(zalohaRadky, dbRadky, prideluje = []) {
  const zasoba = new Map();
  for (const r of dbRadky) {
    const o = otiskObsahu(bezPridelovanych(r, prideluje));
    if (!zasoba.has(o)) zasoba.set(o, []);
    zasoba.get(o).push(r);
  }
  const chybi = [];
  for (const r of zalohaRadky) {
    const b = bezPridelovanych(r, prideluje);
    const fronta = zasoba.get(otiskObsahu(b));
    if (fronta?.length) fronta.pop();
    else chybi.push(b);
  }
  return { chybi, navic: [...zasoba.values()].flat() };
}
