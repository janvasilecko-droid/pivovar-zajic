// 👥 Odběratelé a jejich skupiny závozu: Radek = Radek + Jona + Dadali …
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026 ke Statistice → Odběratelé: „musíš přiřadit, jak jsou v objednávkách — pro Radka jde i Jona,
// Sklad…". V katalogu odběratelů (Katalogy → místa) má místo políčko „Skupina závozu": Jona a Dadali mají skupinu
// „Radek", takže se v Rozvozu vozí s Radkem pohromadě. Ve statistice ale byli každý zvlášť a Radek měl čísla jen svoje.
//
// Pravidlo (nic se nehádá, jede to jen podle toho, co je v katalogu zapsané):
//  • místo se skupinou patří pod odběratele, který se jmenuje jako skupina (Jona → Radek, protože existuje místo „Radek");
//  • skupina bez odběratele stejného jména je jen štítek (nikam se nesčítá);
//  • řetěz se projde až do konce (Malenovoce → Food truck → Maneo), cyklus se zastaví;
//  • jméno, které v katalogu není (jméno z tabulky, bývalý odběratel), zůstává, jak je.
// „Sklad" a „Drobák" jsou místa závozu Radka (mista_zavozu) — objednávky pod těmi jmény v listopadu přepsala migrace
// 20261231480000 rovnou na Radka, takže jako samostatné jméno v datech nejsou. Podle jména se nic dalšího neslučuje
// (naučené zkratky nejsou spolehlivé: „chlapy z toužimi → Jitka" by slila dva různé odběratele).
import { normJmena } from './archivOdberatele';

export type MistoSeSkupinou = { name: string | null; delivery_group?: string | null };

/** Jméno na objednávce → odběratel, pod kterého patří (bez změny, když v katalogu není nebo žádnou skupinu nemá). */
export function odberatelSeSkupinou(mista: MistoSeSkupinou[]): (jmeno: string | null) => string | null {
  const podleJmena = new Map<string, { name: string; skupina: string }>();
  for (const m of mista) {
    const name = (m.name ?? '').trim();
    const klic = normJmena(name);
    if (!klic || podleJmena.has(klic)) continue;
    podleJmena.set(klic, { name, skupina: (m.delivery_group ?? '').trim() });
  }
  const hotovo = new Map<string, string>();
  return (jmeno) => {
    if (jmeno === null || jmeno === undefined) return null;
    const klic = normJmena(jmeno);
    const znamy = podleJmena.get(klic);
    if (!znamy) return jmeno;
    const zapamatovano = hotovo.get(klic);
    if (zapamatovano !== undefined) return zapamatovano;
    let misto = znamy;
    const videno = new Set([normJmena(misto.name)]);
    while (misto.skupina) {
      const hlavni = podleJmena.get(normJmena(misto.skupina));
      // Skupina bez odběratele stejného jména je štítek; cyklus (A → B → A) se zastaví na posledním.
      if (!hlavni || videno.has(normJmena(hlavni.name))) break;
      videno.add(normJmena(hlavni.name));
      misto = hlavni;
    }
    hotovo.set(klic, misto.name);
    return misto.name;
  };
}

export type SlouceniOdberatele<T> = {
  objednavky: T[];
  /** Odběratel → jména, která se pod něj sloučila (jen ta, pod kterými opravdu jsou objednávky), podle abecedy. */
  sloucena: Map<string, string[]>;
};

/** Přepíše `place_name` objednávek na odběratele podle skupin závozu. Objekty beze změny zůstávají stejné. */
export function sloucSkupiny<T extends { place_name: string | null }>(objednavky: T[], mista: MistoSeSkupinou[]): SlouceniOdberatele<T> {
  const sloucena = new Map<string, string[]>();
  if (mista.length === 0) return { objednavky, sloucena };
  const prevod = odberatelSeSkupinou(mista);
  // odběratel → (jméno bez háčků a velkých písmen → jméno, jak je na objednávce)
  const videna = new Map<string, Map<string, string>>();
  const out = objednavky.map((o) => {
    const puvodni = o.place_name;
    const novy = prevod(puvodni);
    if (novy === puvodni) return o;
    // Jen jiná velikost písmen nebo háčky není slučování — do poznámky „zahrnuje i" patří jiné jméno.
    if (puvodni && novy && normJmena(puvodni) !== normJmena(novy)) {
      const jmena = videna.get(novy) ?? new Map<string, string>();
      if (!jmena.has(normJmena(puvodni))) jmena.set(normJmena(puvodni), puvodni.trim());
      videna.set(novy, jmena);
    }
    return { ...o, place_name: novy };
  });
  for (const [odberatel, jmena] of videna) sloucena.set(odberatel, [...jmena.values()].sort((a, b) => a.localeCompare(b, 'cs')));
  return { objednavky: out, sloucena };
}
