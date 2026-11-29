// 🛢️ Stáčení do VLASTNÍCH sudů odběratele (Duck and Dog, Michal Fojtovice,
// Martin u malých — lib/vlastniSudy.ts) zapsané v běžném zápisu stáčení.
// ---------------------------------------------------------------------------
// Zadání 7. 10. 2026: „To stáčení brát na sklad, ale nebrat ze skladu piva
// na tyhle objednávky. Jde mi o to, aby se počítaly do stáčení, inventury,
// ale nebraly se na ně piva ze skladu, a když bude na skladě déle, tak aby
// se nepočítaly pro normální objednávky."
//
// Plán stáčení (lib/keggingPlan.ts) to uměl, jen když řádek stáčení nesl
// vazbu na položku objednávky (kegging.order_item_id). Tu ale dával jen
// zrušený „Stočeno" u položky — z běžného zápisu žádný řádek vazbu neměl,
// takže naplněné sudy odběratele ležely ve skladu jako sudy pivovaru
// a kryly ostatní objednávky.
//
// Teď se při zápisu stáčení appka zeptá, když pivo a obal sedí na otevřenou
// objednávku takového odběratele, a řádek k ní připojí. Sudy se dál počítají
// do stáčení, skladu i inventury (je to normální řádek stáčení), ale plán
// je na ostatní objednávky nepoužije, dokud jejich objednávka neodjede.

import { doSuduOdberatele, jeMimoNaseObaly, type ObalSudu } from './vlastniSudy';
import { jeVyrizena } from './stavyObjednavek';
import { jeDoSuduOdberatele, jeZnackaOdberatele, klicOdberatele } from './sudyOdberatele';

export type ObjednavkaVlastnich = {
  id: string;
  place_name?: string | null;
  /** Poznámka „do jejich sudu" (lib/vlastniSudy.ts). */
  note?: string | null;
  status?: string | null;
  is_delivered?: boolean | null;
  delivery_date?: string | null;
  order_date?: string | null;
};
export type PolozkaVlastnich = {
  id: string;
  order_id: string;
  beer_id?: string | null;
  package_id?: string | null;
  quantity?: number | string | null;
};

export type OtevrenaPolozkaVlastnich = {
  polozkaId: string;
  beerId: string;
  pkgId: string;
  kusu: number;
  odberatel: string;
  datum: string;
};

/**
 * Položky odběratelů s vlastními sudy, na které se ještě stáčí: objednávka
 * není storno ani zavezená a položka ještě nemá svůj řádek stáčení (v databázi
 * smí mít jen jeden — unikátní index).
 *
 * ⚠️ Odpis ze skladu (zavoz_deductions) se NEKONTROLUJE. Od 13. 9. 2026 se
 * sklad odepisuje automaticky ráno v den závozu, bez ohledu na stáčení — a
 * stáčí se právě ten den. Z provozu 8. 10. 2026: DaD měl dnes závoz, jeho
 * položky už byly „odepsané", appka se proto při zápisu stáčení nezeptala
 * „Do jejich sudů?", zápis skončil jako sud pivovaru a „Zbývá stočit"
 * zůstalo na plných 10× 50 l a 8× 20 l. Co odjelo, pozná `is_delivered` /
 * stav objednávky.
 */
