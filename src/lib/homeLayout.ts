// Přizpůsobitelný launcher (domovská obrazovka) — pořadí, velikost, barva
// dlaždic a zvolená barevná scéna pozadí, uložené v profiles.home_layout
// (jsonb, per uživatel, synchronizuje se napříč zařízeními).
import type { Page } from '../components/Layout';
import { getCountdowns, saveCountdowns, type CountdownTimer } from './stopwatchTimers';
import { getHomeNotes, saveHomeNotes, type HomeNote } from './homeNotes';
import { queueHomeLayoutPatch } from './profileSync';
import { maVlastniPlochu, VYCHOZI_PLOCHA, zakladniRozlozeni } from './vychoziPlocha';

// Víc odstínů na barvu (modré/zelené/červené/oranžové/fialové po 6-8), ať jde
// tematicky odlišit skupiny dlaždic barvou (např. "vše z pivovaru" modře,
// "odběry" zeleně…), ne jen jeden pevný odstín na barvu.
export type TileColor =
  | 'coral' | 'amber2' | 'citrus' | 'mint' | 'sky' | 'indigo' | 'orchid' | 'forest' | 'plum'
  | 'rose' | 'teal' | 'lime' | 'slate' | 'gold' | 'crimson'
  | 'azure' | 'cobalt' | 'navy' | 'periwinkle'
  | 'emerald' | 'sage' | 'olive' | 'jade'
  | 'salmon' | 'ruby' | 'maroon' | 'blush'
  | 'tangerine' | 'honey' | 'peach' | 'mustard'
  | 'lavender' | 'violet' | 'grape' | 'magenta'
  | 'charcoal';

// Barva dlaždice může být buď jméno přednastaveného odstínu (TileColor), nebo
// libovolný hex ("#rrggbb") z vlastního výběru barvy — proto plain string.
// w/h = libovolná velikost dlaždice (ne pár pevných předvoleb): w je šířka v
// jednotkách po UNIT_COLS sloupcích mřížky (0 = "mini" dlaždice, viz MAX_W),
// h je výška v řádcích mřížky (viz MAX_H) — uživatel si tak důležité dlaždice
// může zvětšit a nedůležité zmenšit prakticky libovolně.
// x/y = VOLNÁ pozice dlaždice v mřížce (sloupec/řádek, 0-indexováno, x v
// SUROVÝCH sloupcích, ne v UNIT_COLS jednotkách) — dlaždici jde přetáhnout na
// libovolnou volnou buňku, i s mezerou kolem (žádné automatické "husté"
// slepování jako dřív). Chybí-li x/y (starý layout, nebo nová dlaždice), určí
// je `ensurePositions` při načtení/uložení — viz níže.
export type TileOverride = { w?: number; h?: number; color?: string; label?: string; x?: number; y?: number };

/** Syntetické id skupinové dlaždice (viz `groups`) — jinak normální dlaždice má id = Page. */
export type GroupId = `grp_${string}`;
/** Syntetické id dlaždice vlastního odpočtu (např. cd_t_123) */
export type CountdownTileId = `cd_${string}`;
/** Cokoliv, co může sedět jako jeden prvek v `pages[i]`: reálná stránka, skupina, nebo vlastní odpočet. */
export type TileId = Page | GroupId | CountdownTileId;

export function isGroupId(id: string): id is GroupId {
  return id.startsWith('grp_');
}

export function isCountdownId(id: string): id is CountdownTileId {
  return id.startsWith('cd_');
}

/**
 * Dlaždice „Foukání CO2" (viz lib/co2Foukani.ts). Není to obrazovka, takže
 * v NAV nefiguruje a v menu se neobjeví — je to čistě dlaždice na ploše,
 * a proto ji musí propustit i překlad uložených id.
 */
export const CO2_TILE_ID: Page = 'co2';

/** Skupina víc dlaždic sloučených do jedné ("složka", styl Windows Phone/iOS). Vzhled
 *  (label/barva/velikost) skupiny se řeší přes stávající `overrides[groupId]` — žádný
 *  nový typ navíc. */
export type TileGroup = { memberIds: Page[] };

export type HomeLayout = {
  /** Víc stránek launcheru (jako Android home screen) — každá je pole id dlaždic
   *  (reálná stránka, nebo `grp_*` skupina, viz TileId). */
  pages: TileId[][];
  overrides: Partial<Record<TileId, TileOverride>>;
  /** Skupinové dlaždice (id → seznam členů), viz mergeTiles/addToGroup/removeFromGroup. */
  groups: Record<GroupId, TileGroup>;
  /** Průhlednost skleněných dlaždic (viz MIN/MAX_OPACITY) — jako "Full Screen Picture" efekt na WP */
  tileOpacity: number;
  /** Mezera mezi dlaždicemi v px (viz MIN/MAX_TILE_GAP). */
  tileGap: number;
  /** 4 zástupci ve spodní mobilní liště (Layout.tsx) — 'home' je vždy platná volba. */
  dock: Page[];
  /** Dlaždice schované z mřížky (modul zůstává dostupný, jen nezabírá místo). */
  hidden: TileId[];
  /** Vlastní barvy pevných utilitních dlaždic (Hledat, Odhlásit se...), klíč = FixedTileKey. */
  fixedColors: Partial<Record<string, string>>;
  /** Synchronizované odpočty/časovače mezi zařízeními. */
  countdowns?: CountdownTimer[];
  /** Synchronizované rychlé poznámky mezi zařízeními. */
  notes?: HomeNote[];
  /**
   * Verze výchozího rozdělení do stránek, podle které se plocha naposledy
   * přeskládala (viz ROZLOZENI_VERZE). Chybí-li, plocha rozdělení ještě
   * nezná a při načtení se jednou přeskládá.
   */
  rozlozeniVerze?: number;
  /**
   * Dlaždice z NOVE_NA_UVODNI, které už na úvodní stránku jednou přišly —
   * potom zůstanou, kam je kdo dá (viz getHomeLayout).
   */
  naUvodni?: Page[];
};

