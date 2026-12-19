// 📈 Statistika — koncentrace tržeb, pohyb odběratelů (noví / ztracení / klesající)
// a sezónnost výstavu s výhledem. Zadání 14. 12. 2026 (návrhy 2, 3 a 4).
//
// Jen čtou data, nic neopravují. Pravidla jako zbytek Statistiky: objednávka patří ke
// DNI ZÁVOZU (bez něj ke dni zadání), storno se nepočítá, budoucí závoz není minulost,
// výstav = stočené sudy. **Nehádá:** srovnání se dělá jen s obdobím, které data pokrývají
// celé (jinak se vrátí `pokryto: false` a obrazovka řekne proč).
import { litryRadku, posunDnu, type Obal, type VyrobniRadek } from './statistika';
import { prvniDen } from './porovnaniLet';
import type { TrzbaOdberatele } from './statistikaObchod';

const NEUVEDENY = 'Neuvedený odběratel';

// ───────────────────────── 2) Koncentrace tržeb ─────────────────────────

export type PodilOdberatele = { nazev: string; castka: number; podil: number };
export type KoncentraceTrzby = {
  celkem: number;
  /** Odběratelé s tržbou > 0, od největšího. */
  radky: PodilOdberatele[];
  podilTop1: number;
  podilTop3: number;
  podilTop5: number;
  /** Kolik největších odběratelů dohromady dělá aspoň 80 % tržby. */
  naOsmdesat: number;
};

/** Z tržeb po odběratelích (`trzbyPodleOdberatelu`) spočítá podíly a koncentraci. Bez tržby vrací null. */
export function koncentraceTrzby(odberatele: TrzbaOdberatele[]): KoncentraceTrzby | null {
  const kladni = odberatele.filter((o) => o.castka > 0).sort((a, b) => b.castka - a.castka);
  const celkem = kladni.reduce((s, o) => s + o.castka, 0);
  if (celkem <= 0) return null;
  const radky = kladni.map((o) => ({ nazev: o.nazev, castka: o.castka, podil: (o.castka / celkem) * 100 }));
  const top = (n: number) => radky.slice(0, n).reduce((s, r) => s + r.podil, 0);
  let kum = 0;
  let naOsmdesat = 0;
  for (const r of radky) {
    kum += r.podil;
    naOsmdesat++;
    if (kum >= 80 - 1e-9) break;
  }
  return { celkem, radky, podilTop1: top(1), podilTop3: top(3), podilTop5: top(5), naOsmdesat };
}

// ───────────────────────── 3) Pohyb odběratelů ─────────────────────────

type Objednavka = { id: string; place_name: string | null; delivery_date: string | null; order_date: string; status: string };
type Polozka = { order_id: string; package_id: string | null; quantity: number | null };

export type ZmenaOdberatele = {
  nazev: string;
  /** Litry za posledních 12 měsíců a za 12 měsíců před nimi. */
  litry: number;
  litryPred: number;
  /** Změna v % (null, když předtím nic nebylo). */
  zmena: number | null;
  posledni: string;
};

export type PohybOdberatelu = {
  /** Data sahají aspoň na začátek předchozích 12 měsíců — jinak se nesrovnává. */
  pokryto: boolean;
  prvniObjednavka: string | null;
  /** [od, do] posledních 12 měsíců a předchozích 12 měsíců (včetně krajů). */
  okno: { od: string; do: string };
  oknoPred: { od: string; do: string };
  novi: ZmenaOdberatele[];
  ztraceni: ZmenaOdberatele[];
  klesaji: ZmenaOdberatele[];
  rostou: ZmenaOdberatele[];
};

const PRAZDNY = { novi: [], ztraceni: [], klesaji: [], rostou: [] };

/**
 * Posledních 12 měsíců (365 dní do `dnes`) proti 12 měsícům před nimi.
 *  • nový = první závoz za celou dobu leží v posledních 12 měsících,
 *  • ztracený = v předchozích 12 měsících měl závoz, v posledních žádný (a ani závoz naplánovaný),
 *  • klesá / roste = litry se změnily aspoň o `prah` (výchozí třetina) a předtím bylo aspoň `minLitru`.
 * Jména se berou tak, jak jsou v objednávkách (skupiny závozu se tu neslučují).
 */