export function otevrenePolozkyVlastnich(p: {
  objednavky: ObjednavkaVlastnich[];
  polozky: PolozkaVlastnich[];
  obaly: (ObalSudu & { id: string })[];
  stoceni: { order_item_id?: string | null }[];
}): OtevrenaPolozkaVlastnich[] {
  const objednavka = new Map(p.objednavky.map((o) => [o.id, o]));
  const obal = new Map(p.obaly.map((o) => [o.id, o]));
  const propojene = new Set(p.stoceni.map((r) => r.order_item_id).filter(Boolean) as string[]);
  const vysledek: OtevrenaPolozkaVlastnich[] = [];
  for (const it of p.polozky) {
    const o = objednavka.get(it.order_id);
    if (!o || o.status === 'storno' || o.is_delivered || jeVyrizena(o.status)) continue;
    if (!it.beer_id || !it.package_id) continue;
    const kusu = Number(it.quantity ?? 0);
    if (!(kusu > 0)) continue;
    if (propojene.has(it.id)) continue;
    if (!doSuduOdberatele(o.place_name, obal.get(it.package_id), o.note)) continue;
    vysledek.push({
      polozkaId: it.id,
      beerId: it.beer_id,
      pkgId: it.package_id,
      kusu,
      odberatel: o.place_name ?? '',
      datum: o.delivery_date || o.order_date || '',
    });
  }
  // Nejdřív ta, co jede nejdřív.
  return vysledek.sort((a, b) => a.datum.localeCompare(b.datum) || a.polozkaId.localeCompare(b.polozkaId));
}

export type PrirazeniVlastnich = { radek: number; polozkaId: string; odberatel: string; kusu: number };

/**
 * Které kusy ze zapisovaných řádků (pivo + obal + počet) můžou jít do sudů
 * odběratele. Řádek se může rozdělit: část do jejich sudů, zbytek do sudů
 * pivovaru. Jedna položka objednávky dostane nejvýš jeden řádek.
 */
export function priradDoVlastnich(
  radky: { beerId: string; pkgId: string; pocet: number }[],
  otevrene: OtevrenaPolozkaVlastnich[],
): PrirazeniVlastnich[] {
  const pouzite = new Set<string>();
  const vysledek: PrirazeniVlastnich[] = [];
  radky.forEach((r, radek) => {
    let zbyva = r.pocet;
    for (const p of otevrene) {
      if (zbyva <= 0) break;
      if (pouzite.has(p.polozkaId) || p.beerId !== r.beerId || p.pkgId !== r.pkgId) continue;
      const kusu = Math.min(zbyva, p.kusu);
      pouzite.add(p.polozkaId);
      vysledek.push({ radek, polozkaId: p.polozkaId, odberatel: p.odberatel, kusu });
      zbyva -= kusu;
    }
  });
  return vysledek;
}

/**
 * Rozdělí zapisované řádky podle přiřazení: z každého řádku vzniknou řádky
 * připojené k položkám odběratele a případně jeden zbytek bez vazby.
 */
export function rozdelRadkyNaVlastni<R extends { qty: string | number }>(
  radky: R[],
  prirazeni: PrirazeniVlastnich[],
): (R & { orderItemId: string | null })[] {
  const vysledek: (R & { orderItemId: string | null })[] = [];
  radky.forEach((r, i) => {
    const moje = prirazeni.filter((p) => p.radek === i);
    let zbyva = Number(r.qty);
    for (const p of moje) {
      vysledek.push({ ...r, qty: typeof r.qty === 'number' ? p.kusu : String(p.kusu), orderItemId: p.polozkaId });
      zbyva -= p.kusu;
    }
    if (zbyva > 0 || moje.length === 0) {
      vysledek.push({ ...r, qty: typeof r.qty === 'number' ? zbyva : String(zbyva), orderItemId: null });
    }
  });
  return vysledek;
}

export type ZapsaneStaceni = {
  id: string;
  beer_id?: string | null;
  package_id?: string | null;
  quantity?: number | string | null;
  entry_date?: string | null;
  order_item_id?: string | null;
};

export type NavrhPripojeni = {
  radekId: string;
  polozkaId: string;
  odberatel: string;
  beerId: string;
  pkgId: string;
  kusu: number;
};

/**
 * Už ZAPSANÉ stáčení (bez vazby na položku), které sedí na otevřenou položku
 * odběratele s vlastními sudy — pro případ, že se při zápisu nikdo nezeptal
 * „Do jejich sudů?" (8. 10. 2026: u položek odepsaných automatickým odpočtem
 * závozu se appka dřív neptala) nebo se odpovědělo „do našich".
 *
 * Návrh, ne automat: nic se nepřipojuje bez potvrzení (zadání 7. 10. 2026 —
 * stáčení se k odběrateli váže jen z vůli stáčeče). Celý řádek jde k jedné
 * položce, a jen když se do ní vejde (řádek většího počtu by se musel dělit —
 * ten se nenavrhuje, zapíše se znovu). Jedna položka dostane nejvýš jeden
 * řádek (unikátní index na kegging.order_item_id).
 */
