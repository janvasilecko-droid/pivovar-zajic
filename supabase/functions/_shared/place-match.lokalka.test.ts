// Z provozu 2. 12. 2026. Petr Bednář (předává objednávky do skupiny) napsal:
//
//   Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv.
//   Miro prihodis please alespon neco kdyby nebylo uplne vse stoceno?
//   Kdyztak zbytek dohodime pristi tyden
//
// Appka nabídla odběratele „petr": slovo „mi" vzala jako „pro mě". Majitel:
// „Když je ta zpráva takhle, tak je odběratel Míla, Lokálka — nevím, jak je
// v odběratelích." V katalogu je to „Lokálka Říčany".
//
// Tři věci, které tomu bránily:
//  1. „mi" u slovesa sdělení („píše mi", „volal mi") není „pro mě",
//  2. jméno „Lokálka" (jen druh provozovny) nebylo nikdy ukotvené v textu,
//     natož když ve zprávě stojí v jiném pádě („z Lokálky"),
//  3. odběratel „Lokálka Říčany" se podle slova „Lokálka" nenašel — je mezi
//     obecnými slovy, i když ho v názvu má jediný odběratel.
import { describe, it, expect } from 'vitest';
import {
  wantsOwnOrder, druhProvozovny, isPlaceGrounded, matchAgainstCatalog, matchPlaceSafely, resolvePlace, stripSenderName,
} from './place-match';
import { odberatelZVety } from './odberatel-z-vety';

const ZPRAVA = 'Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv.\nMiro prihodis please alespon neco kdyby nebylo uplne vse stoceno?  Kdyztak zbytek dohodime pristi tyden';
const ODESILATEL = 'Petr Bednář';

const PLACES = [
  { id: 'p-petr', name: 'petr' },
  { id: 'p-mor', name: 'Petr moravcik prodejna' },
  { id: 'p-lok', name: 'Lokálka Říčany' },
  { id: 'p-rest', name: 'Restaurace' },
  { id: 'p-malesice', name: 'Malešice' },
  { id: 'p-dub', name: 'Hospoda U Dubu' },
  { id: 'p-ruzek', name: 'Hospoda Na Růžku' },
  { id: 'p-labut', name: 'Labuť' },
];
const BEZ_ZKRATEK: { wrong_name: string; correct_name: string }[] = [];
const LOKALKA = { id: 'p-lok', name: 'Lokálka Říčany' };
const NIC = { id: null, name: null };

describe('wantsOwnOrder — „mi" u slovesa sdělení není „pro mě"', () => {
  it('zpráva z 2. 12. 2026 není objednávka pro pisatele', () => {
    expect(wantsOwnOrder(ZPRAVA)).toBe(false);
  });

  it.each([
    'Teď mi píše Míla z Lokálky, že by chtěl 7x50l 12sv',
    'Píše mi Míla z Lokálky, chce 7x50l',
    'Volal mi Honza, chce 2x30 12sv',
    'Psala mi Jana ze Seebergu: 2x30 11sv',
    'Míla mi teď říkal, že chce 3 sudy',
    'Mně právě volal Karel, 2x50 12sv na pátek',
    'Ozval se mi Karel z Labutě, 4x30',
    'Napsal mi Tonda 5x30 10ka',
    'Honza mi hlásil 2x30l 11sv',
    'Zavolala mně paní z Malešic, 2x50',
  ])('„%s" → ne', (text) => {
    expect(wantsOwnOrder(text)).toBe(false);
  });

  it.each([
    'pripis mi to na ucet',
    'Gabi připiš mi k tomu sudu prosím petky 1,5l',
    'napis mi 2x30 12sv',
    'piš mi 2 sudy desítky',
    'posli mi 2x30',
    'zavolej mi, až to bude, a nech mi tam 1x30',
    'Pro me beru 1x30l desitka',
    'posli mně 2x30',
    'vezmu si to pro sebe',
    // Sloveso sdělení ve větě je, ale „mi" k němu nepatří.
    'Petr píše: dej mi 2x30',
    'Posli mi 2 sudy, volal Honza ze chce taky',
    // Někdo psal — a pisatel k tomu objednává i pro sebe.
    'Míla mi píše, že chce 7x50, a mně dej 1x30',
    'Volal mi Honza, pro mě prosím taky 2x30',
    // Předpona: „připíše mi" je připsání pro mě, ne psaní zprávy.
    'Honza připíše mi k tomu jeden sud',
  ])('„%s" → ano, pořád pro pisatele', (text) => {
    expect(wantsOwnOrder(text)).toBe(true);
  });

  it('interpunkce mezi „mi" a slovesem je od sebe odděluje', () => {
    expect(wantsOwnOrder('Nech mi tam sud. Volal Honza.')).toBe(true);
    expect(wantsOwnOrder('Dej mi, říkal jsem, dva sudy')).toBe(true);
  });

  it('mezi „mi" a slovesem smí být nejvýš dvě slova', () => {
    expect(wantsOwnOrder('mi teď zrovna volal Honza')).toBe(false);
    expect(wantsOwnOrder('dej mi tam dva sudy volal Honza')).toBe(true);
  });
});