export function pohybOdberatelu(
  objednavky: Objednavka[],
  polozky: Polozka[],
  obaly: Map<string, Obal>,
  dnes: string,
  { prah = 1 / 3, minLitru = 100 }: { prah?: number; minLitru?: number } = {},
): PohybOdberatelu {
  const od = posunDnu(dnes, -364);
  const odPred = posunDnu(od, -365);
  const doPred = posunDnu(od, -1);
  const okno = { od, do: dnes };
  const oknoPred = { od: odPred, do: doPred };

  const jmeno = new Map<string, string>();
  const den = new Map<string, string>();
  const prvni = new Map<string, string>();
  const posledni = new Map<string, string>();
  const budouci = new Set<string>();
  let nejdrive: string | null = null;
  for (const o of objednavky) {
    if (o.status === 'storno') continue;
    const d = o.delivery_date || o.order_date;
    if (!d) continue;
    const j = (o.place_name ?? '').trim() || NEUVEDENY;
    if (nejdrive === null || d < nejdrive) nejdrive = d;
    if (j === NEUVEDENY) continue;
    if (d > dnes) { budouci.add(j); continue; }
    jmeno.set(o.id, j);
    den.set(o.id, d);
    if (!prvni.has(j) || d < prvni.get(j)!) prvni.set(j, d);
    if (!posledni.has(j) || d > posledni.get(j)!) posledni.set(j, d);
  }
  const pokryto = nejdrive !== null && nejdrive <= odPred;
  if (!pokryto) return { pokryto, prvniObjednavka: nejdrive, okno, oknoPred, ...PRAZDNY };

  const litry = new Map<string, number>();
  const litryPred = new Map<string, number>();
  const maObjednavkuPred = new Set<string>();
  for (const [id, d] of den) {
    if (d >= odPred && d <= doPred) maObjednavkuPred.add(jmeno.get(id)!);
  }
  for (const p of polozky) {
    const j = jmeno.get(p.order_id);
    if (!j) continue;
    const d = den.get(p.order_id)!;
    const l = litryRadku({ entry_date: d, beer_id: null, package_id: p.package_id, quantity: p.quantity }, obaly);
    if (d >= od) litry.set(j, (litry.get(j) ?? 0) + l);
    else if (d >= odPred) litryPred.set(j, (litryPred.get(j) ?? 0) + l);
  }

  const radek = (j: string): ZmenaOdberatele => {
    const a = litry.get(j) ?? 0;
    const b = litryPred.get(j) ?? 0;
    return { nazev: j, litry: a, litryPred: b, zmena: b > 0 ? ((a - b) / b) * 100 : null, posledni: posledni.get(j) ?? '' };
  };
  const novi: ZmenaOdberatele[] = [];
  const ztraceni: ZmenaOdberatele[] = [];
  const klesaji: ZmenaOdberatele[] = [];
  const rostou: ZmenaOdberatele[] = [];
  for (const j of posledni.keys()) {
    const r = radek(j);
    const vOkne = posledni.get(j)! >= od;
    if (vOkne && prvni.get(j)! >= od) { novi.push(r); continue; }
    if (!vOkne) {
      if (maObjednavkuPred.has(j) && !budouci.has(j)) ztraceni.push(r);
      continue;
    }
    if (r.litryPred >= minLitru) {
      if (r.litry <= r.litryPred * (1 - prah)) klesaji.push(r);
      else if (r.litry >= r.litryPred * (1 + prah)) rostou.push(r);
    }
  }
  novi.sort((a, b) => b.litry - a.litry);
  ztraceni.sort((a, b) => b.litryPred - a.litryPred);
  klesaji.sort((a, b) => (b.litryPred - b.litry) - (a.litryPred - a.litry));
  rostou.sort((a, b) => (b.litry - b.litryPred) - (a.litry - a.litryPred));
  return { pokryto, prvniObjednavka: nejdrive, okno, oknoPred, novi, ztraceni, klesaji, rostou };
}

// ───────────────────────── 4) Sezónnost a výhled ─────────────────────────

