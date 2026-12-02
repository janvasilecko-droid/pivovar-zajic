// 📚 Nahrání starých tabulek z Disku do archivu statistik (jen správce).
// ---------------------------------------------------------------------------
// Čtení tabulek je v lib/archivTabulek.ts (čisté funkce). Tady je jen:
//  • přečtení .xlsx ze souboru (knihovna na Excel se stáhne až teď),
//  • stav archivu (co je nahrané, kdy a kdo),
//  • uložení přes funkce v databázi (migrace 20261231530000): zacni → pridej
//    po dávkách → dokonci. Dokud se nedokončí, statistiky vidí dřívější
//    nahrání celé; spadlé nahrání se při dalším pokusu samo uklidí.
import { supabase } from './supabase';
import { nactiXlsx } from './xlsxLazy';
import {
  davky, prectiTabulku, radkyProDb, souhrnTabulky,
  type VysledekTabulky, type ZdrojArchivu,
} from './archivTabulek';

export const MIGRACE_ARCHIVU = '20261231530000_archiv_tabulek.sql';
export const DAVKA_ARCHIVU = 1000;

type ChybaDb = { code?: string; message?: string } | null | undefined;

/** Tabulka nebo funkce z migrace ještě v databázi není (migraci spouští majitel). */
export function chybiMigraceArchivu(error: ChybaDb): boolean {
  if (!error) return false;
  if (['42P01', 'PGRST205', 'PGRST202', '42883'].includes(error.code ?? '')) return true;
  return /archiv_tabulek[a-z_]*.*(does not exist|not find|schema cache)|could not find the function public\.archiv_tabulek/i.test(error.message ?? '');
}

/** Chyba z databáze srozumitelně — vždy s tím, že dřívější nahrání zůstalo. */
export function hlaskaChybyArchivu(error: ChybaDb): string {
  const zprava = error?.message ?? '';
  if (chybiMigraceArchivu(error)) return `V databázi ještě není archiv tabulek — nejdřív spusť migraci ${MIGRACE_ARCHIVU} (Audit → Databázové migrace).`;
  if (/Nahravat smi jen spravce/i.test(zprava)) return 'Nahrávat starší data smí jen správce.';
  if (/Authentication required/i.test(zprava)) return 'Nejsi přihlášený — přihlas se znovu a zkus to ještě jednou.';
  const doslo = zprava.match(/Doslo (\d+) radku z (\d+)/i);
  if (doslo) return `Do databáze došlo ${doslo[1]} řádků z ${doslo[2]} — nic se nezměnilo, dřívější nahrání zůstává. Zkus „Uložit" znovu.`;
  if (error?.code === '23514' || /violates check constraint/i.test(zprava)) return `Databáze řádek odmítla (${zprava}) — nic se nezměnilo, dřívější nahrání zůstává.`;
  if (error?.code === '23503') return 'Pivo z katalogu se mezitím změnilo — načti soubor znovu. Nic se nezměnilo.';
  return `Uložení se nepovedlo (${zprava || 'bez spojení?'}) — dřívější nahrání zůstává. Zkus „Uložit" znovu.`;
}

/**
 * Bajty .xlsx → přečtená tabulka. Čte se od buňky A1 (čísla řádků a sloupců
 * sedí s Excelem) a datum jako číslo dne (ne Date — ten by časové pásmo
 * telefonu posunulo o den). Zkouší listy popořadě, první, který sedí, vyhrává.
 */
export async function prectiSesit(bajty: Uint8Array, zdroj?: ZdrojArchivu | null): Promise<{ list: string; vysledek: VysledekTabulky }> {
  const XLSX = await nactiXlsx();
  const wb = XLSX.read(bajty, { type: 'array', cellDates: false });
  const system1904 = !!wb.Workbook?.WBProps?.date1904;
  let prvniChyba: Error | null = null;
  for (const nazev of wb.SheetNames as string[]) {
    const ws = wb.Sheets[nazev];
    if (!ws || !ws['!ref']) continue;
    const rozsah = XLSX.utils.decode_range(ws['!ref']);
    const aoa = XLSX.utils.sheet_to_json(ws, {
      header: 1, raw: true, defval: null, blankrows: true,
      range: { s: { r: 0, c: 0 }, e: rozsah.e },
    }) as unknown[][];
    try {
      return { list: nazev, vysledek: prectiTabulku(aoa, { zdroj, system1904 }) };
    } catch (e) {
      prvniChyba = prvniChyba ?? (e instanceof Error ? e : new Error(String(e)));
    }
  }
  throw prvniChyba ?? new Error('Soubor je prázdný.');
}

