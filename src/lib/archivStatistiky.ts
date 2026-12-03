// 📚 Starší data z tabulek (archiv, do 30. 6. 2026) → řádky, se kterými počítá Statistika.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „tyhle data vem do června a od července už máš
// v aplikaci". Archiv (tabulka archiv_tabulek, nahrává správce v Excel →
// Import) má jen data do 30. 6. 2026; appka od 1. 7. 2026. Statistika je
// sečte vedle sebe — nic se nezdvojí, protože se doby nepřekrývají (pár
// červnových zápisů v appce v tabulkách není, ty se počítají navíc).
//
// Stejná pravidla jako appka:
//  • Výstav = stočené sudy: Stáčení KEG + Řezání.
//  • Lahve se plní ze sudů → zvlášť, jako „přestočeno do lahví".
//  • Limonády nikdy do výstavu ani do čísel piva (majitel 2. 11. 2026) — zvlášť.
//  • Objednávky z tabulek jdou do srovnání „stočeno × objednáno" (objem) vždy.
//    Do žebříčku a statistiky odběratelů jen ty, jejichž jméno je přiřazené
//    k odběrateli (lib/archivOdberatele.ts: stejné jméno, naučená zkratka nebo
//    rozhodnutí správce, 3. 12. 2026). Do rozpočtu sudů ne.
import { fetchAllRows } from './supabase';
import { MEZ_ARCHIVU, normalizuj, type DruhObalu, type ZdrojArchivu } from './archivTabulek';
import type { Vysledek } from './archivOdberatele';
import type { Obal, Pivo, VyrobniRadek } from './statistika';
import type { ZapisProdejny } from './statistikaProdejny';

export type RadekArchivuDb = {
  zdroj: ZdrojArchivu;
  den: string;
  radek?: number | null;
  pivo: string;
  beer_id: string | null;
  limonada: boolean;
  odberatel_text: string | null;
  druh_obalu: DruhObalu;
  objem_l: number | string;
  kusu: number | string;
};

export type ArchivProStatistiky = {
  /** Stáčení KEG + Řezání (bez limonád) — do výstavu. */
  sudy: VyrobniRadek[];
  /** Stáčení lahví (bez limonád) — přestočeno do lahví. */
  lahve: VyrobniRadek[];
  /** Fasování prodejna bez limonád / jen limonády. */
  prodejna: ZapisProdejny[];
  prodejnaLimonady: ZapisProdejny[];
  /**
   * Výdej objednávek jako objednávky. `place_name` = odběratel z appky (nebo vlastní jméno),
   * když je jméno z tabulky přiřazené; `prirazeni` říká, jestli se smí do žebříčku odběratelů.
   */
  objednavky: ObjednavkaArchivu[];
  polozkyObjednavek: { order_id: string; beer_id: string | null; package_id: string | null; quantity: number }[];
  /** Piva ze sudů a lahví, která v katalogu appky nejsou (13 Hazy Bunny, IPL, Vánoční, Neuvedené pivo…). */
  pivaNavic: Pivo[];
  /** Totéž pro prodejnu (bez limonád). */
  pivaNavicProdejna: Pivo[];
  /** Obaly, které v katalogu nejsou (jen kdyby se katalog změnil). */
  obalyNavic: Obal[];
  /** Id piv z katalogu se sudy nebo lahvemi v archivu (i neaktivní — Summer Ale, Hazy Spring Day). Limonády ne. */
  pivaVArchivu: Set<string>;
  /** Nejstarší a nejnovější den v archivu. */
  od: string | null;
  do: string | null;
};

export type PrirazeniOdberatele = 'prirazeno' | 'neuvedeny' | 'neprirazeno';
export type ObjednavkaArchivu = {
  id: string;
  place_name: string | null;
  delivery_date: string | null;
  order_date: string;
  status: string;
  prirazeni: PrirazeniOdberatele;
  /** Jméno, jak je v tabulce (k počítání nepřiřazených jmen). */
  jmeno_tabulky: string | null;
};

export const PRAZDNY_ARCHIV: ArchivProStatistiky = {
  sudy: [], lahve: [], prodejna: [], prodejnaLimonady: [], objednavky: [], polozkyObjednavek: [],
  pivaNavic: [], pivaNavicProdejna: [], obalyNavic: [], pivaVArchivu: new Set(), od: null, do: null,
};

const cislo = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const popisObalu = (objem: number) => `${objem}l`;

