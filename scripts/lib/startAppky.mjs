// 🚦 Co do STARTU appky nepatří — pojistka k hlídači velikosti (scripts/zkontroluj-velikost.mjs).
// ---------------------------------------------------------------------------
// Strop (270 kB) pozná jen to, že start přerostl. Nepozná, CO v něm je navíc: do 5. 12. 2026 v něm
// seděla okna, která člověk otevírá klepnutím (poznámky, hledání), přihlašovací obrazovka, kterou
// přihlášený nikdy neuvidí, a okno měsíčního úklidu, které se ukazuje jeden týden v měsíci —
// dohromady 22 kB, o které start mezitím třikrát „přerostl" a strop se zvedal (úklid startu,
// docs/udrzba.md). Stačí jeden přímý `import` v App.tsx nebo HomeScreen.tsx a jsou tam zpátky,
// aniž si toho kdo všimne.
//
// Hlídá se podle textu, který je v daném okně vidět — v sestavené appce zůstává tak, jak je
// napsaný. Každý znak:
//   • NESMÍ být v žádném kusu startu (jinak se okno vrátilo do startu),
//   • MUSÍ být v některém jiném kusu (jinak se text změnil a pojistka by hlídala nic).
// A knihovny, které do startu nepatří nikdy (grafy, Excel, PDF), se poznají podle jména kusu.

/** Okna a obrazovky, které se stahují až při otevření. `znak` = text, který je v nich vidět. */
export const NEPATRI_DO_STARTU = [
  { co: 'okno poznámek (src/components/HomeNotesModal.tsx)', znak: 'Rychlé poznámky & Nástěnka' },
  { co: 'hledání (src/components/QuickSearchModal.tsx)', znak: 'Obrazovka, hospoda, pivo, objednávka…' },
  { co: 'přihlašovací obrazovka (src/screens/AuthScreen.tsx)', znak: 'Vstoupit do pivovaru' },
  { co: 'okno měsíčního úklidu (src/components/MonthlyCleanupWarning.tsx)', znak: 'Měsíční údržba — odškrtej, co je hotové' },
];

/** Knihovny, které ve startu nesmí být nikdy — podle jména kusu (vite.config.ts → manualChunks). */
export const KNIHOVNY_MIMO_START = [
  { co: 'grafy (recharts)', vzor: /(^|\/)vendor-charts-/ },
  { co: 'Excel (xlsx)', vzor: /(^|\/)xlsx[.-]/ },
  { co: 'PDF (pdf.js)', vzor: /(^|\/)pdf[.-]/ },
];

/**
 * @param {{ cesta: string, obsah: string }[]} start   kusy stahované při startu (vstupní skript + modulepreload)
 * @param {{ cesta: string, obsah: string }[]} ostatni všechny ostatní kusy v dist/assets
 * @returns {string[]} srozumitelné nálezy; prázdné pole = v pořádku
 */
export function coNepatriDoStartu(start, ostatni, seznam = NEPATRI_DO_STARTU, knihovny = KNIHOVNY_MIMO_START) {
  const nalezy = [];
  for (const { co, znak } of seznam) {
    const veStartu = start.filter((k) => k.obsah.includes(znak)).map((k) => k.cesta);
    if (veStartu.length) {
      nalezy.push(`Do startu se vrátilo ${co} — je v ${veStartu.join(', ')}. Má se stahovat až při otevření (lazyStranka + OknoAzPriOtevreni), ne přímým importem.`);
      continue;
    }
    if (!ostatni.some((k) => k.obsah.includes(znak))) {
      nalezy.push(`Pojistka startu nenašla ${co}: text „${znak}" není v žádném kusu appky. Změnil se? Oprav ho v scripts/lib/startAppky.mjs.`);
    }
  }
  for (const { co, vzor } of knihovny) {
    const veStartu = start.filter((k) => vzor.test(k.cesta)).map((k) => k.cesta);
    if (veStartu.length) nalezy.push(`Ve startu jsou ${co}: ${veStartu.join(', ')} — viz manualChunks ve vite.config.ts.`);
  }
  return nalezy;
}