export type NahraniArchivu = {
  zdroj: ZdrojArchivu;
  soubor: string;
  radku: number;
  nahral: string | null;
  kdy: string | null;
  litry: number | null;
  od: string | null;
  do: string | null;
};

export type StavArchivu = { nahrani: NahraniArchivu[]; chybiMigrace: boolean; chyba: string | null };

/** Co je v archivu nahrané (jen dokončená nahrání). */
export async function nactiStavArchivu(): Promise<StavArchivu> {
  const { data, error } = await supabase
    .from('archiv_tabulek_nahrani')
    .select('zdroj,soubor,radku_ocekavano,nahral_jmeno,aktivovano_at,souhrn')
    .eq('stav', 'aktivni');
  if (error) {
    const chybi = chybiMigraceArchivu(error);
    return { nahrani: [], chybiMigrace: chybi, chyba: chybi ? null : hlaskaChybyArchivu(error) };
  }
  const nahrani = ((data ?? []) as {
    zdroj: ZdrojArchivu; soubor: string; radku_ocekavano: number; nahral_jmeno: string | null;
    aktivovano_at: string | null; souhrn: { litry?: number; od?: string; do?: string } | null;
  }[]).map((r) => ({
    zdroj: r.zdroj,
    soubor: r.soubor,
    radku: Number(r.radku_ocekavano) || 0,
    nahral: r.nahral_jmeno,
    kdy: r.aktivovano_at,
    litry: r.souhrn?.litry ?? null,
    od: r.souhrn?.od ?? null,
    do: r.souhrn?.do ?? null,
  }));
  return { nahrani, chybiMigrace: false, chyba: null };
}

export type VysledekUlozeni = { ok: true; radku: number; litry: number } | { ok: false; chyba: string; chybiMigrace: boolean };

/**
 * Uloží jednu přečtenou tabulku. Nahradí dřívější nahrání téhož druhu teprve
 * na konci (dokonci); když cokoli spadne, dřívější zůstává a „Uložit" jde
 * zopakovat (spadlé rozpracované nahrání databáze při dalším začátku smaže).
 */
export async function ulozTabulku(
  p: { zdroj: ZdrojArchivu; soubor: string; vysledek: VysledekTabulky; katalog: { id: string; name: string | null }[] },
  prubeh?: (hotovo: number, celkem: number) => void,
): Promise<VysledekUlozeni> {
  const radky = radkyProDb(p.vysledek.radky, p.katalog);
  if (radky.length === 0) return { ok: false, chyba: 'V souboru nejsou žádné řádky do 30. 6. 2026 — není co uložit.', chybiMigrace: false };
  const sh = souhrnTabulky(p.vysledek);
  const chyba = (error: ChybaDb): VysledekUlozeni => ({ ok: false, chyba: hlaskaChybyArchivu(error), chybiMigrace: chybiMigraceArchivu(error) });

  const zacatek = await supabase.rpc('archiv_tabulek_zacni', {
    p_zdroj: p.zdroj,
    p_soubor: p.soubor.slice(0, 300) || 'tabulka.xlsx',
    p_radku: radky.length,
    p_souhrn: {
      litry: sh.litry, limonadyLitry: sh.limonadyLitry, od: p.vysledek.od, do: p.vysledek.do,
      poMezi: p.vysledek.poMezi, sporu: sh.sporu, poMesicich: sh.poMesicich,
    },
  });
  if (zacatek.error) return chyba(zacatek.error);
  const id = zacatek.data as string;
  if (!id) return chyba({ message: 'databáze nevrátila číslo nahrání' });

  const casti = davky(radky, DAVKA_ARCHIVU);
  prubeh?.(0, casti.length);
  for (let i = 0; i < casti.length; i++) {
    const r = await supabase.rpc('archiv_tabulek_pridej', { p_nahrani: id, p_radky: casti[i] });
    if (r.error) return chyba(r.error);
    prubeh?.(i + 1, casti.length);
  }

  const konec = await supabase.rpc('archiv_tabulek_dokonci', { p_nahrani: id });
  if (konec.error) return chyba(konec.error);
  const v = (konec.data ?? {}) as { radku?: number; litry?: number };
  return { ok: true, radku: Number(v.radku ?? radky.length), litry: Number(v.litry ?? sh.litry + sh.limonadyLitry) };
}
