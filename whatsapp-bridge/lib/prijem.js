/**
 * 📥 Které dávky zpráv z WhatsAppu most zpracovává.
 *
 * Knihovna Baileys posílá zprávy událostí `messages.upsert` a u každé dávky
 * říká typ:
 *   • 'notify' — zpráva přišla právě teď, most byl připojený;
 *   • 'append' — zpráva vznikla, když most připojený NEBYL, a WhatsApp ji
 *     doručil dodatečně při dalším připojení (v knihovně
 *     `node.attrs.offline ? 'append' : 'notify'`).
 *
 * Most bral jen 'notify'. Zprávy poslané během výpadku tak po připojení
 * převzal (WhatsApp je tím považoval za doručené a podruhé je už neposlal)
 * a zahodil. Do appky se dostaly jen tehdy, když majitel most znovu spároval
 * a telefon poslal celou historii — za srpen až listopad 2026 nepřišla jinou
 * cestou se zpožděním ani jedna zpráva (z 510 zpráv 447 živě, 63 ve třech
 * dávkách po novém spárování).
 *
 * 1. 12. 2026 to začalo vadit naostro: most byl od 1:14 ráno odpojený
 * (WhatsApp odmítal jeho verzi, viz verzeWa.js) a ranní objednávky čekaly
 * u WhatsAppu. Oprava spojení bez téhle opravy by je všechny zahodila.
 *
 * Navíc typ celé dávky určuje její PRVNÍ zpráva (knihovna, event-buffer.js):
 * když se těsně po připojení sejde zpožděná zpráva s živou, dostane dávka typ
 * 'append' a zahodila se i ta živá.
 *
 * Zpožděná zpráva jde stejnou cestou jako živá (povolené skupiny a kontakty,
 * ochrana proti zdvojení podle id zprávy) — jen přišla později.
 *
 * Typ 'append' mají i zprávy, které most sám odeslal (POST /send). Ty se do
 * appky vracet nesmějí — shrnutí objednávky by se četlo jako nová objednávka.
 * Proto je u spojení vypnuté `emitOwnEvents` a knihovna je vůbec neohlašuje.
 */
export const ZPRACOVAVANE_TYPY = Object.freeze(['notify', 'append']);

/** Má se dávka `messages.upsert` tohoto typu poslat dál ke zpracování? */
export function zpracovatDavku(typ) {
  return ZPRACOVAVANE_TYPY.includes(typ);
}
