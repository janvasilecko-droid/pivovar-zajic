// 🛢️ Vyškrtnutí malých sudů, na které není prázdný obal.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „všechny vyškrtlé malé sudy, to znamená sudy, na
// které nejsou prázdné obaly (typicky Radek nebo Maneo), počítej a přidej do
// statistiky… kolik jich mohlo být objednaných, kdybychom měli malých obalů
// víc" — a na otázku jak: „Tlačítko Vyškrtnout od teď".
//
// Položka nad počet (lib/maleSudy.ts hlidejMaleSudy) má v objednávkách
// tlačítko „Vyškrtnout": appka nejdřív zapíše záznam do male_sudy_vyskrtnute
// (migrace 20261231510000), teprve potom objednávku sníží — stejnou cestou
// jako ruční úprava v detailu objednávky (UPDATE + srovnání skladového
// odpočtu). Když snížení selže, záznam se smaže, aby statistika neukazovala
// vyškrtnutí, které se nestalo. Když chybí tabulka (migrace ještě neběžela),
// objednávka se nemění vůbec.
import { supabase } from './supabase';
import { srovnaniPoUprave } from './zavozSync';
import { jeChybaOdpoctu } from './smazaniRadku';
import { jeVyrizena } from './stavyObjednavek';
import { zapisZmenuPolozky } from './objednavkaAudit';

export type ObjednavkaKVyskrtnuti = {
  id: string;
  place_name: string | null;
  delivery_date?: string | null;
  order_date?: string | null;
  status?: string | null;
  is_delivered?: boolean | null;
};
export type PolozkaKVyskrtnuti = {
  id: string;
  beer_id: string | null;
  beer_name: string | null;
  package_id: string | null;
  package_label?: string | null;
  quantity: number | string;
};
export type VyskrtnutiVstup = {
  order: ObjednavkaKVyskrtnuti;
  item: PolozkaKVyskrtnuti;
  /** Objem obalu v litrech (20, 15, 10). */
  objemL: number;
  kusu: number;
};
export type VysledekVyskrtnuti =
  | { ok: true; zbyva: number; varovani?: string }
  | { ok: false; chyba: string; chybiMigrace?: boolean };

export const TABULKA_VYSKRTNUTYCH = 'male_sudy_vyskrtnute';

/** Den objednávky pro statistiku: den závozu, jinak den objednání. */
export function denObjednavky(o: Pick<ObjednavkaKVyskrtnuti, 'delivery_date' | 'order_date'>): string {
  return (o.delivery_date || o.order_date || '').slice(0, 10);
}

/** Co brání vyškrtnutí (věta pro člověka), nebo null. */
export function zkontrolujVyskrtnuti(v: VyskrtnutiVstup): string | null {
  if (v.order.status === 'storno') return 'Objednávka je zrušená — není co škrtat.';
  if (v.order.is_delivered || jeVyrizena(v.order.status)) return 'Objednávka už odjela — vyškrtnout jde jen u objednávky, která se teprve chystá.';
  const naRadku = Number(v.item.quantity);
  if (!Number.isInteger(v.kusu) || v.kusu < 1) return 'Zadej, kolik sudů vyškrtnout.';
  if (!(naRadku >= v.kusu)) return `Na řádku je jen ${Number.isFinite(naRadku) ? naRadku : 0} ks.`;
  if (!denObjednavky(v.order)) return 'Objednávka nemá datum — nejde ji zařadit do statistiky.';
  return null;
}

/** Chyba „tabulka neexistuje" = migrace ještě neběžela. */
export function jeChybejiciTabulka(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const m = error.message ?? '';
  return m.includes(TABULKA_VYSKRTNUTYCH) && /does not exist|could not find|schema cache/i.test(m);
}

export const HLASKA_MIGRACE = 'Vyškrtnutí zatím nejde uložit: v databázi chybí tabulka. Správce ji zapne v appce: Audit → Databázové migrace → „male_sudy_vyskrtnute" → Spustit. Objednávka se nezměnila.';

