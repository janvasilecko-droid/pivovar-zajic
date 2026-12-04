// ✍️ Zpráva z WhatsAppu vložená ručně — náhradní cesta, když WhatsApp most spadne.
//
// Majitel 4. 12. 2026 (dokument „stav projektu a rizika“, doporučení 2): když most
// na Renderu nejede (naposledy 1. 12. 2026, WhatsApp odmítl verzi klienta), objednávky
// z WhatsAppu do appky nechodí a musely se psát ručně od začátku. Tady se zkopírovaný
// text zprávy vloží do téže fronty `whatsapp_incoming`, kam ji ukládá most — se stavem
// `pending`. Dál běží přesně stejná cesta jako u zprávy z mostu: přečte ji AI (cron
// whatsapp-auto-parse po 3 minutách nebo „Přečíst čekající“) a člověk ji zkontroluje.
//
// Co je jinak než u zprávy z mostu:
//  • `webhook_id` začíná `rucne-` — podle toho appka zprávu označí „vloženo ručně“;
//  • nic se nezapisuje do deníku příjmu (`whatsapp_prijem_log`), takže dlaždice
//    „WhatsApp nechodí“ dál hlásí, že most stojí (počítá z deníku, ne z fronty);
//  • brána odesílatelů (trigger `check_whatsapp_sender_allowed`) platí stejně: zpráva
//    od odesílatele mimo seznam povolených se do fronty nedostane — databáze ji tiše
//    zahodí (INSERT nevrátí řádek). Proto se odesílatel vybírá ze seznamu povolených.
import { supabase } from './supabase';

export const PREDPONA_RUCNE = 'rucne-';

export type RucniZprava = {
  /** Odesílatel / skupina přesně tak, jak je v seznamu povolených odesílatelů. */
  odesilatel: string;
  /** Kdo zprávu ve skupině napsal (nepovinné). U soukromé zprávy se nevyplňuje. */
  kdoPsal?: string;
  text: string;
  /** Kdy zpráva přišla (ISO). */
  kdy: string;
};

export type RadekRucniZpravy = {
  sender_name: string;
  participant_name: string | null;
  message_text: string;
  message_type: 'text';
  message_timestamp: string;
  webhook_id: string;
  webhook_timestamp: string;
  status: 'pending';
  from_me: false;
};

/** Je zpráva vložená ručně (ne z mostu)? */
export function jeRucneVlozena(m: { webhook_id?: string | null }): boolean {
  return typeof m.webhook_id === 'string' && m.webhook_id.startsWith(PREDPONA_RUCNE);
}

/** Co chybí, aby šla zpráva vložit; null = v pořádku. */
export function chybaRucniZpravy(z: RucniZprava): string | null {
  if (!z.odesilatel.trim()) return 'Vyber, od koho zpráva je.';
  if (!z.text.trim()) return 'Vlož text zprávy.';
  if (Number.isNaN(Date.parse(z.kdy))) return 'Zadej, kdy zpráva přišla.';
  return null;
}

/** Řádek do `whatsapp_incoming` — stejná pole, jaká plní most přes webhook. */
export function radekRucniZpravy(z: RucniZprava, id: string, ted: Date): RadekRucniZpravy {
  const odesilatel = z.odesilatel.trim();
  const kdoPsal = (z.kdoPsal ?? '').trim();
  return {
    sender_name: odesilatel,
    // Webhook ukládá jméno pisatele jen, když se liší od odesílatele (soukromá zpráva).
    participant_name: kdoPsal && kdoPsal !== odesilatel ? kdoPsal : null,
    message_text: z.text.trim(),
    message_type: 'text',
    message_timestamp: new Date(z.kdy).toISOString(),
    webhook_id: `${PREDPONA_RUCNE}${id}`,
    webhook_timestamp: ted.toISOString(),
    status: 'pending',
    from_me: false,
  };
}

export type VysledekVlozeni = { ok: true; id: string } | { ok: false; chyba: string };

/** Vloží zprávu do fronty. Řádek, který brána odesílatelů zahodí, se pozná podle prázdné odpovědi. */
export async function vlozRucniZpravu(z: RucniZprava): Promise<VysledekVlozeni> {
  const chyba = chybaRucniZpravy(z);
  if (chyba) return { ok: false, chyba };
  const radek = radekRucniZpravy(z, crypto.randomUUID(), new Date());
  const { data, error } = await supabase.from('whatsapp_incoming').insert(radek).select('id');
  if (error) return { ok: false, chyba: `Zprávu se nepodařilo uložit: ${error.message}` };
  const id = Array.isArray(data) ? data[0]?.id : undefined;
  if (!id) {
    return {
      ok: false,
      chyba: `„${radek.sender_name}“ není mezi povolenými odesílateli, takže databáze zprávu nepřijala. Přidej ho v Nastavení → Ostatní → „WhatsApp — povolení odesílatelé“, nebo vyber jiného.`,
    };
  }
  return { ok: true, id };
}

/** Výchozí čas pro pole „Kdy přišla“ (datetime-local, místní čas telefonu). */
export function datetimeLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
