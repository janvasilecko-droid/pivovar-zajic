// 🛢️ Ruční oprava objemu tanku a výtrata z ní.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit objem. Ty pak
// z toho můžeš počítat výtraty."
//
// Objem v tanku vede appka sama (počátek cyklu − stočeno ± přečerpání).
// Skutečnost se liší — kvasnice, vzorky, pěna, odhad výstavu — a dosud se to
// dalo jen přepsat v okně „Upravit", bez stopy. Teď člověk u tanku napíše,
// kolik v něm skutečně je; databáze (funkce oprav_objem_tanku, migrace
// 20261231520000) v jednom kroku zapíše, co appka ukazovala a co je skutečně,
// a stav tanku nastaví na skutečný. Rozdíl je výtrata (v tanku je méně),
// nebo „navíc" (víc, než říkají zápisy).
//
// Výtrata se počítá jen z těchto záznamů — z toho, co člověk změřil. Ne
// z rozdílu „zápisy × stav tanku": ten Sklep ukazovat nemá (28. 9. 2026:
// „jak se tam vypisují ty nesrovnalosti ve stáčení z tanku, to vymaž").
//
// Bez signálu se oprava neukládá ani nefrontuje: počítá se od čísla, které
// člověk viděl, a to by po návratu signálu už nemuselo platit.

import { supabase } from './supabase';
import { frontaTanku, novyKlic, type UlozisteFronty } from './tankFronta';

export const TABULKA_OPRAV = 'tank_opravy_objemu';
export const FUNKCE_OPRAVY = 'oprav_objem_tanku';
/** Strop jako v databázi (CHECK objem_po_l). */
export const MAX_OBJEM_L = 100_000;

/** Řádek tabulky tank_opravy_objemu (čísla chodí z PostgRESTu i jako text). */
export type OpravaObjemu = {
  id: string;
  tank_id: string | null;
  tank_label: string | null;
  beer_id: string | null;
  beer_name: string | null;
  cyklus_od: string | null;
  pocatek_l: number | string | null;
  objem_pred_l: number | string;
  objem_po_l: number | string;
  poznamka: string | null;
  provedl_jmeno: string | null;
  created_at: string;
};

function cislo(v: number | string | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const zaokrouhli1 = (n: number) => Math.round(n * 10) / 10;

/** Výtrata z jedné opravy v litrech: kladná = v tanku bylo méně, záporná = navíc. */
export function vytrataOpravy(o: Pick<OpravaObjemu, 'objem_pred_l' | 'objem_po_l'>): number {
  return zaokrouhli1(cislo(o.objem_pred_l) - cislo(o.objem_po_l));
}

/**
 * Zkontroluje, co člověk napsal do „Skutečně v tanku". `text` je to, co dává
 * PoleSVypoctem: prázdné, nebo číslo s tečkou („350.5").
 */
export function zkontrolujSkutecnyObjem(
  text: string,
  kapacitaL: number | null,
): { ok: true; litry: number } | { ok: false; chyba: string } {
  const t = text.trim();
  if (t === '') return { ok: false, chyba: 'Napiš, kolik litrů v tanku skutečně je.' };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, chyba: 'Tohle není počet litrů.' };
  if (n < 0) return { ok: false, chyba: 'Objem nemůže být záporný.' };
  if (kapacitaL != null && kapacitaL > 0 && n > kapacitaL) {
    return { ok: false, chyba: `Do tanku se vejde jen ${kapacitaL.toLocaleString('cs-CZ')} l.` };
  }
  if (n > MAX_OBJEM_L) return { ok: false, chyba: 'Tolik se do tanku nevejde.' };
  return { ok: true, litry: zaokrouhli1(n) };
}

/** Jsou dva časy stejný okamžik? (PostgREST a appka je píšou různě.) */
function stejnyOkamzik(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a === b;
  return ta === tb;
}

/**
 * Opravy, které patří do běžícího cyklu tanku. Oprava si pamatuje začátek
 * cyklu, ve kterém vznikla (cyklus_od = started_at tanku v tu chvíli) —
 * po zavření tanku a novém naplnění se tak stará výtrata k novému pivu
 * nepřilepí.
 */
export function opravyCyklu(opravy: readonly OpravaObjemu[], tankId: string, startedAt: string | null): OpravaObjemu[] {
  return opravy.filter((o) => o.tank_id === tankId && stejnyOkamzik(o.cyklus_od, startedAt));
}

