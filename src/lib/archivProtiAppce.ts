// 🔎 Tabulka z Disku × appka pro dny po 30. 6. 2026 — jen pro kontrolu v okně nahrání.
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026: „Jsou ve fasování obchodu v Excelu lahve červenec a srpen
// shodné s aplikací? Prodejna má nějak málo fasování." Řádky po 30. 6. se do
// archivu neukládají (od 1. 7. jsou data v appce), ale tabulky se po červenci
// místy ještě psaly. Na otázku „jak to porovnat" vybral porovnání v okně nahrání:
// po vybrání souboru se ukáže, kde se tabulka a appka liší — po měsících, po
// dnech a po položkách (pivo × obal). Nic se neukládá ani neopravuje.
//
// Pravidla (nehádat):
//  • Porovnává se jen období, které tabulka pokrývá: od 1. dne měsíce prvního
//    zápisu po 30. 6. do posledního zápisu v tabulce. Měsíce mezi tím jsou
//    vidět i bez zápisu v tabulce (tak vypadá „přestalo se psát").
//  • Pivo se páruje podle názvu bez háčků a velkých písmen, obal podle druhu
//    (sud / lahev — PET a plechovka jsou v tabulkách mezi lahvemi) a objemu.
//  • Limonády se počítají taky — i to je fasování a kontrola má sedět celá.
import { normalizuj, MEZ_ARCHIVU, type RadekArchivu } from './archivTabulek';

/** Řádek z appky převedený na stejný tvar jako řádek tabulky. */
export type RadekAppky = { den: string; pivo: string; druh: 'keg' | 'bottle'; objemL: number; kusu: number };

export type DenPorovnani = { den: string; excelL: number; appkaL: number };
export type PolozkaPorovnani = { pivo: string; obal: string; excelKs: number; appkaKs: number };
export type MesicPorovnani = {
  mesic: string;
  excelL: number;
  appkaL: number;
  /** Dny, kdy se tabulka a appka liší (aspoň jedna má zápis). */
  dnyRozdil: DenPorovnani[];
  /** Dny se zápisem, kdy obě sedí. */
  dnySedi: number;
  /** Položky (pivo × obal), které se liší — největší rozdíl první. */
  polozky: PolozkaPorovnani[];
  polozekSedi: number;
};
export type PorovnaniSAppkou = { od: string; do: string; mesice: MesicPorovnani[] };

const zaokr = (n: number) => Math.round(n * 100) / 100;
const obalPopis = (druh: 'keg' | 'bottle', objemL: number) => `${druh === 'keg' ? 'sud' : 'lahev'} ${String(objemL).replace('.', ',')} l`;

/** Období, které tabulka po 30. 6. pokrývá; null = po 30. 6. v ní nic není. */
export function obdobiPorovnani(excel: RadekArchivu[]): { od: string; do: string } | null {
  const dny = excel.map((r) => r.den).filter((d) => d > MEZ_ARCHIVU).sort();
  if (dny.length === 0) return null;
  return { od: `${dny[0].slice(0, 7)}-01`, do: dny[dny.length - 1] };
}

function mesiceMezi(od: string, doKdy: string): string[] {
  const out: string[] = [];
  let r = Number(od.slice(0, 4)), m = Number(od.slice(5, 7));
  const konec = doKdy.slice(0, 7);
  for (let i = 0; i < 240; i++) {
    const k = `${r}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k >= konec) break;
    m += 1;
    if (m > 12) { m = 1; r += 1; }
  }
  return out;
}

export function porovnejSAppkou(excel: RadekArchivu[], appka: RadekAppky[]): PorovnaniSAppkou | null {
  const obdobi = obdobiPorovnani(excel);
  if (!obdobi) return null;
  const vObdobi = (d: string) => d >= obdobi.od && d <= obdobi.do;
  const mesice = new Map(mesiceMezi(obdobi.od, obdobi.do).map((k) => [k, {
    excelL: 0, appkaL: 0, dny: new Map<string, { e: number; a: number }>(), pol: new Map<string, PolozkaPorovnani>(),
  }]));
  const pridej = (den: string, pivo: string, druh: 'keg' | 'bottle', objemL: number, kusu: number, odkud: 'e' | 'a') => {
    const m = mesice.get(den.slice(0, 7));
    if (!m) return;
    const litry = kusu * objemL;
    if (odkud === 'e') m.excelL += litry; else m.appkaL += litry;
    const d = m.dny.get(den) ?? { e: 0, a: 0 };
    d[odkud] += litry;
    m.dny.set(den, d);
    const klic = `${normalizuj(pivo)}|${druh}|${objemL}`;
    // Řádky tabulky jdou první, takže položka, kterou tabulka má, nese její název.
    const p = m.pol.get(klic) ?? { pivo, obal: obalPopis(druh, objemL), excelKs: 0, appkaKs: 0 };
    if (odkud === 'e') p.excelKs += kusu; else p.appkaKs += kusu;
    m.pol.set(klic, p);
  };
  // Období začíná nejdřív 1. 7. 2026, takže řádky do 30. 6. (archiv) do porovnání nepadnou.
  for (const r of excel) if (vObdobi(r.den)) pridej(r.den, r.pivo, r.druhObalu, r.objemL, r.kusu, 'e');
  for (const r of appka) if (vObdobi(r.den)) pridej(r.den, r.pivo, r.druh, r.objemL, r.kusu, 'a');

  return {
    ...obdobi,
    mesice: [...mesice.entries()].map(([mesic, m]) => {
      const dny = [...m.dny.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      const dnyRozdil = dny.filter(([, d]) => Math.abs(d.e - d.a) > 0.005).map(([den, d]) => ({ den, excelL: zaokr(d.e), appkaL: zaokr(d.a) }));
      const polozky = [...m.pol.values()]
        .map((p) => ({ ...p, excelKs: zaokr(p.excelKs), appkaKs: zaokr(p.appkaKs) }))
        .filter((p) => p.excelKs !== p.appkaKs)
        .sort((a, b) => Math.abs(b.excelKs - b.appkaKs) - Math.abs(a.excelKs - a.appkaKs) || a.pivo.localeCompare(b.pivo, 'cs') || a.obal.localeCompare(b.obal, 'cs'));
      return {
        mesic,
        excelL: zaokr(m.excelL),
        appkaL: zaokr(m.appkaL),
        dnyRozdil,
        dnySedi: dny.length - dnyRozdil.length,
        polozky,
        polozekSedi: m.pol.size - polozky.length,
      };
    }),
  };
}
