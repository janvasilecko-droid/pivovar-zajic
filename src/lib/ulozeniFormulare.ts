// 🔒 Uložení formuláře: vždy jen jedno naráz a každý řádek jen jednou.
// ---------------------------------------------------------------------------
// 2. 12. 2026 se ve Stáčení KEG uložilo totéž pivo dvakrát za sebou během tří vteřin — podruhé s přidaným
// řádkem jiného piva (nalezeno 15. 12. 2026 čtením databáze). „Hotovo" v okně s kusy volá uložení mimo
// tlačítko „Uložit stáčení", které se při ukládání zamyká, takže zámek nic nehlídal; a formulář se
// vyprázdnil až po všech dotazech (zápis, odečet z tanku…), na slabém signálu za pár vteřin. Kdo mezitím
// dodělal další pivo a dal „Hotovo", uložil podruhé i to první. Sklad ukazoval sudy navíc, z tanku se
// odečetl objem dvakrát a výstav vyšel vyšší.
//
// Tři pravidla (platí pro každý formulář, který ukládá po částech — Stáčení KEG, Lahve):
//
// 1. Uložení běží vždy jen jedno (`spust`). „Hotovo" za chodu předchozího uložení nezačne vedle něj,
//    ale počká na jeho konec a poběží po něm — jen jednou, i když se o to požádá víckrát. Po NEúspěšném
//    uložení se samo nepustí: formulář zůstal celý, člověk vidí chybu a rozhodne se sám.
// 2. Co se uložilo, se podruhé nenabídne (`neulozene`). Řádek se poznamená hned, jak ho databáze přijme
//    (`oznac`) — ne až při překreslení obrazovky: odložené uložení totiž začne ve stejném okamžiku,
//    kdy to předchozí skončí, a dostane funkci z posledního vykreslení, v níž ještě uložené řádky
//    jsou (v prohlížeči se změna stavu vykreslí až po doběhnutí rozběhnutých slibů). A kdyby se obrazovka
//    mezitím zavřela, překreslení nepřijde vůbec.
// 3. Po uložení z formuláře odejdou jen uložené řádky (`zbytek`). Co člověk mezitím napsal, zůstane;
//    u uloženého řádku, jehož počet za chodu přepsal, zbude jen rozdíl (formulář ukazuje celkový počet,
//    takže „7 → 9" znamená dva sudy navíc, ne devět dalších).
//
// Modul nezná React ani databázi — obrazovka mu dává jen to, co se uložilo.

/** To, co o řádku formuláře ukládání potřebuje vědět. Počet drží formulář jako text. */
export type RadekFormulare = { beerId: string; pkgId: string; qty: string };

export type UlozeniNaRaz = {
  /**
   * Spustí uložení. Běží-li už jiné, počká na jeho konec a spustí se po něm — jen jednou, i když se o to
   * požádá víckrát (platí poslední zadaná funkce, ať čte nejnovější stav obrazovky), a jen když předchozí
   * uložení vrátilo `true`. `uloz` dostane `cekalo = true`, šlo-li o takové odložené spuštění (prázdný
   * formulář pak není chyba: člověk mezitím mohl všechno smazat). Výsledek je výsledek uložení, které
   * se za žádost opravdu spustilo; `false` i tehdy, když se kvůli neúspěchu předchozího nespustilo.
   */
  spust: (uloz: (cekalo: boolean) => Promise<boolean>) => Promise<boolean>;
  /** Běží právě nějaké uložení? */
  bezi: () => boolean;
  /** Řádky, které se ještě neuložily — bez těch, které se už uložily, i když je starý stav obrazovky ještě ukazuje. */
  neulozene: <T extends object>(radky: readonly T[]) => T[];
  /**
   * Poznamená, co se právě uložilo, aby se to podruhé nenabídlo: uložené řádky a uložené řádky, jejichž
   * počet člověk za chodu přepsal (ten je v uloženém už započítaný). Volá se HNED po přijetí zápisu databází,
   * synchronně — viz pravidlo 2. Parametry jako u `zbytek`; `aktualni` jsou řádky z posledního vykreslení.
   */
  oznac: <T extends RadekFormulare>(
    aktualni: readonly T[],
    priStartu: readonly T[],
    ulozene: readonly T[],
    moznosti?: { rozdil?: boolean },
  ) => void;
  /**
   * Co zůstane ve formuláři po uložení. Vrací řádky na stejných místech; `null` = místo se uvolnilo
   * (obrazovka tam dá prázdný řádek, nebo řádek vyřadí). Nic si nepamatuje a nic nemění — smí se volat
   * opakovaně se stejným výsledkem (např. z funkce, kterou si React zavolá víckrát).
   *
   * @param aktualni  řádky formuláře TEĎ (člověk je mohl za chodu uložení psát a přepisovat)
   * @param priStartu řádky formuláře v okamžiku, kdy uložení začalo (tytéž objekty — formulář řádek při
   *                  úpravě nahradí novým objektem, nepřepisuje ho)
   * @param ulozene   které z nich šly do databáze
   * @param moznosti  `rozdil: false` = přepsaný uložený řádek se nechá, jak je (pro seznamy, kde na pořadí
   *                  nelze spoléhat); jinak se z něj stane rozdíl proti uloženému
   */
  zbytek: <T extends RadekFormulare>(
    aktualni: readonly T[],
    priStartu: readonly T[],
    ulozene: readonly T[],
    moznosti?: { rozdil?: boolean },
  ) => (T | null)[];
};