export function navrhniPripojeniZapsaneho(p: {
  objednavky: ObjednavkaVlastnich[];
  polozky: PolozkaVlastnich[];
  obaly: (ObalSudu & { id: string })[];
  stoceni: ZapsaneStaceni[];
  /** Nejstarší datum zápisu, které se ještě bere v úvahu (pondělí týdne). */
  odData: string;
}): NavrhPripojeni[] {
  const otevrene = otevrenePolozkyVlastnich({
    objednavky: p.objednavky, polozky: p.polozky, obaly: p.obaly, stoceni: p.stoceni,
  });
  const jeSudObal = new Set(p.obaly.filter((o) => o.kind === 'keg').map((o) => o.id));
  const pouzite = new Set<string>();
  const vysledek: NavrhPripojeni[] = [];
  const volne = p.stoceni
    .filter((r) => !r.order_item_id && r.beer_id && r.package_id && jeSudObal.has(r.package_id)
      && (r.entry_date ?? '').slice(0, 10) >= p.odData)
    .sort((a, b) => (a.entry_date ?? '').localeCompare(b.entry_date ?? '') || a.id.localeCompare(b.id));
  for (const r of volne) {
    const kusu = Number(r.quantity ?? 0);
    if (!(kusu > 0)) continue;
    const polozka = otevrene.find((o) => !pouzite.has(o.polozkaId)
      && o.beerId === r.beer_id && o.pkgId === r.package_id && kusu <= o.kusu);
    if (!polozka) continue;
    pouzite.add(polozka.polozkaId);
    vysledek.push({
      radekId: r.id, polozkaId: polozka.polozkaId, odberatel: polozka.odberatel,
      beerId: polozka.beerId, pkgId: polozka.pkgId, kusu,
    });
  }
  return vysledek;
}

// ---------------------------------------------------------------------------
// 🛢️ Odběratelé, jejichž sudy NEJSOU OBALY PIVOVARU (Duck and Dog — lib/vlastniSudy.ts jeMimoNaseObaly).
//
// Majitel 27. 11. 2026: „DaD nepočítat do malých sudů, má svoje sudy, ani do počtu stočených sudů, myšleno
// jako počet obalů, jen se počítá objem, ale ne obaly.“ A 29. 11. 2026 potvrdil, že to chce i v Přehledu
// stočení a že se to při stáčení označí.
//
// Na rozdíl od odběratelů s vlastními sudy výš je DaD ve skladu a v plánu stáčení normální zákazník
// (rozhodnutí 20. 10. 2026) — řádek stáčení se proto k jeho položce NEPŘIPOJUJE (vazba by ho vyňala z odečtu
// manka a směla by být jen jedna na položku). Stačí značka na řádku (lib/sudyOdberatele.ts): podle ní přehled
// nepočítá kusy mezi sudy pivovaru, litry počítá dál.
//
// Kolik kusů ještě zbývá označit, se nepočítá z vazby, ale ze značek: od dne objednání se sečtou označené
// řádky téhož piva a obalu. Je to odhad jen pro to, KDY SE ZEPTAT — o tom, co se počítá, rozhoduje vždycky
// jen značka na řádku. Když odhad nevyjde, appka se zeptá jednou navíc („Do našich sudů“), nebo se nezeptá
// a řádek jde označit ručně v úpravě záznamu.

export type StoceniKryti = {
  beer_id?: string | null;
  package_id?: string | null;
  quantity?: number | string | null;
  entry_date?: string | null;
  note?: string | null;
  order_item_id?: string | null;
};

