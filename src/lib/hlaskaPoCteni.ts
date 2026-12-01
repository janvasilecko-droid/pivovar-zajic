/**
 * Co okno „Čtení objednávky" napíše po čtení zprávy z WhatsAppu přes AI
 * (první čtení i „Přečíst znovu").
 *
 * U TEXTOVÉ zprávy appka porovná citace položek s textem zprávy a řekne,
 * kolik jich nesedí. U FOTKY žádné takové porovnání není — originál je
 * obrázek — a okno přesto psalo „vše sedí s originálem". 1. 12. 2026 (Maneo)
 * stála ta věta pod seznamem, ve kterém bylo 11 zdvojených řádků se špatným
 * množstvím. U fotky proto appka nic netvrdí a jen pošle řádky porovnat.
 */
export function hlaskaPoCteni(o: { fotka: boolean; poprve: boolean; nesouhlasi: number }): string {
  if (o.fotka) {
    return o.poprve
      ? 'Fotka přečtena — porovnej každý řádek s fotkou.'
      : 'Fotka přečtena znovu — porovnej každý řádek s fotkou.';
  }
  if (o.nesouhlasi > 0) {
    return o.poprve
      ? `Zpráva rozparsována — ${o.nesouhlasi} položky nesouhlasí s originálem.`
      : `Zpráva přečtena znovu — ${o.nesouhlasi} položky stále nesouhlasí s originálem.`;
  }
  return o.poprve
    ? 'Zpráva rozparsována — vše sedí s originálem'
    : 'Zpráva přečtena znovu — vše sedí s originálem';
}
