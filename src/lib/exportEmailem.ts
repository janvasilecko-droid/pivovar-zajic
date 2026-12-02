// 📧 Export do Excelu → rovnou e-mailem účetní a majiteli.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „udělej tam tlačítko rovnou odeslat email, ať to
// nemusím ukládat, ale rovnou poslat na mail účetní a sobě".
//
// Sešit se postaví v telefonu stejně jako ke stažení (lib/mesicniExport.ts),
// jen se místo uložení převede na base64 a pošle edge funkci posli-export,
// která ho odešle přes poštovní server majitelovy schránky. Nastavení
// (schránka, heslo pro aplikace, Komu, Kopie) je na serveru v app_secrets;
// heslo se do appky nikdy nevrací.
import { supabase } from './supabase';
import { nactiXlsx, xlsx } from './xlsxLazy';
import { nazevSouboru, postavSesit, type MesicniExportVstup } from './mesicniExport';

export type StavEmailuExportu = {
  /** Je co a čím posílat (schránka + heslo + Komu). */
  nastaveno: boolean;
  komu: string[];
  kopie: string[];
  jeAdmin: boolean;
  /** Jen pro správce. */
  odesilatel?: string;
  server?: string;
  maHeslo?: boolean;
};

export type NastaveniEmailu = { odesilatel: string; server: string; komu: string; kopie: string; heslo: string };

const adresa = () => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/posli-export`;

/** Zavolá funkci posli-export; chybu vrátí jako Error s větou ze serveru. */
async function volej<T>(telo: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Nejsi přihlášený — přihlas se znovu a zkus to.');
  let odpoved: Response;
  try {
    odpoved = await fetch(adresa(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(telo),
    });
  } catch {
    throw new Error('Bez spojení se serverem. Zkus to znovu, až bude signál.');
  }
  const j = await odpoved.json().catch(() => null) as (T & { error?: string }) | null;
  if (!odpoved.ok) throw new Error(j?.error || `Server odpověděl chybou ${odpoved.status}.`);
  if (!j) throw new Error('Server vrátil nečitelnou odpověď.');
  return j;
}

export function stavEmailu(): Promise<StavEmailuExportu> {
  return volej<StavEmailuExportu>({ akce: 'stav' });
}

export function ulozNastaveniEmailu(n: NastaveniEmailu): Promise<StavEmailuExportu> {
  return volej<StavEmailuExportu>({ akce: 'nastav', ...n });
}

export function posliZkusebniEmail(): Promise<{ prijemci: string[] }> {
  return volej<{ prijemci: string[] }>({ akce: 'zkouska' });
}

/** Sešit jako příloha: stejný jako ke stažení, jen v base64. Bez dat → null. */
export async function sesitKOdeslani(vstup: MesicniExportVstup): Promise<{ nazev: string; base64: string } | null> {
  await nactiXlsx();
  const wb = postavSesit(vstup);
  if (!wb) return null;
  const base64 = xlsx().write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
  return { nazev: nazevSouboru(vstup.od, vstup.do, vstup.jedinyList), base64 };
}

/**
 * Postaví sešit a pošle ho na Komu + Kopie z nastavení. Vrací adresy, kam
 * odešel; `null`, když v období není co posílat.
 */
export async function posliExportEmailem(vstup: MesicniExportVstup, listy: string[], radku: number): Promise<{ prijemci: string[]; nazev: string } | null> {
  const soubor = await sesitKOdeslani(vstup);
  if (!soubor) return null;
  const r = await volej<{ prijemci: string[] }>({ akce: 'posli', soubor, od: vstup.od, do: vstup.do, listy, radku });
  return { prijemci: r.prijemci, nazev: soubor.nazev };
}

/** „ucetni@firma.cz · kopie: ja@gmail.com" — kam e-mail půjde. */
export function kamToPujde(stav: Pick<StavEmailuExportu, 'komu' | 'kopie'>): string {
  const komu = stav.komu.join(', ');
  return stav.kopie.length > 0 ? `${komu} · kopie: ${stav.kopie.join(', ')}` : komu;
}