export type SouhrnOprav = {
  pocet: number;
  /** Součet výtrat (opravy dolů). */
  vytrataL: number;
  /** Součet oprav nahoru (v tanku bylo víc). */
  navicL: number;
  /** Výtrata − navíc. */
  cistaL: number;
  /** Čistá výtrata v procentech počátečního objemu, nebo null bez počátku. */
  procento: number | null;
};

export function souhrnOprav(opravy: readonly Pick<OpravaObjemu, 'objem_pred_l' | 'objem_po_l'>[], pocatekL?: number | null): SouhrnOprav {
  let vytrataL = 0;
  let navicL = 0;
  for (const o of opravy) {
    const v = vytrataOpravy(o);
    if (v > 0) vytrataL += v;
    else navicL -= v;
  }
  const cistaL = zaokrouhli1(vytrataL - navicL);
  const zaklad = cislo(pocatekL ?? null);
  return {
    pocet: opravy.length,
    vytrataL: zaokrouhli1(vytrataL),
    navicL: zaokrouhli1(navicL),
    cistaL,
    procento: zaklad > 0 ? zaokrouhli1((cistaL / zaklad) * 100) : null,
  };
}

export type SkupinaOprav = {
  klic: string;
  nazev: string;
  pocet: number;
  vytrataL: number;
  navicL: number;
  cistaL: number;
};

/**
 * Výtraty z oprav po pivech nebo po tancích (záložka Ztráty — stejný
 * přepínač jako u ztrát z uzavřených cyklů). Seřazené od největší výtraty.
 */
export function opravyPodle(opravy: readonly OpravaObjemu[], podle: 'pivo' | 'tank'): SkupinaOprav[] {
  const skupiny = new Map<string, { nazev: string; opravy: OpravaObjemu[] }>();
  for (const o of opravy) {
    const klic = (podle === 'pivo' ? (o.beer_id || o.beer_name) : (o.tank_id || o.tank_label)) || '—';
    const nazev = (podle === 'pivo' ? o.beer_name : o.tank_label) || '—';
    const s = skupiny.get(klic) ?? { nazev, opravy: [] };
    s.opravy.push(o);
    skupiny.set(klic, s);
  }
  return [...skupiny.entries()]
    .map(([klic, s]) => {
      const souhrn = souhrnOprav(s.opravy);
      return { klic, nazev: s.nazev, pocet: souhrn.pocet, vytrataL: souhrn.vytrataL, navicL: souhrn.navicL, cistaL: souhrn.cistaL };
    })
    .sort((a, b) => b.cistaL - a.cistaL || a.nazev.localeCompare(b.nazev, 'cs'));
}

/** „62 l", „1 240,5 l" — česky. */
export function litryCesky(l: number): string {
  return `${l.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} l`;
}

/** „1,7 %" */
export function procentoCesky(p: number): string {
  return `${p.toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

/**
 * Věta k rozdílu „skutečně × appka" (náhled v okně i hláška po uložení):
 * „Výtrata 62 l (1,7 % výstavu)", „V tanku je o 15 l víc, než ukazují zápisy".
 */
export function popisRozdilu(appkaL: number, skutecneL: number, pocatekL: number | null): string {
  const vytrata = zaokrouhli1(appkaL - skutecneL);
  if (vytrata === 0) return 'Stejné jako v appce — není co opravit.';
  if (vytrata > 0) {
    const pct = pocatekL != null && pocatekL > 0 ? ` (${procentoCesky(zaokrouhli1((vytrata / pocatekL) * 100))} výstavu)` : '';
    return `Výtrata ${litryCesky(vytrata)}${pct}`;
  }
  return `V tanku je o ${litryCesky(-vytrata)} víc, než ukazují zápisy`;
}

/** Řádek na kartu tanku: „Výtrata z oprav: 62 l · 1,7 %" (nebo „navíc"). */
export function popisSouhrnuCyklu(s: SouhrnOprav): string | null {
  if (s.pocet === 0) return null;
  if (s.cistaL >= 0) {
    return `Výtrata z oprav: ${litryCesky(s.cistaL)}${s.procento != null ? ` · ${procentoCesky(s.procento)}` : ''}`;
  }
  return `Opravy objemu: o ${litryCesky(-s.cistaL)} víc než v zápisech`;
}

/** „2. 12. 14:05" (rok jen u starších let). */
export function kdyCesky(iso: string, dnes: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const rok = d.getFullYear() !== dnes.getFullYear() ? ` ${d.getFullYear()}` : '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()}. ${d.getMonth() + 1}.${rok} ${hh}:${mm}`;
}