type Cekajici = {
  uloz: (cekalo: boolean) => Promise<boolean>;
  slib: Promise<boolean>;
  vyres: (vysledek: boolean | Promise<boolean>) => void;
};

export function vytvorUlozeni(): UlozeniNaRaz {
  let bezi = false;
  let ceka: Cekajici | null = null;
  // Řádky, které už šly do databáze. WeakSet: nedrží paměť po zmizelém řádku a nic se do dat nepíše.
  const zpracovane = new WeakSet<object>();

  async function beh(uloz: (cekalo: boolean) => Promise<boolean>, cekalo: boolean): Promise<boolean> {
    bezi = true;
    let uspelo = false;
    try {
      uspelo = await uloz(cekalo);
      return uspelo;
    } finally {
      // Zámek se pouští a čekající uložení se bere ve stejném okamžiku — nikdo třetí se mezi ně nevejde.
      bezi = false;
      const dalsi = ceka;
      ceka = null;
      if (dalsi) dalsi.vyres(uspelo ? beh(dalsi.uloz, true) : false);
    }
  }

  return {
    spust(uloz) {
      if (!bezi) return beh(uloz, false);
      if (!ceka) {
        let vyres!: Cekajici['vyres'];
        const slib = new Promise<boolean>((resolve) => { vyres = resolve; });
        ceka = { uloz, slib, vyres };
      } else {
        ceka.uloz = uloz;
      }
      return ceka.slib;
    },

    bezi: () => bezi,

    neulozene: (radky) => radky.filter((r) => !zpracovane.has(r)),

    oznac(aktualni, priStartu, ulozene, moznosti) {
      const { vyrazene } = rozbor(aktualni, priStartu, ulozene, moznosti?.rozdil !== false);
      ulozene.forEach((r) => zpracovane.add(r));
      vyrazene.forEach((r) => zpracovane.add(r));
    },

    zbytek(aktualni, priStartu, ulozene, moznosti) {
      return rozbor(aktualni, priStartu, ulozene, moznosti?.rozdil !== false).zustane;
    },
  };
}

/** Společné rozhodnutí pro `oznac` a `zbytek`: co ve formuláři zůstane a které přepsané uložené řádky se vyřadí. */
function rozbor<T extends RadekFormulare>(
  aktualni: readonly T[],
  priStartu: readonly T[],
  ulozene: readonly T[],
  sRozdilem: boolean,
): { zustane: (T | null)[]; vyrazene: T[] } {
  const start = new Set<object>(priStartu);
  const ulozeneSada = new Set<object>(ulozene);
  const vyrazene: T[] = [];
  const zustane = aktualni.map((r, i) => {
    // Od začátku uložení se řádek nezměnil: uložený jde pryč a napůl rozepsaný taky — celý formulář
    // se po uložení vždycky vyprázdnil.
    if (start.has(r)) return null;
    // Uložený řádek, jehož počet člověk za chodu přepsal (stejné místo, pivo i obal): zbývá rozdíl.
    const puvodni = priStartu[i];
    if (sRozdilem && puvodni && ulozeneSada.has(puvodni) && puvodni.beerId === r.beerId && puvodni.pkgId === r.pkgId) {
      vyrazene.push(r);
      const rozdil = Number(r.qty) - Number(puvodni.qty);
      return rozdil > 0 ? { ...r, qty: String(rozdil) } : null;
    }
    // Nové nebo jiné — to je napsané až za chodu uložení a patří do příštího.
    return r;
  });
  return { zustane, vyrazene };
}