export type MesicSezony = {
  /** 1–12 */
  mesic: number;
  /** Průměr litrů v tomto měsíci za úplné předchozí roky. */
  prumer: number;
  /** Sezónní index: 100 = průměrný měsíc. */
  index: number;
  /** Litry letos (jen měsíce, které už skončily; jinak null). */
  letos: number | null;
  /** Litry v předchozích úplných letech (rok → litry). */
  roky: Record<string, number>;
};

export type VyhledMesice = {
  mesic: string; // YYYY-MM
  prumer: number;
  /** Průměr krát letošní tempo; null, když tempo nejde určit. */
  stTempem: number | null;
};

export type Sezonnost = {
  /** Úplné roky (data od 1. 1.), které vstoupily do průměru. */
  roky: number[];
  mesice: MesicSezony[];
  /** Letošní výstav za skončené měsíce ÷ průměr těch samých měsíců (1 = jako obvykle); null bez 3 skončených měsíců. */
  tempo: number | null;
  vyhled: VyhledMesice[];
};

/**
 * Výstav po kalendářních měsících, zprůměrovaný přes úplné předchozí roky (rok se bere, jen když data začínají
 * 1. ledna). Výhled na `vyhledMesicu` měsíců dopředu: čistý průměr z let, a vedle něj průměr krát tempo letošku
 * (jen když letos skončily aspoň 3 měsíce). Nic se nedomýšlí nad rámec toho — je to pomůcka k plánování várek.
 * Bez jediného úplného roku vrací null.
 */
export function sezonnostVystavu(
  sudy: VyrobniRadek[],
  obaly: Map<string, Obal>,
  dnes: string,
  vyhledMesicu = 3,
): Sezonnost | null {
  const prvni = prvniDen(sudy);
  if (prvni === null) return null;
  const letos = Number(dnes.slice(0, 4));
  const poRocich = new Map<number, number[]>();
  for (const r of sudy) {
    const d = String(r.entry_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > dnes) continue;
    const rok = Number(d.slice(0, 4));
    const pole = poRocich.get(rok) ?? new Array(12).fill(0);
    pole[Number(d.slice(5, 7)) - 1] += litryRadku(r, obaly);
    poRocich.set(rok, pole);
  }
  const roky = [...poRocich.keys()].filter((y) => y < letos && prvni <= `${y}-01-01`).sort();
  if (roky.length === 0) return null;
  const prumery = Array.from({ length: 12 }, (_, i) => roky.reduce((s, y) => s + poRocich.get(y)![i], 0) / roky.length);
  const prumerMesice = prumery.reduce((s, v) => s + v, 0) / 12;
  const mesTed = Number(dnes.slice(5, 7)); // aktuální měsíc ještě neskončil
  const letosPole = poRocich.get(letos);
  const mesice: MesicSezony[] = prumery.map((prumer, i) => ({
    mesic: i + 1,
    prumer,
    index: prumerMesice > 0 ? (prumer / prumerMesice) * 100 : 0,
    letos: letosPole && i + 1 < mesTed && prvni <= `${letos}-01-01` ? letosPole[i] : null,
    roky: Object.fromEntries(roky.map((y) => [String(y), poRocich.get(y)![i]])),
  }));
  // Tempo: skončené měsíce letošku proti průměru těch samých měsíců (jen když letošek pokrývají data od ledna).
  let tempo: number | null = null;
  const skoncilo = mesTed - 1;
  if (letosPole && prvni <= `${letos}-01-01` && skoncilo >= 3) {
    const sou = prumery.slice(0, skoncilo).reduce((s, v) => s + v, 0);
    const let_ = letosPole.slice(0, skoncilo).reduce((s, v) => s + v, 0);
    if (sou > 0) tempo = let_ / sou;
  }
  const vyhled: VyhledMesice[] = [];
  for (let k = 1; k <= vyhledMesicu; k++) {
    const d = new Date(Date.UTC(letos, mesTed - 1 + k, 1)).toISOString().slice(0, 7);
    const p = prumery[Number(d.slice(5, 7)) - 1];
    vyhled.push({ mesic: d, prumer: p, stTempem: tempo === null ? null : p * tempo });
  }
  return { roky, mesice, tempo, vyhled };
}
