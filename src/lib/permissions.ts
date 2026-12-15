import { BarChart3, Bell, BookOpen, ClipboardList, Package as PackageIcon, PartyPopper, PenLine, Settings, ShoppingCart, Tag, Truck, Warehouse, type LucideIcon } from 'lucide-react';
import { IkonaSud, IkonaVycep } from '../components/ikony';
import { uloz } from './uloziste';

export type ModuleKey =
  | 'dashboard'
  | 'entry'
  | 'orders'
  | 'zavoz'
  | 'stock'
  | 'cellar'
  | 'kegging'
  | 'inventory'
  | 'catalogs'
  | 'vycepy'
  | 'reminders'
  | 'akce'
  | 'pricelist'
  | 'app_settings';

// Moduly Kniha jízd, Sanitační řád (HACCP), Sklo/etikety/podtáčky, Exkurze a Pivovarská bible zmizely
// z aplikace 15. 12. 2026 (zdrojáky v archiv/, viz archiv/README.md). Práva uložená u uživatelů s těmito
// klíči zůstávají v databázi beze změny (běžná úprava práv je přenáší dál, přepíše je jen použití předvolby
// role nebo „vše povolit“), takže po návratu modulu se většinou nemusí nic znovu nastavovat.

export type ModuleAccess = {
  view: boolean;
  edit: boolean;
};

export type UserPermissions = Record<ModuleKey, ModuleAccess> & {
  /** Viz vidiMesicniUklid() níž. Chybí = zobrazuje se (dřívější chování). */
  mesicni_uklid?: boolean;
};

/**
 * Zobrazuje se tomuhle uživateli okno „Měsíční úklid stáčečky/lahve"
 * v posledním týdnu měsíce (a červená dlaždice na ploše)? Určuje admin
 * v Uživatelé → Práva. Z provozu 28. 9. 2026: „já jako admin určím, komu
 * se to zobrazí."
 *
 * Platí i pro adminy — ani majiteli se to nemusí ukazovat. Kdo nastavení
 * nemá (všichni před touto změnou), okno vidí dál.
 */
export function vidiMesicniUklid(rawPermissionsJson?: unknown): boolean {
  if (!rawPermissionsJson || typeof rawPermissionsJson !== 'object') return true;
  return (rawPermissionsJson as { mesicni_uklid?: unknown }).mesicni_uklid !== false;
}

export const MODULE_DEFINITIONS: { id: ModuleKey; label: string; icon: LucideIcon; desc: string }[] = [
  { id: 'dashboard', label: 'Sklad', icon: BarChart3, desc: 'Přehled týdnů, zásoby piv na skladě, vyčerpání a STK vozidel.' },
  { id: 'entry', label: 'Zápis výroby (Stáčení & Prodejna)', icon: PenLine, desc: 'Moduly pro stáčení piv, převod na prodejnu, vydání řidičům a odpisy.' },
  { id: 'orders', label: 'Objednávky & Kalendář týdnů', icon: ShoppingCart, desc: 'Příjem objednávek hospod, zadávání počtů sudů a lahví.' },
  { id: 'zavoz', label: 'Rozvoz & Trasy', icon: Truck, desc: 'Plánování tras rozvozu piva k zákazníkům a historie tras podle dnů.' },
  { id: 'stock', label: 'Skladové zásoby (Detail)', icon: PackageIcon, desc: 'Podrobný přehled počtu sudů a lahví na skladě podle šarží.' },
  { id: 'cellar', label: 'Sklep', icon: Warehouse, desc: 'Kvasné tanky CCT, ležácké tanky 1-8, sanitace a plánovač zrání.' },
  { id: 'kegging', label: 'Stáčení piva & Historie', icon: IkonaSud, desc: 'Evidence stočeného piva z tanků do KEG sudů a lahví.' },
  { id: 'inventory', label: 'Měsíční inventura skladu', icon: ClipboardList, desc: 'Fyzické počítání zásob na začátku a konci měsíce, manka a přebytky.' },
  { id: 'catalogs', label: 'Číselníky (Piva, Obaly, Odběratelé)', icon: BookOpen, desc: 'Katalog piv, cen obalů, seznam odběratelů a evidence vozidel.' },
  { id: 'vycepy', label: 'Výčepy & Rezervace zařazení', icon: IkonaVycep, desc: 'Evidence výčepních zařízení, kontrola čistoty, sanitací a kalendář rezervací.' },
  // Klíč 'reminders' zůstává — je uložený v oprávněních uživatelů a přejmenovat
  // ho by znamenalo migrovat data. Obrazovka už ale samostatná není: upozornění
  // se zadávají u poznámky (19. 9. 2026), takže popis mluví o tom, co se tím
  // opravdu povoluje.
  { id: 'reminders', label: 'Poznámky a upozornění', icon: Bell, desc: 'Poznámky s upozorněním (na ploše nebo po přihlášení).' },
  { id: 'akce', label: 'Akce & Výjezdní prodej', icon: PartyPopper, desc: 'Plánování výjezdních akcí, rozvoz piva a naskladnění neprodaných kusů.' },
  { id: 'pricelist', label: 'Ceník pivovaru', icon: Tag, desc: 'Ceník piva pro odběratele, velkoobchodní i maloobchodní ceny.' },
  { id: 'app_settings', label: 'Aplikace & Nastavení', icon: Settings, desc: 'Instalace aplikace, přizpůsobení menu a nastavení vzhledu.' },
];

