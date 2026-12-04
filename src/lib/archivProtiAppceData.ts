// 🔎 Data z appky pro porovnání s tabulkou z Disku (okno nahrání, 3. 12. 2026).
// Jen čtení — stejné sdílené tabulky, ze kterých čte Statistika. Ke každé
// tabulce z Disku patří zápisy appky, které ji od 1. 7. 2026 nahradily:
//  • Stáčení KEG → stáčení KEG bez řezání (poznámka „Řez: …" je řezání),
//  • Řezání → stáčení KEG s poznámkou „Řez: …",
//  • Stáčení lahví → stáčení lahví,
//  • Fasování prodejna → fasování do prodejny,
//  • Výdej objednávek → objednávky bez storna podle dne závozu (bez závozu den objednání).
import { supabase } from './supabase';
import { nactiSdilenouTabulku } from './sdilenaData';
import type { ZdrojArchivu } from './archivTabulek';
import type { RadekAppky } from './archivProtiAppce';

type Obal = { id: string; kind: string | null; volume_l: number | string | null };
type Pivo = { id: string; name: string | null };
type Zapis = { entry_date: string | null; beer_id: string | null; package_id: string | null; quantity: number | string | null; note?: string | null };
type Objednavka = { id: string; delivery_date: string | null; order_date: string | null; status: string | null };
type Polozka = { order_id: string; beer_id: string | null; package_id: string | null; quantity: number | string | null };

// Stejně jako Přehled stáčení KEG (prehledStaceniKeg.ts): řezání zapisuje poznámku „Řez: …".
const jeRez = (poznamka: string | null | undefined) => /^\s*Řez:/.test(poznamka ?? '');

/** Převod zápisů appky na řádky k porovnání (čistá funkce — testuje se bez databáze). */
export function radkyAppky(p: {
  zdroj: ZdrojArchivu;
  od: string;
  do: string;
  piva: Pivo[];
  obaly: Obal[];
  zapisy?: Zapis[];
  objednavky?: Objednavka[];
  polozky?: Polozka[];
}): RadekAppky[] {
  const pivo = new Map(p.piva.map((b) => [b.id, (b.name ?? '').trim()]));
  const obal = new Map(p.obaly.map((o) => [o.id, o]));
  const prevod = (den: string, beerId: string | null, packageId: string | null, mnozstvi: unknown): RadekAppky | null => {
    if (den < p.od || den > p.do) return null; // i prázdné datum: '' < od
    const o = packageId ? obal.get(packageId) : undefined;
    const objemL = Number(o?.volume_l ?? 0);
    const kusu = Number(mnozstvi) || 0;
    if (!o || !(objemL > 0) || kusu === 0) return null;
    return { den, pivo: (beerId && pivo.get(beerId)) || '— bez piva —', druh: o.kind === 'keg' ? 'keg' : 'bottle', objemL, kusu };
  };
  const out: RadekAppky[] = [];
  if (p.zdroj === 'objednavky') {
    const den = new Map<string, string>();
    for (const o of p.objednavky ?? []) {
      if (o.status === 'storno') continue;
      den.set(o.id, String(o.delivery_date || o.order_date || '').slice(0, 10));
    }
    for (const it of p.polozky ?? []) {
      const d = den.get(it.order_id);
      const r = d ? prevod(d, it.beer_id, it.package_id, it.quantity) : null;
      if (r) out.push(r);
    }
    return out;
  }
  for (const z of p.zapisy ?? []) {
    if (p.zdroj === 'keg' && jeRez(z.note)) continue;
    if (p.zdroj === 'rezani' && !jeRez(z.note)) continue;
    const r = prevod(String(z.entry_date ?? '').slice(0, 10), z.beer_id, z.package_id, z.quantity);
    if (r) out.push(r);
  }
  return out;
}

const TABULKA: Record<Exclude<ZdrojArchivu, 'objednavky'>, 'kegging' | 'bottling' | 'fasovani_private'> = {
  keg: 'kegging', rezani: 'kegging', lahve: 'bottling', prodejna: 'fasovani_private',
};

/** Načte zápisy appky pro porovnání s tabulkou; chyba = text pro člověka. */
export async function nactiAppkuProPorovnani(zdroj: ZdrojArchivu, od: string, doKdy: string): Promise<{ radky: RadekAppky[] } | { chyba: string }> {
  try {
    const [piva, obaly] = await Promise.all([
      supabase.from('beers').select('id,name'),
      supabase.from('packages').select('id,kind,volume_l'),
    ]);
    if (piva.error || obaly.error) return { chyba: 'Piva nebo obaly z appky se nepodařilo načíst.' };
    const zaklad = { zdroj, od, do: doKdy, piva: (piva.data ?? []) as Pivo[], obaly: (obaly.data ?? []) as Obal[] };
    if (zdroj === 'objednavky') {
      const [o, i] = await Promise.all([nactiSdilenouTabulku<Objednavka>('orders'), nactiSdilenouTabulku<Polozka>('order_items')]);
      if (o.error || i.error) return { chyba: 'Objednávky z appky se nepodařilo načíst.' };
      return { radky: radkyAppky({ ...zaklad, objednavky: o.data ?? [], polozky: i.data ?? [] }) };
    }
    const z = await nactiSdilenouTabulku<Zapis>(TABULKA[zdroj]);
    if (z.error) return { chyba: 'Zápisy z appky se nepodařilo načíst.' };
    return { radky: radkyAppky({ ...zaklad, zapisy: z.data ?? [] }) };
  } catch {
    return { chyba: 'Data z appky se nepodařilo načíst — zkus to znovu se signálem.' };
  }
}