/** Popis do otázky: „2× 15 l 12° Světlá". */
export function popisVyskrtnuti(v: Pick<VyskrtnutiVstup, 'item' | 'objemL' | 'kusu'>): string {
  return `${v.kusu}× ${v.objemL} l ${v.item.beer_name ?? ''}`.trim();
}

/**
 * Vyškrtne `kusu` sudů z řádku: zapíše záznam a objednávku sníží (nebo řádek
 * smaže, když se škrtá všechno). Nikdy nenechá jedno bez druhého, pokud to
 * jde — a když ne (výpadek uprostřed), řekne to.
 */
export async function vyskrtniMaleSudy(v: VyskrtnutiVstup): Promise<VysledekVyskrtnuti> {
  const problem = zkontrolujVyskrtnuti(v);
  if (problem) return { ok: false, chyba: problem };

  const naRadku = Number(v.item.quantity);
  const { data, error } = await supabase
    .from(TABULKA_VYSKRTNUTYCH)
    .insert({
      order_id: v.order.id,
      order_item_id: v.item.id,
      place_name: v.order.place_name,
      beer_id: v.item.beer_id,
      beer_name: v.item.beer_name,
      package_id: v.item.package_id,
      objem_l: v.objemL,
      kusu: v.kusu,
      den: denObjednavky(v.order),
    })
    .select('id')
    .single();
  if (error || !data) {
    if (jeChybejiciTabulka(error)) return { ok: false, chyba: HLASKA_MIGRACE, chybiMigrace: true };
    return { ok: false, chyba: `Vyškrtnutí se nepodařilo zapsat (${error?.message ?? 'bez odpovědi'}). Objednávka se nezměnila.` };
  }
  const idZaznamu = (data as { id: string }).id;

  const zbyva = naRadku - v.kusu;
  let chybaObjednavky: string | null = null;
  let varovani: string | undefined;
  if (zbyva > 0) {
    const { error: chybaUpravy } = await supabase.from('order_items').update({ quantity: zbyva }).eq('id', v.item.id);
    if (chybaUpravy) {
      chybaObjednavky = chybaUpravy.message;
    } else {
      // Stejně jako ruční úprava v detailu objednávky: srovnat skladový odpočet.
      const parametry = srovnaniPoUprave(
        { id: v.item.id, beer_id: v.item.beer_id, package_id: v.item.package_id, quantity: naRadku },
        { quantity: zbyva },
      );
      if (parametry) {
        const { error: chybaOdpoctu } = await supabase.rpc('reconcile_zavoz_deduction_for_item', parametry);
        if (chybaOdpoctu) varovani = `Objednávka se snížila, ale skladový odpočet se nepodařilo srovnat: ${chybaOdpoctu.message}`;
      }
    }
  } else {
    const { error: chybaMazani } = await supabase.from('order_items').delete().eq('id', v.item.id);
    if (chybaMazani) {
      chybaObjednavky = jeChybaOdpoctu(chybaMazani)
        ? 'řádek je už odepsaný ze skladu — sniž ho ručně v detailu objednávky'
        : chybaMazani.message;
    }
  }

  if (chybaObjednavky) {
    const { error: chybaVraceni } = await supabase.from(TABULKA_VYSKRTNUTYCH).delete().eq('id', idZaznamu);
    return {
      ok: false,
      chyba: chybaVraceni
        ? `Objednávku se nepodařilo snížit (${chybaObjednavky}) a zapsané vyškrtnutí se nepodařilo vrátit (${chybaVraceni.message}). Ve statistice teď je o ${v.kusu} vyškrtnutých víc — napiš správci.`
        : `Objednávku se nepodařilo snížit (${chybaObjednavky}). Nic se nezapsalo.`,
    };
  }

  void zapisZmenuPolozky(v.order.id, zbyva > 0 ? 'update' : 'delete', { ...v.item }, zbyva > 0 ? { ...v.item, quantity: zbyva } : null);
  return varovani ? { ok: true, zbyva, varovani } : { ok: true, zbyva };
}
