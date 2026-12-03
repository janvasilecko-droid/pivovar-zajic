// 🏠 Odběratelé z tabulek — načtení podkladů a uložení rozhodnutí správce.
// ---------------------------------------------------------------------------
// Návrhy počítá lib/archivOdberatele.ts (čisté funkce). Tady je jen databáze:
// katalog odběratelů, naučené zkratky, jména z archivu objednávek a rozhodnutí
// správce (tabulka archiv_odberatele, migrace 20261231540000 — spouští majitel).
// Bez migrace se dá všechno přečíst (rozhodnutí = žádná) a appka řekne, kterou
// migraci spustit.
import { fetchAllRows, supabase } from './supabase';
import type { MistoKatalogu, RozhodnutiOdberatele, ZkratkaOdberatele } from './archivOdberatele';

export const MIGRACE_ODBERATELU = '20261231540000_archiv_odberatele.sql';
export const DAVKA_ODBERATELU = 500;

type ChybaDb = { code?: string; message?: string } | null | undefined;

/** Tabulka nebo funkce z migrace ještě v databázi není. */
export function chybiMigraceOdberatelu(error: ChybaDb): boolean {
  if (!error) return false;
  if (['42P01', 'PGRST205', 'PGRST202', '42883'].includes(error.code ?? '')) return true;
  return /archiv_odberatele[a-z_]*.*(does not exist|not find|schema cache)|could not find the function public\.archiv_odberatele/i.test(error.message ?? '');
}

export function hlaskaChybyOdberatelu(error: ChybaDb): string {
  const zprava = error?.message ?? '';
  if (chybiMigraceOdberatelu(error)) return `V databázi ještě není přiřazení odběratelů — nejdřív spusť migraci ${MIGRACE_ODBERATELU} (Audit → Databázové migrace).`;
  if (/Prirazovat smi jen spravce/i.test(zprava)) return 'Přiřazovat odběratele smí jen správce.';
  if (/Authentication required/i.test(zprava)) return 'Nejsi přihlášený — přihlas se znovu a zkus to ještě jednou.';
  if (error?.code === '23503') return 'Odběratel mezitím z appky zmizel — načti okno znovu. Nic se neuložilo.';
  return `Uložení se nepovedlo (${zprava || 'bez spojení?'}) — nic se nezměnilo, zkus to znovu.`;
}

export type RadekJmena = { odberatel_text: string | null; litry: number | string | null; den: string | null; limonada: boolean | null };

export type PodkladyOdberatelu = {
  katalog: MistoKatalogu[];
  zkratky: ZkratkaOdberatele[];
  rozhodnuti: RozhodnutiOdberatele[];
  /** Řádky archivu objednávek (jméno, litry, den) — z nich jsou skupiny jmen. */
  radky: RadekJmena[];
  chybiMigrace: boolean;
  chyba: string | null;
};

const SLOUPCE_ROZHODNUTI = 'jmeno_norm,jmeno,place_id,vlastni_jmeno,neuvedeny,nastavil_jmeno,updated_at';

/** Rozhodnutí po stránkách — jmen z tabulek může být víc než 1000 a server by zbytek tiše zahodil. */
const dotazRozhodnuti = () => fetchAllRows<RozhodnutiOdberatele>('archiv_odberatele', SLOUPCE_ROZHODNUTI).order('jmeno_norm');

/** Jen rozhodnutí správce (pro Statistiku). Bez migrace nebo bez signálu prázdné. */
export async function nactiRozhodnutiOdberatelu(): Promise<{ rozhodnuti: RozhodnutiOdberatele[]; chybiMigrace: boolean }> {
  try {
    const { data, error } = await dotazRozhodnuti();
    if (error) return { rozhodnuti: [], chybiMigrace: chybiMigraceOdberatelu(error) };
    return { rozhodnuti: (data ?? []) as RozhodnutiOdberatele[], chybiMigrace: false };
  } catch {
    return { rozhodnuti: [], chybiMigrace: false };
  }
}

/** Katalog odběratelů a naučené zkratky (pro návrhy i Statistiku). */
export async function nactiKatalogOdberatelu(): Promise<{ katalog: MistoKatalogu[]; zkratky: ZkratkaOdberatele[] }> {
  try {
    const [mista, zkratky] = await Promise.all([
      supabase.from('places').select('id,name'),
      // Naučené zkratky rostou s každou opravou — po stránkách (pojistka strankovaniDotazu.test.ts).
      fetchAllRows<ZkratkaOdberatele>('place_aliases', 'wrong_name,correct_name,place_id').order('wrong_name'),
    ]);
    return {
      katalog: ((mista.data ?? []) as { id: string; name: string | null }[])
        .filter((p) => p.id && (p.name ?? '').trim())
        .map((p) => ({ id: p.id, name: String(p.name).trim() })),
      zkratky: (zkratky.data ?? []) as ZkratkaOdberatele[],
    };
  } catch {
    return { katalog: [], zkratky: [] };
  }
}

/** Všechno pro okno „Odběratelé z tabulek". */
export async function nactiPodkladyOdberatelu(): Promise<PodkladyOdberatelu> {
  const [{ katalog, zkratky }, roz, archiv] = await Promise.all([
    nactiKatalogOdberatelu(),
    dotazRozhodnuti(),
    fetchAllRows<RadekJmena>('archiv_tabulek', 'odberatel_text,litry,den,limonada').eq('zdroj', 'objednavky'),
  ]);
  const chybiMigrace = !!roz.error && chybiMigraceOdberatelu(roz.error);
  const chyba = archiv.error
    ? `Archiv tabulek se nenačetl (${archiv.error.message ?? 'bez spojení?'}).`
    : roz.error && !chybiMigrace ? hlaskaChybyOdberatelu(roz.error) : null;
  return {
    katalog,
    zkratky,
    rozhodnuti: roz.error ? [] : ((roz.data ?? []) as RozhodnutiOdberatele[]),
    radky: (archiv.data ?? []) as RadekJmena[],
    chybiMigrace,
    chyba,
  };
}

/** Jedna změna: odběratel z katalogu, vlastní jméno, bez odběratele, nebo zpět na návrh appky. */
export type ZmenaOdberatele =
  | { jmeno_norm: string; jmeno: string; place_id: string }
  | { jmeno_norm: string; jmeno: string; vlastni_jmeno: string }
  | { jmeno_norm: string; jmeno: string; neuvedeny: true }
  | { jmeno_norm: string; smazat: true };

export type VysledekUlozeniOdberatelu = { ok: true; pocet: number } | { ok: false; chyba: string; chybiMigrace: boolean };

/** Uloží rozhodnutí po dávkách. Spadne-li dávka, předchozí dávky zůstanou uložené (každé jméno samo za sebe). */
export async function ulozRozhodnutiOdberatelu(zmeny: ZmenaOdberatele[]): Promise<VysledekUlozeniOdberatelu> {
  if (zmeny.length === 0) return { ok: true, pocet: 0 };
  let pocet = 0;
  for (let i = 0; i < zmeny.length; i += DAVKA_ODBERATELU) {
    const davka = zmeny.slice(i, i + DAVKA_ODBERATELU);
    const { data, error } = await supabase.rpc('archiv_odberatele_uloz', { p_zmeny: davka });
    if (error) {
      const chyba = hlaskaChybyOdberatelu(error);
      return { ok: false, chyba: pocet > 0 ? `${chyba} (Uloženo už ${pocet} jmen.)` : chyba, chybiMigrace: chybiMigraceOdberatelu(error) };
    }
    pocet += Number(data ?? davka.length) || davka.length;
  }
  return { ok: true, pocet };
}