/** Řádky archivu → řádky Statistiky; piva a obaly z katalogu appky (podle id, jména, druhu a objemu). */
export function archivProStatistiky(
  radky: RadekArchivuDb[],
  katalog: {
    piva: { id: string; name: string | null }[];
    obaly: Obal[];
    /** Jméno odběratele z tabulky → odběratel v appce (lib/archivOdberatele.ts prirazovacOdberatelu). */
    odberatel?: (jmeno: string | null) => Vysledek;
  },
): ArchivProStatistiky {
  const pivaPodleId = new Set(katalog.piva.map((p) => p.id));
  const pivaPodleJmena = new Map<string, string>();
  for (const p of katalog.piva) {
    const k = normalizuj(p.name);
    if (k && !pivaPodleJmena.has(k)) pivaPodleJmena.set(k, p.id);
  }
  const obalPodle = new Map<string, string>();
  for (const o of katalog.obaly) {
    const k = `${o.kind}:${cislo(o.volume_l)}`;
    if (!obalPodle.has(k)) obalPodle.set(k, o.id);
  }

  const pivaNavic = new Map<string, Pivo>();
  const pivaNavicProdejna = new Map<string, Pivo>();
  const obalyNavic = new Map<string, Obal>();
  const pivaVArchivu = new Set<string>();
  const out: ArchivProStatistiky = { ...PRAZDNY_ARCHIV, sudy: [], lahve: [], prodejna: [], prodejnaLimonady: [], objednavky: [], polozkyObjednavek: [], pivaNavic: [], pivaNavicProdejna: [], obalyNavic: [], pivaVArchivu };
  let od: string | null = null;
  let doD: string | null = null;

  radky.forEach((r, i) => {
    const den = String(r.den ?? '').slice(0, 10);
    // Pojistka: z tabulek nic po 30. 6. 2026 (databáze to hlídá taky).
    if (!/^\d{4}-\d{2}-\d{2}$/.test(den) || den > MEZ_ARCHIVU) return;
    const kusu = cislo(r.kusu);
    const objem = cislo(r.objem_l);
    if (kusu === 0 || objem <= 0) return;
    od = od === null || den < od ? den : od;
    doD = doD === null || den > doD ? den : doD;

    // Pivo: id z katalogu, jinak podle jména, jinak vlastní (archivní) pivo.
    let beerId: string;
    if (r.beer_id && pivaPodleId.has(r.beer_id)) beerId = r.beer_id;
    else if (pivaPodleJmena.has(normalizuj(r.pivo))) beerId = pivaPodleJmena.get(normalizuj(r.pivo)) as string;
    else beerId = `archiv:${r.pivo}`;
    // Do seznamů piv jen to, co se opravdu ukáže (limonády jsou jen součtem zvlášť).
    const zapamatuj = (navic: Map<string, Pivo>, vKatalogu: boolean) => {
      if (beerId.startsWith('archiv:')) { if (!navic.has(beerId)) navic.set(beerId, { id: beerId, name: r.pivo }); }
      else if (vKatalogu) pivaVArchivu.add(beerId);
    };

    // Obal: z katalogu podle druhu a objemu, jinak archivní.
    const klicObalu = `${r.druh_obalu}:${objem}`;
    let packageId = obalPodle.get(klicObalu);
    if (!packageId) {
      packageId = `archiv:${klicObalu}`;
      if (!obalyNavic.has(packageId)) obalyNavic.set(packageId, { id: packageId, label: popisObalu(objem), kind: r.druh_obalu, volume_l: objem });
    }

    const vyrobni: VyrobniRadek = { entry_date: den, beer_id: beerId, package_id: packageId, quantity: kusu };
    if (r.zdroj === 'keg' || r.zdroj === 'rezani') {
      if (!r.limonada) { out.sudy.push(vyrobni); zapamatuj(pivaNavic, true); }
    } else if (r.zdroj === 'lahve') {
      if (!r.limonada) { out.lahve.push(vyrobni); zapamatuj(pivaNavic, true); }
    } else if (r.zdroj === 'prodejna') {
      const z: ZapisProdejny = { entry_date: den, beer_id: beerId, package_id: packageId, quantity: kusu, beer_name: r.pivo };
      if (r.limonada) out.prodejnaLimonady.push(z);
      else { out.prodejna.push(z); zapamatuj(pivaNavicProdejna, false); }
    } else if (r.zdroj === 'objednavky' && !r.limonada) {
      const id = `archiv:obj:${i}`;
      const v: Vysledek = katalog.odberatel
        ? katalog.odberatel(r.odberatel_text)
        : (r.odberatel_text ?? '').trim() ? { stav: 'neprirazeno' } : { stav: 'neuvedeny', jak: 'bez_jmena' };
      out.objednavky.push({
        id,
        place_name: v.stav === 'prirazeno' ? v.nazev : v.stav === 'neuvedeny' ? null : r.odberatel_text,
        delivery_date: den,
        order_date: den,
        status: 'archiv',
        prirazeni: v.stav,
        jmeno_tabulky: r.odberatel_text,
      });
      out.polozkyObjednavek.push({ order_id: id, beer_id: beerId, package_id: packageId, quantity: kusu });
    }
  });

  out.pivaNavic = [...pivaNavic.values()].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  out.pivaNavicProdejna = [...pivaNavicProdejna.values()].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  out.obalyNavic = [...obalyNavic.values()];
  out.od = od;
  out.do = doD;
  return out;
}

/**
 * Piva pro Statistiku: aktivní z katalogu (pořadí a barvy beze změny), za nimi
 * neaktivní, která mají data v archivu, a nakonec archivní piva mimo katalog.
 */
export function pivaSArchivem(aktivni: Pivo[], vsechna: Pivo[], archiv: ArchivProStatistiky): Pivo[] {
  const jsou = new Set(aktivni.map((p) => p.id));
  const neaktivni = vsechna.filter((p) => !jsou.has(p.id) && archiv.pivaVArchivu.has(p.id));
  return [...aktivni, ...neaktivni, ...archiv.pivaNavic];
}

/** Načte archiv (jen zapnutá nahrání — hlídá to RLS). Bez migrace nebo bez signálu = prázdný. */
export async function nactiArchivStatistik(): Promise<RadekArchivuDb[]> {
  try {
    const { data, error } = await fetchAllRows<RadekArchivuDb>(
      'archiv_tabulek',
      'zdroj,den,radek,pivo,beer_id,limonada,odberatel_text,druh_obalu,objem_l,kusu',
    ).order('id', { ascending: true });
    if (error || !data) return [];
    return data;
  } catch {
    return [];
  }
}