export const DEFAULT_FULL_PERMISSIONS: UserPermissions = {
  dashboard: { view: true, edit: true },
  entry: { view: true, edit: true },
  orders: { view: true, edit: true },
  zavoz: { view: true, edit: true },
  stock: { view: true, edit: true },
  cellar: { view: true, edit: true },
  kegging: { view: true, edit: true },
  inventory: { view: true, edit: true },
  catalogs: { view: true, edit: true },
  vycepy: { view: true, edit: true },
  reminders: { view: true, edit: true },
  akce: { view: true, edit: true },
  pricelist: { view: true, edit: true },
  app_settings: { view: true, edit: true },
};

/**
 * Výchozí práva pro uživatele, u kterého modul v uložených právech CHYBÍ:
 * zpětná kompatibilita — chybějící modul se bere jako povolený.
 */
const VYCHOZI_ULOZENA: UserPermissions = DEFAULT_FULL_PERMISSIONS;

// Rychlé předvolby rolí
export const PRESET_ROLES: { name: string; permissions: UserPermissions }[] = [
  {
    name: 'Administrátor (Plný přístup ke všemu)',
    permissions: DEFAULT_FULL_PERMISSIONS,
  },
  {
    name: 'Šéf / Vedení (Plný přístup ke všemu)',
    permissions: DEFAULT_FULL_PERMISSIONS,
  },
  {
    name: 'Sládek (Plný přístup ke všemu)',
    permissions: DEFAULT_FULL_PERMISSIONS,
  },
  {
    name: 'Výroba (Omezený přístup)',
    permissions: {
      dashboard: { view: true, edit: true },
      entry: { view: true, edit: true },
      orders: { view: true, edit: false },
      zavoz: { view: false, edit: false },
      stock: { view: true, edit: true },
      cellar: { view: true, edit: true },
      kegging: { view: true, edit: true },
      inventory: { view: true, edit: true },
      catalogs: { view: true, edit: false },
      vycepy: { view: true, edit: true },
      reminders: { view: true, edit: true },
      akce: { view: false, edit: false },
      pricelist: { view: true, edit: false },
      app_settings: { view: false, edit: false },
    },
  },
  {
    name: 'Obchod / Prodej (Obchodní přístup)',
    permissions: {
      dashboard: { view: true, edit: false },
      entry: { view: true, edit: false },
      orders: { view: true, edit: true },
      zavoz: { view: true, edit: true },
      stock: { view: true, edit: false },
      cellar: { view: false, edit: false },
      kegging: { view: false, edit: false },
      inventory: { view: false, edit: false },
      catalogs: { view: true, edit: true },
      vycepy: { view: true, edit: true },
      reminders: { view: true, edit: true },
      akce: { view: true, edit: true },
      pricelist: { view: true, edit: true },
      app_settings: { view: false, edit: false },
    },
  },
  {
    // Řidič vozí a zapisuje závoz — do sklepa, inventury ani do stáčení
    // nesahá. Dřív se mu muselo naklikat devatenáct modulů ručně a snadno
    // mu zůstalo víc, než měl mít.
    name: 'Řidič (Závoz)',
    permissions: {
      dashboard: { view: true, edit: false },
      entry: { view: false, edit: false },
      // Objednávky vidí (co veze), ale nezakládá je.
      orders: { view: true, edit: false },
      zavoz: { view: true, edit: true },
      stock: { view: true, edit: false },
      cellar: { view: false, edit: false },
      kegging: { view: false, edit: false },
      inventory: { view: false, edit: false },
      // Odběratelé a kontakty — musí vědět, kam veze a komu zavolat.
      catalogs: { view: true, edit: false },
      // Výčepy odváží a přiváží zpátky, takže je i zapisuje.
      vycepy: { view: true, edit: true },
      reminders: { view: true, edit: true },
      akce: { view: true, edit: false },
      pricelist: { view: false, edit: false },
      app_settings: { view: false, edit: false },
    },
  },
  {
    name: 'Vlastní nastavení práv (Kombinuji manuálně)',
    permissions: {
      dashboard: { view: true, edit: false },
      entry: { view: false, edit: false },
      orders: { view: false, edit: false },
      zavoz: { view: false, edit: false },
      stock: { view: false, edit: false },
      cellar: { view: false, edit: false },
      kegging: { view: false, edit: false },
      inventory: { view: false, edit: false },
      catalogs: { view: false, edit: false },
      vycepy: { view: false, edit: false },
      reminders: { view: true, edit: true },
      akce: { view: false, edit: false },
      pricelist: { view: false, edit: false },
      app_settings: { view: false, edit: false },
    },
  },
];