/** Převede "#rrggbb" (nebo "#rgb") na "rgba(r, g, b, alpha)". Neplatný vstup spadne na šedou. */
export function hexToRgba(hex: string, alpha: number): string {
  const h = (hex || '').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return `rgba(120,120,120,${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Barva popisku/ikony dlaždice podle jasu jejího podkladu — stejný vzorec
 *  jako beerText() v lib/supabase.ts. Natvrdo bílý text (dřív .hs-tile color:
 *  #fff bez ohledu na barvu) byl na světlých odstínech (citrus, honey, peach,
 *  mustard, blush, lime, sage, lavender...) špatně čitelný, zvlášť nad
 *  taky světlejšími scénami pozadí (bílá/modrá/máta/levandule/šedá). */
export function tileTextColor(hex: string): string {
  const h = (hex || '').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  if ([r, g, b].some((n) => Number.isNaN(n))) return '#fff';
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum < 0.55 ? '#fff' : '#2b2438';
}

// Volná velikost dlaždice: w v jednotkách po UNIT_COLS sloupcích 18sloupcové
// mřížky (0 = kompaktní "mini" dlaždice o 1 sloupci, viz HomeScreen.css
// .hs-tile.xs), h v řádcích.
//
// Horní mez w=4 je 12 surových sloupců, tedy VÍC, než má mobilní mřížka
// (GRID_COLS_MOBILE = 9). Na počítači se taková dlaždice vykreslí, na
// telefonu se při načtení zúží na 3 — hlídá to ensurePositions. Dřív tu
// stálo, že mez je schválně stejná jako mobilní mřížka; to platilo, dokud
// byla mobilní mřížka dvanáctisloupcová.
export const MIN_W = 0;
export const MAX_W = 4;
export const DEFAULT_W = 1;
export const MIN_H = 1;
export const MAX_H = 3;
export const DEFAULT_H = 1;
export const UNIT_COLS = 3;

// Počet sloupců mřížky podle šířky obrazovky — musí odpovídat HomeScreen.css
// (.hs-grid / .hs-fixed-row grid-template-columns + media query) a
// HomeScreen.tsx (výpočet cílové buňky při přetažení). MOBILE_BREAKPOINT_PX
// je stejná hranice jako v CSS `@media (max-width: 640px)`.
export const GRID_COLS_DESKTOP = 18;
// 9 = tři dlaždice na řádek (9 / UNIT_COLS). Bylo 12, tedy čtyři — na 390px
// displeji z toho bylo ~90 px na dlaždici a popisky se nevešly: „Voz id…",
// „Lahve (Stá…". Odtud se ta oprava pořád vracela. Tři dají ~120 px.
//
// POZOR: dlaždice šířky 4 (MAX_W = 12 surových sloupců) se sem nevejde.
// Uložené takové se při načtení zúží — viz ensurePositions.
export const GRID_COLS_MOBILE = 9;
export const MOBILE_BREAKPOINT_PX = 640;
// Výška jednoho řádku mřížky v px — musí odpovídat HomeScreen.css
// (.hs-grid grid-auto-rows), potřeba v HomeScreen.tsx pro přepočet
// souřadnice myši/prstu na buňku při přetažení.
export const ROW_HEIGHT_DESKTOP = 84;
export const ROW_HEIGHT_MOBILE = 74;

// Zpětná kompatibilita se starým formátem override.size (pár pevných
// předvoleb) — dřív uložené hodnoty se při načtení převedou na w/h.
const LEGACY_SIZE_TO_WH: Record<string, { w: number; h: number }> = {
  sm: { w: 0, h: 1 }, n: { w: 1, h: 1 }, w2: { w: 2, h: 1 }, h2: { w: 1, h: 2 }, w2h2: { w: 2, h: 2 },
};

// Seskupené podle barevné rodiny (modré, zelené, červené/růžové,
// oranžové/žluté, fialové, neutrální) — ve výběru pak jdou "varianty jedné
// barvy" najít vedle sebe, ne rozházené náhodně.
/**
 * Barvy VYHRAZENÉ pro upozornění — z palety pro uživatele jsou vyňaté.
 *
 * `hs-tile-alert` má podklad `rgba(193,18,31,.82)`, tedy #c1121f — a to byla
 * do teď zároveň volitelná barva `crimson`. Dlaždice, kterou si někdo
 * přebarvil na crimson, tak vypadala jako „výčep u zákazníka po termínu" a
 * naopak: plná plocha vypadala stejně naléhavě jako prázdná, protože červená
 * nic neznamenala. `ruby` (#e03131) je od té červené nerozeznatelná na
 * telefonu za světla, `hs-tile-warn` je #b45309. `maroon` (#a61e4d) vyšel v testu 55 daleko od
 * červené upozornění, což je pod hranicí rozlišitelnosti na telefonu za
 * světla — vyhrazený je proto taky.
 *
 * Barvy tu ZŮSTÁVAJÍ v COLOR_HEX: kdo je má uložené z dřívějška, nesmí mu
 * dlaždice zčernat. Jen se už nedají vybrat.
 */
export const BARVY_UPOZORNENI: TileColor[] = ['crimson', 'ruby', 'maroon'];

export const TILE_COLORS: TileColor[] = [
  'sky', 'azure', 'cobalt', 'navy', 'indigo', 'periwinkle',
  'mint', 'forest', 'lime', 'emerald', 'sage', 'olive', 'jade', 'teal',
  'coral', 'rose', 'salmon', 'blush',
  'amber2', 'citrus', 'gold', 'tangerine', 'honey', 'peach', 'mustard',
  'orchid', 'plum', 'lavender', 'violet', 'grape', 'magenta',
  'slate', 'charcoal',
];

/** Podklad dlaždice upozornění (hs-tile-alert v HomeScreen.css). */
export const HEX_UPOZORNENI = '#c1121f';
/** Podklad dlaždice „blíží se" (hs-tile-warn v HomeScreen.css). */
export const HEX_VAROVANI = '#b45309';

// Plné (neprůhledné) odstíny pro barevné tečky ve výběru — samotná dlaždice
// pak stejnou barvu použije poloprůhledně (viz HomeScreen.css .hs-tile.c-*).
export const COLOR_HEX: Record<TileColor, string> = {
  coral: '#ff6b6b', amber2: '#ffa94d', citrus: '#ffd43b', mint: '#38d9a9',
  sky: '#4dabf7', indigo: '#7c5cff', orchid: '#e066b0', forest: '#2f9e64', plum: '#6a3fa0',
  rose: '#f5487f', teal: '#0ca5b0', lime: '#82c91e', slate: '#495464', gold: '#d4a017', crimson: '#c1121f',
  azure: '#339af0', cobalt: '#1c7ed6', navy: '#1864ab', periwinkle: '#748ffc',
  emerald: '#0ca678', sage: '#69db7c', olive: '#5c940d', jade: '#12b886',
  salmon: '#ff8787', ruby: '#e03131', maroon: '#a61e4d', blush: '#faa2c1',
  tangerine: '#fd7e14', honey: '#f59f00', peach: '#ffc078', mustard: '#e8a53a',
  lavender: '#9775fa', violet: '#7048e8', grape: '#ae3ec9', magenta: '#d6336c',
  charcoal: '#343a40',
};

// Výchozí barva dlaždice, dokud si ji uživatel sám nepřebarví — dlaždice
// časovačů/odpočtů (Časovač, Stopky, Stočení sudu i vlastní připnuté
// odpočty cd_*) dostanou jinou barvu než zbytek launcheru, ať jsou na
// první pohled odlišitelné od běžných dlaždic.
export function defaultTileColor(id: string): TileColor {
  if (id === 'timer' || id === 'stopwatch' || id === 'keg_timer' || isCountdownId(id)) return 'indigo';
  return 'coral';
}

// Výchozí velikost pro dlaždice — standardně jednotné čtvercové dlaždice 1x1,
// které tvoří čistou, zarovnanou a přehlednou mřížku. Uživatel si je v edit módu
// může dle potřeby libovolně zvětšit nebo zmenšit.
// Denní práce jsou velké dlaždice (dvojnásobná výška) — snadno se trefí
// i v rukavicích. Platí pro nově zakládanou plochu a pro jednorázové
// přeskládání na verzi 4 (viz getHomeLayout).
const DEFAULT_SIZE: Partial<Record<Page, { w: number; h: number }>> = {
  // Nakládka přes celou šířku a na dvě řady — vejde se 8 položek pivo × obal.
  nakladka: { w: 3, h: 2 },
};

/**
 * 🗂️ Dvě stránky plochy: „Denní práce" a „Další".
 *
 * Zadání 28. 9. 2026: „ať je tam klidně míň funkcí, ale víc funkčních,
 * hlavně dobrá a jednoduchá ovladatelnost." Úvodní stránka má jen to, co se
 * dělá každý den — objednávky, stáčení, rozvoz, sklad a sklep — jako velké
 * dlaždice (DLAZDICE_DENNI_PRACE, výška 2). Všechno ostatní je o jedno
 * přejetí prstem vedle na stránce „Další".
 *
 * Dřív (do 28. 9.) byly stránky tři — nástroje / výroba / ostatní — a
 * otevírala se prostřední; hledalo se tak na obě strany.
 *
 * Pořadí v seznamu je zároveň pořadím na stránce. Co v tabulce není (nový
 * modul, vlastní odpočet, skupina), padá na poslední stránku.
 *
 * Není to zámek: dlaždici jde přetáhnout kamkoliv i mezi stránkami a tohle
 * platí jen pro nově zakládanou (nebo jednou přeskládanou) plochu.
 */
// Široké dlaždice (Rozvoz — co naložit, Sklep — tanky) úplně nahoře
// (28. 9. 2026: „dej ty podélné listy úplně nahoru"), pod nimi velké dlaždice.
// Nová obj., Objednávky, KEG, Lahve a Sklad jsou od 28. 9. 2026 na stránce
// „Další" („vymaž z úvodní stránky nová objednávka, objednávka, lahve, sklad,
// keg") — na ty se sahá ze spodní lišty.
// Přehledové dlaždice (co naložit, tanky 1–8) jsou široké a nahoře; obyčejné
// dlaždice Rozvoz a Sklep hned pod nimi (28. 9. 2026).
// Od verze 16 byly přehledy tanků a „co naložit" okna nahoře na ploše.
// Od verze 17 byla „co naložit" dlaždice Nakládka závoz první na úvodní
// stránce. Od verze 19 na ploše sama není — jde si ji přidat přes úpravu
// plochy → Přidat dlaždici (28. 9. 2026: „ten závoz tam nedávej, dej tam
// možnost si ho ale na plochu přidat").
export const DLAZDICE_DENNI_PRACE: Page[] = [];

/** Dlaždice, které z úvodní stránky odešly na „Další" — zase běžná velikost. */
const Z_UVODU_NA_DALSI: Page[] = ['orders_entry', 'orders', 'kegging', 'bottling', 'dashboard'];

export const STRANKY_PLOCHY: Array<{ nazev: string; ids: Page[] }> = [
  // Pod velkými dlaždicemi běžná velikost: lísteček s poznámkami, Prodejna
  // (fasování, odpis), Plán stáčení a Časovač — z provozu 28. 9. 2026: „na
  // úvodní stránku dej ten lístek na poznámky", „fasování, odpis, prodejna
  // musí být na úvodní stránce", „plán stáčení taky", „časovač taky".
  // + Statistika („statistiku taky na úvodní stránku").
  //
  // 🧪 Od verze 18 (28. 9. 2026, na zkoušku) JEDNA stránka: „dej všechny
  // dlaždice na jednu stránku dolů, na zkoušku, když tak to vrátíme". Nahoře
  // denní práce, pod ní to, co bylo na „Další". Vrácení = zase dvě položky
  // (Denní práce / Další) a ROZLOZENI_VERZE o jedna výš.
  {
    nazev: 'Plocha',
    ids: [
      ...DLAZDICE_DENNI_PRACE, 'orders_zavoz', 'cellar', 'notes', 'prodejna', 'bottling_needs', 'timer', 'history', 'obchod',
      'orders', 'male_sudy', 'rozbor', 'kegging', 'bottling', 'dashboard', 'orders_entry', 'akce',
      'sklo_promo', 'vehicles', 'haccp', 'calendar', 'concentration', 'bible', 'export_excel', 'depozitar',
      'navod', 'audit', 'users', 'app_settings', 'zaloha', 'signout',
    ],
  },
];

/**
 * JEDNA VĚC = JEDNA DLAŽDICE — ŽÁDNÉ PODZÁLOŽKY.
 *
 * V tabulce výš jsou jen HLAVNÍ moduly (NAV z Layout.tsx). Nepatří tam nic
 * z EXTRA_NAV: to jsou podle vlastního popisu „stránky, co dnes existují jen
 * jako vnitřní záložka jiné obrazovky".
 *
 * Poprvé jsem je tam nasypal a bylo to hned vidět: vedle „Lahve (Stáčení)"
 * stály „Lahve — zápis" a „Lahve — přehled", tedy tři dlaždice na jednu věc.
 * Totéž Sanitace (5 dlaždic), Odběratelé (5) a Kalendář (4). Dostat se k nim
 * jde z jejich nadřazené obrazovky; kdo je chce mít na ploše, přidá si je
 * ručně přes „Přidat dlaždici" — pak tam zůstanou a přeskládání je nesundá.
 *
 * VÝJIMKA: `notes`. Formálně patří pod Kalendář, ale na ploše to není
 * záložka — je to lísteček se vzkazy, tedy widget, který jinde než na ploše
 * nemá smysl. Další výjimky patří sem, ať je poznat, že je to rozhodnutí a
 * ne nedopatření.
 */
// Lísteček s poznámkami (widget, který jinde než na ploše nedává smysl)
// a návod k použití (otevírá se v okně nad plochou, není to obrazovka).
// Nová objednávka a Rozvoz jsou formálně záložky Objednávek (EXTRA_NAV), ale
// patří mezi denní práci na úvodní stránce (28. 9. 2026).
// Přehledové dlaždice Sklep a Rozvoz nejsou obrazovky, ale patří na úvodní
// stránku (28. 9. 2026).
export const DLAZDICE_MIMO_TABULKU_ZAMERNE: Page[] = ['notes', 'navod', 'orders_entry', 'orders_zavoz'];

/**
 * Nové dlaždice, které se uložené ploše přidají rovnou na ÚVODNÍ stránku,
 * ne na „Další". Pivovarská bible: majitel ji na „Další" nenašel a chtěl ji
 * mezi aplikacemi (31. 10. 2026: „přidej dlaždici do aplikací"). Kdo ji pak
 * přesune nebo schová, tomu zůstane, kde ji nechal (plocha se uloží).
 */
export const NOVE_NA_UVODNI: readonly Page[] = ['bible'];

/**
 * Které dlaždice smí rozdělení rozmístit: hlavní moduly, na které má
 * uživatel právo, plus záměrné výjimky (lísteček s poznámkami).
 *
 * Jedno místo pro všechny tři cesty, kudy se rozdělení spouští — zakládání
 * plochy, jednorázové přeskládání a tlačítko v úpravě rozložení. Kdyby si to
 * každá počítala po svém, rozešly by se.
 */
export function idsKRozmisteni(visibleIds: Page[], extraIds: Page[] = []): Page[] {
  const vyjimky = extraIds.filter((id) => DLAZDICE_MIMO_TABULKU_ZAMERNE.includes(id));
  return [...visibleIds, ...vyjimky];
}

/**
 * Verze výchozího rozdělení plochy.
 *
 * Zvýšení znamená: každému uživateli se plocha JEDNOU přeskládá podle
 * STRANKY_PLOCHY, i když si ji předtím naskládal sám. Barvy, velikosti,
 * popisky a schované dlaždice zůstávají — mění se jen stránka a pořadí.
 * Jakmile pak s plochou kdokoliv pohne, uloží se i tahle značka a víc už se
 * nic nepřeskládá.
 *
 * Použij to jen tehdy, když se rozdělení mění pro VŠECHNY schválně. Cizí
 * rozmístění se tím zahazuje a nejde vzít zpět.
 */
export const ROZLOZENI_VERZE = 19;

/** Stránka, na které se plocha otevírá — první, „Denní práce". */
export const VYCHOZI_STRANKA = 0;

/**
 * Rozdělí dlaždice do stránek podle STRANKY_PLOCHY.
 *
 * Bere jen to, co dostane — dlaždice, na které uživatel nemá právo, se sem
 * vůbec nedostanou, takže na jeho ploše nevznikne prázdné místo po něčem,
 * co nesmí vidět. Prázdná stránka se nezakládá: kdo má práva jen na výrobu,
 * dostane jednu stránku, ne tři s dvěma prázdnými.
 */
/** Dlaždice, které HomeScreen v mřížce nekreslí (jsou jako ikony v liště). */
const NEKRESLENE_V_MRIZCE: TileId[] = ['app_settings', 'signout'];

export function rozdelDoStranek(ids: TileId[]): TileId[][] {
  const zbyva = new Set(ids);
  const stranky: TileId[][] = STRANKY_PLOCHY.map((s) => {
    const naStrance: TileId[] = [];
    for (const id of s.ids) {
      if (zbyva.has(id as TileId)) {
        naStrance.push(id as TileId);
        zbyva.delete(id as TileId);
      }
    }
    return naStrance;
  });

  // Co v tabulce není, jde na „zbytek" — poslední neprázdnou stránku, nebo
  // na tu poslední, když jsou všechny prázdné.
  const zbytek = [...zbyva];
  if (zbytek.length > 0) stranky[stranky.length - 1].push(...zbytek);

  // Nastavení a Odhlásit jsou ikony v liště nahoře a v mřížce se nekreslí —
  // jejich místo by uprostřed stránky zůstalo prázdné (díra mezi dlaždicemi).
  // Proto vždycky úplně na konec poslední stránky, kde díra nevadí.
  const posledni = stranky[stranky.length - 1];
  for (const id of NEKRESLENE_V_MRIZCE) {
    for (const st of stranky) {
      const i = st.indexOf(id);
      if (i >= 0) { st.splice(i, 1); posledni.push(id); break; }
    }
  }

  const neprazdne = stranky.filter((s) => s.length > 0);
  return neprazdne.length > 0 ? neprazdne : [[]];
}

/**
 * Přeskládá STÁVAJÍCÍ plochu do stránek podle STRANKY_PLOCHY a doplní
 * dlaždice, které na ní ještě nejsou — včetně rozšiřujících (EXTRA_NAV).
 *
 * Tohle je výslovná akce uživatele („Rozdělit dlaždice do stránek" v úpravě
 * rozložení), ne nic automatického. Automaticky by to bylo špatně dvakrát:
 * přepsalo by to plochu, kterou si někdo naskládal, a nasypalo by nováčkovi
 * všech ~44 dlaždic. Velikosti, barvy a popisky dlaždic zůstávají — mění se
 * jen to, na které stránce a v jakém pořadí leží.
 */
export function rozdelVseDoStranek(layout: HomeLayout, vsechnyDostupne: TileId[]): HomeLayout {
  const naplose = new Set(layout.pages.flat());
  const schovane = new Set(layout.hidden ?? []);
  // Co je schované, zůstane schované — schování je taky rozhodnutí.
  const kRozdeleni = [
    ...layout.pages.flat(),
    ...vsechnyDostupne.filter((id) => !naplose.has(id) && !schovane.has(id)),
  ];
  // Pozice se zahodí, ať se dlaždice na nových stránkách poskládají odshora;
  // ensurePositions je pak dopočítá (volá ho persist i getHomeLayout).
  const overrides = { ...layout.overrides };
  for (const id of kRozdeleni) {
    const o = overrides[id];
    if (o) overrides[id] = { ...o, x: undefined, y: undefined };
  }
  return { ...layout, pages: rozdelDoStranek(kRozdeleni), overrides };
}

// Pět míst, ne čtyři: spodní lišta je jediné místo, kam palec dosáhne bez
// přehmátnutí, a Poznámky jsou to, na co se sahá stejně často jako na
// stáčení. Šest je strop (MAX_DOCK) — víc už jsou na telefonu nečitelně
// malí zástupci. Platí pro plochu, která se zakládá od nuly; kdo má plochu
// uloženou, přidá si slot v úpravě rozložení (addDockSlot).
export const DEFAULT_DOCK: Page[] = ['orders', 'kegging', 'bottling', 'notes', 'home'];
export const DOCK_SIZE = DEFAULT_DOCK.length;
// Počet slotů spodní lišty jde měnit (viz addDockSlot/removeDockSlot) — MIN,
// ať lišta nikdy nezůstane prázdná/zbytečná, MAX, ať se na mobilu nenacpe
// tolik zástupců, že by byli nečitelně malí.
export const MIN_DOCK = 2;
export const MAX_DOCK = 6;

const DEFAULT_OPACITY = 0.62;
export const MIN_OPACITY = 0.3;
export const MAX_OPACITY = 0.9;

const DEFAULT_TILE_GAP = 4;
export const MIN_TILE_GAP = 0;
export const MAX_TILE_GAP = 16;

// Výchozí barva dlaždice podle KATEGORIE (skupiny z NAV/EXTRA_NAV v
// Layout.tsx: Výroba/Pivovar/Nástroje/Číselníky/Nastavení) — dlaždice ze
// stejné kategorie mají stejnou barvu, ať se v launcheru na první pohled
// pozná, co kam patří. Platí jen dokud si uživatel barvu dané dlaždice sám
// nezmění (viz getHomeLayout — `existing?.color ?? defaultColorFor(...)`).
// Duplikuje přiřazení kategorie z Layout.tsx NAV/EXTRA_NAV (group), protože
// homeLayout.ts je importováno DO Layout.tsx — opačný import by byl cyklický.
export type Category = 'Výroba' | 'Pivovar' | 'Nástroje' | 'Číselníky' | 'Nastavení';
export const CATEGORY_ORDER: Category[] = ['Výroba', 'Pivovar', 'Nástroje', 'Číselníky', 'Nastavení'];
// Pivovar byl 'teal' (#0ca5b0) — od 'forest' (#2f9e64) u Číselníků ho dělilo
// jen 36° odstínu a při výchozí průhlednosti dlaždic 0,62 splývaly do jedné
// zelenomodré. 'cobalt' je jednoznačně modrá, takže pět kategorií = pět
// rozeznatelných barev: oranžová / modrá / fialová / zelená / šedá.
export const CATEGORY_COLOR: Record<Category, TileColor> = {
  'Výroba': 'amber2',
  'Pivovar': 'cobalt',
  'Nástroje': 'indigo',
  'Číselníky': 'forest',
  'Nastavení': 'slate',
};
// Víc odstínů stejné barevné rodiny na kategorii (viz TILE_COLORS výš) — pro
// seznam "Přidat dlaždici" (QuickSearchModal), kde má každá položka vlastní
// odstín, ale barevná rodina hned prozradí kategorii; první odstín v každém
// poli odpovídá CATEGORY_COLOR, ať je to konzistentní s hlavní mřížkou.
export const CATEGORY_SHADES: Record<Category, TileColor[]> = {
  'Výroba': ['amber2', 'citrus', 'gold', 'tangerine', 'honey', 'peach', 'mustard'],
  'Pivovar': ['cobalt', 'azure', 'sky', 'navy', 'teal', 'periwinkle'],
  'Nástroje': ['indigo', 'violet', 'plum', 'grape', 'lavender', 'magenta'],
  'Číselníky': ['forest', 'sage', 'olive', 'lime'],
  'Nastavení': ['slate', 'charcoal'],
};
export const PAGE_CATEGORY: Partial<Record<Page, Category>> = {
  // Výroba
  kegging: 'Výroba', bottling: 'Výroba', orders: 'Výroba', male_sudy: 'Výroba', rozbor: 'Výroba', fasovani: 'Výroba', prodejna: 'Výroba', obchod: 'Výroba',
  writeoffs: 'Výroba', akce: 'Výroba', vycepy: 'Výroba', orders_zavoz: 'Výroba', nakladka: 'Výroba', zavoz: 'Výroba',
  exkurze: 'Výroba', orders_entry: 'Výroba', orders_detail: 'Výroba', orders_celkem: 'Výroba',
  // Pivovar
  dashboard: 'Pivovar', sklo_promo: 'Pivovar', cellar: 'Pivovar', bottling_needs: 'Pivovar', inventory: 'Pivovar', history: 'Pivovar', stock: 'Pivovar', stock_pohyby: 'Pivovar',
  export_excel: 'Pivovar', import_excel: 'Pivovar',
  // Nástroje
  concentration: 'Nástroje', calendar: 'Nástroje', haccp: 'Nástroje', vehicles: 'Nástroje', kniha_jizd: 'Nástroje',
  sanitace_lahve: 'Nástroje', sanitace_kegy: 'Nástroje', sanitace_vycepy: 'Nástroje',
  checklists: 'Nástroje', sanitation_log: 'Nástroje', notes: 'Nástroje', feedback: 'Nástroje',
  stopwatch: 'Nástroje', timer: 'Nástroje', keg_timer: 'Nástroje', bible: 'Nástroje',
  // Číselníky
  depozitar: 'Číselníky', places: 'Číselníky', beers: 'Číselníky', packages: 'Číselníky', pricelist: 'Číselníky',
  // Nastavení
  users: 'Nastavení', app_settings: 'Nastavení', app_versions: 'Nastavení', signout: 'Nastavení', zaloha: 'Nastavení', audit: 'Nastavení',
  navod: 'Nastavení',
};
const FALLBACK_CYCLE: TileColor[] = ['indigo', 'orchid', 'forest', 'plum', 'citrus'];

/**
 * Přehledové dlaždice mají vlastní tmavé pozadí, ať se odliší od ostatních
 * a barvy piv v nich vyniknou (28. 9. 2026: „udělej pozadí sklepa a rozvozu
 * jinou barvou").
 */
// Světle modrá (vlastní hex — přednastavené odstíny jsou na to moc syté);
// z provozu 28. 9. 2026: „to pozadí udělej světlejší, klidně světle modré".
export const BARVA_PREHLEDU: Partial<Record<Page, string>> = {
};

function defaultColorFor(id: TileId, indexInFallback: number): TileColor {
  const prehled = BARVA_PREHLEDU[id as Page];
  // Vlastní hex je v přebarvení dlaždice dovolený stejně jako přednastavený odstín.
  if (prehled) return prehled as TileColor;
  const category = PAGE_CATEGORY[id as Page];
  if (category) return CATEGORY_COLOR[category];
  return FALLBACK_CYCLE[indexInFallback % FALLBACK_CYCLE.length];
}

/**
 * Ověří/vyřeší jedno id z uloženého `pages`/`hidden` pole proti aktuální
 * množině povolených stránek (`fullVisibleSet`). Skupina (grp_*) se ověří
 * podle svých členů: chybějící/nepovolené členy vypustí, skupinu s 0 členy
 * zahodí úplně, s 1 členem rozpustí (vrátí se jen ten člen jako obyčejná
 * dlaždice — stejně jako složka s jednou ikonou na iOS/WP nedává smysl).
 * `seen` zajišťuje, že dlaždice (nebo člen skupiny) se v layoutu nikdy
 * neobjeví na dvou místech zároveň (hidden i pages, nebo ve dvou skupinách).
 */
function resolveTileId(
  id: string,
  rawGroups: Record<string, { memberIds?: unknown }>,
  fullVisibleSet: Set<Page>,
  seen: Set<string>,
  resolvedGroups: Record<GroupId, TileGroup>,
): TileId | null {
  if (seen.has(id)) return null;
  if (isGroupId(id)) {
    const raw = rawGroups[id];
    const members = (Array.isArray(raw?.memberIds) ? (raw!.memberIds as unknown[]) : [])
      .filter((m): m is Page => typeof m === 'string' && (fullVisibleSet.size === 0 || fullVisibleSet.has(m as Page)) && !seen.has(m));
    seen.add(id);
    if (members.length === 0) return null;
    members.forEach((m) => seen.add(m));
    if (members.length === 1) return members[0];
    resolvedGroups[id] = { memberIds: members };
    return id;
  }
  if (isCountdownId(id) || id === CO2_TILE_ID) {
    seen.add(id);
    return id;
  }
  if (fullVisibleSet.size > 0 && !fullVisibleSet.has(id as Page)) return null;
  seen.add(id);
  return id as Page;
}

/** Šířka dlaždice v surových sloupcích mřížky (w=0 "mini" dlaždice = 1 sloupec). */
function widthCols(w: number): number {
  return w === 0 ? 1 : w * UNIT_COLS;
}

/**
 * Najde první volnou buňku (řádkově, jako dřívější "husté" balení), kam se
 * vejde obdélník `w`×`h` sloupců/řádků, aniž by přesahoval `cols` a aniž by
 * kolidoval s `occupied`. Používá se jak pro počáteční umístění dlaždic bez
 * uložené pozice (viz ensurePositions), tak při přesunu do obsazené buňky.
 */
function findFreeCell(occupied: Set<string>, w: number, h: number, cols: number, startY = 0): { x: number; y: number } {
  const width = Math.max(1, Math.min(w, cols));
  for (let y = startY; y < startY + 2000; y++) {
    for (let x = 0; x <= cols - width; x++) {
      let free = true;
      for (let dx = 0; dx < width && free; dx++) {
        for (let dy = 0; dy < h && free; dy++) {
          if (occupied.has(`${x + dx},${y + dy}`)) free = false;
        }
      }
      if (free) return { x, y };
    }
  }
  return { x: 0, y: startY };
}

function occupyCell(occupied: Set<string>, x: number, y: number, w: number, h: number) {
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) occupied.add(`${x + dx},${y + dy}`);
}

function rectOverlapsOccupied(occupied: Set<string>, x: number, y: number, w: number, h: number): boolean {
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) {
    if (occupied.has(`${x + dx},${y + dy}`)) return true;
  }
  return false;
}

/**
 * Doplní chybějící/neplatné x,y souřadnice dlaždic na každé stránce — dřív
 * (nebo na jiném zařízení s jiným počtem sloupců) neumístěné dlaždice se
 * "husle" zabalí za ty, co už platnou pozici mají (pořadí podle `pages[i]`,
 * stejně jako se dřív celá mřížka balila automaticky). Jakmile má dlaždice
 * jednou platné x,y, `ensurePositions` ji tam nechává — přesune se jen
 * výslovně přes moveTileToCell/stepTileCell (drag, šipky). Tak jde dlaždici
 * nechat stát na místě i s prázdnými buňkami kolem ("vložit kamkoliv po
 * ploše"), místo aby ji husté balení vždycky přitáhlo zpátky k ostatním.
 */
export function ensurePositions(layout: HomeLayout, cols: number): HomeLayout {
  const overrides = { ...layout.overrides };

  // Dlaždice širší než mřížka se zúží. `findFreeCell` si šířku ořezává jen
  // při HLEDÁNÍ místa, ale uloží ji nezměněnou — na užší mřížce (telefon má
  // 9 sloupců, počítač 18) by pak dlaždice šířky 4 přetekla o tři sloupce
  // a rozhodila celý řádek. Zúžení je jen do stavu obrazovky; v profilu
  // zůstává původní šířka, takže na počítači je dlaždice zase velká.
  layout.pages.flat().forEach((id) => {
    const o = overrides[id];
    if (!o) return;
    const w = o.w ?? DEFAULT_W;
    if (w > 0 && widthCols(w) > cols) {
      overrides[id] = { ...o, w: Math.max(MIN_W, Math.floor(cols / UNIT_COLS)) };
    }
  });

  const pages = layout.pages.map((pageTiles) => {
    const occupied = new Set<string>();
    const missing: TileId[] = [];
    // 1. kolo — zabrat buňky dlaždic, co už mají platnou pozici (v mezích
    // mřížky A bez kolize s dřív zpracovanou dlaždicí stejné stránky —
    // kolidující se přebalí, aby nikdy nevznikl reálný překryv).
    pageTiles.forEach((id) => {
      const o = overrides[id];
      const w = widthCols(o?.w ?? DEFAULT_W);
      const h = o?.h ?? DEFAULT_H;
      const inBounds = typeof o?.x === 'number' && typeof o?.y === 'number' && o.x >= 0 && o.y >= 0 && o.x + w <= cols;
      if (inBounds && !rectOverlapsOccupied(occupied, o!.x!, o!.y!, w, h)) occupyCell(occupied, o!.x!, o!.y!, w, h);
      else missing.push(id);
    });
    // 2. kolo — dobalit ty bez platné pozice do první volné díry.
    missing.forEach((id) => {
      const o = overrides[id] ?? {};
      const w = widthCols(o.w ?? DEFAULT_W);
      const h = o.h ?? DEFAULT_H;
      const cell = findFreeCell(occupied, w, h, cols);
      occupyCell(occupied, cell.x, cell.y, w, h);
      overrides[id] = { ...o, x: cell.x, y: cell.y };
    });
    return pageTiles;
  });
  return { ...layout, pages, overrides };
}

/**
 * Přesune dlaždici na konkrétní buňku (drag-and-drop i šipky). Cíl se ořízne
 * do mezí mřížky. Pokud je cílová buňka obsazená jinou dlaždicí, obě si
 * jednoduše vymění pozice (žádné přeskupování zbytku mřížky) — jinak se
 * dlaždice přesune přesně tam, kam ukazuješ, klidně s prázdnem kolem.
 */
export function moveTileToCell(layout: HomeLayout, id: TileId, targetX: number, targetY: number, cols: number): HomeLayout {
  const pageIndex = layout.pages.findIndex((p) => p.includes(id));
  if (pageIndex < 0) return layout;
  const current = layout.overrides[id];
  const w = widthCols(current?.w ?? DEFAULT_W);
  const h = current?.h ?? DEFAULT_H;
  const x = Math.max(0, Math.min(targetX, cols - w));
  const y = Math.max(0, targetY);
  if (current?.x === x && current?.y === y) return layout;

  const pageTiles = layout.pages[pageIndex];
  const overrides = { ...layout.overrides };
  // Najde dlaždici, jejíž obdélník s cílem koliduje (nejvýš jedna smysluplná — v editu se vždy staví z bezkolizního stavu).
  const collidingId = pageTiles.find((otherId) => {
    if (otherId === id) return false;
    const o = overrides[otherId];
    if (!o || typeof o.x !== 'number' || typeof o.y !== 'number') return false;
    const ow = widthCols(o.w ?? DEFAULT_W);
    const oh = o.h ?? DEFAULT_H;
    return x < o.x + ow && x + w > o.x && y < o.y + oh && y + h > o.y;
  });

  if (collidingId) {
    const collidingOverride = overrides[collidingId] ?? {};
    overrides[collidingId] = { ...collidingOverride, x: current?.x ?? 0, y: current?.y ?? 0 };
  }
  overrides[id] = { ...current, x, y };
  return { ...layout, overrides };
}

/**
 * 🪄 Dlaždice uhnou tažené dlaždici z cesty.
 *
 * `moveTileToCell` řeší kolizi VÝMĚNOU: dlaždice, která na cílovém místě
 * stojí, skočí tam, odkud tažená přišla. Na prohození dvou dlaždic to stačí,
 * ale při skládání plochy je to k ničemu — člověk míří do konkrétního místa,
 * ne aby si dvě dlaždice vyměnily role. A když je tažená dlaždice větší,
 * překryje víc sousedů a vymění se jen jeden; ostatní by zůstaly pod ní.
 *
 * Tady místo toho každá zasažená dlaždice UHNE na nejbližší volnou pozici.
 * Co v cestě nestojí, se nehne — plocha se nepřeskládá celá a mezery, které
 * si někdo udělal schválně, zůstanou. (Volné rozmístění je záměr, viz
 * poznámka u čtení pozic výš.)
 *
 * Pořadí: uhýbá se po jedné a každá další už počítá s tím, kam se posunula
 * ta předchozí — dvě uhýbající dlaždice tedy nemůžou skončit na sobě.
 * Když se pro některou volné místo nenajde (plocha je nacpaná), vrátí se
 * `null` a volající zůstane u výměny.
 */
export function uvolniMisto(
  layout: HomeLayout,
  id: TileId,
  targetX: number,
  targetY: number,
  cols: number,
): HomeLayout | null {
  const pageIndex = layout.pages.findIndex((p) => p.includes(id));
  if (pageIndex < 0) return null;

  const current = layout.overrides[id];
  const w = widthCols(current?.w ?? DEFAULT_W);
  const h = current?.h ?? DEFAULT_H;
  const x = Math.max(0, Math.min(targetX, cols - w));
  const y = Math.max(0, targetY);

  type Obdelnik = { x: number; y: number; w: number; h: number };
  const prekryv = (a: Obdelnik, b: Obdelnik) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  const pageTiles = layout.pages[pageIndex];
  const overrides = { ...layout.overrides };

  /** Kde která dlaždice stránky stojí (bez tažené). Mění se, jak uhýbají. */
  const mista = new Map<TileId, Obdelnik>();
  for (const jinaId of pageTiles) {
    if (jinaId === id) continue;
    const o = overrides[jinaId];
    if (!o || typeof o.x !== 'number' || typeof o.y !== 'number') continue;
    mista.set(jinaId, { x: o.x, y: o.y, w: widthCols(o.w ?? DEFAULT_W), h: o.h ?? DEFAULT_H });
  }

  const cil: Obdelnik = { x, y, w, h };
  const zasazene = [...mista.entries()].filter(([, r]) => prekryv(r, cil));
  if (zasazene.length === 0) {
    // Nikdo v cestě nestojí — prosté položení.
    if (current?.x === x && current?.y === y) return layout;
    overrides[id] = { ...current, x, y };
    return { ...layout, overrides };
  }

  // Kam až se smí uhýbat. Pod nejnižší dlaždici se vejde vždycky ještě jedna
  // řada navíc, takže hledání nikdy neskončí jen proto, že je plno dole.
  let maxY = y + h;
  mista.forEach((r) => { maxY = Math.max(maxY, r.y + r.h); });
  const dnoHledani = maxY + 2;

  // Uhýbá se odshora dolů a zleva doprava — výsledek pak nezávisí na tom,
  // v jakém pořadí jsou dlaždice uložené ve stránce.
  zasazene.sort(([, a], [, z]) => (a.y - z.y) || (a.x - z.x));

  for (const [uhybaId, puvodni] of zasazene) {
    mista.delete(uhybaId); // sama sobě v cestě nestojí
    let nejlepsi: Obdelnik | null = null;
    let nejlepsiCena = Infinity;

    for (let cy = 0; cy <= dnoHledani; cy++) {
      for (let cx = 0; cx + puvodni.w <= cols; cx++) {
        const kandidat = { x: cx, y: cy, w: puvodni.w, h: puvodni.h };
        if (prekryv(kandidat, cil)) continue;
        let volno = true;
        mista.forEach((r) => { if (volno && prekryv(kandidat, r)) volno = false; });
        if (!volno) continue;
        // Nejbližší místo, svislý posun se počítá dvojnásob: uhnout vedle je
        // pro oko menší zásah než skok o řadu jinam.
        const cena = Math.abs(cy - puvodni.y) * 2 + Math.abs(cx - puvodni.x);
        if (cena < nejlepsiCena) { nejlepsiCena = cena; nejlepsi = kandidat; }
      }
    }

    if (!nejlepsi) return null; // nemá kam — ať se použije výměna
    mista.set(uhybaId, nejlepsi);
    overrides[uhybaId] = { ...(overrides[uhybaId] ?? {}), x: nejlepsi.x, y: nejlepsi.y };
  }

  overrides[id] = { ...current, x, y };
  return { ...layout, overrides };
}

/**
 * 📏 Vyrovná dlaždice na JEDNÉ stránce — srazí je k sobě odshora, bez mezer.
 *
 * Volné rozmístění je záměr (dlaždici jde pustit i doprostřed prázdna), ale
 * po delším přeskládávání z toho bývá roztroušená plocha s dírami. Tohle je
 * výslovná akce: uklidí, co si člověk nastrkal, a pořadí přitom nechá být —
 * bere je tak, JAK JE VIDÍ, tedy shora dolů a zleva doprava.
 *
 * Mezery, které někdo udělal schválně, tím zmizí. Proto je to tlačítko, ne
 * nic automatického; vrátit se dá přetažením zpátky.
 */
export function vyrovnejStranku(layout: HomeLayout, pageIndex: number, cols: number): HomeLayout {
  const pageTiles = layout.pages[pageIndex];
  if (!pageTiles || pageTiles.length === 0) return layout;

  const overrides = { ...layout.overrides };
  const poradi = [...pageTiles].sort((a, z) => {
    const oa = overrides[a] ?? {};
    const oz = overrides[z] ?? {};
    return (oa.y ?? 0) - (oz.y ?? 0) || (oa.x ?? 0) - (oz.x ?? 0);
  });

  const occupied = new Set<string>();
  for (const id of poradi) {
    const o = overrides[id] ?? {};
    const w = widthCols(o.w ?? DEFAULT_W);
    const h = o.h ?? DEFAULT_H;
    const cell = findFreeCell(occupied, w, h, cols);
    occupyCell(occupied, cell.x, cell.y, w, h);
    overrides[id] = { ...o, x: cell.x, y: cell.y };
  }

  // Pořadí ve stránce se srovná podle toho, jak dlaždice doopravdy leží —
  // jinak by se `pages` a viditelné rozmístění rozešly a další operace
  // (přidání dlaždice, smazání stránky) by pracovaly s jiným pořadím.
  const pages = layout.pages.map((p, i) => (i === pageIndex ? poradi : p));
  return { ...layout, pages, overrides };
}

/** Posune dlaždici o jednu buňku daným směrem (záložní šipky v edit módu) — stejná logika (výměna při kolizi) jako moveTileToCell. */
export function stepTileCell(layout: HomeLayout, id: TileId, direction: 'left' | 'right' | 'up' | 'down', cols: number): HomeLayout {
  const current = layout.overrides[id];
  const x = current?.x ?? 0;
  const y = current?.y ?? 0;
  const targetX = direction === 'left' ? x - 1 : direction === 'right' ? x + 1 : x;
  const targetY = direction === 'up' ? y - 1 : direction === 'down' ? y + 1 : y;
  if (targetX < 0 || targetY < 0) return layout;
  return moveTileToCell(layout, id, targetX, targetY, cols);
}

/**
 * Slučuje uloženou vrstvu (stránky/velikost/barva/scéna) se seznamem aktuálně
 * viditelných dlaždic (po filtraci právy). Nově přidané/nově povolené moduly
 * (`visibleIds`) se připojí na konec poslední stránky; moduly, na které
 * uživatel ztratil právo nebo které zmizely, se ze stránek vypustí. `extraIds`
 * jsou dlaždice, které jsou taky platné/dostupné, ale NEpřidávají se
 * automaticky — musí je uživatel ručně přidat (viz `addTile`), typicky
 * záložky uvnitř jiných obrazovek (Kniha jízd, Ceník…). Čte i starý formát
 * (plochý `order`) pro zpětnou kompatibilitu s dřívějším jednostránkovým
 * layoutem.
 */
export function getHomeLayout(raw: unknown, visibleIds: Page[], extraIds: Page[] = [], cols: number = GRID_COLS_DESKTOP): HomeLayout {
  // Kdo si plochu nepřizpůsobil (nový uživatel, prázdná plocha), dostane výchozí
  // plochu správce (lib/vychoziPlocha.ts) — dlaždice se dál filtrují podle práv.
  const zVychozi = !maVlastniPlochu(raw);
  const zakladni = zakladniRozlozeni(raw);
  const saved = (zakladni && typeof zakladni === 'object' ? zakladni : {}) as Partial<HomeLayout> & { order?: Page[] };
  const fullVisibleSet = new Set<Page>([...visibleIds, ...extraIds]);
  const rawGroups = (saved.groups && typeof saved.groups === 'object' ? saved.groups : {}) as Record<string, { memberIds?: unknown }>;
  const resolvedGroups: Record<GroupId, TileGroup> = {};
  const seen = new Set<string>();

  // Schované dlaždice (odstraněné z mřížky, ale modul zůstává dostupný) —
  // nesmí se znovu automaticky připojit mezi "nové" jen proto, že nejsou
  // zrovna na žádné stránce. Zpracovává se první, ať má přednost před
  // případným duplicitním výskytem téhož id ve `pages`.
  const rawHidden: string[] = Array.isArray(saved.hidden) ? (saved.hidden as string[]) : [];
  const hidden: TileId[] = rawHidden
    .map((id) => resolveTileId(id, rawGroups, fullVisibleSet, seen, resolvedGroups))
    .filter((id): id is TileId => id !== null);
  const hiddenSet = new Set(hidden);

  const rawPages: string[][] = Array.isArray(saved.pages) && saved.pages.every((p) => Array.isArray(p))
    ? (saved.pages as string[][])
    : Array.isArray(saved.order) // zpětná kompatibilita se starým plochým "order"
      ? [saved.order as string[]]
      : [];

  const pages: TileId[][] = rawPages.map((p) => p
    .map((id) => resolveTileId(id, rawGroups, fullVisibleSet, seen, resolvedGroups))
    .filter((id): id is TileId => id !== null));

  const newIds = visibleIds.filter((id) => !seen.has(id) && !hiddenSet.has(id));
  if (pages.length === 0) {
    // Nová plocha se zakládá ROZDĚLENÁ na stránky (nástroje / výroba /
    // zbytek), ne jako jedna hromada, ve které se hledá očima.
    //
    // Rozšiřující dlaždice (EXTRA_NAV) se sem SCHVÁLNĚ NEBEROU — zůstávají
    // opt-in, jak byly. Jsou to většinou podzáložky (Lahve — zápis, Sanitace
    // výčepů, Rozvoz objednávek), ke kterým se dá dostat z hlavních dlaždic;
    // nový člověk v pivovaru by jinak dostal 44 dlaždic hned první den.
    // Kdo chce rozmístit doopravdy všechno, má na to tlačítko v úpravě
    // rozložení (viz rozdelVseDoStranek).
    pages.push(...rozdelDoStranek(idsKRozmisteni(newIds, extraIds.filter((id) => !seen.has(id) && !hiddenSet.has(id)))));
  } else if (newIds.length > 0) {
    // Nová dlaždice patří na stránku „Další" — úvodní stránka je jen pro
    // denní práci a nesmí se sama rozrůstat (28. 9. 2026).
    // Na jediné stránce (od verze 18) jde nová dlaždice na ni — ne na
    // prázdnou poslední stránku, kterou by nikdo nenašel.
    // Výjimka NOVE_NA_UVODNI: ty jdou rovnou na úvodní stránku (majitel).
    const jedina = pages.slice(1).every((p) => p.length === 0);
    const kam = jedina ? 0 : Math.min(1, pages.length - 1);
    const naUvodni = newIds.filter((id) => NOVE_NA_UVODNI.includes(id));
    const ostatni = newIds.filter((id) => !NOVE_NA_UVODNI.includes(id));
    if (naUvodni.length) pages[0] = [...pages[0], ...naUvodni];
    if (ostatni.length) pages[kam] = [...pages[kam], ...ostatni];
  }

  // Jednorázově na úvodní stránku i dlaždice z NOVE_NA_UVODNI, kterou starší
  // verze appky stihla uložit na „Další" (třeba při přesunu jiné dlaždice,
  // než si majitel appku aktualizoval). Značka `naUvodni` se uloží s první
  // změnou plochy — potom už dlaždice zůstane, kam ji kdo dá. Ze skupiny se
  // nebere (tu si někdo udělal sám); pozice se zahodí, ať na úvodní stránce
  // nic nepřekryje (místo jí najde ensurePositions).
  const uzNaUvodni: unknown[] = Array.isArray(saved.naUvodni) ? saved.naUvodni : [];
  const presunuteNaUvodni = new Set<TileId>();
  for (const id of NOVE_NA_UVODNI) {
    if (uzNaUvodni.includes(id)) continue;
    const k = pages.findIndex((p, i) => i > 0 && p.includes(id));
    if (k < 1) continue;
    pages[k] = pages[k].filter((x) => x !== id);
    pages[0] = [...pages[0], id];
    presunuteNaUvodni.add(id);
  }

  const overrides = (saved.overrides && typeof saved.overrides === 'object' ? saved.overrides : {}) as Partial<Record<TileId, TileOverride>>;

  let fallbackIdx = 0;
  const filledOverrides: Partial<Record<TileId, TileOverride>> = {};
  pages.flat().forEach((id) => {
    const existing = overrides[id] as (TileOverride & { size?: string }) | undefined;
    const color = existing?.color ?? defaultColorFor(id, fallbackIdx);
    if (!existing?.color) fallbackIdx += 1;
    const legacy = typeof existing?.size === 'string' ? LEGACY_SIZE_TO_WH[existing.size] : undefined;
    const wRaw = existing?.w ?? legacy?.w ?? DEFAULT_SIZE[id as Page]?.w ?? DEFAULT_W;
    const hRaw = existing?.h ?? legacy?.h ?? DEFAULT_SIZE[id as Page]?.h ?? DEFAULT_H;
    const w = Math.min(MAX_W, Math.max(MIN_W, Math.round(wRaw)));
    const h = Math.min(MAX_H, Math.max(MIN_H, Math.round(hRaw)));
    const hasPos = !presunuteNaUvodni.has(id) && typeof existing?.x === 'number' && typeof existing?.y === 'number';
    filledOverrides[id] = {
      w, h, color,
      ...(existing?.label ? { label: existing.label } : {}),
      ...(hasPos ? { x: existing!.x, y: existing!.y } : {}),
    };
  });

  const rawOpacity = typeof saved.tileOpacity === 'number' ? saved.tileOpacity : DEFAULT_OPACITY;
  const tileOpacity = Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, rawOpacity));
  const rawGap = typeof saved.tileGap === 'number' ? saved.tileGap : DEFAULT_TILE_GAP;
  const tileGap = Math.min(MAX_TILE_GAP, Math.max(MIN_TILE_GAP, rawGap));

  // Spodní lišta: počet slotů je teď volitelný (MIN_DOCK–MAX_DOCK, ne napevno
  // 4) — viz addDockSlot/removeDockSlot. Každý slot musí být buď 'home' (vždy
  // platné), nebo modul, na který má uživatel právo — jinak spadne na 'home'.
  const rawSavedDock = Array.isArray(saved.dock) && saved.dock.length > 0 ? (saved.dock as Page[]) : DEFAULT_DOCK;
  // Auto-oprava: pokud se dříve poškozením do profilu uložily samé 'home' ikony, obnovíme výchozí lištu.
  const isAllHome = rawSavedDock.length > 1 && rawSavedDock.every((d) => d === 'home');
  const savedDock = isAllHome ? DEFAULT_DOCK : rawSavedDock;
  const dockLen = Math.min(MAX_DOCK, Math.max(MIN_DOCK, savedDock.length));
  const dock: Page[] = Array.from({ length: dockLen }, (_, i) => {
    const candidate = savedDock[i] ?? DEFAULT_DOCK[i % DEFAULT_DOCK.length];
    return candidate === 'home' || fullVisibleSet.size === 0 || fullVisibleSet.has(candidate) ? candidate : 'home';
  });

  const fixedColors = (saved.fixedColors && typeof saved.fixedColors === 'object' ? saved.fixedColors : {}) as Partial<Record<string, string>>;

  // Synchronizace odpočtů a poznámek z profilu do lokálního stavu
  if (Array.isArray(saved.countdowns) && saved.countdowns.length > 0) {
    try {
      const local = getCountdowns();
      if (JSON.stringify(local) !== JSON.stringify(saved.countdowns)) {
        saveCountdowns(saved.countdowns);
      }
    } catch {}
  }
  if (Array.isArray(saved.notes) && saved.notes.length > 0) {
    try {
      const local = getHomeNotes();
      if (JSON.stringify(local) !== JSON.stringify(saved.notes)) {
        saveHomeNotes(saved.notes);
      }
    } catch {}
  }

  const layout: HomeLayout = {
    pages,
    overrides: filledOverrides,
    groups: resolvedGroups,
    tileOpacity,
    tileGap,
    dock,
    hidden,
    fixedColors,
    countdowns: saved.countdowns || getCountdowns(),
    notes: saved.notes || getHomeNotes(),
    rozlozeniVerze: ROZLOZENI_VERZE,
    // Jen dlaždice, které plocha opravdu má (kdo bibli nevidí, tomu se značka
    // neuloží — jinak by ji po povolení nechala tam, kam ji dala stará verze).
    // Uložená id zůstávají, i neznámá (z novější verze appky).
    naUvodni: [...new Set<string>([
      ...uzNaUvodni.filter((x): x is string => typeof x === 'string'),
      ...NOVE_NA_UVODNI.filter((id) => seen.has(id) || pages.some((p) => p.includes(id))),
    ])] as Page[],
  };

  // 🗂️ Jednorázové přeskládání do stránek. Kdo má plochu uloženou z doby před
  // rozdělením, dostane ho taky — jinak by nové rozdělení viděl jen ten, kdo
  // si appku instaluje čerstvě, tedy nikdo z těch, co ji používají.
  //
  // Běží jen dokud se značka neuloží (uloží ji `persist` při první změně
  // plochy). Do té doby se opakuje, ale výsledek je stejný, takže to nikomu
  // nic nerozhodí; jakmile s plochou kdokoliv pohne, je to jednou provždy.
  const zname = typeof (saved as any).rozlozeniVerze === 'number'
    ? (saved as any).rozlozeniVerze
    : 0;
  const uzRozdeleno = zname >= ROZLOZENI_VERZE;
  const jenZalozena = rawPages.length === 0;
  let kRozdeleni = uzRozdeleno || jenZalozena
    ? layout
    : rozdelVseDoStranek(layout, idsKRozmisteni(visibleIds, extraIds).filter((id) => !hiddenSet.has(id)));
  // Přechod na verzi 4 (úvodní stránka „Denní práce"): denní dlaždice
  // dostanou jednou velkou velikost, ať je to na první pohled poznat.
  // Barvy a popisky zůstávají; kdo si je potom zmenší, tomu to zůstane.
  if (!uzRozdeleno && !jenZalozena && zname < 4) {
    const overrides = { ...kRozdeleni.overrides };
    for (const id of DLAZDICE_DENNI_PRACE) {
      const o = overrides[id];
      if (o) overrides[id] = { ...o, w: 1, h: 2, x: undefined, y: undefined };
    }
    kRozdeleni = { ...kRozdeleni, overrides };
  }
  // Verze 8: dlaždice Sklep přes celou šířku, ať jsou vidět všechny tanky.
  // Verze 9: totéž Rozvoz — ukazuje, co naložit na další závoz.
  // Verze 11: dlaždice, které odešly z úvodní stránky, zase běžná velikost.
  if (!uzRozdeleno && !jenZalozena && zname < 11) {
    const overrides = { ...kRozdeleni.overrides };
    for (const id of Z_UVODU_NA_DALSI) {
      const o = overrides[id];
      if (o) overrides[id] = { ...o, w: 1, h: 1, x: undefined, y: undefined };
    }
    kRozdeleni = { ...kRozdeleni, overrides };
  }
  // Verze 12: přehled tanků a „co naložit" mají vlastní dlaždice
  // (od verze 15/16 jsou přehledy okna nahoře na ploše, mimo dlaždice);
  // Sklep a Rozvoz jsou zase obyčejné.
  // Verze 13/14: přehledové dlaždice dostanou svoje pozadí (BARVA_PREHLEDU).
  if (!uzRozdeleno && !jenZalozena && zname < 14) {
    const overrides = { ...kRozdeleni.overrides };
    for (const [id, barva] of Object.entries(BARVA_PREHLEDU) as [TileId, string][]) {
      const o = overrides[id];
      if (o) overrides[id] = { ...o, color: barva };
    }
    kRozdeleni = { ...kRozdeleni, overrides };
  }
  if (!uzRozdeleno && !jenZalozena && zname < 12) {
    const overrides = { ...kRozdeleni.overrides };
    for (const id of ['cellar', 'orders_zavoz'] as TileId[]) {
      const o = overrides[id];
      if (o) overrides[id] = { ...o, w: 1, h: 1, x: undefined, y: undefined };
    }
    kRozdeleni = { ...kRozdeleni, overrides };
  }

  // Verze 19: Nakládka závoz z plochy jednou dolů — kdo ji chce, přidá si ji
  // (a pak už zůstane, protože značka verze se uloží).
  if (!uzRozdeleno && !jenZalozena && zname < 19) {
    kRozdeleni = { ...kRozdeleni, pages: kRozdeleni.pages.map((p) => p.filter((id) => id !== 'nakladka')) };
  }

  // Dlaždice, které přibyly až přeskládáním (třeba nové přehledové dlaždice),
  // ještě nemají velikost ani barvu — doplní se stejně jako výš.
  const chybi = kRozdeleni.pages.flat().filter((id) => !kRozdeleni.overrides[id]);
  if (chybi.length > 0) {
    const overrides = { ...kRozdeleni.overrides };
    chybi.forEach((id, i) => {
      const vel = DEFAULT_SIZE[id as Page];
      overrides[id] = { w: vel?.w ?? DEFAULT_W, h: vel?.h ?? DEFAULT_H, color: defaultColorFor(id, fallbackIdx + i) };
    });
    kRozdeleni = { ...kRozdeleni, overrides };
  }

  const vysledek = ensureTrailingEmptyPage(ensurePositions(kRozdeleni, cols));
  // Výchozí plocha správce: na co uživatel nemá právo, tam nezůstane prázdné místo —
  // dlaždice zespodu se posunou na uvolněná místa (majitel 19. 10. 2026: „ne prázdné
  // místo, ale posuň dlaždice ze spodu na jejich místo“). Správce, který vidí všechno,
  // zůstává přesně tak, jak to má.
  if (zVychozi) {
    const videt = new Set(vysledek.pages[0] ?? []);
    if (VYCHOZI_PLOCHA.pages[0].some((id) => !videt.has(id as TileId))) return vyrovnejStranku(vysledek, 0, cols);
  }
  return vysledek;
}

// ── Přehled nakládky na ploše z Rozvozu ─────────────────────────────────────
// Z provozu 28. 9. 2026: „dej možnost do závozu dát tam zaškrtávací pole
// přidat přehled na plochu." Rozvoz nemá v ruce celé rozložení plochy (to
// skládá HomeScreen podle práv), proto jen uloží POŽADAVEK do home_layout
// a plocha ho při dalším otevření provede a smaže (pouzijPozadavekNakladky).
export const NAKLADKA_ID: TileId = 'nakladka';
export type PozadavekNakladky = 'pridat' | 'odebrat';

/** Je přehled nakládky na ploše (nebo o to už někdo požádal)? */
export function jeNakladkaNaPlose(raw: unknown): boolean {
  const hl = (raw ?? {}) as { pages?: unknown; nakladkaPozadavek?: unknown };
  if (hl.nakladkaPozadavek === 'pridat') return true;
  if (hl.nakladkaPozadavek === 'odebrat') return false;
  return Array.isArray(hl.pages) && (hl.pages as unknown[]).some((p) => Array.isArray(p) && p.includes(NAKLADKA_ID));
}

/**
 * Zavře řádky stránky, které po odebrané dlaždici zůstaly ÚPLNĚ prázdné:
 * dlaždice pod nimi posune nahoru. Nic jiného nemění — sloupec, pořadí ani
 * mezery jinde na stránce.
 *
 * Schválně NEpoužívá `vyrovnejStranku`. Ta skládá dlaždice znovu podle počtu
 * sloupců obrazovky, jenže uložené rozložení je JEDNO pro telefon (9 sloupců)
 * i počítač (18) a požadavek z Rozvozu provede to zařízení, které otevře
 * plochu první. Srovnání na 18 sloupců by rozházelo plochu poskládanou na
 * telefonu. Posun o celé řádky na počtu sloupců nezávisí.
 *
 * Když některá dlaždice na stránce pozici nemá, nedá se říct, které řádky
 * jsou volné — pak se nemění nic (nehádat).
 */
function zavriRadkyPoDlazdici(layout: HomeLayout, pageIndex: number, odRadku: number, vyska: number): HomeLayout {
  const rozsahy: { id: TileId; y: number; h: number }[] = [];
  for (const id of layout.pages[pageIndex] ?? []) {
    const o = layout.overrides[id];
    if (typeof o?.y !== 'number') return layout;
    rozsahy.push({ id, y: o.y, h: Math.max(MIN_H, o.h ?? DEFAULT_H) });
  }
  const prazdne: number[] = [];
  for (let r = odRadku; r < odRadku + vyska; r++) {
    if (!rozsahy.some((t) => t.y <= r && r < t.y + t.h)) prazdne.push(r);
  }
  if (prazdne.length === 0) return layout;
  const overrides = { ...layout.overrides };
  for (const t of rozsahy) {
    const posun = prazdne.filter((r) => r < t.y).length;
    if (posun > 0) overrides[t.id] = { ...overrides[t.id], y: t.y - posun };
  }
  return { ...layout, overrides };
}

/**
 * Provede požadavek z Rozvozu.
 *
 * „Přidat" dá dlaždici na první stránku a OSTATNÍ NECHÁ, KDE JSOU. Dřív jim
 * zahodilo pozice a stránku seřadilo znovu shora dolů (28. 9. 2026, kdy byla
 * nakládka velká dlaždice nahoře a nesměla se odsunout pod ostatní). Od
 * 29. 9. je to ale okno NAD dlaždicemi — na tom, kde dlaždice v mřížce leží,
 * mimo úpravu plochy nezáleží — a přeskládání jen rozházelo plochu, kterou si
 * člověk srovnal. Dlaždice si najde první volné místo (ensurePositions).
 *
 * „Odebrat" ji z plochy sundá, ale NEschová — jde si ji zase přidat. Řádky,
 * které na stránce zabírala jen ona, se zavřou (zavriRadkyPoDlazdici) — jinak
 * by po ní zůstala díra (1. 12. 2026: dva prázdné řádky nad dlaždicemi).
 * Stojí-li vedle ní v řádku jiná dlaždice, nehýbe se nic.
 */
export function pouzijPozadavekNakladky(layout: HomeLayout, pozadavek: PozadavekNakladky): HomeLayout {
  const kde = layout.pages.map((p) => p.includes(NAKLADKA_ID));
  const bez = layout.pages.map((p) => p.filter((id) => id !== NAKLADKA_ID));
  if (pozadavek === 'odebrat') {
    let vysledek: HomeLayout = { ...layout, pages: bez };
    const byla = layout.overrides[NAKLADKA_ID];
    if (typeof byla?.y === 'number') {
      const odRadku = byla.y;
      const vyska = Math.max(MIN_H, byla.h ?? DEFAULT_H);
      kde.forEach((naStrance, i) => { if (naStrance) vysledek = zavriRadkyPoDlazdici(vysledek, i, odRadku, vyska); });
    }
    return vysledek;
  }
  // Už na ploše je — zaškrtnutí podruhé nesmí s ničím hnout.
  if (kde.some(Boolean)) return layout;
  const pages = [[NAKLADKA_ID, ...(bez[0] ?? [])], ...bez.slice(1)];
  const vel = DEFAULT_SIZE.nakladka ?? { w: 3, h: 2 };
  const overrides = {
    ...layout.overrides,
    [NAKLADKA_ID]: {
      ...(layout.overrides[NAKLADKA_ID] ?? { color: defaultColorFor(NAKLADKA_ID, 0) }),
      w: vel.w, h: vel.h, x: undefined, y: undefined,
    },
  };
  return { ...layout, pages, overrides, hidden: layout.hidden.filter((id) => id !== NAKLADKA_ID) };
}

/** Kdy a jak se „Přehled na plochu" naposledy přepnul (ukládá se do home_layout). */
export type ZmenaNakladky = { co: PozadavekNakladky; kdy: string };

/**
 * Co se zapíše do home_layout, když člověk v Rozvozu přepne „Přehled na
 * plochu": požadavek pro plochu a STOPA, kdy se to stalo.
 *
 * Stopa je tu kvůli 1. 12. 2026 („Proč mi zmizelo co naložit?"): okno z plochy
 * zmizelo, uložené rozložení vypadalo přesně jako po odškrtnutí — ale kdy a na
 * kterém zařízení se to stalo, nešlo zjistit, protože to appka nikam nepsala.
 * Požadavek plocha po provedení smaže, stopa zůstává.
 */
export function zmenaNakladkyNaPlose(chci: boolean, ted: Date): { nakladkaPozadavek: PozadavekNakladky; nakladkaZmena: ZmenaNakladky } {
  const co: PozadavekNakladky = chci ? 'pridat' : 'odebrat';
  return { nakladkaPozadavek: co, nakladkaZmena: { co, kdy: ted.toISOString() } };
}

/**
 * Přepnutí „Přehled na plochu" v Rozvozu: zaškrtnutí projde hned, odškrtnutí
 * se napřed zeptá (`potvrd`). Vrací, co zapsat do home_layout, nebo `null`,
 * když si to člověk rozmyslel — pak se nesmí změnit nic.
 *
 * Pole je hned vedle „Skrýt zavezené" a výsledek (okno zmizí z JINÉ obrazovky)
 * dřív ohlásila jen krátká hláška, takže se dalo odškrtnout omylem a nevědět
 * o tom.
 */
export async function prepniPrehledNakladky(
  chci: boolean,
  o: { potvrd: () => Promise<boolean>; ted: Date },
): Promise<ReturnType<typeof zmenaNakladkyNaPlose> | null> {
  if (!chci && !(await o.potvrd())) return null;
  return zmenaNakladkyNaPlose(chci, o.ted);
}

export async function saveHomeLayout(userId: string, layout: HomeLayout): Promise<void> {
  // `userId` se dřív používalo přímo pro dotaz — teď ho za appku zjišťuje
  // queueHomeLayoutPatch (vždy podle AKTUÁLNĚ přihlášeného uživatele), ale
  // parametr zůstává v signatuře, ať volající kód nemusí měnit (a ať volání
  // nejde omylem použít bez přihlášení).
  void userId;
  queueHomeLayoutPatch({
    ...layout,
    countdowns: getCountdowns(),
    notes: getHomeNotes(),
  });
}

/** Přidá další slot do spodní lišty (výchozí 'home', uživatel si ho pak přenastaví). */
export function addDockSlot(layout: HomeLayout): HomeLayout {
  if (layout.dock.length >= MAX_DOCK) return layout;
  return { ...layout, dock: [...layout.dock, 'home'] };
}

/** Odebere slot spodní lišty — lišta musí mít vždy aspoň MIN_DOCK slotů. */
export function removeDockSlot(layout: HomeLayout, index: number): HomeLayout {
  if (layout.dock.length <= MIN_DOCK) return layout;
  return { ...layout, dock: layout.dock.filter((_, i) => i !== index) };
}

/**
 * Prohodí slot spodní lišty se sousedním (doleva/doprava) — jediný způsob,
 * jak přeřadit pořadí, byl dřív přenastavit obsah obou rozbalovacích menu
 * ručně. Na kraji (první doleva, poslední doprava) se nic neděje.
 */
export function moveDockSlot(layout: HomeLayout, index: number, smer: 'doleva' | 'doprava'): HomeLayout {
  const cil = smer === 'doleva' ? index - 1 : index + 1;
  if (cil < 0 || cil >= layout.dock.length) return layout;
  const dock = [...layout.dock];
  [dock[index], dock[cil]] = [dock[cil], dock[index]];
  return { ...layout, dock };
}

/**
 * Přebarví všechny dlaždice s definovanou kategorií (viz PAGE_CATEGORY) na
 * barvu jejich kategorie — i ty, co už mají uloženou VLASTNÍ barvu (na
 * rozdíl od `defaultColorFor`, která se použije jen když barva chybí úplně).
 * Spouští se ručně tlačítkem v edit módu ("Sjednotit barvy"), ne
 * automaticky — jinak by přepisovala barvu i tomu, kdo si dlaždici schválně
 * přebarvil jinak. Skupinové dlaždice (grp_*) se nechávají beze změny,
 * protože můžou mít členy z různých kategorií. Dlaždice bez kategorie
 * (FALLBACK_CYCLE) se taky nechávají beze změny.
 */
export function unifyColorsByCategory(layout: HomeLayout): HomeLayout {
  const overrides = { ...layout.overrides };
  let changed = false;
  layout.pages.flat().forEach((id) => {
    if (isGroupId(id)) return;
    const category = PAGE_CATEGORY[id as Page];
    if (!category) return;
    const color = CATEGORY_COLOR[category];
    if (overrides[id]?.color === color) return;
    overrides[id] = { ...overrides[id], color };
    changed = true;
  });
  return changed ? { ...layout, overrides } : layout;
}

/** Přidá prázdnou stránku na konec. */
export function addPage(layout: HomeLayout): HomeLayout {
  return { ...layout, pages: [...layout.pages, []] };
}

/**
 * Garantuje, že poslední stránka je vždy prázdná (styl Android launcheru) —
 * kamkoliv doděláš dlaždici, hned za ní čeká další volná plocha k zaplnění.
 * Jen PŘIDÁVÁ prázdnou stránku, když se ta poslední zaplní — nikdy žádnou
 * neruší/neslučuje (i ručně přidaná stránka přes "Přidat stránku" má zůstat,
 * jinak by ji `persist` o zlomek vteřiny později zase smazal). Volá se v
 * `getHomeLayout` (při načtení) i v `persist` po každé změně (HomeScreen.tsx).
 */
export function ensureTrailingEmptyPage(layout: HomeLayout): HomeLayout {
  let pages = layout.pages;
  if (pages.length === 0) pages = [[]];
  if (pages[pages.length - 1].length > 0) pages = [...pages, []];
  return pages === layout.pages ? layout : { ...layout, pages };
}

/** Smaže stránku a její dlaždice přesune do předchozí (nebo první, pokud mazaná je 0.). Poslední stránka nejde smazat. */
export function removePage(layout: HomeLayout, pageIndex: number): HomeLayout {
  if (layout.pages.length <= 1) return layout;
  const pages = layout.pages.map((p) => [...p]);
  const [removed] = pages.splice(pageIndex, 1);
  const mergeInto = Math.max(0, pageIndex - 1);
  pages[mergeInto] = [...pages[mergeInto], ...removed];
  return { ...layout, pages };
}

/** Přesune dlaždici (nebo skupinu) na jinou stránku (na konec cílové stránky). */
export function moveTileToPage(layout: HomeLayout, tileId: TileId, targetPageIndex: number): HomeLayout {
  if (!layout.pages[targetPageIndex]) return layout;
  const pages = layout.pages.map((p) => p.filter((id) => id !== tileId));
  pages[targetPageIndex] = [...pages[targetPageIndex], tileId];
  return { ...layout, pages };
}

/**
 * Přesun dlaždice na JINOU STRÁNKU a rovnou na konkrétní buňku — pro tažení
 * přes okraj obrazovky (viz HomeScreen.tsx). Musí to být jeden krok: kdyby se
 * volalo moveTileToPage a moveTileToCell zvlášť, druhé volání by dostalo
 * layout bez té první změny a dlaždice by skončila na staré pozici.
 *
 * Pozice se z původní stránky nepřenáší — na nové stránce může být obsazená,
 * a padnout „někam pod sebe" je horší než padnout tam, kam ukazuje prst.
 */
export function moveTileToPageCell(
  layout: HomeLayout,
  id: TileId,
  targetPageIndex: number,
  targetX: number,
  targetY: number,
  cols: number,
): HomeLayout {
  if (!layout.pages[targetPageIndex]) return layout;
  const soucasnaStranka = layout.pages.findIndex((p) => p.includes(id));
  if (soucasnaStranka < 0) return layout;
  const naStrance = soucasnaStranka === targetPageIndex
    ? layout
    : moveTileToPage(layout, id, targetPageIndex);
  // Přednost má UHÝBÁNÍ: dlaždice, které stojí v cestě, se posunou stranou a
  // tažená sedne přesně tam, kam člověk mířil. Výměna zůstává jako záloha pro
  // případ, že se pro některou uhýbající nenajde volné místo (nacpaná plocha)
  // — pak je prohození pořád lepší než „nestalo se nic".
  return (
    uvolniMisto(naStrance, id, targetX, targetY, cols)
    ?? moveTileToCell(naStrance, id, targetX, targetY, cols)
  );
}

/** Strana, ke které se dlaždice při tažení dostala. */
export type OkrajTazeni = 'vlevo' | 'vpravo' | null;

/** Jak široký je u okraje pruh, který spustí přepnutí stránky (px). */
export const SIRKA_OKRAJE_PX = 56;

/**
 * U kterého okraje mřížky prst právě je? Tohle je celý vzorec pro přesun
 * dlaždice mezi stránkami tažením — držíš ji u kraje a stránky se přetáčejí,
 * jako na ploše Androidu.
 */
export function okrajProPrepnuti(
  clientX: number,
  rect: { left: number; right: number },
  sirkaZony: number = SIRKA_OKRAJE_PX,
): OkrajTazeni {
  if (clientX <= rect.left + sirkaZony) return 'vlevo';
  if (clientX >= rect.right - sirkaZony) return 'vpravo';
  return null;
}

/**
 * Index stránky po přetočení. Na koncích se zastaví — dokola to schválně
 * nejde: při tažení by se dlaždice po dosažení poslední stránky vrátila na
 * první a člověk by ztratil přehled, kde vlastně je.
 */
export function dalsiStranka(soucasny: number, smer: OkrajTazeni, pocetStranek: number): number {
  if (!smer) return soucasny;
  const posun = smer === 'vpravo' ? 1 : -1;
  return Math.max(0, Math.min(pocetStranek - 1, soucasny + posun));
}

/** Schová dlaždici (nebo skupinu vč. všech členů) z mřížky — modul zůstává dostupný jinde, jen nezabírá místo v launcheru. */
export function hideTile(layout: HomeLayout, tileId: TileId): HomeLayout {
  const pages = layout.pages.map((p) => p.filter((id) => id !== tileId));
  return { ...layout, pages, hidden: [...layout.hidden, tileId] };
}

/** Vrátí schovanou dlaždici zpátky na konec první stránky. */
export function unhideTile(layout: HomeLayout, tileId: TileId): HomeLayout {
  const pages = layout.pages.map((p, i) => (i === 0 ? [...p, tileId] : p));
  return { ...layout, pages, hidden: layout.hidden.filter((id) => id !== tileId) };
}

/** Přidá dosud neumístěnou dlaždici (schovanou, z EXTRA_NAV registru nebo vlastní odpočet) na danou stránku. */
export function addTile(layout: HomeLayout, tileId: TileId, pageIndex: number): HomeLayout {
  if (!layout.pages[pageIndex]) return layout;
  const pages = layout.pages
    .map((p) => p.filter((id) => id !== tileId))
    .map((p, i) => (i === pageIndex ? [...p, tileId] : p));
  return { ...layout, pages, hidden: layout.hidden.filter((id) => id !== tileId) };
}

/** Sloučí dvě samostatné dlaždice do nové skupiny na místě `bId`; skupina zdědí barvu/velikost `bId`. */
export function mergeTiles(layout: HomeLayout, aId: Page, bId: Page, pageIndex: number): HomeLayout {
  if (aId === bId || !layout.pages[pageIndex]) return layout;
  const groupId: GroupId = `grp_${Math.random().toString(36).slice(2, 10)}`;
  const pages = layout.pages.map((p, i) => {
    const withoutA = p.filter((id) => id !== aId);
    if (i !== pageIndex) return withoutA;
    return withoutA.map((id) => (id === bId ? groupId : id));
  });
  const bOverride = layout.overrides[bId];
  return {
    ...layout,
    pages,
    groups: { ...layout.groups, [groupId]: { memberIds: [aId, bId] } },
    overrides: {
      ...layout.overrides,
      [groupId]: {
        label: 'Skupina', color: bOverride?.color ?? 'coral', w: bOverride?.w ?? 1, h: bOverride?.h ?? 1,
        ...(typeof bOverride?.x === 'number' && typeof bOverride?.y === 'number' ? { x: bOverride.x, y: bOverride.y } : {}),
      },
    },
  };
}

/** Přidá další samostatnou dlaždici do už existující skupiny. */
export function addToGroup(layout: HomeLayout, groupId: GroupId, tileId: Page): HomeLayout {
  const group = layout.groups[groupId];
  if (!group || group.memberIds.includes(tileId)) return layout;
  const pages = layout.pages.map((p) => p.filter((id) => id !== tileId));
  return { ...layout, pages, groups: { ...layout.groups, [groupId]: { memberIds: [...group.memberIds, tileId] } } };
}

/** Vyjme jednu dlaždici ze skupiny zpátky na stránku, kde skupina sedí. Skupina se 2 → 1 členem se sama zruší. */
export function removeFromGroup(layout: HomeLayout, groupId: GroupId, tileId: Page): HomeLayout {
  const group = layout.groups[groupId];
  if (!group) return layout;
  const remaining = group.memberIds.filter((id) => id !== tileId);
  if (remaining.length === group.memberIds.length) return layout;
  if (remaining.length <= 1) return deleteGroup(layout, groupId);
  const pageIndex = layout.pages.findIndex((p) => p.includes(groupId));
  if (pageIndex < 0) return layout;
  const pages = layout.pages.map((p, i) => (i === pageIndex ? [...p, tileId] : p));
  return { ...layout, pages, groups: { ...layout.groups, [groupId]: { memberIds: remaining } } };
}

/** Zruší skupinu úplně — všichni členi se vrátí na stránku, kde skupina sedí. */
export function deleteGroup(layout: HomeLayout, groupId: GroupId): HomeLayout {
  const group = layout.groups[groupId];
  if (!group) return layout;
  const pages = layout.pages.map((p) => p.flatMap((id) => (id === groupId ? group.memberIds : [id])));
  const groups = { ...layout.groups };
  delete groups[groupId];
  const overrides = { ...layout.overrides };
  delete overrides[groupId];
  return { ...layout, pages, groups, overrides };
}