describe('druhProvozovny — pozná druh provozovny i v jiném pádě', () => {
  it.each([
    ['lokalka', 'lokalka'], ['lokalky', 'lokalka'], ['lokalku', 'lokalka'], ['lokalkou', 'lokalka'], ['lokalce', 'lokalka'],
    ['hospody', 'hospoda'], ['hospode', 'hospoda'], ['restauraci', 'restaurace'], ['pivnici', 'pivnice'],
    ['pivovaru', 'pivovar'], ['hotelu', 'hotel'], ['penzionem', 'penzion'],
  ])('%s → %s', (slovo, druh) => {
    expect(druhProvozovny(slovo)).toBe(druh);
  });

  it.each(['hospodar', 'hospodarstvi', 'pivovarsky', 'lokal', 'lokalni', 'hotelovy', 'bar', 'baru', 'mila', 'petr', 'lokalkami'])('%s není druh provozovny', (slovo) => {
    expect(druhProvozovny(slovo)).toBeNull();
  });
});

describe('isPlaceGrounded — jméno, ve kterém je jen druh provozovny', () => {
  it('„Lokálka" je ukotvená, když ve zprávě stojí „z Lokálky"', () => {
    expect(isPlaceGrounded('Lokálka', ZPRAVA)).toBe(true);
    expect(isPlaceGrounded('Lokalka', 'v Lokálce chtějí 2x30')).toBe(true);
  });

  it('bez téhož druhu provozovny ve zprávě ukotvená není', () => {
    expect(isPlaceGrounded('Lokálka', '2x30 12sv na pátek')).toBe(false);
    expect(isPlaceGrounded('Hospoda', ZPRAVA)).toBe(false);
    expect(isPlaceGrounded('Restaurace', 'do hospody 2x30')).toBe(false);
  });

  it('jméno s vlastním slovem se dál ukotvuje jen tím slovem, ne druhem provozovny', () => {
    // „Dubu" ve zprávě není — „restauraci" samo jméno „Restaurace U Dubu" neukotví.
    expect(isPlaceGrounded('Restaurace U Dubu', 'pro restauraci 2x30 12sv')).toBe(false);
    expect(isPlaceGrounded('Restaurace U Dubu', 'pro restauraci u dubu 2x30')).toBe(true);
  });
});

