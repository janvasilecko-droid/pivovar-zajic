// 🛢️ Kolik malých sudů se mohlo prodat, kdyby byly obaly — vyškrtnuté a zrušené.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „všechny vyškrtlé malé sudy… počítej a přidej do
// statistiky a červeně tam přidej zrušené objednávky na malé sudy, ať jde vidět,
// kolik malých sudů bylo skutečně objednáno, stočeno a odesláno a kolik jich
// mohlo být objednaných, kdybychom měli malých obalů víc, ať kdyžtak můžeme
// koupit další".
//
// Objednáno a odesláno počítá lib/statistikaMalychSudu.ts (beze změny). Tady je
// zbytek:
//  • stočeno — zápisy stáčení KEG do malých sudů v období; řádky „do sudů
//    odběratele" (lib/sudyOdberatele.ts) ne, to nejsou naše obaly;
//  • vyškrtnuto — záznamy z tlačítka „Vyškrtnout — není prázdný sud"
//    (tabulka male_sudy_vyskrtnute, lib/vyskrtnuteSudy.ts); starší vyškrtnutí
//    v datech nejsou a nehádají se;
//  • zrušeno — malé sudy v objednávkách ve stavu storno (položky zůstávají).
// Odběratel s vlastními sudy (Duck and Dog, Martin…) se do počtu NAŠICH sudů
// nepočítá ani tady — jeho zrušená objednávka nechybějící obal neukazuje.
import { jeMalySud, type ObalProSudy } from './maleSudy';
import { maVlastniObaly } from './vlastniSudy';
import { jeDoSuduOdberatele } from './sudyOdberatele';
import type { ObjednavkaStat, PivoStat, PolozkaStat } from './statistikaMalychSudu';

export type StoceniStat = { entry_date: string | null; package_id: string | null; quantity: number | string | null; note?: string | null };
export type VyskrtnutyZaznam = {
  den: string;
  package_id: string | null;
  objem_l: number | string | null;
  kusu: number | string;
  place_name: string | null;
  beer_name: string | null;
};
export type RadekChybejicich = { druh: 'vyskrtnuto' | 'zruseno'; den: string; odberatel: string; pivo: string; obalL: number; kusu: number };
export type PoptavkaMalychSudu = {
  stoceno: number;
  /** Kusy stočené do sudů odběratele (řádky se značkou „do sudů odběratele") — mezi stočené nejdou. */
  doSuduOdberatele: number;
  vyskrtnuto: number;
  zruseno: number;
  poObalech: { obalL: number; obal: string; stoceno: number; vyskrtnuto: number; zruseno: number }[];
  /** Vyškrtnuté a zrušené po jednom, nejnovější první. */
  radky: RadekChybejicich[];
};

const den = (o: ObjednavkaStat) => (o.delivery_date || o.order_date || '').slice(0, 10);
const vObdobi = (d: string, od: string, doKdy: string) => !!d && d >= od && d <= doKdy;

export function poptavkaMalychSudu(p: {
  orders: ObjednavkaStat[];
  items: PolozkaStat[];
  obaly: (ObalProSudy & { id: string })[];
  piva: PivoStat[];
  stoceni: StoceniStat[];
  /** null = tabulka ještě není (migrace neběžela) — počítá se jako nula. */
  vyskrtnute: VyskrtnutyZaznam[] | null;
  od: string;
  do: string;
}): PoptavkaMalychSudu {
  const obal = new Map(p.obaly.map((o) => [o.id, o]));
  const pivo = new Map(p.piva.map((b) => [b.id, b.name]));
  const poObalech = new Map<number, { stoceno: number; vyskrtnuto: number; zruseno: number }>();
  const pricti = (obalL: number, co: 'stoceno' | 'vyskrtnuto' | 'zruseno', kusu: number) => {
    const z = poObalech.get(obalL) ?? { stoceno: 0, vyskrtnuto: 0, zruseno: 0 };
    z[co] += kusu;
    poObalech.set(obalL, z);
  };
  const radky: RadekChybejicich[] = [];

  // Stočeno: opravy z inventury (záporné řádky) se odečítají, ale velikost nikdy pod nulu.
  const stocenoPoObalech = new Map<number, number>();
  let doSuduOdberatele = 0;
  for (const r of p.stoceni) {
    const d = (r.entry_date ?? '').slice(0, 10);
    const ob = r.package_id ? obal.get(r.package_id) : undefined;
    if (!vObdobi(d, p.od, p.do) || !ob || !jeMalySud(ob)) continue;
    if (jeDoSuduOdberatele(r.note)) { doSuduOdberatele += Math.max(0, Number(r.quantity) || 0); continue; }
    const l = Number(ob.volume_l);
    stocenoPoObalech.set(l, (stocenoPoObalech.get(l) ?? 0) + (Number(r.quantity) || 0));
  }
  for (const [l, kusu] of stocenoPoObalech) if (kusu > 0) pricti(l, 'stoceno', kusu);

  for (const z of p.vyskrtnute ?? []) {
    const d = String(z.den ?? '').slice(0, 10);
    const kusu = Number(z.kusu) || 0;
    if (!vObdobi(d, p.od, p.do) || !(kusu > 0)) continue;
    const ob = z.package_id ? obal.get(z.package_id) : undefined;
    const l = Number(z.objem_l ?? ob?.volume_l ?? 0);
    if (!(l > 0)) continue;
    pricti(l, 'vyskrtnuto', kusu);
    radky.push({ druh: 'vyskrtnuto', den: d, odberatel: (z.place_name ?? '').trim() || '— bez odběratele —', pivo: z.beer_name ?? '— bez piva —', obalL: l, kusu });
  }

  const zrusene = new Map(p.orders.filter((o) => o.status === 'storno' && vObdobi(den(o), p.od, p.do)).map((o) => [o.id, o]));
  for (const it of p.items) {
    const o = zrusene.get(it.order_id);
    const ob = it.package_id ? obal.get(it.package_id) : undefined;
    if (!o || !ob || !jeMalySud(ob)) continue;
    const odberatel = (o.place_name ?? '').trim() || '— bez odběratele —';
    if (maVlastniObaly(odberatel)) continue;
    const kusu = Number(it.quantity) || 0;
    if (!(kusu > 0)) continue;
    const l = Number(ob.volume_l);
    pricti(l, 'zruseno', kusu);
    radky.push({ druh: 'zruseno', den: den(o), odberatel, pivo: (it.beer_id && pivo.get(it.beer_id)) || '— bez piva —', obalL: l, kusu });
  }

  const souhrn = [...poObalech.entries()]
    .map(([l, s]) => ({ obalL: l, obal: `${l} l`, ...s }))
    .sort((a, b) => b.obalL - a.obalL);
  return {
    stoceno: souhrn.reduce((s, r) => s + r.stoceno, 0),
    doSuduOdberatele,
    vyskrtnuto: souhrn.reduce((s, r) => s + r.vyskrtnuto, 0),
    zruseno: souhrn.reduce((s, r) => s + r.zruseno, 0),
    poObalech: souhrn,
    radky: radky.sort((a, b) => b.den.localeCompare(a.den) || a.odberatel.localeCompare(b.odberatel, 'cs')),
  };
}