export type OtevrenaMimoObaly = {
  beerId: string;
  pkgId: string;
  /** Kolik kusů ještě není ve stáčení označeno „do sudů odběratele“. */
  zbyva: number;
  odberatel: string;
  /** Nejbližší den závozu (jinak objednání) — podle něj se řadí. */
  datum: string;
};

/**
 * Otevřené sudy odběratelů mimo naše obaly, sečtené po odběrateli, pivu a obalu, a kolik z nich ještě není
 * ve stáčení označeno. Objednávka s poznámkou „do jejich sudu“ sem nepatří — tu vede `otevrenePolozkyVlastnich`.
 */
export function otevreneMimoNaseObaly(p: {
  objednavky: ObjednavkaVlastnich[];
  polozky: PolozkaVlastnich[];
  obaly: (ObalSudu & { id: string })[];
  stoceni: StoceniKryti[];
  /** Kdo je mimo naše obaly — jinak seznam z lib/vlastniSudy.ts. */
  jeMimo?: (placeName: string | null | undefined) => boolean;
  /**
   * Objednávka, na kterou se ještě neptáme: předem objednaná na pozdější týden (lib/maleSudy.ts pocitaSeOd —
   * stejné pravidlo jako u malých sudů). Jinak by appka týdny před závozem každé stáčení téhož piva a sudu
   * provázela otázkou. V týdnu, kdy se vozí, se objednávka nabízí normálně.
   */
  ceka?: (o: ObjednavkaVlastnich) => boolean;
}): OtevrenaMimoObaly[] {
  const jeMimo = p.jeMimo ?? jeMimoNaseObaly;
  const objednavka = new Map(p.objednavky.map((o) => [o.id, o]));
  const obal = new Map(p.obaly.map((o) => [o.id, o]));
  type Skupina = OtevrenaMimoObaly & { kusu: number; od: string | null; bezData: boolean };
  const skupiny = new Map<string, Skupina>();
  for (const it of p.polozky) {
    const o = objednavka.get(it.order_id);
    if (!o || o.status === 'storno' || o.is_delivered || jeVyrizena(o.status)) continue;
    if (p.ceka?.(o)) continue;
    if (!it.beer_id || !it.package_id) continue;
    const kusu = Number(it.quantity ?? 0);
    if (!(kusu > 0)) continue;
    const ob = obal.get(it.package_id);
    if (!ob || ob.kind !== 'keg' || !jeMimo(o.place_name)) continue;
    if (doSuduOdberatele(o.place_name, ob, o.note)) continue;
    const odberatel = (o.place_name ?? '').trim();
    const klic = `${klicOdberatele(odberatel)}|${it.beer_id}|${it.package_id}`;
    const s = skupiny.get(klic) ?? { beerId: it.beer_id, pkgId: it.package_id, zbyva: 0, odberatel, datum: '', kusu: 0, od: null, bezData: false };
    s.kusu += kusu;
    const zavoz = (o.delivery_date || o.order_date || '').slice(0, 10);
    if (zavoz && (!s.datum || zavoz < s.datum)) s.datum = zavoz;
    const objednano = (o.order_date || o.delivery_date || '').slice(0, 10);
    if (!objednano) s.bezData = true;
    else if (!s.od || objednano < s.od) s.od = objednano;
    skupiny.set(klic, s);
  }
  const serazene = [...skupiny.values()].sort((a, b) =>
    a.datum.localeCompare(b.datum) || a.odberatel.localeCompare(b.odberatel) || a.beerId.localeCompare(b.beerId) || a.pkgId.localeCompare(b.pkgId));

  // Označené řádky bez vazby na položku (vazbu mají jen odběratelé s vlastními sudy — ty sem nepatří).
  const oznacene = p.stoceni
    // (Řádek bez kusů nebo záporná oprava nic nekryje — to hlídá `volne` níž.)
    .filter((r) => !r.order_item_id && r.beer_id && r.package_id && jeDoSuduOdberatele(r.note))
    .map((r) => ({ r, volne: Number(r.quantity ?? 0), den: (r.entry_date ?? '').slice(0, 10) }));

  for (const s of serazene) {
    let kryto = 0;
    // Objednávka bez data: není od kdy počítat — nekryje se nic a appka se zeptá.
    if (!s.bezData && s.od) {
      for (const z of oznacene) {
        if (kryto >= s.kusu) break;
        if (z.volne <= 0 || z.r.beer_id !== s.beerId || z.r.package_id !== s.pkgId || !z.den || z.den < s.od) continue;
        // Značka se jménem jiného odběratele tuhle objednávku nekryje; beze jména (ruční označení) ano.
        if (jeZnackaOdberatele(z.r.note, s.odberatel) === false) continue;
        const kusu = Math.min(z.volne, s.kusu - kryto);
        z.volne -= kusu;
        kryto += kusu;
      }
    }
    s.zbyva = s.kusu - kryto;
  }
  return serazene
    .filter((s) => s.zbyva > 0)
    .map((s) => ({ beerId: s.beerId, pkgId: s.pkgId, zbyva: s.zbyva, odberatel: s.odberatel, datum: s.datum }));
}