/**
 * Která obrazovka patří pod který modul oprávnění.
 *
 * JEDINÝ zdroj pravdy. Dřív existovala tahle mapa TŘIKRÁT (Layout.tsx,
 * AppSettingsScreen.tsx, HomeScreen.tsx) a kopie se rozešly:
 *   • „concentration" jednou pod „cellar", jinde pod „entry"
 *   • „depozitar" v jedné kopii CHYBĚL úplně — a protože se chybějící klíč
 *     vyhodnocuje jako „povoleno všem", zobrazoval se i lidem bez práv
 * Uživatel tak viděl modul v jednom seznamu a v druhém ne.
 *
 * Pozn.: klíč, který tu chybí, se považuje za veřejný — proto sem patří
 * všechny obrazovky, které mají být za právy.
 */
// `hlaseni` tu SCHVÁLNĚ NENÍ: hlášení může vyhlásit každý (rozhodnutí
// majitele, 18. 9. 2026). Když někomu bouší varna nebo se mění závoz, nemá
// čekat, až mu někdo dá právo. Důvod je i v BEZ_MODULU_ZAMERNE
// v pravidlaObrazovek.test.ts, ať to nevypadá jako opomenutí.
export const PAGE_TO_MODULE: Record<string, ModuleKey> = {
  dashboard: 'dashboard',
  // Měsíční export čte zápisy stáčení a výdeje — spadá pod stejný modul
  // jako ony, aby ho neviděl někdo, kdo na ta data nemá právo.
  export_excel: 'entry',
  // Import z Excelu zapisuje do stejných tabulek jako ruční zápis (zatím
  // stáčení lahví) — stejný modul, stejné právo jako u ručního zápisu.
  import_excel: 'entry',
  kegging: 'entry',
  bottling: 'entry',
  orders_entry: 'entry',
  fasovani: 'entry',
  prodejna: 'entry',
  writeoffs: 'entry',
  orders: 'orders',
  orders_detail: 'orders',
  orders_celkem: 'orders',
  male_sudy: 'orders',
  rozbor: 'stock',
  orders_zavoz: 'zavoz',
  nakladka: 'zavoz',
  zavoz: 'zavoz',
  stock: 'stock',
  stock_pohyby: 'stock',
  inventory: 'inventory',
  // Audity kontrolují hlavně sklad a inventuru — kdo nevidí Inventuru,
  // neuvidí ani Audit. Diagnostika a historie změn uvnitř jsou jen pro admina.
  audit: 'inventory',
  concentration: 'cellar',
  cellar: 'cellar',
  history: 'cellar',
  places: 'catalogs',
  beers: 'catalogs',
  packages: 'catalogs',
  vehicles: 'catalogs',
  depozitar: 'catalogs',
  bottling_needs: 'catalogs',
  pricelist: 'pricelist',
  vycepy: 'vycepy',
  app_settings: 'app_settings',
  akce: 'akce',
  reminders: 'reminders',
  notes: 'reminders',
};

export function getUserPermissions(userId: string, rawPermissionsJson?: any): UserPermissions {
  const localKey = `user_permissions_${userId}`;
  try {
    if (rawPermissionsJson && typeof rawPermissionsJson === 'object') {
      return { ...VYCHOZI_ULOZENA, ...rawPermissionsJson };
    }
    const saved = localStorage.getItem(localKey);
    if (saved) return { ...VYCHOZI_ULOZENA, ...JSON.parse(saved) };
  } catch {
    // fallback to full permissions
  }
  return VYCHOZI_ULOZENA;
}

export function saveUserPermissions(userId: string, permissions: UserPermissions) {
  const localKey = `user_permissions_${userId}`;
  uloz(localKey, JSON.stringify(permissions));
}

export function canUserView(userRole: string | undefined, userId: string | undefined, module: ModuleKey, userPermissions?: UserPermissions): boolean {
  const role = (userRole || '').toLowerCase().trim();
  if (role === 'admin' || role === 'sef' || role === 'sladek' || role === 'boss' || role === 'manager') return true;
  if (!userId) return true;

  const perms = userPermissions ?? getUserPermissions(userId);
  return perms[module]?.view ?? true;
}

export function canUserEdit(userRole: string | undefined, userId: string | undefined, module: ModuleKey, userPermissions?: UserPermissions): boolean {
  const role = (userRole || '').toLowerCase().trim();
  if (role === 'admin' || role === 'sef' || role === 'sladek' || role === 'boss' || role === 'manager') return true;
  if (!userId) return true;

  const perms = userPermissions ?? getUserPermissions(userId);
  return perms[module]?.edit ?? true;
}