describe('matchAgainstCatalog — druh provozovny, který má v názvu jediný odběratel', () => {
  it.each(['Lokálka', 'Lokalka', 'Lokalky', 'lokálku', 'Míla z Lokálky', 'Mila z Lokalky', 'Honza od Lokálky', 'pan Karel ze Lokalky'])('„%s" → Lokálka Říčany', (jmeno) => {
    expect(matchAgainstCatalog(jmeno, PLACES, BEZ_ZKRATEK)).toEqual(LOKALKA);
  });

  it('dva odběratelé s tímtéž slovem = nejednoznačné = nic', () => {
    expect(matchAgainstCatalog('hospody', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog('Karel z hospody', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('druh provozovny, který v katalogu nemá nikdo, nic nenajde', () => {
    expect(matchAgainstCatalog('Pivnice', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog('Franta z pivnice', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('jméno ZA druhem provozovny je jiný podnik — pravidlo se ho netýká', () => {
    // „Lokálka Praha" není „Lokálka Říčany"; „Lokálka u nádraží" taky ne.
    expect(matchAgainstCatalog('Lokálka Praha', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog('Lokálka u nádraží', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    // „z" tu patří k městu, ne k Lokálce — druh provozovny musí být to poslední slovo.
    expect(matchAgainstCatalog('Lokálka z Prahy', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('druh provozovny uprostřed jména bez „z / ze / od" nestačí', () => {
    expect(matchAgainstCatalog('nová Lokálka', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog('Míla Lokálka', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('na celý text zprávy se pravidlo nepoužije (jen krátké jméno)', () => {
    expect(matchAgainstCatalog('prosim vas pisu z Lokalky', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog(stripSenderName(ZPRAVA, ODESILATEL), PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('odběratel s vlastním jménem má přednost před druhem provozovny', () => {
    expect(matchAgainstCatalog('Malešice', PLACES, BEZ_ZKRATEK)).toEqual({ id: 'p-malesice', name: 'Malešice' });
    expect(matchAgainstCatalog('Labuť', PLACES, BEZ_ZKRATEK)).toEqual({ id: 'p-labut', name: 'Labuť' });
    expect(matchAgainstCatalog('Hospoda U Dubu', PLACES, BEZ_ZKRATEK)).toEqual({ id: 'p-dub', name: 'Hospoda U Dubu' });
  });

  it('s druhou Lokálkou v katalogu už slovo samo nestačí', () => {
    const dve = [...PLACES, { id: 'p-lok2', name: 'Lokálka Benešov' }];
    expect(matchAgainstCatalog('Lokálky', dve, BEZ_ZKRATEK)).toEqual(NIC);
    expect(matchAgainstCatalog('Míla z Lokálky', dve, BEZ_ZKRATEK)).toEqual(NIC);
    // S městem se najde ta pravá jako dřív.
    expect(matchAgainstCatalog('Lokálka Benešov', dve, BEZ_ZKRATEK)).toEqual({ id: 'p-lok2', name: 'Lokálka Benešov' });
  });
});

describe('resolvePlace — zpráva „Ted mi pisa Mila z Lokalky…" od Petra Bednáře', () => {
  // Stejně to skládá server (whatsapp-auto-parse) i appka (whatsappParser.ts).
  const text = stripSenderName(ZPRAVA, ODESILATEL);
  const urci = (odAi: (string | null)[]) => {
    const vlastni = wantsOwnOrder(ZPRAVA);
    const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    // Jméno odesílatele se mezi kandidáty nebere, když zpráva není „pro mě".
    const platne = odAi.filter((c): c is string => !!c && (vlastni || norm(c) !== norm(ODESILATEL)));
    return resolvePlace([...platne, text], platne, text, PLACES, BEZ_ZKRATEK, vlastni ? ODESILATEL : null, odberatelZVety(ZPRAVA));
  };

  it.each([['Lokálka'], ['Lokalka'], ['Míla z Lokálky'], ['Mila z Lokalky'], ['Lokálka Říčany']])('AI vrátí „%s" → Lokálka Říčany', (odAi) => {
    expect(urci([odAi])).toEqual(LOKALKA);
  });

  it('AI vrátí odesílatele (podle starého pravidla „mi") → už se z něj odběratel nestane', () => {
    expect(urci(['Petr Bednář'])).toEqual(NIC);
    expect(urci(['Petr Bednář', 'Lokálka'])).toEqual(LOKALKA);
  });

  it('AI vrátí jen křestní jméno pisatele objednávky („Míla") → nový odběratel k potvrzení, ne Petr', () => {
    expect(urci(['Míla'])).toEqual({ id: null, name: 'Míla' });
  });

  it('AI nevrátí nic → odběratel zůstane prázdný, nehádá se', () => {
    expect(urci([null])).toEqual(NIC);
  });

  it('Petrova vlastní objednávka zůstává jeho', () => {
    const vlastniText = 'Pro me beru 1x30l desitka';
    expect(wantsOwnOrder(vlastniText)).toBe(true);
    expect(resolvePlace([vlastniText], [], vlastniText, PLACES, BEZ_ZKRATEK, ODESILATEL, null)).toEqual({ id: 'p-petr', name: 'petr' });
  });

  it('matchPlaceSafely: „Lokálka" od AI projde ukotvením i katalogem', () => {
    expect(matchPlaceSafely('Lokálka', text, PLACES, BEZ_ZKRATEK)).toEqual(LOKALKA);
    // Zpráva o Lokálce nemluví → nic.
    expect(matchPlaceSafely('Lokálka', '2x30 12sv na patek', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });

  it('celý název z katalogu od AI („Lokálka Říčany") platí, jen když je Lokálka v katalogu jediná', () => {
    expect(matchPlaceSafely('Lokálka Říčany', text, PLACES, BEZ_ZKRATEK)).toEqual(LOKALKA);
    // Zpráva o Lokálce nemluví → AI si ji vymyslela.
    expect(matchPlaceSafely('Lokálka Říčany', '2x30 12sv na patek', PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    // Dvě Lokálky: ze slova „z Lokálky" se nepozná která — AI hádala.
    const dve = [...PLACES, { id: 'p-lok2', name: 'Lokálka Benešov' }];
    expect(matchPlaceSafely('Lokálka Říčany', text, dve, BEZ_ZKRATEK)).toEqual(NIC);
    // Jiný druh provozovny ve zprávě název neukotví.
    expect(matchPlaceSafely('Hospoda U Dubu', text, PLACES, BEZ_ZKRATEK)).toEqual(NIC);
    // Název, který v katalogu není, se takhle nepřijme.
    expect(matchPlaceSafely('Lokálka Brno', text, PLACES, BEZ_ZKRATEK)).toEqual(NIC);
  });
});