/** Odečty z tohohle tanku, které na telefonu čekají na odeslání (stáčení bez signálu). */
export function cekajiciOdecty(tankId: string, uloziste?: UlozisteFronty | null): number {
  return frontaTanku(uloziste).filter((p) => p.tankId === tankId).length;
}

/** Chybí v databázi tabulka nebo funkce = migrace ještě neběžela. */
export function jeChybejiciMigrace(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST202' || error.code === '42883') return true;
  const m = error.message ?? '';
  return (m.includes(TABULKA_OPRAV) || m.includes(FUNKCE_OPRAVY)) && /does not exist|could not find|schema cache/i.test(m);
}

export const HLASKA_MIGRACE = 'Oprava objemu zatím nejde uložit: v databázi chybí tabulka. Správce ji zapne v appce: Audit → Databázové migrace → „tank_opravy_objemu" → Spustit. Objem tanku se nezměnil.';

export type VysledekOpravy =
  | { ok: true; stav: 'provedeno' | 'jiz_provedeno' | 'nic'; objemL: number | null }
  | { ok: false; chyba: string; chybiMigrace?: boolean; zmenenoNa?: number };

export type VstupOpravy = {
  tankId: string;
  /** Kolik appka ukazovala, když člověk psal skutečný objem. */
  ocekavanyL: number;
  skutecnyL: number;
  /** Jednorázový klíč: stejný při opakování téže opravy (novyKlic()). */
  klic: string;
  poznamka?: string | null;
};

export { novyKlic };

/**
 * Pošle opravu do databáze. Opakovat se smí se stejným klíčem — druhý pokus
 * se nezapíše podruhé (vrátí 'jiz_provedeno', což je pro appku úspěch).
 */
export async function opravObjemTanku(v: VstupOpravy): Promise<VysledekOpravy> {
  const { data, error } = await supabase.rpc(FUNKCE_OPRAVY, {
    p_tank_id: v.tankId,
    p_ocekavany_l: v.ocekavanyL,
    p_skutecny_l: v.skutecnyL,
    p_klic: v.klic,
    p_poznamka: v.poznamka?.trim() ? v.poznamka.trim() : null,
  });
  if (error) {
    if (jeChybejiciMigrace(error)) return { ok: false, chyba: HLASKA_MIGRACE, chybiMigrace: true };
    const zprava = error.message ?? '';
    // Odmítnutí od databáze: oprava se určitě neprovedla.
    if (/Nemas opravneni/i.test(zprava)) return { ok: false, chyba: 'Nemáš oprávnění upravovat Sklep. Objem tanku se nezměnil.' };
    if (/Authentication required/i.test(zprava)) return { ok: false, chyba: 'Přihlášení vypršelo — přihlas se znovu. Objem tanku se nezměnil.' };
    if (/Tank neexistuje/i.test(zprava)) return { ok: false, chyba: 'Tank v databázi není (smazaný?). Objem se nezměnil.' };
    if (/Skutecny objem|Poznamka je moc dlouha/i.test(zprava)) return { ok: false, chyba: `Databáze opravu odmítla: ${zprava}. Objem tanku se nezměnil.` };
    // Ostatní (výpadek spojení…): odpověď nedošla, ale oprava mohla proběhnout.
    return {
      ok: false,
      chyba: `Oprava se možná neuložila (${zprava || 'bez odpovědi'}). Zkus „Uložit" znovu — dvakrát se nezapíše.`,
    };
  }
  const odpoved = (data ?? {}) as { stav?: string; objem_l?: number | string | null };
  const objemL = odpoved.objem_l == null ? null : cislo(odpoved.objem_l);
  if (odpoved.stav === 'provedeno' || odpoved.stav === 'jiz_provedeno' || odpoved.stav === 'nic') {
    return { ok: true, stav: odpoved.stav, objemL };
  }
  if (odpoved.stav === 'zmeneno') {
    const ted = objemL ?? 0;
    return {
      ok: false,
      zmenenoNa: ted,
      chyba: `Mezitím se objem v tanku změnil — appka teď ukazuje ${litryCesky(ted)} (nejspíš se z tanku stáčelo). Podívej se znovu, kolik v tanku je, a ulož.`,
    };
  }
  return { ok: false, chyba: 'Databáze odpověděla neznámým výsledkem. Objem tanku se nezměnil.' };
}