export type PrirazeniMimoObaly = { radek: number; odberatel: string; kusu: number };

/**
 * Které kusy ze zapisovaných řádků můžou jít do sudů odběratele mimo naše obaly.
 * `obsazeno[i]` = kolik kusů řádku už je přiřazeno jinam (k položce odběratele s vlastními sudy).
 */
export function priradMimoNaseObaly(
  radky: { beerId: string; pkgId: string; pocet: number }[],
  otevrene: OtevrenaMimoObaly[],
  obsazeno: number[] = [],
): PrirazeniMimoObaly[] {
  const zbyva = otevrene.map((o) => o.zbyva);
  const vysledek: PrirazeniMimoObaly[] = [];
  radky.forEach((r, radek) => {
    let volne = r.pocet - (obsazeno[radek] ?? 0);
    otevrene.forEach((o, i) => {
      if (volne <= 0 || zbyva[i] <= 0 || o.beerId !== r.beerId || o.pkgId !== r.pkgId) return;
      const kusu = Math.min(volne, zbyva[i]);
      vysledek.push({ radek, odberatel: o.odberatel, kusu });
      zbyva[i] -= kusu;
      volne -= kusu;
    });
  });
  return vysledek;
}

/** Kam řádek po rozdělení patří: vazba na položku (odběratel s vlastními sudy) a čí sudy to jsou. */
export type CilRadku = { orderItemId: string | null; sudyOdberatele: string | null };

/**
 * Rozdělí zapisované řádky podle obou přiřazení: části připojené k položkám odběratelů s vlastními sudy,
 * části do sudů odběratele mimo naše obaly a případně jeden zbytek do sudů pivovaru.
 * Všechno, co jde do sudů odběratele, nese jeho jméno (`sudyOdberatele`) — podle něj dostane řádek značku.
 */
export function rozdelRadkyDoSuduOdberatele<R extends { qty: string | number }>(
  radky: R[],
  vlastni: PrirazeniVlastnich[],
  mimo: PrirazeniMimoObaly[],
): (R & CilRadku)[] {
  const vysledek: (R & CilRadku)[] = [];
  const pocet = (r: R, kusu: number) => (typeof r.qty === 'number' ? kusu : String(kusu));
  radky.forEach((r, i) => {
    let zbyva = Number(r.qty);
    let casti = 0;
    for (const p of vlastni.filter((x) => x.radek === i)) {
      vysledek.push({ ...r, qty: pocet(r, p.kusu), orderItemId: p.polozkaId, sudyOdberatele: p.odberatel });
      zbyva -= p.kusu;
      casti++;
    }
    for (const p of mimo.filter((x) => x.radek === i)) {
      vysledek.push({ ...r, qty: pocet(r, p.kusu), orderItemId: null, sudyOdberatele: p.odberatel });
      zbyva -= p.kusu;
      casti++;
    }
    if (zbyva > 0 || casti === 0) vysledek.push({ ...r, qty: pocet(r, zbyva), orderItemId: null, sudyOdberatele: null });
  });
  return vysledek;
}
