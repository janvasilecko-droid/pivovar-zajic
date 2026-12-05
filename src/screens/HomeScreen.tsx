// Domovská obrazovka appky — přizpůsobitelný dlaždicový launcher (styl
// Windows Phone / Nokia Lumia): pořadí, velikost a barva dlaždic i barevné
// pozadí jde v "Upravit rozložení" módu měnit a ukládá se per uživatel
// (profiles.home_layout), takže se to synchronizuje napříč zařízeními.
// Výjimka nad dlaždicemi: upozornění na STK/dálniční známku vozidel —
// zobrazuje se jen komu je nastaveno (Uživatelé → "Dostává upozornění na
// vozidla") a musí ho jednou potvrdit, pak zmizí (dokud se stav nezmění).
import { lazy, Suspense, useEffect, useMemo, useState, useRef, type ComponentType } from 'react';
import { CalendarX2, CloudUpload, Download, Check, ChevronLeft, ChevronRight, Lightbulb, LogOut, Palette, Plus, AlarmClockPlus, SlidersHorizontal, Trash2, TriangleAlert, X, Truck, ClipboardList, MessageCircle, PlusCircle, Snowflake, FlaskConical, CalendarDays, BarChart3, TrendingDown, GlassWater, BookOpen, Droplet, Car, FileText, ClipboardCheck, Shield, Store, Receipt, MapPin, Beer as BeerIcon, Tag, Sparkles, Compass, ArrowLeftRight, StickyNote, AlarmClock, Play, Pause, RotateCcw, Pin, Flame, Settings, LayoutGrid, ArrowUpDown, Scissors, Wind } from 'lucide-react';
import { NAV, EXTRA_NAV, type Page, type NavItem } from '../components/Layout';
import LauncherTile, { tileGridStyle } from '../components/LauncherTile';
import { Modal } from '../components/ui';
import { useAuth } from '../lib/auth';
import { canUserView, getUserPermissions, PAGE_TO_MODULE, vidiMesicniUklid } from '../lib/permissions';
import { useObchodUpozorneni } from '../lib/useObchodUpozorneni';
import { isAdminEmail } from '../lib/config';
import { supabase, Vehicle, fetchAllRows, useRealtime, beerBg, beerText } from '../lib/supabase';
import { getVehicleExpiryStatus, textUpozorneniAuta } from '../lib/vozidla';
import { businessDateISO, posunDen } from '../lib/businessDate';
import { predvyberRozbor } from '../lib/pohybyPredvyber';
import { IkonaSud, IkonaLahev, IkonaVycep } from '../components/ikony';
import CoStocitOkno from '../components/CoStocitOkno';
import NakladkaOkno from '../components/NakladkaOkno';
import { PrehledTankuPlocha } from '../components/PrehledTankuPlocha';
import type { FazeTanku, ZapisSanitace } from '../lib/fazeTanku';
import { barvyPiv as barvyPivZDb, sestavTankyNaPlochu } from '../lib/tankyNaPlochu';
import { nactiSdilenouTabulku } from '../lib/sdilenaData';
// Návod je přes deset kilobajtů textu, který většina lidí za den neotevře —
// stáhne se až při klepnutí na dlaždici.
const NavodPouziti = lazy(() => import('../components/NavodPouziti').then((m) => ({ default: m.NavodPouziti })));
// 🪟 Okno poznámek a hledání se otevírají klepnutím — stahují se až při prvním otevření (úklid startu
// 5. 12. 2026, components/OknoAzPriOtevreni.tsx). Po startu si je appka stáhne v předstihu (lib/predstih.ts).
const HomeNotesModal = lazyStranka(() => import('../components/HomeNotesModal').then((m) => ({ default: m.HomeNotesModal })));
const QuickSearchModal = lazyStranka(() => import('../components/QuickSearchModal').then((m) => ({ default: m.QuickSearchModal })));
// Okno úprav rychlých odpočtů se načte až po klepnutí na budík s plusem — do startu aplikace nepatří
// (strop velikosti, scripts/zkontroluj-velikost.mjs).
const RychleOdpoctyModal = lazy(() => import('../components/RychleOdpoctyModal').then((m) => ({ default: m.RychleOdpoctyModal })));
import { HomeChecklistModal } from '../components/HomeChecklistModal';
import { OknoAzPriOtevreni } from '../components/OknoAzPriOtevreni';
import { lazyStranka } from '../lib/lazyStranka';
import { smiBytDlazdici, CHECKLISTY_ZAPNUTE, CO2_ZAPNUTO } from '../lib/skryteModuly';
import { polozkyDlazdice, pocetCekajicich } from '../lib/dlazdicePoznamek';
import { nactiSdilene, prepniHotovo, SDILENE_POZNAMKY_ZMENA, type SdilenaPoznamka } from '../lib/sdilenePoznamky';
import { getHomeNotes, toggleHomeNote, HOME_NOTES_CHANGED_EVENT, OPEN_HOME_NOTES_EVENT, consumeOpenHomeNotesRequest, type HomeNote, rozvrhniPoznamky, kolikPoznamekZobrazit } from '../lib/homeNotes';
import { getDailyTasks, DAILY_CHECKLIST_CHANGED_EVENT, type DailyTask } from '../lib/homeChecklist';
import { getHomeLayout, saveHomeLayout, pouzijPozadavekNakladky, type PozadavekNakladky, addPage, removePage, moveTileToPage, hideTile, addTile, mergeTiles, addToGroup, removeFromGroup, deleteGroup, isGroupId, isCountdownId, ensurePositions, ensureTrailingEmptyPage, unifyColorsByCategory, stepTileCell, addDockSlot, removeDockSlot, moveDockSlot, PAGE_CATEGORY, CATEGORY_ORDER, CATEGORY_SHADES, type Category, moveTileToPageCell, okrajProPrepnuti, dalsiStranka, rozdelVseDoStranek, idsKRozmisteni, vyrovnejStranku, VYCHOZI_STRANKA, type OkrajTazeni, MIN_OPACITY, MAX_OPACITY, MIN_TILE_GAP, MAX_TILE_GAP, MIN_W, MAX_W, MIN_H, MAX_H, TILE_COLORS, COLOR_HEX, defaultTileColor, GRID_COLS_DESKTOP, GRID_COLS_MOBILE, MOBILE_BREAKPOINT_PX, ROW_HEIGHT_DESKTOP, ROW_HEIGHT_MOBILE, MIN_DOCK, MAX_DOCK, UNIT_COLS, CO2_TILE_ID, type HomeLayout, type TileColor, type TileId, type GroupId, type CountdownTileId } from '../lib/homeLayout';
import { co2Bezi, co2Zbyva, prepniCo2, zastavOdpocetVSeznamu, CO2_ID } from '../lib/co2Foukani';
import { seznamRychlychOdpoctu, prepniRychlyOdpocet, rychlyBezi, rychlyZbyva, rychlyOdpocet, spustJednorazovy, kratkyCas, stitekDelky, popisDelky } from '../lib/rychleOdpocty';
import { getNastaveniRychlychOdpoctu, saveNastaveniRychlychOdpoctu, RYCHLE_ODPOCTY_NASTAVENI_EVENT } from '../lib/rychleOdpoctyNastaveni';
import { zajistiUpozorneniOdpoctu } from '../lib/odpoctyPush';
import { zavibruj } from '../lib/haptika';
import { getKegTimerState, formatDurationMs, getCountdowns, saveCountdowns, countdownRemainingMs, toggleCountdown, resetCountdown, startAllCountdowns, pauseAllCountdowns, COUNTDOWN_CHANGED_EVENT, type CountdownTimer, getStopwatchState, saveStopwatchState, stopwatchElapsedMs, STOPWATCH_CHANGED_EVENT, type StopwatchState } from '../lib/stopwatchTimers';
import { onNewVersion, aktualizuj, textVysledkuObnovy, type VersionInfo } from '../lib/versionCheck';
import { zavrenaVerzeListy, VERZE_LISTA_EVENT } from '../lib/verzeLista';
import { vyhodnotGesto, rychlostPosunu, jeVeVodorovnemPasku, stavPodrzeni } from '../lib/gestaPlochy';
import { maSeZobrazit, oznacZobrazenou } from '../lib/napovedy';
import { queueLength, onQueueChange, syncQueue, isOnline } from '../lib/offline';
import { kusy } from '../lib/cisla';
import { nakladkyPoDnech, vychoziNakladka, zacatekTydneBezData, BEZ_DATA, type NalozitNaZavoz } from '../lib/nalozitNaZavoz';
import { dnuOdZalohy, isWeeklyBackupDue } from '../lib/backup';
import { souhrnDne, type SouhrnDne } from '../lib/souhrnDne';
import { buildMovements } from '../lib/stockLedger';
import { isMonthlyCleanupPending, MONTHLY_CLEANUP_CHANGED_EVENT, otevriMesicniUklid } from '../lib/monthlyCleanup';
import { potvrd, oznam } from '../lib/toast';
import { requestOrdersAutoImport } from '../lib/ordersFilter';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import { fetchLastWhatsAppAt, fetchPendingWhatsAppCount, subscribeToWhatsAppMessages } from '../lib/whatsappApi';
import { tichoWhatsApp, type TichoWhatsApp } from '../lib/whatsappTicho';
import { vyhodnotMostStav, type MostVarovani } from '../lib/mostStav';
import { mesicOcr, ocrVarovani, OCR_ZDARMA_MESICNE, type OcrVarovani } from '../lib/ocrPouziti';
import { nactiRezervace } from '../lib/vycepyData';
import { stariInventury, type StariInventury } from '../lib/inventuraStari';
import { nactiBehyZalohy, vyhodnotZalohu, type StavZalohy } from '../lib/zalohaStav';
import { nazevMesice } from '../lib/inventoryFix';

/** Na odznak dlaždice se vejde jen krátký název měsíce. */
const MESICE_KRATCE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen',
  'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
import { kauceVenku, vycepyVenku, type VycepVenku } from '../lib/vycepyVenku';
import './HomeScreen.css';
import { uloz } from '../lib/uloziste';

/** true = jméno přednastaveného odstínu (CSS třída c-*); false = vlastní hex barva (inline styl). */
function isPresetColor(c: string): c is TileColor {
  return (TILE_COLORS as readonly string[]).includes(c);
}
/** Hex hodnota pro nativní <input type="color"> — i když je aktuální hodnota jméno přednastavené barvy. */
function colorInputValue(c: string): string {
  return isPresetColor(c) ? COLOR_HEX[c] : c;
}

// Mapování stránka → modul oprávnění — zrcadlí stejnou mapu v Layout.tsx (sidebar),
// aby dlaždice ukazovaly přesně to, co uživatel vidí i v menu. Layout.tsx tuto mapu
// nemá exportovanou, proto je tu zkopírovaná; při úpravě oprávnění v Layout.tsx
// je potřeba upravit i tuto kopii.
// Mapa obrazovka -> modul je sdilena v lib/permissions.ts (drive byla
// zkopirovana na tri mistech a kopie se rozesly).

type VehicleAlert = { vehicleName: string; kind: 'stk' | 'dalnice'; label: string; status: 'warning' | 'expired' };

/** Zavřený pruh časovače na ploše — volba se pamatuje i po zavření appky. */
export const KLIC_PRUH_CASOVACE = 'pivovar_pruh_casovace_skryt';

export default function HomeScreen({ setPage }: { setPage: (p: Page, targetSection?: string, subTab?: string) => void }) {
  const { profile, user, patchProfile, signOut } = useAuth();
  const isAdmin = profile?.role === 'admin' || isAdminEmail(user?.email);
  const userPerms = getUserPermissions(user?.id ?? '', (profile as any)?.permissions);

  const smiVidet = (n: NavItem) => {
    if (n.id === 'users') return isAdmin;
    if (n.id === 'bottling_needs') return isAdmin;
    const modKey = PAGE_TO_MODULE[n.id];
    if (!modKey) return true;
    return canUserView(profile?.role, user?.id, modKey, userPerms);
  };
  const visible = useMemo(() => NAV.filter((n) => smiBytDlazdici(n.id) && smiVidet(n)), [isAdmin, profile?.role, user?.id, userPerms]);

  // Dlaždice „Foukání CO2" jede s běžnými dlaždicemi, i když za ní není
  // žádná obrazovka — proto se přidává až sem a ne do NAV (v menu by byla
  // položka, která nikam nevede). Díky tomu se sama objeví na ploše a dá
  // se přesouvat, přebarvit i schovat jako každá jiná.
  const visibleIds = useMemo(() => [...visible.map((n) => n.id), ...(CO2_ZAPNUTO ? [CO2_TILE_ID as Page] : [])], [visible]);

  /** Popis dlaždice CO2 — obrazovka to není, takže si ho plocha nese sama. */
  const CO2_ITEM: NavItem = { id: CO2_TILE_ID as Page, label: 'Foukání CO2', icon: Wind, group: 'Výroba' };

  // Rozšiřující dlaždice (EXTRA_NAV, viz Layout.tsx) — stránky/záložky, co
  // dnes nejdou přidat jinak než ručně přes "+ Přidat dlaždici" NEBO výběrem
  // do spodní lišty (viz select ve „Spodní lišta" níž). Na rozdíl od
  // `visible` se nepřidávají do launcheru automaticky.
  const extraVisible = useMemo(() => EXTRA_NAV.filter((n) => {
    if (!smiBytDlazdici(n.id)) return false;
    const modKey = PAGE_TO_MODULE[n.id];
    if (!modKey) return true;
    return canUserView(profile?.role, user?.id, modKey, userPerms);
  }), [profile?.role, user?.id, userPerms]);
  const extraVisibleIds = useMemo(() => extraVisible.map((n) => n.id), [extraVisible]);

  // 🛢️ Dlaždice Malé sudy: kolik jich je ještě volných, nebo kolik chybí
  // (29. 9. 2026: „ty malé sudy udělej jako samostatnou dlaždici"). Štítek
  // počítá components/MaleSudyStitek.tsx, načtený až po startu — výpočet
  // malých sudů start appky nezvětšuje. Když se nenačte, dlaždice je bez štítku.
  const [maleSudyStitek, setMaleSudyStitek] = useState<string | undefined>(undefined);
  const [StitekMalychSudu, setStitekMalychSudu] = useState<ComponentType<{ onStitek: (stitek: string | undefined) => void }> | null>(null);
  const maDlazdiciMalychSudu = visibleIds.includes('male_sudy');
  useEffect(() => {
    if (!maDlazdiciMalychSudu) return;
    let zivy = true;
    import('../components/MaleSudyStitek')
      .then((m) => { if (zivy) setStitekMalychSudu(() => m.default); })
      .catch(() => { /* starý kousek po nasazení — štítek přijde po obnovení */ });
    return () => { zivy = false; };
  }, [maDlazdiciMalychSudu]);

  const navById = useMemo(() => new Map<Page, NavItem>([...visible, ...extraVisible].map((n) => [n.id, n])), [visible, extraVisible]);

  // Počet sloupců mřížky podle šířky obrazovky (viz HomeScreen.css media query
  // + homeLayout.ts GRID_COLS_*) — potřeba i v JS, ať jde spočítat cílovou
  // buňku z pozice myši/prstu při přetažení a ať se volné pozice dlaždic
  // ukládají v souřadnicích odpovídajících aktuálně zobrazené mřížce.
  const [cols, setCols] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT_PX ? GRID_COLS_MOBILE : GRID_COLS_DESKTOP));
  useEffect(() => {
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        setCols(window.innerWidth <= MOBILE_BREAKPOINT_PX ? GRID_COLS_MOBILE : GRID_COLS_DESKTOP);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); if (resizeTimer) clearTimeout(resizeTimer); };
  }, []);

  // ---- Launcher: stránky / velikost / barva / scéna, uložené v profilu ----
  const [layout, setLayout] = useState<HomeLayout>(() => getHomeLayout((profile as any)?.home_layout, visibleIds, extraVisibleIds, cols));
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  // Plocha se otevírá na PROSTŘEDNÍ stránce (výroba) — z ní je to na nástroje
  // vlevo i na zbytek vpravo jedno přejetí prstem. Nasadí se to až podle
  // skutečného počtu stránek (uživatel může mít práva jen na část modulů) a
  // JEN JEDNOU při otevření: kdyby se to dělalo při každé změně rozložení,
  // přeskládání dlaždic by člověka odhodilo ze stránky, na které zrovna je.
  const uvodniStrankaNasazena = useRef(false);
  useEffect(() => {
    setLayout((prev) => getHomeLayout(prev, visibleIds, extraVisibleIds, cols));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleIds.join(','), extraVisibleIds.join(','), cols]);
  useEffect(() => {
    const raw = (profile as any)?.home_layout;
    setLayout(getHomeLayout(raw, visibleIds, extraVisibleIds, cols));
    setHasCustomLayout(!!raw && Object.keys(raw).length > 0);
    // Reagujeme jen na skutečnou změnu uloženého layoutu z profilu (např. po
    // přihlášení na jiném zařízení) — visibleIds/extraVisibleIds/cols řeší efekt výše.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(profile as any)?.home_layout]);
  // Pokud se smazáním stránky (nebo na jiném zařízení) zmenší počet stránek
  // pod aktuální index, spadneme na poslední existující.
  useEffect(() => {
    setCurrentPageIndex((i) => Math.min(i, layout.pages.length - 1));
  }, [layout.pages.length]);
  // Označení dlaždice patří k jedné konkrétní stránce launcheru — při
  // přepnutí stránky by jinak zůstalo "viset" na neviditelné dlaždici jinde.
  useEffect(() => { setSelectedTileId(null); }, [currentPageIndex]);

  useEffect(() => {
    if (uvodniStrankaNasazena.current) return;
    // Prázdná stránka na konci se nepočítá — tu appka drží jen jako místo,
    // kam přidávat dlaždice (ensureTrailingEmptyPage).
    const sObsahem = layout.pages.filter((p) => p.length > 0).length;
    if (sObsahem === 0) return;
    uvodniStrankaNasazena.current = true;
    setCurrentPageIndex(Math.min(VYCHOZI_STRANKA, sObsahem - 1));
  }, [layout.pages]);

  const [editMode, setEditMode] = useState(false);
  // Světlý/tmavý režim se přepíná i tady, v úpravě plochy (viz níž).
  const [tema, setTema] = useState<Theme>(() => getTheme());
  // Dlaždice právě označená klikem v edit módu — jen ona zobrazuje plovoucí
  // panel s ovládáním (šipky + ⚙), viz LauncherTile.tsx `selected`/`onSelect`.
  // Klik na jinou dlaždici označení přepne, klik na tu samou ho zruší.
  const [selectedTileId, setSelectedTileId] = useState<TileId | null>(null);
  const [draggingId, setDraggingId] = useState<TileId | null>(null);
  const [dragOverId, setDragOverId] = useState<TileId | null>(null);
  const [primingId, setPrimingId] = useState<TileId | null>(null);
  // 🪄 Živý náhled uhýbání: rozložení, jak by vypadalo, kdyby se dlaždice
  // pustila TEĎ. Ostatní se rozestoupí už během tažení, takže je vidět, kam
  // to sedne — ne až po puštění.
  //
  // Tažená dlaždice si v náhledu DRŽÍ PŮVODNÍ pozici. Pod prstem ji posouvá
  // `transform`, který se počítá vůči jejímu původnímu slotu; kdyby jí náhled
  // změnil i slot, sečetlo by se to a dlaždice by prstu poskočila pryč.
  const [nahledLayout, setNahledLayout] = useState<HomeLayout | null>(null);
  /** Buňka, na kterou dlaždice spadne, když prst pustíš — obrys pod ní. */
  const [dropCell, setDropCell] = useState<{ x: number; y: number } | null>(null);
  // Dlaždice, jejíž plný editor (velikost/barva/popisek/stránka/skrytí/skupina) je
  // teď otevřený v modálu — řešení cramování všech ovládacích prvků přímo
  // na dlaždici (nešly vidět všechny barvy, popisky byly nečitelné apod.).
  const [editingTileId, setEditingTileId] = useState<TileId | null>(null);
  // Skupinová dlaždice, jejíž "složka" je teď otevřená (mimo edit mód) —
  // seznam členů ke klepnutí.
  const [openGroupId, setOpenGroupId] = useState<GroupId | null>(null);
  // Modál "Přidat dlaždici" — schované dlaždice + EXTRA_NAV položky, co
  // ještě nejsou na žádné stránce (viz addableItems níže).
  const [showAddTileModal, setShowAddTileModal] = useState(false);
  const [mergeTarget, setMergeTarget] = useState('');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hasCustomLayout, setHasCustomLayout] = useState(!!(profile as any)?.home_layout && Object.keys((profile as any).home_layout).length > 0);

  function persist(raw: HomeLayout) {
    // Doplní x/y pro dlaždice, co je ještě nemají (nově přidané/vzniklé
    // sloučením/vyjmuté ze skupiny) — samotné mutátory v homeLayout.ts o
    // aktuálním počtu sloupců nic nevědí, tohle je jediné místo, kudy
    // všechny změny layoutu procházejí.
    const next = ensureTrailingEmptyPage(ensurePositions(raw, cols));
    setLayout(next);
    setHasCustomLayout(true);
    // Okamžitě (bez čekání na uložení) promítnout do profilu v AuthContext —
    // Layout.tsx čte scénu pozadí ze stejného profilu, takže bez tohohle by
    // se barva pozadí v hlavičce/liště změnila až po znovunačtení profilu
    // (typicky až příštím přihlášením), ne hned po výběru.
    patchProfile({ home_layout: next as any });
    if (!user?.id) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { saveHomeLayout(user.id, next); }, 500);
  }

  // Přesun dlaždice: podržení prstu (long-press), stejně jako na Androidu —
  // ne okamžitý drag od prvního dotyku. Krátký dotek / rychlé přejetí (=
  // pokus o scroll) se zruší dřív, než se cokoliv začne přesouvat; teprve
  // po ~400ms bez pohybu se dlaždice "zvedne" a od tohoto momentu sledování
  // prstu přesouvá. Řeší se tu na window (ne jen na dlaždici), ať to funguje
  // i když prst při tažení sjede mimo původní element.
  //
  // Dlaždice jde pustit na LIBOVOLNOU volnou buňku (i s mezerou kolem) —
  // cílová buňka se počítá přímo z pozice ukazatele vůči `.hs-grid`, ne z
  // toho, "která dlaždice je zrovna pod prstem" (to dřív dovolovalo jen
  // prohodit pořadí, žádné skutečně volné rozmístění). Když je cílová buňka
  // obsazená, obě dlaždice si prostě vymění místo (viz homeLayout.ts
  // moveTileToCell) — jinak leze dlaždice přesně tam, kam ukazuješ.
  /**
   * O kolik se musí prst pohnout, aby to bylo tažení a ne klepnutí.
   * Pár pixelů je přirozený třes ruky; víc už je úmysl.
   */
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);
  // Tažení mezi stránkami: obsluha myši/prstu běží v closure, takže by jinak
  // viděla stránku a layout takové, jaké byly při stisku. Během tažení se
  // ale obojí mění (stránka se přetáčí), proto refy.
  const pageIndexRef = useRef(currentPageIndex);
  useEffect(() => { pageIndexRef.current = currentPageIndex; }, [currentPageIndex]);
  const layoutRef = useRef(layout);
  useEffect(() => { layoutRef.current = layout; }, [layout]);
  /** Časovač přetočení stránky, když se dlaždice drží u okraje. */
  const edgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const edgeSide = useRef<OkrajTazeni>(null);
  const [edgeHint, setEdgeHint] = useState<OkrajTazeni>(null);
  function clearEdge() {
    if (edgeTimer.current) clearTimeout(edgeTimer.current);
    edgeTimer.current = null;
    edgeSide.current = null;
    setEdgeHint(null);
  }
  const rowHeight = cols === GRID_COLS_MOBILE ? ROW_HEIGHT_MOBILE : ROW_HEIGHT_DESKTOP;
  // 🖥️ Na počítači (široká obrazovka, mimo úpravu rozložení) se všechny
  // stránky plochy zobrazí pod sebou najednou — na velkém displeji je pro
  // ně dost místa a přepínání šipkami dává smysl jen na telefonu, kde se na
  // obrazovku vejde jen jedna. Z provozu 16. 9. 2026: „na počítači ať mám
  // všechny dlaždice na jedny ploše a nemusím přepínat obrazovky, to jen na
  // telefonu". Úprava rozložení (přetahování, mazání stránek…) zůstává vždy
  // jen na JEDNÉ stránce najednou (currentPageIndex) — přetahovat dlaždici
  // mezi několika viditelnými mřížkami by vyžadovalo přepsat cílení buňky
  // (cellFromPoint níž počítá z JEDINÉ `.hs-grid` v DOM).
  const zobrazVsechnyStrankyNajednou = !editMode && cols === GRID_COLS_DESKTOP;
  const zobrazeneStranky = zobrazVsechnyStrankyNajednou ? layout.pages.map((_, i) => i) : [currentPageIndex];
  // 🧪 Jedna stránka dlaždic (od ROZLOZENI_VERZE 18, na zkoušku 28. 9. 2026:
  // „dej všechny dlaždice na jednu stránku dolů"). Prázdná stránka na konci
  // je jen pro přetažení v úpravě — mimo ni se nelistuje a šipky s tečkami
  // se neukazují.
  const jednaStranka = !editMode && layout.pages.filter((p) => p.length > 0).length <= 1;
  // 🖥️ Kolik sloupců stránka OPRAVDU využívá — z provozu 16. 9. 2026: „na
  // notebooku rozáhni ty dlaždice po celý obrazovku, ne jen dolu". Mřížka
  // sama je široká 18 sloupců, ale stránka s pár dlaždicemi je využije jen
  // zčásti — když se pak stránky jen podskládají pod sebe (na celou šířku
  // 18 sloupců každá), zbytek řádku zůstane prázdný a další stránka jede
  // až POD tím prázdnem. Když se místo toho stránky vedle sebe vejdou na
  // šířku obrazovky (viz .hs-stranky-vedle-sebe níž — sloupec má PEVNOU
  // šířku, ne 1fr přes celý kontejner), skutečně se využije šířka, ne
  // výška. Vrací se rozsah v RAW gridových sloupcích (stejná jednotka jako
  // tileGridStyle), s dolní mezí jeden „tile unit", ať prázdná stránka
  // nezůstane nulově úzká.
  // 🚚 Nakládka je mimo úpravu plochy OKNO nad dlaždicemi (NakladkaOkno,
  // 29. 9. 2026), ne dlaždice — z mřížky se vynechá a stránka se srovná,
  // ať po ní nezůstane díra. V úpravě plochy zůstává dlaždicí (přesunout,
  // odebrat). Jen pro kreslení, uložené rozložení se nemění.
  const kreslenyLayout = useMemo(() => {
    const zaklad = nahledLayout ?? layout;
    if (editMode) return zaklad;
    let vysledek = zaklad;
    zaklad.pages.forEach((p, i) => {
      if (!p.includes('nakladka')) return;
      const bez = { ...vysledek, pages: vysledek.pages.map((x, j) => (j === i ? x.filter((id) => id !== 'nakladka') : x)) };
      vysledek = vyrovnejStranku(bez, i, cols);
    });
    return vysledek;
  }, [nahledLayout, layout, editMode, cols]);
  const strankaPouzitaSirka = (strankaIndex: number): number => {
    const ids = (kreslenyLayout.pages[strankaIndex] ?? []).filter((id) => id !== 'signout' && id !== 'app_settings');
    let max = UNIT_COLS;
    for (const id of ids) {
      const o = kreslenyLayout.overrides[id] ?? {};
      const x = o.x ?? 0;
      const w = o.w ?? 1;
      const span = w === 0 ? 1 : w * UNIT_COLS;
      if (x + span > max) max = x + span;
    }
    return Math.min(GRID_COLS_DESKTOP, max);
  };
  /** Pevná šířka sloupce (px) pro stránky vedle sebe — tak velké dlaždice
   * vycházejí dnes běžně na jednu stránku přes celou šířku, jen se teď
   * nenafukují donekonečna se šířkou monitoru. */
  const HS_SLOUPEC_PX = 76;
  function cellFromPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const gridEl = document.querySelector('.hs-grid') as HTMLElement | null;
    if (!gridEl) return null;
    const rect = gridEl.getBoundingClientRect();
    const cellW = rect.width / cols;
    const x = Math.floor((clientX - rect.left) / cellW);
    const y = Math.floor((clientY - rect.top) / rowHeight);
    if (x < 0 || x >= cols || y < 0) return null;
    return { x, y };
  }
  function findTileIdAtPoint(clientX: number, clientY: number): TileId | null {
    const el = document.elementFromPoint(clientX, clientY);
    const tileEl = el?.closest('[data-tile-id]') as HTMLElement | null;
    return (tileEl?.dataset.tileId as TileId | undefined) ?? null;
  }
  /**
   * Prvek, který plochu roluje (v Layout.tsx je to obal obsahu stránky).
   * Hledá se od mřížky nahoru, ne podle třídy — třída v Layoutu se může
   * přejmenovat a plocha by o rolování tiše přišla.
   *
   * `scrollHeight > clientHeight` je součást podmínky schválně: když se
   * plocha vejde celá, není co posouvat a vrací se null.
   */
  function najdiRolovac(): HTMLElement | null {
    let el = document.querySelector('.hs-grid')?.parentElement as HTMLElement | null;
    while (el) {
      const styl = getComputedStyle(el);
      if (/(auto|scroll|overlay)/.test(styl.overflowY) && el.scrollHeight > el.clientHeight + 1) return el;
      el = el.parentElement;
    }
    return null;
  }
  function handleTileDragPointerDown(id: TileId, e: React.PointerEvent) {
    const startX = e.clientX;
    const startY = e.clientY;
    longPressFired.current = false;

    // Bez tohohle rozjede myš nativní výběr textu: prohlížeč táhne označený
    // popisek dlaždice a dlaždice sama zůstane stát. Popisky mají sice
    // `select-none`, ale výběr začatý na dlaždici se ochotně rozlije na text
    // okolo. Rušíme i výběr, který na obrazovce zůstal z dřívějška — jinak
    // se táhne on místo dlaždice.
    e.preventDefault();
    try { window.getSelection()?.removeAllRanges(); } catch {}

    // Posun dlaždice a hledání cílové buňky se sesypou do JEDNOHO snímku.
    // Prst pošle desítky `pointermove` za sekundu a každý z nich sahal na
    // `getBoundingClientRect` a `elementFromPoint` — to jsou vynucené
    // přepočty layoutu, tedy přesně ta práce, kvůli které dlaždice za prstem
    // kulhala. Na jeden snímek stačí poslední známá pozice.
    let radek: number | null = null;
    let poslednePozice: { x: number; y: number } | null = null;
    let nahledBunka: { x: number; y: number } | null = null;
    /** Rolující obal plochy a jeho poloha při zvednutí dlaždice. */
    let rolovac: HTMLElement | null = null;
    let scrollPriZvednuti = 0;
    /** Vlastní snímková smyčka samoposunu (běží i když prst stojí). */
    let posunRadek: number | null = null;

    /** Zvedne dlaždici „do ruky" — pohybem přes práh, nebo podržením na místě. */
    function zvedni() {
      if (longPressFired.current) return;
      longPressFired.current = true;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
      setPrimingId(null);
      setDraggingId(id);
      try { navigator.vibrate?.(15); } catch {}
      rolovac = najdiRolovac();
      scrollPriZvednuti = rolovac?.scrollTop ?? 0;
      // Samoposun musí mít VLASTNÍ smyčku, ne se svézt na `pointermove`:
      // když prst dojede k dolní hraně a zastaví se (což je právě to gesto
      // „posuň mi plochu"), žádné další události nechodí a bez téhle smyčky
      // by se plocha ani nehnula.
      if (rolovac && posunRadek === null) posunRadek = requestAnimationFrame(smyckaPosunu);
    }

    function zrusRadek() {
      if (radek !== null) cancelAnimationFrame(radek);
      radek = null;
      if (posunRadek !== null) cancelAnimationFrame(posunRadek);
      posunRadek = null;
      poslednePozice = null;
    }

    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
      zrusRadek();
      clearEdge();
      // Posun se zapisoval PŘÍMO do DOM (kvůli plynulosti), takže ho React
      // při překreslení sám nesmaže — dlaždice by po puštění zůstala odsunutá
      // vedle své buňky. Musí se uklidit ručně.
      const el = document.querySelector(`.hs-grid [data-tile-id="${id}"]`) as HTMLElement | null;
      if (el) el.style.transform = '';
      setPrimingId(null);
      setDraggingId(null);
      setDragOverId(null);
      setDropCell(null);
      setNahledLayout(null);
    }
    // Držení u kraje = přetočit stránku a nechat dlaždici „v ruce". Po
    // přetočení se časovač nasadí znovu, takže držením u kraje se dá projít
    // přes několik stránek za sebou — jako na ploše Androidu.
    function sledujOkraj(clientX: number) {
      const gridEl = document.querySelector('.hs-grid') as HTMLElement | null;
      if (!gridEl) return;
      const strana = okrajProPrepnuti(clientX, gridEl.getBoundingClientRect());
      if (!strana) { clearEdge(); return; }
      // Na krajní stránce se dál přetáčet nedá — ať se nesvítí nápověda,
      // která nic neudělá.
      const cil = dalsiStranka(pageIndexRef.current, strana, layoutRef.current.pages.length);
      if (cil === pageIndexRef.current) { clearEdge(); return; }
      if (edgeSide.current === strana) return; // časovač už běží pro tuhle stranu
      clearEdge();
      edgeSide.current = strana;
      setEdgeHint(strana);
      edgeTimer.current = setTimeout(function pretoc() {
        const dalsi = dalsiStranka(pageIndexRef.current, strana, layoutRef.current.pages.length);
        if (dalsi === pageIndexRef.current) { clearEdge(); return; }
        setCurrentPageIndex(dalsi);
        pageIndexRef.current = dalsi;
        try { navigator.vibrate?.(10); } catch {}
        edgeTimer.current = setTimeout(pretoc, 700);
      }, 500);
    }
    /**
     * Jeden překreslovací krok tažení: posun dlaždice pod prst, obrys cílové
     * buňky, náhled uhýbání a hlídání okrajů. Volá se ze snímku po pohybu
     * prstu A po každém samoposunu — po posunu plochy totiž prst míří na
     * jinou buňku, i když se sám nepohnul.
     */
    function prekresli() {
      const p = poslednePozice;
      if (!p || !longPressFired.current) return;

      // Posun se zapisuje PŘÍMO DO DOM, ne přes stav Reactu — překreslovat
      // kvůli pohybu prstu všech ~26 dlaždic znamenalo, že dlaždice za
      // prstem viditelně kulhala.
      //
      // K posunu prstu se přičítá, o kolik se mezitím odrolovala plocha:
      // dlaždice sedí V rolovaném obsahu, takže by se jinak při samoposunu
      // prstu vysmekla a odjela s obsahem nahoru.
      const el = document.querySelector(`.hs-grid [data-tile-id="${id}"]`) as HTMLElement | null;
      if (el) {
        const nascrollovano = rolovac ? rolovac.scrollTop - scrollPriZvednuti : 0;
        el.style.transform = `translate(${p.x - startX}px, ${p.y - startY + nascrollovano}px) scale(1.08)`;
      }

      // Do stavu Reactu jde jen to, co se MĚNÍ SKOKEM — cílová buňka a
      // zvýraznění dlaždice pod prstem. Díky tomu se překresluje jen při
      // přechodu mezi buňkami, ne při každém pixelu.
      const cell = cellFromPoint(p.x, p.y);
      setDropCell((prev) =>
        prev?.x === cell?.x && prev?.y === cell?.y ? prev : cell,
      );

      // Přepočítává se jen při přechodu mezi buňkami, ne při každém pixelu.
      if (cell && (cell.x !== nahledBunka?.x || cell.y !== nahledBunka?.y)) {
        nahledBunka = cell;
        const puvodni = layoutRef.current.overrides[id];
        const navrh = moveTileToPageCell(
          layoutRef.current, id, pageIndexRef.current, cell.x, cell.y, cols,
        );
        setNahledLayout({
          ...navrh,
          overrides: { ...navrh.overrides, [id]: { ...navrh.overrides[id], x: puvodni?.x, y: puvodni?.y } },
        });
      }
      const overId = findTileIdAtPoint(p.x, p.y);
      const novyOver = overId && overId !== id ? overId : null;
      setDragOverId((prev) => (prev === novyOver ? prev : novyOver));
      sledujOkraj(p.x);
    }

    /**
     * Držení dlaždice u horní/dolní hrany posouvá plochu — svislý dvojník
     * přetáčení stránek u levého a pravého kraje. V edit módu mají dlaždice
     * `touch-action: none`, takže prstem položeným na dlaždici se rolovat
     * nedá a bez tohohle se s dlaždicí v ruce nedalo dostat na část plochy
     * pod displejem.
     */
    function smyckaPosunu() {
      posunRadek = requestAnimationFrame(smyckaPosunu);
      const p = poslednePozice;
      if (!p || !longPressFired.current || !rolovac) return;
      const rychlost = rychlostPosunu(p.y, rolovac.getBoundingClientRect());
      if (rychlost === 0) return;
      const pred = rolovac.scrollTop;
      rolovac.scrollTop = pred + rychlost;
      // Na začátku ani na konci se nic nestalo — nemá cenu překreslovat.
      if (rolovac.scrollTop === pred) return;
      prekresli();
    }

    function onMove(ev: PointerEvent) {
      if (!longPressFired.current) {
        // TAŽENÍ ZAČÍNÁ PODRŽENÍM, ne pohybem. Kdo prstem jen přejede
        // (listuje stránky, roluje), dlaždici s sebou nevezme — gesto se
        // pustí a postará se o něj listování plochy (handleSwipePointerUp).
        //
        // Dřív to bylo obráceně: pohyb přes 6 px dlaždici rovnou zvedl.
        // Přejetí přes plochu tím rozhazovalo rozložení.
        if (stavPodrzeni(ev.clientX - startX, ev.clientY - startY) === 'zrusit') cleanup();
        return;
      }
      // Dlaždice jde PLYNULE ZA PRSTEM, přesně jako ikona na ploše Androidu.
      // Mřížka se uplatní až při puštění a průběžně ji ukazuje obrys cílové
      // buňky — dlaždice sama po buňkách neskáče. Chytání na buňky jsem
      // zkoušel a je to horší: prst a dlaždice se rozejdou a člověk pak
      // netrefí, kam chce.
      //
      // Zapamatuj pozici a zbytek nech na snímku. Události chodí častěji, než
      // se stihne kreslit; počítat je všechny je práce, kterou nikdo neuvidí.
      poslednePozice = { x: ev.clientX, y: ev.clientY };
      if (radek !== null) return;
      radek = requestAnimationFrame(() => {
        radek = null;
        prekresli();
      });
    }
    function onUp(ev: PointerEvent) {
      if (longPressFired.current) {
        const cell = cellFromPoint(ev.clientX, ev.clientY);
        // Layout i stránka se braly z refů — během tažení se stránka mohla
        // přetočit (viz sledujOkraj) a hodnoty z closure by byly zastaralé.
        if (cell) {
          persist(moveTileToPageCell(layoutRef.current, id, pageIndexRef.current, cell.x, cell.y, cols));
        }
      }
      cleanup();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    // "Nabíjecí" vizuální stav hned od dotyku (viz LauncherTile — jemné
    // zvětšení), ať je jasné, že dlaždice reaguje.
    setPrimingId(id);
    // Podržení na místě je JEDINÁ cesta, jak dlaždici zvednout. „Nabíjecí"
    // stav výš ukazuje, že se něco děje, a zavibrování v `zvedni()` řekne,
    // že je dlaždice v ruce — od té chvíle jde prstem kamkoli.
    longPressTimer.current = setTimeout(zvedni, 400);
  }
  // Volná velikost — +/- krok šířky nebo výšky (žádné pevné předvolby),
  // ať si uživatel důležité dlaždice zvětší a nedůležité zmenší podle sebe.
  function handleResizeStep(id: TileId, dim: 'w' | 'h', delta: number) {
    const current = layout.overrides[id] ?? {};
    const w = dim === 'w' ? Math.min(MAX_W, Math.max(MIN_W, (current.w ?? 1) + delta)) : (current.w ?? 1);
    const h = dim === 'h' ? Math.min(MAX_H, Math.max(MIN_H, (current.h ?? 1) + delta)) : (current.h ?? 1);
    persist({ ...layout, overrides: { ...layout.overrides, [id]: { ...current, w, h } } });
  }
  // Přejetí prstem doleva/doprava = přepnutí stránky (jako Android launcher).
  //
  // Platí i V EDIT MÓDU: od chvíle, kdy dlaždici zvedá až PODRŽENÍ, je
  // přejetí volné a musí něčím být — jinak by se v editaci nedalo listovat
  // a člověk by zůstal zamčený na jedné stránce. Když je dlaždice v ruce
  // (longPressFired), listování se nepoužije; tam přetáčí držení u kraje.
  // Sleduje se vodorovná vzdálenost od prvního dotyku; svislý posun (scroll
  // obsahu, pokud je stránka vyšší než displej) a krátký tap na dlaždici se
  // ignorují (< 50px, nebo víc svislý než vodorovný pohyb).
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  function handleSwipePointerDown(e: React.PointerEvent) {
    // Na počítači se stránky nepřetáčí (jsou pod sebou najednou, viz
    // zobrazVsechnyStrankyNajednou výš) — gesto by beztak neměnilo nic
    // vidět, jen tiše přepnulo currentPageIndex na pozadí.
    if (zobrazVsechnyStrankyNajednou || jednaStranka) { swipeStart.current = null; return; }
    // Gesto, které začalo uvnitř vodorovného pásku (záložky, řada
    // upozornění), patří tomu pásku — dřív se jím místo posunutí pásku
    // přetočila celá stránka launcheru. Viz jeVeVodorovnemPasku.
    if (jeVeVodorovnemPasku(
      e.target as Element | null,
      e.currentTarget as Element,
      (el) => getComputedStyle(el).overflowX,
    )) {
      swipeStart.current = null;
      return;
    }
    swipeStart.current = { x: e.clientX, y: e.clientY };
  }
  function handleSwipePointerUp(e: React.PointerEvent) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    // Dlaždice byla v ruce — o stránky se postaralo držení u kraje a tohle
    // gesto už bylo „spotřebované". Bez téhle pojistky by puštění dlaždice
    // na sousední stránce zároveň přetočilo ještě jednu.
    if (longPressFired.current) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // Tah dolů od horního konce plochy otevře hledání (jako Spotlight na
    // telefonu). Při 23 dlaždicích je napsat tři písmena často rychlejší než
    // hledat očima, ale dosud to znamenalo najít prstem ikonu lupy nahoře —
    // tedy přehmátnout z palce na druhou ruku. Podmínka „jsme na vrcholu"
    // je nutná, jinak by prst, kterým člověk roluje zpátky nahoru, hledání
    // otvíral pořád (viz gestaPlochy.ts).
    const rolovac = najdiRolovac();
    const naVrcholu = (rolovac?.scrollTop ?? 0) <= 2;
    const gesto = vyhodnotGesto(dx, dy, naVrcholu);
    if (gesto === 'stranka-dalsi') setCurrentPageIndex((i) => Math.min(layout.pages.length - 1, i + 1));
    else if (gesto === 'stranka-predchozi') setCurrentPageIndex((i) => Math.max(0, i - 1));
    else if (gesto === 'hledat') {
      try { navigator.vibrate?.(10); } catch {}
      setShowSearchModal(true);
    }
  }
  function handleRecolor(id: TileId, color: string) {
    persist({ ...layout, overrides: { ...layout.overrides, [id]: { ...layout.overrides[id], color } } });
  }
  // Vlastní barvy pevných utilitních dlaždic (Hledat, Objednávky k
  // parsování, Odhlásit se…) — dřív byly natvrdo přiřazené barvě bez
  // možnosti změny.
  function handleFixedColorChange(key: string, color: string) {
    persist({ ...layout, fixedColors: { ...layout.fixedColors, [key]: color } });
  }
  function fixedColor(key: string, fallback: TileColor): string {
    return layout.fixedColors[key] ?? fallback;
  }
  function handleOpacityChange(tileOpacity: number) {
    persist({ ...layout, tileOpacity });
  }
  function handleTileGapChange(tileGap: number) {
    persist({ ...layout, tileGap });
  }
  // Záložní, garantovaně funkční přesun (čisté kliknutí, žádné gesto) —
  // dlouhé podržení je citlivé na zařízení/prohlížeč, tohle vždy funguje.
  // Posune dlaždici o jednu buňku daným směrem; obsazenou buňku prohodí
  // (stejná logika jako drag-and-drop, viz homeLayout.ts stepTileCell).
  function handleMoveTileStep(id: TileId, direction: 'left' | 'right' | 'up' | 'down') {
    persist(stepTileCell(layout, id, direction, cols));
  }
  function handleDockChange(slot: number, id: Page) {
    const dock = [...layout.dock];
    dock[slot] = id;
    persist({ ...layout, dock });
  }
  function handleAddDockSlot() {
    persist(addDockSlot(layout));
  }
  function handleRemoveDockSlot(slot: number) {
    persist(removeDockSlot(layout, slot));
  }
  function handleMoveDockSlot(slot: number, smer: 'doleva' | 'doprava') {
    persist(moveDockSlot(layout, slot, smer));
  }
  function handleAddPage() {
    const next = addPage(layout);
    persist(next);
    setCurrentPageIndex(next.pages.length - 1);
  }
  async function handleRemoveCurrentPage() {
    if (layout.pages.length <= 1) return;
    if (!(await potvrd('Smazat tuhle stránku? Dlaždice se přesunou na předchozí stránku.'))) return;
    const next = removePage(layout, currentPageIndex);
    persist(next);
    setCurrentPageIndex((i) => Math.max(0, Math.min(i, next.pages.length - 1)));
  }
  function handleMoveTileToPage(id: TileId, targetPageIndex: number) {
    persist(moveTileToPage(layout, id, targetPageIndex));
  }
  function handleHideTile(id: TileId) {
    persist(hideTile(layout, id));
    setEditingTileId(null);
  }
  function handleRenameTile(id: TileId, label: string) {
    const trimmed = label.trim();
    persist({ ...layout, overrides: { ...layout.overrides, [id]: { ...layout.overrides[id], label: trimmed || undefined } } });
  }
  // Dlaždice dosud nikde umístěná (schovaná, z EXTRA_NAV registru nebo vlastní odpočet) —
  // viz addableItems níže, otevírá se přes "+ Přidat dlaždici".
  function handleAddTile(id: TileId) {
    persist(addTile(layout, id, currentPageIndex));
  }
  // Sloučení dlaždice `editingTileId` s jinou dlaždicí/skupinou na stejné
  // stránce — vybráno v editor-modálu (sekce "Sloučit s…").
  function handleMergeInto(targetId: string) {
    if (!editingTileId || isGroupId(editingTileId) || isCountdownId(editingTileId) || !targetId) return;
    const next = isGroupId(targetId)
      ? addToGroup(layout, targetId, editingTileId as Page)
      : mergeTiles(layout, editingTileId as Page, targetId as Page, currentPageIndex);
    persist(next);
    setEditingTileId(null);
    setMergeTarget('');
  }
  function handleRemoveFromGroup(groupId: GroupId, tileId: Page) {
    persist(removeFromGroup(layout, groupId, tileId));
  }
  function handleDeleteGroup(groupId: GroupId) {
    persist(deleteGroup(layout, groupId));
    setEditingTileId(null);
  }
  function handleReset() {
    // I rozšiřující dlaždice (EXTRA_NAV): obnovení má rozmístit všechno,
    // na co má uživatel právo, ne jen základní sadu — jinak by se zbytek
    // musel dohledávat po jednom v „Přidat dlaždici".
    const next = getHomeLayout(null, visibleIds, extraVisibleIds, cols);
    setLayout(next);
    setHasCustomLayout(false);
    patchProfile({ home_layout: {} as any });
    if (user?.id) saveHomeLayout(user.id, {} as any);
  }
  /**
   * Přeskládá plochu do tří stránek (nástroje / výroba / zbytek) a doplní
   * dlaždice, které na ní ještě nejsou — včetně rozšiřujících.
   *
   * Je to výslovná akce, ne nic automatického: nová plocha se rozdělená
   * zakládá sama, ale komu už plocha leží v profilu (tedy všem, kdo appku
   * používají), tomu ji nikdo nesmí přepsat bez zeptání.
   */
  async function handleRozdelitDoStranek() {
    const ok = await potvrd(
      'Přeskládat dlaždice do tří stránek — nástroje vlevo, výroba uprostřed, zbytek vpravo?\n\n'
      + 'Doplní se hlavní moduly, které na ploše ještě nejsou (podzáložky ne). Barvy, velikosti a popisky zůstanou; '
      + 'schované dlaždice zůstanou schované. Tvoje dosavadní rozmístění se tím ztratí.',
      { potvrdit: 'Přeskládat' },
    );
    if (!ok) return;
    persist(rozdelVseDoStranek(layout, idsKRozmisteni(visibleIds, extraVisibleIds) as TileId[]));
    setCurrentPageIndex(VYCHOZI_STRANKA);
  }

  /**
   * Srazí dlaždice na TÉHLE stránce k sobě odshora, bez děr.
   *
   * Bez dotazu: je to malá, hned viditelná změna a vrátit se dá přetažením.
   * Platí jen na stránku, na které člověk zrovna je — ostatní se nesahá,
   * aby jedno klepnutí nepřeskládalo celou appku.
   */
  function handleVyrovnat() {
    persist(vyrovnejStranku(layout, currentPageIndex, cols));
  }

  function handleUnifyColors() {
    persist(unifyColorsByCategory(layout));
  }

  // Klik na dlaždici v mřížce (nebo v otevřené skupině) — 'signout' není
  // skutečná routovaná stránka (viz Layout.tsx NAV), je to jen dlaždice,
  // co se dá stejně jako ostatní přesouvat/přebarvit/dát do skupiny; klik
  // na ni se tu zvlášť odchytí a spustí odhlášení místo setPage.
  async function handleTileClick(id: TileId) {
    // 💨 Foukání CO2 — přepínač, ne obrazovka. Klepnutí spustí dvě minuty,
    // druhé klepnutí („STOP") je ukončí. Alarm po doběhnutí obstará
    // KegTimerNotificationManager, protože je to obyčejný odpočet.
    if (id === CO2_TILE_ID) {
      zavibruj('odskrtnuto');
      saveCountdowns(prepniCo2(getCountdowns()));
      setCountdowns(getCountdowns());
      return;
    }
    if (isCountdownId(id)) {
      const timerId = id.slice(3);
      const timer = countdowns.find((c) => c.id === timerId);
      const isDone = timer && timer.targetAt !== null && countdownRemainingMs(timer) === 0;
      if (isDone) {
        resetCountdown(timerId);
      } else {
        toggleCountdown(timerId);
      }
      return;
    }
    // Návod se otevře v okně nad plochou — je to čtení, ne obrazovka,
    // na kterou se odchází a pak se z ní musí vracet zpátky.
    if (id === 'navod') {
      setShowNavodModal(true);
      return;
    }
    // Nakládka závoz → Rozvoz rovnou na „Co naložit do auta" pro ten den,
    // který dlaždice ukazuje. Jako podzáložka jde datum, ne jen kód dne —
    // ten by u příštího týdne otevřel stejný den tohoto týdne (5. 11. 2026,
    // lib/nalozitNaZavoz.ts denProRozvoz).
    if (id === 'nakladka') {
      setPage('nakladka', undefined, nalozit?.datum);
      return;
    }
    // Rozbor = Sklad → Pohyby na celém aktuálním měsíci od 1. dne; týden se vybere tlačítkem.
    if (id === 'rozbor') {
      predvyberRozbor(businessDateISO());
      setPage('stock_pohyby');
      return;
    }
    if (id === 'signout') {
      if ((await potvrd('Odhlásit se z appky?'))) signOut();
      return;
    }
    if (id === 'notes') {
      setShowNotesModal(true);
      return;
    }
    if (id === 'checklists') {
      setShowChecklistModal(true);
      return;
    }
    setPage(id as Page);
  }

  // ☁️ Odeslat čekající offline frontu hned, ne až se appka sama chytne
  // signálu. Bez signálu nemá cenu to zkoušet — rovnou to řekni.
  async function odesliFrontuTed() {
    if (!isOnline()) { oznam('📵 Nejsi online — zápisy se odešlou samy, až bude signál.'); return; }
    oznam('Odesílám čekající zápisy…');
    try {
      const r = await syncQueue();
      setFrontaCeka(queueLength());
      if (r.failed > 0) oznam(`Odesláno ${r.ok}, ${r.failed} se nepovedlo (zůstává ${r.remaining}). Zkus to prosím znovu.`);
      else if (r.ok > 0) oznam(`✅ Odesláno ${r.ok} zápisů.`);
      else oznam('Fronta je prázdná.');
    } catch {
      oznam('Odeslání se nepovedlo — zkus to prosím znovu.');
    }
  }

  // Modály pro rychlé poznámky a denní checklist
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [showNavodModal, setShowNavodModal] = useState(false);
  const [showChecklistModal, setShowChecklistModal] = useState(false);

  // 🔀 Kdokoli zavolá setPage('notes') (vyhledávání, menu, záložky —
  // App.tsx to přesměruje sem, viz lib/homeNotes.ts), skončí tady s otevřeným
  // oknem poznámek. Mount efekt pokrývá "Domů se teprve montuje", event
  // pokrývá "na Domů už jsem" (stejný dvojitý vzorec jako
  // requestOrdersAutoImport/ORDERS_AUTO_IMPORT_EVENT v ordersFilter.ts).
  useEffect(() => {
    if (consumeOpenHomeNotesRequest()) setShowNotesModal(true);
    const otevri = () => { if (consumeOpenHomeNotesRequest()) setShowNotesModal(true); };
    window.addEventListener(OPEN_HOME_NOTES_EVENT, otevri);
    return () => window.removeEventListener(OPEN_HOME_NOTES_EVENT, otevri);
  }, []);

  // 💬 Kolik WhatsApp zpráv čeká na převod na objednávku. Hlásí to dlaždice
  // v horní řadě (viz níž) — dřív odznak v hlavičce, ta je pryč.
  const [pendingWhatsApp, setPendingWhatsApp] = useState(0);
  // 📵 Kdy naposledy něco dorazilo z telefonu. Když Tasker přestane posílat,
  // odznak jen zamrzne na starém čísle a vypadá to úplně normálně — stalo se
  // to 1. 9. 2026 a přišlo se na to až tím, že odeslané objednávky nikde
  // nebyly. Viz lib/whatsappTicho.ts.
  const [ticho, setTicho] = useState<TichoWhatsApp | null>(null);
  // 💓 Tep mostu — RYCHLÁ pojistka nezávislá na tom, jestli zrovna někdo
  // píše (viz lib/mostStav.ts). `mostStavRawRef` drží poslední načtený
  // řádek pro živý přepočet níž (posun času sám o sobě, bez nového dotazu).
  const [mostVarovani, setMostVarovani] = useState<MostVarovani>({ varovat: false, duvod: null });
  const mostStavRawRef = useRef<{ naposledy: string | null; pripojeno: boolean | null; poznamka: string | null } | null>(null);
  const nactiMostStav = () => {
    supabase
      .from('whatsapp_most_stav')
      .select('naposledy,pripojeno,poznamka')
      .eq('id', 'most')
      .maybeSingle()
      .then(({ data }) => {
        mostStavRawRef.current = data ?? null;
        setMostVarovani(vyhodnotMostStav(data ?? null, new Date()));
      });
  };
  useRealtime(['whatsapp_most_stav'], nactiMostStav);
  // 🔎 Kolik fotek tento měsíc přepsal Google Vision — od 900 varování
  // (zdarma je 1 000, pak se platí; přepis se nezastavuje). Bez migrace
  // 20261231290000_ocr_pocitadlo dotaz selže a dlaždice prostě nesvítí.
  const [ocr, setOcr] = useState<OcrVarovani>(ocrVarovani(0));
  const nactiOcr = () => {
    supabase
      .from('ocr_pouziti')
      .select('pocet')
      .eq('mesic', mesicOcr(new Date()))
      .maybeSingle()
      .then(({ data }) => setOcr(ocrVarovani(data?.pocet ?? 0)));
  };
  useRealtime(['ocr_pouziti'], nactiOcr);
  useEffect(nactiOcr, []);
  useEffect(() => {
    const nacti = () => {
      void fetchPendingWhatsAppCount().then(setPendingWhatsApp).catch(() => {});
      void fetchLastWhatsAppAt()
        .then((kdy) => setTicho(tichoWhatsApp(kdy, new Date())))
        .catch(() => {});
      nactiMostStav();
    };
    nacti();
    // Zpráva může přijít kdykoli — realtime na tabulku příchozích zpráv.
    // Funkce vrací rovnou odhlašovací callback, ne kanál.
    const odhlas = subscribeToWhatsAppMessages(() => nacti());
    // ⏱️ Živý přepočet BEZ nového dotazu do databáze. `ticho` i
    // `mostVarovani` se jinak přepočítají jen při novém fetchi (nová
    // zpráva / nový tep) — appka nechaná dlouho otevřená (tablet,
    // telefon na nabíječce) by pak ukazovala starý „v pořádku" stav
    // dlouho poté, co výpadek dávno přesáhl práh, protože se čas od
    // posledního fetche nikde nepřepočítal. Přepočet ze zapamatovaných
    // dat je zadarmo, může běžet často.
    const tik = setInterval(() => {
      setTicho((t) => (t ? tichoWhatsApp(t.posledni, new Date()) : t));
      setMostVarovani(vyhodnotMostStav(mostStavRawRef.current, new Date()));
    }, 3 * 60 * 1000);
    return () => { odhlas(); clearInterval(tik); };
  }, []);

  // 🍺 Výčepy po termínu, které se ještě nevrátily (viz lib/vycepyVenku.ts).
  const [vycepyPoTerminu, setVycepyPoTerminu] = useState<VycepVenku[]>([]);
  useEffect(() => {
    void nactiRezervace()
      .then((r) => setVycepyPoTerminu(vycepyVenku(r, businessDateISO())))
      .catch(() => {});
  }, []);

  // 📅 Jak dávno se dělala napočítaná inventura (viz lib/inventuraStari.ts).
  // Patří to sem, ne na obrazovku skladu: schodek roste tichem, a upozornění,
  // které je vidět jen když si na sklad vzpomenu, přesně tuhle díru nezacpe.
  const [stariInv, setStariInv] = useState<StariInventury | null>(null);
  useEffect(() => {
    void (async () => {
      try {
        const { data } = await nactiSdilenouTabulku('inventory');
        setStariInv(stariInventury((data as any[]) ?? [], businessDateISO()));
      } catch { /* upozornění není kritické — radši mlčet než rozbít plochu */ }
    })();
  }, []);

  // ---- Vlastní odpočty & časovače na ploše ----
  const [, forceTick] = useState(0);
  const [countdowns, setCountdowns] = useState<CountdownTimer[]>(() => getCountdowns());
  useEffect(() => {
    const handleUpdate = () => setCountdowns(getCountdowns());
    window.addEventListener(COUNTDOWN_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(COUNTDOWN_CHANGED_EVENT, handleUpdate);
  }, []);

  // ⏱️ Rychlé odpočty v liště nahoře: co v ní je a jak dlouho se odpočítává
  // si nastavuje majitel sám (lib/rychleOdpocty.ts, okno RychleOdpoctyModal).
  const [nastaveniOdpoctu, setNastaveniOdpoctu] = useState(() => getNastaveniRychlychOdpoctu());
  const [oknoOdpoctu, setOknoOdpoctu] = useState(false);
  useEffect(() => {
    const handleUpdate = () => setNastaveniOdpoctu(getNastaveniRychlychOdpoctu());
    window.addEventListener(RYCHLE_ODPOCTY_NASTAVENI_EVENT, handleUpdate);
    return () => window.removeEventListener(RYCHLE_ODPOCTY_NASTAVENI_EVENT, handleUpdate);
  }, []);

  // ---- Stopky na ploše ----
  const [stopwatchState, setStopwatchState] = useState<StopwatchState>(() => getStopwatchState());
  useEffect(() => {
    const handleUpdate = () => setStopwatchState(getStopwatchState());
    window.addEventListener(STOPWATCH_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(STOPWATCH_CHANGED_EVENT, handleUpdate);
  }, []);

  const hasRunningCountdowns = countdowns.some((c) => c.targetAt !== null);
  const isAnyTimerRunning = hasRunningCountdowns || stopwatchState.running;
  useEffect(() => {
    if (!isAnyTimerRunning) return;
    const id = setInterval(() => forceTick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [isAnyTimerRunning]);

  function isCountdownPinned(timerId: string) {
    const cid: CountdownTileId = `cd_${timerId}`;
    return layout.pages.some((page) => page.includes(cid));
  }

  function toggleCountdownPin(t: CountdownTimer) {
    const cid: CountdownTileId = `cd_${t.id}`;
    let nextLayout: ReturnType<typeof addTile>;
    if (isCountdownPinned(t.id)) {
      nextLayout = hideTile(layout, cid);
      oznam(`Odpočet "${t.label}" byl odebrán z plochy`);
    } else {
      nextLayout = addTile(layout, cid, 0);
      oznam(`Odpočet "${t.label}" byl připnut na plochu`);
    }
    setLayout(nextLayout);
    patchProfile({ home_layout: nextLayout as any });
    if (user?.id) saveHomeLayout(user.id, nextLayout);
  }

  function quickCreateCountdown(label: string, minutes: number, autoStart = true, pin = false) {
    const durationMs = Math.round(minutes * 60000);
    const newId = `t_${Math.random().toString(36).slice(2, 9)}`;
    const t: CountdownTimer = {
      id: newId,
      label: label.trim() || `${minutes} min`,
      durationMs: autoStart ? 0 : durationMs,
      initialDurationMs: durationMs,
      targetAt: autoStart ? Date.now() + durationMs : null,
      notifiedAt: null,
    };
    const nextList = [...countdowns, t];
    saveCountdowns(nextList);
    setCountdowns(nextList);

    if (pin) {
      const cid: CountdownTileId = `cd_${newId}`;
      const nextLayout = addTile(layout, cid, 0);
      setLayout(nextLayout);
      patchProfile({ home_layout: nextLayout as any });
      if (user?.id) saveHomeLayout(user.id, nextLayout);
      oznam(`⏱️ „${t.label}" ${autoStart ? 'spuštěn a ' : ''}přidán na plochu`);
    } else {
      oznam(`⏱️ „${t.label}" ${autoStart ? 'spuštěn' : 'vytvořen'}`);
    }
  }

  const [qaNewTimerLabel, setQaNewTimerLabel] = useState('');
  const [qaNewTimerMin, setQaNewTimerMin] = useState('2');
  const [qaShowAddForm, setQaShowAddForm] = useState(false);

  // ---- Rychlé poznámky & Nástěnka na ploše ----
  const [homeNotes, setHomeNotes] = useState<HomeNote[]>(() => getHomeNotes());
  useEffect(() => {
    const handleUpdate = () => setHomeNotes(getHomeNotes());
    window.addEventListener(HOME_NOTES_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(HOME_NOTES_CHANGED_EVENT, handleUpdate);
  }, []);

  // 📌 VZKAZY CELÉ SMĚNĚ. Poznámky jsou v appce dvoje (osobní a sdílené)
  // a dlaždice znala jen ty osobní — kdo v okně zapnul „Poslat všem", zapsal
  // vzkaz do té druhé přihrádky a dlaždice zůstala prázdná. Vypadalo to, že se
  // poznámka neuložila (z provozu 19. 9. 2026).
  const [sdilenePoznamky, setSdilenePoznamky] = useState<SdilenaPoznamka[]>([]);
  useEffect(() => {
    let zruseno = false;
    const nacti = async () => {
      const data = await nactiSdilene();
      if (!zruseno) setSdilenePoznamky(data);
    };
    void nacti();
    const obnov = () => { void nacti(); };
    window.addEventListener(SDILENE_POZNAMKY_ZMENA, obnov);
    return () => { zruseno = true; window.removeEventListener(SDILENE_POZNAMKY_ZMENA, obnov); };
  }, []);
  useRealtime(['sdilene_poznamky'], () => { void nactiSdilene().then(setSdilenePoznamky); });

  // ---- Denní checklist na ploše ----
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>(() => getDailyTasks().tasks);
  useEffect(() => {
    const handleUpdate = () => setDailyTasks(getDailyTasks().tasks);
    window.addEventListener(DAILY_CHECKLIST_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(DAILY_CHECKLIST_CHANGED_EVENT, handleUpdate);
  }, []);

  // ---- Živá dlaždice: Sklep (objem ležícího piva v hl a plné tanky) ----
  const [cellarLiveStats, setCellarLiveStats] = useState<{ activeTanks: number; totalHl: number } | null>(null);
  const nactiCellarLiveStats = () => {
    if (!visibleIds.includes('cellar')) return;
    supabase.from('cellar_tanks').select('status,current_volume_l').then(({ data }) => {
      const rows = data ?? [];
      const active = rows.filter((t: any) => t.status !== 'empty' && (t.current_volume_l || 0) > 0);
      const sumL = active.reduce((acc: number, t: any) => acc + (t.current_volume_l || 0), 0);
      if (active.length > 0) {
        setCellarLiveStats({ activeTanks: active.length, totalHl: Math.round(sumL / 100) });
      } else {
        setCellarLiveStats(null);
      }
    });
  };
  useEffect(() => { nactiCellarLiveStats(); }, [visibleIds]);

  // ---- Živá dlaždice Sklep: jednotlivé tanky s objemem ----
  // Odznak výš říká jen „6 tanků, 84 hl". Když je dlaždice zvětšená, vejde
  // se to, na co se člověk ve sklepě opravdu dívá: KTERÝ tank, JAKÉ pivo a
  // KOLIK v něm zbývá. Byla to jedna z věcí, pro kterou se chodilo do
  // Sklepa a hned zpátky.
  // Od 28. 9. 2026 VŠECHNY tanky, i prázdné („dlaždici sklep udělej tak, aby
  // šly vidět všechny tanky") — Spilka nejdřív, pak Tanky podle čísla.
  const [tankyNaPlochu, setTankyNaPlochu] = useState<{ id: string; label: string; pivo: string; barva: string | null; litry: number; kapacita: number; staci: boolean; prazdny: boolean; faze: FazeTanku | null }[]>([]);
  // Barvy piv z nastavení piv — přehledové dlaždice podle nich barví jednotlivá
  // piva, ať je na první pohled vidět rozdíl (28. 9. 2026). Klíč je id i jméno
  // (malými písmeny), protože řádky objednávek nesou jméno piva.
  const [barvyPiv, setBarvyPiv] = useState<Map<string, string | null>>(() => new Map());
  const nactiTankyNaPlochu = () => {
    if (!visibleIds.includes('cellar')) return;
    void (async () => {
      const [{ data: tanky }, { data: piva }, { data: sanitace }] = await Promise.all([
        supabase.from('cellar_tanks').select('id,label,current_beer_id,current_volume_l,initial_volume_l,capacity_l,status,kegging_active,kegging_ended_at'),
        supabase.from('beers').select('id,name,beer_color'),
        // Sanitační deník tanků — z něj se pozná „vysanitovaný" (lib/fazeTanku.ts).
        // Chyba čtení deníku tank neschová, jen zůstane „prázdný".
        supabase.from('sanitation_logs').select('tank_id,method,created_at').not('tank_id', 'is', null).order('created_at', { ascending: false }).limit(300),
      ]);
      // Sanitace se zapisuje i do úložiště zařízení (Cellar.tsx, kdyby selhala databáze).
      let mistniSanitace: ZapisSanitace[] = [];
      try { mistniSanitace = JSON.parse(localStorage.getItem('sanitation_logs_data') ?? '[]'); } catch { /* bez místního deníku */ }
      setBarvyPiv(barvyPivZDb((piva as any[]) ?? []));
      setTankyNaPlochu(sestavTankyNaPlochu({
        tanky: (tanky as any[]) ?? [],
        piva: (piva as any[]) ?? [],
        zapisySanitace: [...(((sanitace as any[]) ?? [])), ...(Array.isArray(mistniSanitace) ? mistniSanitace : [])],
      }));
    })();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { nactiTankyNaPlochu(); }, [visibleIds]);

  // ---- Živá dlaždice Objednávky: co se dnes veze ----
  const [dnesniZavoz, setDnesniZavoz] = useState<{ objednavek: number; kusu: number; mista: string[] } | null>(null);
  const nactiDnesniZavoz = () => {
    if (!visibleIds.includes('orders')) return;
    void (async () => {
      const dnes = businessDateISO();
      // Objednávky na dnešní závoz. Storno se nepočítá — nechystá se.
      //
      // `fetchAllRows` i na jeden den schválně: `orders` je rostoucí tabulka
      // a Supabase zahodí všechno nad tisícovkou bez chyby. Za jeden den se
      // tisíc objednávek nesejde, ale tohle je přesně ten druh úvahy, po
      // které za rok chybí v součtu kusy a nikdo neví proč (hlídá to test
      // strankovaniDotazu).
      const { data } = await fetchAllRows<any>('orders', 'id, place_name, status, order_items(quantity)')
        .eq('delivery_date', dnes)
        .neq('status', 'storno');
      const rows = ((data as any[]) ?? []);
      if (rows.length === 0) { setDnesniZavoz(null); return; }
      const kusu = rows.reduce(
        (acc, o) => acc + (((o.order_items as any[]) ?? []).reduce((s, i) => s + (Number(i.quantity) || 0), 0)),
        0,
      );
      const mista = rows
        .map((o) => String(o.place_name ?? '').trim())
        .filter((m) => m.length > 0);
      setDnesniZavoz({ objednavek: rows.length, kusu, mista });
    })();
  };
  useEffect(() => { nactiDnesniZavoz(); }, [visibleIds]);

  // ---- Živá dlaždice Rozvoz: co naložit na nejbližší závoz ----
  // Z provozu 28. 9. 2026: „dej tam, co naložit na závoz na další den."
  // Výpočet v lib/nalozitNaZavoz.ts; čte se týden dopředu, aby v pátek
  // ukázal pondělí.
  // Všechny nakládky po dnech (okno má přepínač dnů) a výchozí z nich —
  // tu ukazuje dlaždice v úpravě plochy a na ni se otevírá Rozvoz.
  const [nakladky, setNakladky] = useState<NalozitNaZavoz[]>([]);
  const nalozit = useMemo(() => {
    const vychozi = vychoziNakladka(nakladky, businessDateISO());
    return nakladky.find((n) => n.datum === vychozi && n.datum !== BEZ_DATA) ?? null;
  }, [nakladky]);
  // ✅ Zaškrtávátko „Přehled nakládky na ploše" v Rozvozu nechá v home_layout
  // požadavek (lib/homeLayout.ts) — tady se provede a smaže. Smazání musí jít
  // i do cloudu (null), jinak by se při dalším načtení provedl znovu.
  const pozadavekNakladky = (profile as any)?.home_layout?.nakladkaPozadavek as PozadavekNakladky | undefined;
  useEffect(() => {
    if (pozadavekNakladky !== 'pridat' && pozadavekNakladky !== 'odebrat') return;
    const next = ensureTrailingEmptyPage(ensurePositions(pouzijPozadavekNakladky(layout, pozadavekNakladky), cols));
    setLayout(next);
    setHasCustomLayout(true);
    patchProfile({ home_layout: next as any });
    if (user?.id) saveHomeLayout(user.id, { ...next, nakladkaPozadavek: null } as any);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pozadavekNakladky]);

  // Nakládka se načítá, jen když dlaždici někdo na ploše má (od 28. 9. 2026
  // si ji každý přidává sám).
  const maNakladku = layout.pages.some((p) => p.includes('nakladka'));
  const nactiNalozit = () => {
    if (!extraVisibleIds.includes('nakladka') || !maNakladku) return;
    void (async () => {
      const dnes = businessDateISO();
      const sloupce = 'delivery_date, status, place_name, is_delivered, order_items(beer_name, package_label, quantity)';
      // Dnes až týden dopředu + nezavezené bez data závozu z TOHOTO týdne
      // („Neuvedeno", 6. 10. 2026; od pondělí, ne 7 dní zpět — 30. 10. 2026).
      const [{ data: sDatem }, { data: bezData }] = await Promise.all([
        fetchAllRows<any>('orders', sloupce).gte('delivery_date', dnes).lte('delivery_date', posunDen(dnes, 7)).neq('status', 'storno'),
        fetchAllRows<any>('orders', sloupce).is('delivery_date', null).gte('order_date', zacatekTydneBezData(dnes)).eq('is_delivered', false).neq('status', 'storno'),
      ]);
      setNakladky(nakladkyPoDnech([...((sDatem as any[]) ?? []), ...((bezData as any[]) ?? [])], dnes));
    })();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { nactiNalozit(); }, [visibleIds, maNakladku]);

  // ---- Živá dlaždice Sklad: co se dnes stalo ----
  // Dosud se to skládalo z pěti obrazovek (KEG, Lahve, Fasování, Odpis,
  // Závoz) a nikdo to nedělal. Sčítají se POHYBY dne po druzích — stav
  // skladu se tu nepočítá, ten umí jedině lib/stockLedger.ts.
  const [souhrn, setSouhrn] = useState<SouhrnDne | null>(null);
  const nactiSouhrnDne = () => {
    if (!visibleIds.includes('dashboard')) return;
    void (async () => {
      const dnes = businessDateISO();
      // Čte se jen dnešek: souhrn dne nepotřebuje historii a stahovat
      // celý sklad kvůli jedné dlaždici by plochu zdrželo.
      // `fetchAllRows` i u jednodenního dotazu: jsou to rostoucí tabulky a
      // Supabase zahodí všechno nad tisícovkou bez chyby. Za jeden den se
      // tisíc zápisů nesejde, ale tohle je přesně ta úvaha, po které za rok
      // v souhrnu chybí kusy a nikdo neví proč (hlídá test strankovaniDotazu).
      // Audit 9. 10. 2026: souhrn dne dřív neznal akce, přefuk, sudy
      // spotřebované na lahve ani dorovnání — teď stejné zdroje jako Sklad.
      const [bot, keg, fa, fp, wo, zd, ak, pf, adj, obaly] = await Promise.all([
        fetchAllRows<any>('bottling', 'entry_date,beer_id,package_id,quantity,kegs_used,kegs_used_package_id,source_volume_l,note,created_at').eq('entry_date', dnes),
        // POZOR: kegs_used/kegs_used_package_id jsou sloupce BOTTLING (sudy
        // spotřebované na stáčení lahví), ne kegging. Když se vyžádaly tady,
        // celý dotaz spadl na 'column kegging.kegs_used does not exist' —
        // a souhrn dne tiše ukazoval nulu stáčení KEG.
        fetchAllRows<any>('kegging', 'entry_date,beer_id,package_id,quantity').eq('entry_date', dnes),
        fetchAllRows<any>('fasovani', 'entry_date,beer_id,package_id,quantity').eq('entry_date', dnes),
        fetchAllRows<any>('fasovani_private', 'entry_date,beer_id,package_id,quantity').eq('entry_date', dnes),
        fetchAllRows<any>('writeoffs', 'entry_date,beer_id,package_id,quantity').eq('entry_date', dnes),
        // Sloupec se jmenuje deduct_date, ne deducted_date — dotaz proto vždy
        // spadl a v souhrnu dne nebyl vidět ani jeden závoz.
        fetchAllRows<any>('zavoz_deductions', 'deduct_date,beer_id,package_id,quantity').eq('deduct_date', dnes),
        fetchAllRows<any>('akce', 'entry_date,items:akce_items(beer_id,package_id,quantity_taken,quantity_returned)').eq('entry_date', dnes),
        fetchAllRows<any>('keg_prefuk', 'entry_date,beer_id,from_package_id,from_count,to_package_id,to_count').eq('entry_date', dnes),
        fetchAllRows<any>('inventory_adjustments', 'entry_date,beer_id,package_id,quantity,order_id,reason').eq('entry_date', dnes),
        supabase.from('packages').select('id,kind,volume_l,label'),
      ]);
      const pohyby = buildMovements({
        akceRows: (ak.data as any[]) ?? [],
        prefukRows: (pf.data as any[]) ?? [],
        adjustmentRows: (adj.data as any[]) ?? [],
        packages: (obaly.data as any[]) ?? [],
        bottlingRows: (bot.data as any[]) ?? [],
        keggingRows: (keg.data as any[]) ?? [],
        fasovaniRows: (fa.data as any[]) ?? [],
        prodejnaRows: (fp.data as any[]) ?? [],
        writeoffsRows: (wo.data as any[]) ?? [],
        zavozDeductionRows: (zd.data as any[]) ?? [],
      });
      setSouhrn(souhrnDne(pohyby, dnes));
    })();
  };
  useEffect(() => { nactiSouhrnDne(); }, [visibleIds]);

  // ---- Živá dlaždice: Dnešní plánované stáčení lahví ----
  const [bottlingTodayCount, setBottlingTodayCount] = useState<number | null>(null);
  const nactiBottlingTodayCount = () => {
    if (!visibleIds.includes('bottling') && !visibleIds.includes('bottling_needs')) return;
    const dnes = businessDateISO();
    supabase.from('bottling_plans').select('id', { count: 'exact', head: true })
      .eq('planned_date', dnes)
      .eq('status', 'planned')
      .then(({ count }) => setBottlingTodayCount(count && count > 0 ? count : null));
  };
  useEffect(() => { nactiBottlingTodayCount(); }, [visibleIds]);

  // Modál rychlých akcí (Quick Actions)
  const [quickActionsTile, setQuickActionsTile] = useState<TileId | null>(null);

  const QUICK_ACTIONS: Partial<Record<Page, { id: string; label: string; sublabel?: string; icon: any; onClick: () => void }[]>> = useMemo(() => ({
    kegging: [
      { id: 'zapis', label: 'Nové stočení sudů', sublabel: 'Zápis stočení KEG piva', icon: IkonaSud, onClick: () => setPage('kegging', undefined, 'zapis') },
      { id: 'prehled', label: 'Přehled stočení', sublabel: 'Historie a statistika stočených sudů', icon: BarChart3, onClick: () => setPage('kegging', undefined, 'prehled') },
      { id: 'potreba', label: 'Potřeba sudů na závoz', sublabel: 'Výpočet chybějících sudů pro závozy', icon: TrendingDown, onClick: () => setPage('kegging', undefined, 'potreba') },
      { id: 'prefuk', label: 'Přefukování sudů', sublabel: 'Zápis a evidence přefuků', icon: ArrowLeftRight, onClick: () => setPage('kegging', undefined, 'prefuk') },
      { id: 'rezani', label: 'Řezání piva', sublabel: 'Stáčení ze dvou tanků v poměru', icon: Scissors, onClick: () => setPage('kegging', undefined, 'rezani') },
    ],
    bottling: [
      { id: 'zapis', label: 'Nové lahvování', sublabel: 'Zápis stočených lahví do skladu', icon: IkonaLahev, onClick: () => setPage('bottling', undefined, 'zapis') },
      { id: 'prehled', label: 'Přehled stočených lahví', sublabel: 'Historie a šarže lahvování', icon: BarChart3, onClick: () => setPage('bottling', undefined, 'prehled') },
      { id: 'potreby', label: 'Potřeby a plánování', sublabel: 'Plán stáčení lahví a materiál', icon: CalendarDays, onClick: () => setPage('bottling_needs') },
    ],
    orders: [
      { id: 'vse', label: 'Seznam objednávek', sublabel: 'Přehled všech aktivních objednávek', icon: ClipboardList, onClick: () => setPage('orders') },
      { id: 'zavoz', label: 'Rozvoz & Závozový list', sublabel: 'Plánování tras a závozů odběratelům', icon: Truck, onClick: () => setPage('orders_zavoz') },
      { id: 'whatsapp', label: 'Importovat WhatsApp zprávy', sublabel: 'Automatický převod zpráv na objednávky', icon: MessageCircle, onClick: () => { requestOrdersAutoImport(); setPage('orders'); } },
    ],
    orders_zavoz: [
      { id: 'zavoz', label: 'Závozový plánovač', sublabel: 'Rozvoz objednávek a plán tras', icon: Truck, onClick: () => setPage('orders_zavoz') },
      { id: 'objednavky', label: 'Všechny objednávky', sublabel: 'Přehled objednávek', icon: ClipboardList, onClick: () => setPage('orders') },
    ],
    cellar: [
      { id: 'lezacke', label: 'Ležácké tanky', sublabel: 'Stav tanků, stupňovitost, objemy a ležení', icon: Snowflake, onClick: () => setPage('cellar', undefined, 'lezacke') },
      { id: 'spilka', label: 'Spilka (hlavní kvašení)', sublabel: 'Kvasné tanky, mladina a kvašení', icon: FlaskConical, onClick: () => setPage('cellar', undefined, 'spilka') },
      { id: 'bez_tanku', label: 'Stáčení bez tanku', sublabel: 'Přiřadit stáčení k tanku, ze kterého se stáčelo', icon: ArrowLeftRight, onClick: () => setPage('cellar', undefined, 'bez_tanku') },
    ],
    // Kalkulačky vrácené 5. 10. 2026 („kalkulačky tam vrať, jak byly").
    concentration: [
      { id: 'kalkulacka', label: 'Kalkulačka ředění & koncentrace', sublabel: 'Sudy z množství, chemie, převod jednotek', icon: FlaskConical, onClick: () => setPage('concentration') },
    ],
    dashboard: [
      { id: 'sklad', label: 'Přehled skladu', sublabel: 'Kompletní stav piv a zásob', icon: BarChart3, onClick: () => setPage('dashboard') },
      { id: 'vratky', label: 'Evidence vratek sudů', sublabel: 'Příjem a evidence prázdných kegů', icon: IkonaSud, onClick: () => setPage('stock') },
      { id: 'odpis', label: 'Odpis ze skladu', sublabel: 'Zápis vadných nebo vylitých zásob', icon: TrendingDown, onClick: () => setPage('writeoffs') },
      { id: 'sklo', label: 'Sklo, etikety, podtáčky', sublabel: 'Materiály a promo předměty', icon: GlassWater, onClick: () => setPage('sklo_promo') },
    ],
    stock: [
      { id: 'vratky', label: 'Vratky sudů', sublabel: 'Příjem a vracení kegů od odběratelů', icon: IkonaSud, onClick: () => setPage('stock') },
      { id: 'sklad', label: 'Stav skladu piva', sublabel: 'Přehled naskladněných sudů a lahví', icon: BarChart3, onClick: () => setPage('dashboard') },
    ],
    vehicles: [
      { id: 'jizdy', label: 'Kniha jízd — nová jízda', sublabel: 'Záznam trasy a ujetých kilometrů', icon: BookOpen, onClick: () => setPage('kniha_jizd', undefined, 'jizdy') },
      { id: 'tankovani', label: 'Zapsat tankování PHM', sublabel: 'Litrů, cena a účtenky za naftu/benzín', icon: Droplet, onClick: () => setPage('kniha_jizd', undefined, 'tankovani') },
      { id: 'auta', label: 'Správa aut & STK', sublabel: 'Platnosti STK a dálničních známek', icon: Car, onClick: () => setPage('vehicles') },
    ],
    kniha_jizd: [
      { id: 'jizda', label: 'Zapsat novou jízdu', sublabel: 'Cíl cesty, řidič a kilometry', icon: BookOpen, onClick: () => setPage('kniha_jizd', undefined, 'jizdy') },
      { id: 'tank', label: 'Zapsat tankování PHM', sublabel: 'Účtenka a stav nádrže', icon: Droplet, onClick: () => setPage('kniha_jizd', undefined, 'tankovani') },
      { id: 'auta', label: 'Přehled vozidel', sublabel: 'Seznam aut v pivovaru', icon: Car, onClick: () => setPage('vehicles') },
    ],
    haccp: [
      { id: 'denik', label: 'Sanitační deník', sublabel: 'Zápis a protokoly sanitací', icon: FileText, onClick: () => setPage('sanitation_log') },
      { id: 'checklists', label: 'Kontrolní checklisty', sublabel: 'Denní a týdenní kontrolní seznamy', icon: ClipboardCheck, onClick: () => setPage('checklists') },
      { id: 'haccp', label: 'Sanitace výčepů a kegů', sublabel: 'HACCP evidence sanitačních cyklů', icon: Shield, onClick: () => setPage('haccp') },
    ],
    sanitation_log: [
      { id: 'denik', label: 'Nový zápis sanitace', sublabel: 'Záznam provedené sanitace', icon: FileText, onClick: () => setPage('sanitation_log') },
      { id: 'checklists', label: 'Checklisty', sublabel: 'Kontroly v pivovaru', icon: ClipboardCheck, onClick: () => setPage('checklists') },
    ],
    prodejna: [
      { id: 'pokladna', label: 'Nový prodej na prodejně', sublabel: 'Přímý nákup zákazníka', icon: Store, onClick: () => setPage('prodejna') },
      { id: 'historie', label: 'Přehled tržeb a historie', sublabel: 'Uzávěrky a souhrny prodeje', icon: Receipt, onClick: () => setPage('prodejna', undefined, 'historie') },
    ],
    depozitar: [
      { id: 'odberatele', label: 'Odběratelé', sublabel: 'Adresy, kontakty a závozy hospod', icon: MapPin, onClick: () => setPage('places') },
      { id: 'piva', label: 'Katalog piv', sublabel: 'Druhy piv, EPM, IBU a barvy', icon: BeerIcon, onClick: () => setPage('beers') },
      { id: 'obaly', label: 'Číselník obalů', sublabel: 'Sudy, lahve, přepravky a zálohy', icon: Tag, onClick: () => setPage('packages') },
      { id: 'cenik', label: 'Ceník piva a obalů', sublabel: 'Aktuální ceny a sazby', icon: Receipt, onClick: () => setPage('pricelist') },
    ],
    places: [
      { id: 'odberatele', label: 'Seznam odběratelů', sublabel: 'Správa hospod a kontaktů', icon: MapPin, onClick: () => setPage('places') },
      { id: 'cenik', label: 'Ceník', sublabel: 'Ceník pro odběratele', icon: Receipt, onClick: () => setPage('pricelist') },
    ],
    akce: [
      { id: 'akce', label: 'Pivní akce a festivaly', sublabel: 'Zapůjčené výčepy, piva a stánky', icon: Sparkles, onClick: () => setPage('akce') },
      { id: 'exkurze', label: 'Exkurze pivovaru', sublabel: 'Prohlídky a degustace', icon: Compass, onClick: () => setPage('exkurze') },
      { id: 'vycepy', label: 'Půjčovna výčepů', sublabel: 'Evidence zapůjčených chlazení', icon: IkonaVycep, onClick: () => setPage('vycepy') },
    ],
  }), [setPage]);

  // ---- Hledat a WhatsApp — přesunuté z hlavičky (Layout.tsx) sem jako
  // dlaždice, ať jsou na Domů ve stejném stylu jako zbytek launcheru.
  // Hlavička je schovává jen na téhle stránce (viz Layout.tsx, isHome). ----
  const [showSearchModal, setShowSearchModal] = useState(false);

  // Upozornění na STK / dálniční známku vozidel — jen komu je to nastaveno
  // v Uživatelích (nebo admin), a jen dokud to ten člověk jednou nepotvrdí.
  const canSeeVehicleAlerts = profile?.role === 'admin' || !!(profile as any)?.receive_vehicle_alerts;
  const [vehicleAlerts, setVehicleAlerts] = useState<VehicleAlert[]>([]);
  const nactiVehicleAlerts = () => {
    if (!canSeeVehicleAlerts) { setVehicleAlerts([]); return; }
    supabase.from('vehicles').select('*').then(({ data }) => {
      const rows = (data as Vehicle[]) ?? [];
      const alerts: VehicleAlert[] = [];
      rows.forEach((v) => {
        const stk = getVehicleExpiryStatus(v.stk_valid_until);
        if (stk.status === 'warning' || stk.status === 'expired') {
          alerts.push({ vehicleName: v.name, kind: 'stk', label: `STK: ${stk.label}`, status: stk.status });
        }
        const toll = getVehicleExpiryStatus(v.highway_toll_valid_until);
        if (toll.status === 'warning' || toll.status === 'expired') {
          alerts.push({ vehicleName: v.name, kind: 'dalnice', label: `Dálniční známka: ${toll.label}`, status: toll.status });
        }
      });
      setVehicleAlerts(alerts);
    });
  };
  useEffect(() => { nactiVehicleAlerts(); }, [canSeeVehicleAlerts]);
  // Je dlaždice Auta přímo na ploše (ne ve složce)? Pak upozornění nese ona.
  const autaNaPlose = kreslenyLayout.pages.some((stranka) => stranka.includes('vehicles' as any));
  // Odznak dlaždice Obchod (počet upozornění) — načítá se jen tomu, kdo Obchod
  // vidí a má dlaždici přímo na ploše.
  const obchodNaPlose = kreslenyLayout.pages.some((stranka) => stranka.includes('obchod' as any));
  const obchodUpozorneni = useObchodUpozorneni(obchodNaPlose && canUserView(profile?.role, user?.id, 'entry', userPerms));

  // 🔴 Živé dlaždice na Domů (sklep, dnešní závoz, sklad dne, plán stáčení
  // lahví, vozidla) se dřív načetly JEN při otevření appky — kdo měl Domů
  // otevřené na tabletu v kanceláři a sklepník mezitím upravil tank na
  // telefonu, viděl starý stav, dokud appku sám neobnovil (z provozu
  // 16. 9. 2026, stejná chyba jako u Skladu/Stáčení KEG — viz useRealtime
  // v lib/supabase.ts). Jeden odběr pro všech šest dlaždic najednou, každá
  // funkce si sama pohlídá, jestli je vůbec na ploše vidět.
  useRealtime(
    ['cellar_tanks', 'beers', 'orders', 'order_items', 'bottling', 'kegging', 'fasovani', 'fasovani_private', 'writeoffs', 'zavoz_deductions', 'bottling_plans', 'vehicles'],
    () => {
      nactiCellarLiveStats();
      nactiTankyNaPlochu();
      nactiDnesniZavoz();
      nactiSouhrnDne();
      nactiBottlingTodayCount();
      nactiVehicleAlerts();
    },
  );

  // Nová verze appky — dřív automaticky vyskakující modál, teď jen tichá
  // dlaždice na Domů (stejný princip jako "Vozidla — STK/známka" níže):
  // uživatel si aktualizaci spustí sám kliknutím, kdy se mu to hodí, appka
  // ho k tomu nenutí uprostřed rozdělané práce.
  const [newVersionInfo, setNewVersionInfo] = useState<VersionInfo | null>(null);
  useEffect(() => onNewVersion((info) => setNewVersionInfo(info)), []);
  // Lišta „Nová verze" visí nad KAŽDOU obrazovkou (Layout.tsx). Dokud je
  // vidět, dlaždice se nekreslí — jinak stojí na ploše dvakrát totéž vedle
  // sebe. Po zavření lišty ji dlaždice vystřídá, aby aktualizace nezmizela.
  const [listaVerzeZavrena, setListaVerzeZavrena] = useState<string | null>(() => zavrenaVerzeListy());
  useEffect(() => {
    const obnov = () => setListaVerzeZavrena(zavrenaVerzeListy());
    window.addEventListener(VERZE_LISTA_EVENT, obnov);
    return () => window.removeEventListener(VERZE_LISTA_EVENT, obnov);
  }, []);
  const ukazatDlazdiciVerze = !!newVersionInfo && listaVerzeZavrena === newVersionInfo.version;

  // Připomínková dlaždice na měsíční úklid — zůstává vidět, dokud ho uživatel
  // buď neudělá (tlačítko "Už je to provedeno" v modálu MonthlyCleanupWarning,
  // App.tsx), nebo měsíc neskončí. Modál žije mimo Domů, proto se poslouchá
  // vlastní event místo přímého sdílení reactu stavu (viz monthlyCleanup.ts).
  const [monthlyCleanupPending, setMonthlyCleanupPending] = useState(() => isMonthlyCleanupPending());
  useEffect(() => {
    const recheck = () => setMonthlyCleanupPending(isMonthlyCleanupPending());
    recheck();
    window.addEventListener(MONTHLY_CLEANUP_CHANGED_EVENT, recheck);
    return () => window.removeEventListener(MONTHLY_CLEANUP_CHANGED_EVENT, recheck);
  }, []);

  // 💾 Zálohu si admin stahuje z běžné dlaždice „Stáhnout zálohu" (NAV
  // 'zaloha' → screens/ZalohaScreen.tsx). Když se dlouho nestahovala, ukáže
  // se na té dlaždici odznak s počtem dní — tichá pojistka, ať se nezapomene
  // (jen pro admina, jen ten může zálohovat).
  const [zalohaDnu, setZalohaDnu] = useState<number | null>(null);
  const [zalohaChybi, setZalohaChybi] = useState(false);
  useEffect(() => {
    if (!isAdmin) { setZalohaChybi(false); return; }
    setZalohaDnu(dnuOdZalohy());
    setZalohaChybi(isWeeklyBackupDue());
  }, [isAdmin]);

  // 🛟 Noční šifrovaná záloha v GitHubu (lib/zalohaStav.ts) — dřív mohla
  // týdny tiše stát a z telefonu to nikdo neviděl. Jen admin, stejně jako výš.
  const [nocniZaloha, setNocniZaloha] = useState<StavZalohy['stav']>('neznamo');
  useEffect(() => {
    if (!isAdmin) { setNocniZaloha('neznamo'); return; }
    let zruseno = false;
    void nactiBehyZalohy().then((b) => { if (!zruseno) setNocniZaloha(vyhodnotZalohu(b, new Date()).stav); });
    return () => { zruseno = true; };
  }, [isAdmin]);

  // Offline fronta — kolik zápisů čeká na odeslání do cloudu. Zápisy bez
  // signálu se ukládají do prohlížeče a odešlou se samy, jen to dosud nikde
  // nesvítilo: kolik jich čeká poznal jen ten, kdo otevřel Nastavení. Když
  // se telefon dlouho nepotká se sítí (nebo synchronizace tiše padá), je to
  // nejdřív vidět tady, ne až tím, že data někde nejsou.
  const [frontaCeka, setFrontaCeka] = useState(() => { try { return queueLength(); } catch { return 0; } });
  useEffect(() => onQueueChange((n) => setFrontaCeka(n)), []);

  // Jednorázová nápověda na dvě věci, které se nedají uhádnout: přidržení
  // dlaždice (rychlé akce) a tah dolů (hledání). Ukáže se jednou a po
  // odklepnutí už nikdy — viz napovedy.ts.
  const [ukazNapovedu, setUkazNapovedu] = useState(() => maSeZobrazit('plocha-gesta'));
  function zavriNapovedu() {
    oznacZobrazenou('plocha-gesta');
    setUkazNapovedu(false);
  }

  const editingGroup = editingTileId && isGroupId(editingTileId) ? layout.groups[editingTileId] : null;
  const editingItem = editingTileId && !isGroupId(editingTileId)
    ? (navById.get(editingTileId as Page) ?? (isCountdownId(editingTileId) ? ({ id: editingTileId as any, label: countdowns.find((c) => c.id === editingTileId.slice(3))?.label ?? 'Odpočet', icon: AlarmClock, group: 'Nástroje' as const } as NavItem) : null))
    : null;
  const editingOverride = editingTileId ? (layout.overrides[editingTileId] ?? {}) : null;

  // Dlaždice, co jde přidat přes "+ Přidat dlaždici": schované (layout.hidden)
  // + EXTRA_NAV položky, co ještě nejsou na žádné stránce ani ve skupině
  // + vlastní odpočty (countdowns).
  // Sjednocené v jednom seznamu — addTile() zvládne oba případy stejně
  // (odebere ze staré pozice, ať už to byla stránka nebo hidden).
  const placedSet = useMemo(() => {
    const s = new Set<TileId>();
    layout.pages.flat().forEach((id) => { s.add(id); });
    Object.values(layout.groups).forEach((g) => g.memberIds.forEach((m) => s.add(m)));
    return s;
  }, [layout.pages, layout.groups]);

  // Dlaždice, co jsou už na TÉTO stránce, se v seznamu nenabízí (nedává
  // smysl přidávat je znovu) — ale dlaždice umístěné na JINÉ stránce se
  // nabízí taky (výběr ji sem PŘESUNE, viz addTile), jen se zeleně
  // odznakují jako "už někde je", ať je jasné, co se stane.
  const currentPageSet = useMemo(() => new Set(layout.pages[currentPageIndex] ?? []), [layout.pages, currentPageIndex]);

  const addableCountdowns = useMemo(
    () => countdowns
      .filter((c) => !currentPageSet.has(`cd_${c.id}`))
      .map((c) => ({
        item: {
          id: `cd_${c.id}` as any,
          label: `${c.label} (${formatDurationMs(c.initialDurationMs || c.durationMs)})`,
          icon: AlarmClock,
          group: 'Nástroje' as const,
        } as NavItem,
        alreadyPlaced: placedSet.has(`cd_${c.id}`),
        category: 'Odpočty' as const,
      })),
    [countdowns, currentPageSet, placedSet]
  );

  const addableItems = useMemo(
    () => [
      ...[...visible, ...extraVisible]
        .filter((n) => !currentPageSet.has(n.id))
        .map((n) => ({ item: n, alreadyPlaced: placedSet.has(n.id), category: (PAGE_CATEGORY[n.id] ?? 'Ostatní') as Category | 'Ostatní' | 'Odpočty' })),
      ...addableCountdowns,
    ],
    [visible, extraVisible, currentPageSet, placedSet, addableCountdowns]
  );

  // Seskupené podle kategorie (stejné pořadí a rodina barev jako hlavní
  // mřížka, viz CATEGORY_ORDER/CATEGORY_SHADES) — v každé kategorii má
  // položka vlastní odstín (jen pro rozlišení v seznamu), ne nutně stejnou
  // barvu jako její skutečná dlaždice v mřížce.
  const addableGroups = useMemo(() => {
    const byCategory = new Map<Category | 'Ostatní' | 'Odpočty', typeof addableItems>();
    addableItems.forEach((entry) => {
      const cat = entry.category;
      if (!byCategory.has(cat)) byCategory.set(cat, []);
      byCategory.get(cat)!.push(entry);
    });
    const order: (Category | 'Ostatní' | 'Odpočty')[] = [...CATEGORY_ORDER, 'Odpočty', 'Ostatní'];
    return order
      .filter((cat) => byCategory.has(cat))
      .map((cat) => ({ category: cat, items: byCategory.get(cat)! }));
  }, [addableItems]);

  function shadeFor(cat: Category | 'Ostatní' | 'Odpočty', indexInCategory: number): string {
    if (cat === 'Odpočty') return COLOR_HEX.violet;
    if (cat === 'Ostatní') return COLOR_HEX.slate;
    const shades = CATEGORY_SHADES[cat];
    return COLOR_HEX[shades[indexInCategory % shades.length]];
  }

  // Poslední naměřená doba stočení sudu — rychlý přehled přímo na dlaždici
  // "Stočení sudu" (badge), bez nutnosti otevírat nástroj.
  const [kegLastDuration, setKegLastDuration] = useState<string | null>(null);
  useEffect(() => {
    const state = getKegTimerState();
    if (state.history.length > 0) setKegLastDuration(formatDurationMs(state.history[state.history.length - 1]));
  }, [layout]);

  const openGroup = openGroupId ? layout.groups[openGroupId] : null;

  return (
    <div className="flex flex-col gap-4 min-h-full">
      {/* Lišta (zajíc, lupa, úprava, nastavení, odhlášení) úplně nahoře
          (28. 9. 2026: „to menu logo zajíc, lupa, nastavení, odhlášení dej
          úplně nahoru"). */}
      <div className="hs-pager" style={{ marginBottom: 0 }}>
          {/* Značka pivovaru vlevo nahoře — jen zajíc s půllitrem, celý
              nápis by se do lišty nevešel. Je to obrázek, ne tlačítko:
              klepnutí sem nesmí nic udělat, prst si na horním okraji
              odpočívá. */}
          <img
            src="/logo-zajic-znak.svg"
            alt=""
            aria-hidden="true"
            className="hs-pager-znak vlastni-vyska"
          />
          {(layout.pages.length > 1 || editMode) && !zobrazVsechnyStrankyNajednou && !jednaStranka && (
          <>
          <button
            type="button"
            className="hs-pager-arrow vlastni-vyska"
            disabled={currentPageIndex === 0}
            onClick={() => setCurrentPageIndex((i) => Math.max(0, i - 1))}
            title="Předchozí stránka"
            aria-label="Předchozí stránka"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="hs-pager-dots">
            {layout.pages.map((_, i) => (
              <button
                key={i}
                type="button"
                className={`hs-pager-dot vlastni-vyska ${i === currentPageIndex ? 'active' : ''}`}
                onClick={() => setCurrentPageIndex(i)}
                title={`Stránka ${i + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="hs-pager-arrow vlastni-vyska"
            disabled={currentPageIndex === layout.pages.length - 1}
            onClick={() => setCurrentPageIndex((i) => Math.min(layout.pages.length - 1, i + 1))}
            title="Další stránka"
            aria-label="Další stránka"
          >
            <ChevronRight size={18} />
          </button>
          </>
          )}
          {/* ⏱️ Rychlé odpočty místo lupy (28. 9. 2026: „nahoru, jak je lupa,
              dej kulatou ikonu CO2 … kotel 2 minuty, sud malý 8 minut, velký
              15 minut"; „tu lupu můžeš vymazat"). Klepnutí spustí, další
              zastaví — stejně jako dlaždice CO2 (lib/rychleOdpocty.ts).
              Hledání zůstává na přetažení plochy dolů. */}
          {/* Co je v liště a na jak dlouho si majitel nastavuje sám (18. 11. 2026:
              „ať je tam volba různých libovolných odpočtů") — viz tlačítko
              s budíkem a plusem za ikonami. Vlastní odpočty ukazují místo
              ikony svůj čas. */}
          {seznamRychlychOdpoctu(nastaveniOdpoctu, { co2: CO2_ZAPNUTO }).map((r) => {
            const bezi = rychlyBezi(countdowns, r.id);
            const zbyva = rychlyZbyva(countdowns, r.id, nastaveniOdpoctu);
            const delka = popisDelky(r.delkaMs);
            return (
              <button
                key={r.id}
                type="button"
                className={`hs-pager-manage hs-rychly vlastni-vyska ${bezi ? 'hs-rychly-bezi' : ''}`}
                title={bezi ? `${r.popis} — zbývá ${formatDurationMs(zbyva)}, klepnutím zastavíš` : `${r.popis} — spustit odpočet ${delka}`}
                aria-label={bezi ? `${r.popis}: zbývá ${formatDurationMs(zbyva)}, zastavit` : `${r.popis}: spustit ${delka}`}
                onClick={() => {
                  zavibruj('odskrtnuto');
                  // Při spuštění (ne zastavení) se zajistí upozornění na displej — lib/odpoctyPush.ts.
                  if (!bezi) void zajistiUpozorneniOdpoctu();
                  saveCountdowns(prepniRychlyOdpocet(getCountdowns(), r.id, Date.now(), nastaveniOdpoctu));
                  setCountdowns(getCountdowns());
                }}
              >
                {bezi ? (
                  <span className="hs-rychly-cas">{kratkyCas(zbyva)}</span>
                ) : r.id === CO2_ID ? (
                  <span className="hs-rychly-co2">CO2</span>
                ) : r.id === 'rychly-kotel' ? (
                  <Flame size={17} />
                ) : r.id === 'rychly-sud-maly' ? (
                  <IkonaSud className="hs-sud-maly" />
                ) : r.id === 'rychly-sud-velky' ? (
                  <IkonaSud className="hs-sud-velky" />
                ) : (
                  <span className="hs-rychly-cas">{stitekDelky(r.delkaMs)}</span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            className="hs-pager-manage vlastni-vyska"
            title="Rychlé odpočty — přidat vlastní, upravit čas, spustit jednorázově"
            aria-label="Rychlé odpočty: přidat nebo upravit"
            onClick={() => setOknoOdpoctu(true)}
          >
            <AlarmClockPlus size={16} />
          </button>
          <button
            type="button"
            className={`hs-pager-manage vlastni-vyska ${editMode ? 'hs-pager-manage-on' : ''}`}
            title={editMode ? 'Hotovo' : 'Upravit rozložení'}
            aria-label={editMode ? 'Hotovo' : 'Upravit rozložení'}
            onClick={() => { setEditMode((v) => !v); setSelectedTileId(null); }}
          >
            {editMode ? <Check size={16} /> : <SlidersHorizontal size={16} />}
          </button>
          {/* Nastavení je malá ikona, ne dlaždice — sahá se na ně jednou za
              měsíc a v mřížce zabíralo místo, které si zaslouží něco, co
              člověk otevírá denně. Z uloženého rozložení se NEVYHAZUJE (jen
              se nevykresluje v mřížce), takže se dá kdykoliv vrátit —
              stejným postupem jako „Odhlásit se". */}
          <button
            type="button"
            className="hs-pager-manage vlastni-vyska"
            title="Aplikace & Nastavení"
            aria-label="Aplikace & Nastavení"
            onClick={() => setPage('app_settings')}
          >
            <Settings size={16} />
          </button>
          <button
            type="button"
            className="hs-pager-manage vlastni-vyska"
            title="Odhlásit se"
            aria-label="Odhlásit se"
            onClick={async () => { if (await potvrd('Odhlásit se z aplikace?', { potvrdit: 'Odhlásit' })) signOut(); }}
          >
            <LogOut size={16} />
          </button>
          {editMode && (
            <>
              <button type="button" className="hs-pager-manage hs-pager-manage-labeled vlastni-vyska" onClick={handleAddPage}>
                <Plus size={16} /> Přidat stránku
              </button>
              {layout.pages.length > 1 && (
                <button type="button" className="hs-pager-manage vlastni-vyska" title="Smazat tuhle stránku" onClick={handleRemoveCurrentPage} aria-label="Smazat tuhle stránku">
                  <Trash2 size={16} />
                </button>
              )}
              {addableItems.length > 0 && (
                <button type="button" className="hs-pager-manage hs-pager-manage-labeled vlastni-vyska" onClick={() => setShowAddTileModal(true)}>
                  <Plus size={16} /> Přidat dlaždici
                </button>
              )}
            </>
          )}
        </div>
      {/* Živý pruh varny / stopky / odpočet — zobrazí se nahoře jen když běží stopky nebo odpočet */}
      <BrewKettleTopBanner
        stopwatchState={stopwatchState}
        countdowns={countdowns}
        setPage={setPage}
      />

      {/* 🛢️ Ležácké tanky 1–8 úplně nahoře, mimo dlaždice, bílé pozadí
          (28. 9. 2026). Klepnutí otevře Sklep. */}
      {!editMode && visibleIds.includes('cellar') && (
        <PrehledTankuPlocha tanky={tankyNaPlochu} onOtevrit={(id) => setPage('cellar', undefined, `tank:${id}`)} />
      )}

      {/* 🍺 Co je potřeba stočit dnes / na den / za týden, sudy nebo lahve.
          Při úpravě plochy se schová, ať nepřekáží v přeskládávání. */}
      {!editMode && (visibleIds.includes('kegging') || visibleIds.includes('bottling')) && (
        <CoStocitOkno
          setPage={setPage}
          sudy={visibleIds.includes('kegging')}
          lahve={visibleIds.includes('bottling')}
        />
      )}

      {/* 🚚 Nakládka na nejbližší závoz — sbalitelné okno (29. 9. 2026). */}
      {!editMode && maNakladku && extraVisibleIds.includes('nakladka') && (
        <NakladkaOkno
          nakladky={nakladky}
          barvaPiva={(pivo) => barvyPiv.get(pivo.trim().toLowerCase()) ?? null}
          onOtevrit={(datum) => setPage('nakladka', undefined, datum ?? undefined)}
        />
      )}

      <div className="hs-launcher">
        {editMode && (
          <div className="hs-controls">
            {hasCustomLayout && (
              <div className="hs-controls-group">
                <button className="hs-reset-btn" onClick={handleReset}>Obnovit výchozí</button>
              </div>
            )}
            <div className="hs-controls-group">
              <button
                className="hs-reset-btn"
                onClick={handleVyrovnat}
                title="Srazí dlaždice na téhle stránce k sobě odshora a zaplní díry. Pořadí zůstane, ostatní stránky se nemění."
              >
                <LayoutGrid className="ikona-text" /> Vyrovnat dlaždice
              </button>
            </div>
            <div className="hs-controls-group">
              <button
                className="hs-reset-btn"
                onClick={handleRozdelitDoStranek}
                title="Rozdělí dlaždice na tři stránky: vlevo nástroje a výpočty, uprostřed výroba, vpravo zbytek. Doplní i dlaždice, které na ploše ještě nejsou."
              >
                <ArrowLeftRight className="ikona-text" /> Rozdělit do tří stránek
              </button>
            </div>
            <div className="hs-controls-group">
              <button className="hs-reset-btn" onClick={handleUnifyColors} title="Přebarví dlaždice tak, aby všechny ve stejné kategorii (Výroba/Pivovar/Nástroje/Číselníky/Nastavení) měly stejnou barvu">
                <Palette className="ikona-text" /> Sjednotit barvy dle kategorie
              </button>
            </div>
            {/* 🌗 Světlý / tmavý režim. Dřív byl jen v „Aplikace & Nastavení",
                kde ho při úpravě vzhledu plochy nikdo nehledal — patří sem,
                mezi ostatní volby vzhledu. */}
            <div className="hs-controls-group">
              <span className="hs-controls-label">Režim</span>
              {([
                ['light', 'Světlý'],
                ['dark', 'Tmavý'],
                ['system', 'Podle systému'],
              ] as const).map(([hodnota, popis]) => (
                <button
                  key={hodnota}
                  type="button"
                  className={`hs-tema-btn ${tema === hodnota ? 'active' : ''}`}
                  onClick={() => { setTheme(hodnota); setTema(hodnota); }}
                >
                  {popis}
                </button>
              ))}
            </div>

            <div className="hs-controls-group">
              <span className="hs-controls-label">Průhlednost</span>
              <input
                type="range"
                className="hs-opacity-slider"
                min={MIN_OPACITY}
                max={MAX_OPACITY}
                step={0.02}
                value={layout.tileOpacity}
                onChange={(e) => handleOpacityChange(Number(e.target.value))}
              />
            </div>
            <div className="hs-controls-group">
              <span className="hs-controls-label">Mezery</span>
              <input
                type="range"
                className="hs-opacity-slider"
                min={MIN_TILE_GAP}
                max={MAX_TILE_GAP}
                step={1}
                value={layout.tileGap}
                onChange={(e) => handleTileGapChange(Number(e.target.value))}
              />
            </div>
            <div className="hs-controls-group hs-dock-group">
              <span className="hs-controls-label">Spodní lišta</span>
              {layout.dock.map((dockId, i) => (
                <span key={i} className="hs-dock-slot">
                  <select
                    className="hs-dock-select"
                    value={dockId}
                    onChange={(e) => handleDockChange(i, e.target.value as Page)}
                  >
                    <option value="home">Domů</option>
                    {visible.filter((n) => n.id !== 'signout').map((n) => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                    {extraVisible.length > 0 && (
                      <optgroup label="Zkratky">
                        {extraVisible.map((n) => (
                          <option key={n.id} value={n.id}>{n.label}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    className="hs-dock-move"
                    title="Posunout doleva"
                    aria-label="Posunout tenhle slot doleva"
                    disabled={i === 0}
                    onClick={() => handleMoveDockSlot(i, 'doleva')}
                  ><ChevronLeft size={14} /></button>
                  <button
                    type="button"
                    className="hs-dock-move"
                    title="Posunout doprava"
                    aria-label="Posunout tenhle slot doprava"
                    disabled={i === layout.dock.length - 1}
                    onClick={() => handleMoveDockSlot(i, 'doprava')}
                  ><ChevronRight size={14} /></button>
                  {layout.dock.length > MIN_DOCK && (
                    <button type="button" className="hs-dock-remove" title="Odebrat tenhle slot" aria-label="Odebrat tenhle slot" onClick={() => handleRemoveDockSlot(i)}><X size={14} /></button>
                  )}
                </span>
              ))}
              {layout.dock.length < MAX_DOCK && (
                <button type="button" className="hs-dock-add" title="Přidat další slot do spodní lišty" onClick={handleAddDockSlot}>
                  <Plus size={14} /> Přidat
                </button>
              )}
            </div>
            <div className="hs-controls-group">
              <span className="hs-controls-label">Barvy tlačítek</span>
              <label className="hs-fixed-color" title="Hledat">
                <input type="color" value={colorInputValue(fixedColor('search', 'slate'))} onChange={(e) => handleFixedColorChange('search', e.target.value)} />
                <span>Hledat</span>
              </label>
            </div>
          </div>
        )}

        {/* Přejetí prstem kdekoliv nad dlaždicemi (mimo edit mód) přepíná
            stránku launcheru — viz handleSwipePointerDown/Up výš. */}
        {/* Nápověda při tažení dlaždice k okraji — svislý pruh, který ukáže,
            že se za okamžik přetočí stránka. Bez něj vypadá první přetočení
            jako by appka „ujela sama". */}
        {edgeHint && <div className={`hs-edge-hint ${edgeHint === 'vlevo' ? 'vlevo' : 'vpravo'}`} aria-hidden="true" />}

        <div
          key={currentPageIndex}
          className="hs-swipe-area hs-page-enter"
          onPointerDown={handleSwipePointerDown}
          onPointerUp={handleSwipePointerUp}
          onPointerCancel={() => { swipeStart.current = null; }}
        >
        {/* Pevné dlaždice — samostatná mřížka NAD .hs-grid (viz HomeScreen.css
            .hs-fixed-row), ať nesoupeří o volné buňky s přesouvatelnými
            dlaždicemi. Hledat a Objednávky k parsování přesunuté sem z
            hlavičky, jen na 1. stránce. Počet objednávek tohoto týdne je
            odznak přímo na běžné dlaždici Objednávky (layout.pages), ne
            samostatná dlaždice navíc. */}
        <div className="hs-fixed-row" style={{ ['--hs-tile-alpha' as any]: layout.tileOpacity, ['--hs-tile-gap' as any]: `${layout.tileGap}px` }}>
          {/* Upozornění platí pro celou appku, ne pro jednu stránku plochy —
              dřív se kreslila jen na stránce 0, což přestalo stačit ve chvíli,
              kdy se plocha otevírá na prostřední (výroba). Tam by o výčepu po
              termínu nebo o vozidle po STK nikdo nevěděl. */}
              {/* 💬 Nové WhatsApp zprávy čekající na parsování. Dřív to hlásil
                  odznak v hlavičce na každé obrazovce; hlavička je pryč, a
                  tohle je jediná věc z ní, která se opravdu hodí vidět —
                  objednávka, která přišla a ještě není zpracovaná. Ukáže se
                  jen když nějaká čeká, jinak nezabírá místo. */}
              {pendingWhatsApp > 0 && (
                <button
                  type="button"
                  className="hs-tile hs-tile-whatsapp vlastni-vyska"
                  onClick={() => { requestOrdersAutoImport(); setPage('orders'); }}
                  title={ticho?.posledni
                    ? `Nové zprávy k převodu na objednávky\nPoslední zpráva dorazila: ${new Date(ticho.posledni).toLocaleString('cs-CZ')}`
                    : 'Nové zprávy k převodu na objednávky'}
                >
                  <div className="hs-tile-icon-box">
                    <MessageCircle />
                  </div>
                  <div className="hs-lbl">WhatsApp — přečíst</div>
                  <span className="hs-badge">{pendingWhatsApp > 99 ? '99+' : pendingWhatsApp}</span>
                </button>
              )}
              {/* 📵 WhatsApp most nechodí — DVĚ nezávislé pojistky.
                  1) mostVarovani: most zapisuje tep do whatsapp_most_stav
                     KAŽDOU MINUTU bez ohledu na to, jestli někdo píše —
                     když tep zmizí nebo most hlásí odpojeno, appka to
                     pozná do ~15 minut. Tohle je RYCHLÁ cesta.
                  2) ticho: záložní pojistka pro případ, že by tep sám
                     selhal — pozná výpadek jen podle ticha v chatu, a musí
                     být benevolentní (24 pracovních hodin), protože běžná
                     víkendová pauza vypadá stejně jako spadlý most (viz
                     testy u tichoWhatsApp). V reálném výpadku zpravidla
                     ohlásí mostVarovani dřív.
                  Přesně tohle (tichý výpadek beze stopy, dokud objednávka
                  někde nechyběla) appku potkalo 1. 9. i 21. 9. 2026. */}
              {(mostVarovani.varovat || ticho?.varovat) && (
                <button
                  type="button"
                  className="hs-tile hs-tile-alert vlastni-vyska"
                  // Otevře rovnou čtení zpráv z WhatsAppu — tam je „Vložit ručně“ pro dobu,
                  // kdy most nejede (4. 12. 2026, src/lib/rucniZpravaWhatsApp.ts).
                  onClick={() => { requestOrdersAutoImport(); setPage('orders'); }}
                  title={
                    `${mostVarovani.duvod
                      ?? `Poslední zpráva dorazila ${new Date(ticho!.posledni!).toLocaleString('cs-CZ')}.\nWhatsApp most nejspíš ztratil spárování — otevři https://whatsapp-bridge-g1v0.onrender.com/qr a načti QR ve WhatsAppu (Nastavení → Propojená zařízení).`}\nMezitím můžeš zprávy vložit ručně: klepni sem → Vložit ručně.`
                  }
                >
                  <div className="hs-tile-icon-box">
                    <MessageCircle />
                  </div>
                  <div className="hs-lbl">WhatsApp nechodí</div>
                  <span className="hs-badge">
                    {mostVarovani.varovat
                      ? '!'
                      : new Date(ticho!.posledni!).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}
                  </span>
                </button>
              )}
              {/* 🍺 Výčepy, které jsou pořád u zákazníka po skončení rezervace.
                  Leží u nich kauce i vybavení a dosud to nikde nesvítilo —
                  přišlo se na to, až když výčep někdo potřeboval. */}
              {vycepyPoTerminu.length > 0 && (
                <button
                  type="button"
                  className="hs-tile hs-tile-alert vlastni-vyska"
                  onClick={() => setPage('vycepy')}
                  title={vycepyPoTerminu
                    .map((v) => `${v.rezervace.tap_name || 'Výčep'} — ${v.rezervace.customer_name}, ${v.dniPoTerminu} dní`)
                    .join('\n')}
                >
                  <div className="hs-tile-icon-box">
                    <IkonaVycep />
                  </div>
                  <div className="hs-lbl">
                    Výčep u zákazníka
                    {kauceVenku(vycepyPoTerminu) > 0 && ` · ${kauceVenku(vycepyPoTerminu).toLocaleString('cs-CZ')} Kč`}
                  </div>
                  <span className="hs-badge">{vycepyPoTerminu[0].dniPoTerminu} dní</span>
                </button>
              )}
              {/* 📅 Dlouho se nedělala inventura. Ukáže se až po 40 dnech,
                  takže při běžném měsíčním rytmu mlčí. */}
              {ocr.varovat && (
                <button
                  type="button"
                  className="hs-tile hs-tile-alert vlastni-vyska"
                  onClick={() => window.open('https://console.cloud.google.com/billing', '_blank', 'noopener')}
                  title={ocr.popis}
                >
                  <div className="hs-tile-icon-box">
                    <FileText />
                  </div>
                  <div className="hs-lbl">Přepis fotek</div>
                  <span className="hs-badge">{ocr.pocet}/{OCR_ZDARMA_MESICNE}</span>
                </button>
              )}
              {stariInv?.pripomenout && (
                <button
                  type="button"
                  className={`hs-tile ${stariInv.naléhavé ? 'hs-tile-alert' : 'hs-tile-warn'} vlastni-vyska`}
                  onClick={() => setPage('inventory')}
                  title={stariInv.posledniMesic
                    ? `Chybí inventura za: ${stariInv.chybejiciMesice.map(nazevMesice).join(', ')}\nPoslední napočítaná: ${nazevMesice(stariInv.posledniMesic)}`
                    : 'Zatím není žádná napočítaná inventura'}
                >
                  <div className="hs-tile-icon-box">
                    <ClipboardCheck />
                  </div>
                  {/* Popisek krátký schválně — na téhle šířce se delší ořízne
                      (viz „Vozidla — STK/známka"). Odznak nese chybějící měsíc:
                      „srpen" řekne víc než počet dní a je to i pokyn, co udělat. */}
                  <div className="hs-lbl">Inventura</div>
                  <span className="hs-badge">
                    {stariInv.chybejiciMesice.length === 0
                      ? 'chybí'
                      : stariInv.chybejiciMesice.length === 1
                        ? MESICE_KRATCE[Number(stariInv.chybejiciMesice[0].slice(5, 7)) - 1]
                        : `${stariInv.chybejiciMesice.length} měs.`}
                  </span>
                </button>
              )}
              {/* Krátký popisek schválně: štítek má 44 px a na 360px
                  displeji stojí dva vedle sebe, takže „Vozidla —
                  STK/známka" se odseklo v půlce slova. Blikající dlaždice
                  ale dřív psala jen počet („2"), takže nebylo vidět, o
                  jaké auto ani o jaký doklad jde bez proklikání — z provozu
                  15. 9. 2026: „napiš co je problém, ne jen STK". U jednoho
                  upozornění proto dlaždice napíše auto + doklad + naléhavost
                  rovnou, u víc jich zůstává počet a plný rozpis jde do title. */}
              {/* 7. 10. 2026: „vezmi to blikání Kachna bez dálnice, udělej
                  červené upozornění na dlaždici auta". Když je dlaždice Auta
                  na ploše, upozornění je na ní (červená, neblikají) a tenhle
                  štítek se neukazuje. Bez dlaždice Aut by upozornění zmizelo
                  úplně — tak zůstane štítek, ale taky bez blikání. */}
              {vehicleAlerts.length > 0 && !autaNaPlose && (
                <button
                  type="button"
                  className="hs-tile hs-tile-alert hs-tile-alert-klid vlastni-vyska"
                  onClick={() => setPage('vehicles')}
                  title={vehicleAlerts.map((a) => `${a.vehicleName} — ${a.label}`).join('\n')}
                >
                  <div className="hs-tile-icon-box">
                    <TriangleAlert />
                  </div>
                  <div className="hs-lbl">{vehicleAlerts.length === 1 ? vehicleAlerts[0].vehicleName : 'STK a známky'}</div>
                  <span className="hs-badge">
                    {vehicleAlerts.length === 1
                      ? `${vehicleAlerts[0].kind === 'stk' ? 'STK' : 'dálnice'} ${vehicleAlerts[0].status === 'expired' ? 'propadla' : 'brzy'}`
                      : vehicleAlerts.length}
                  </span>
                </button>
              )}
              {/* ⏱️ Běžící odpočty. Ukazují se SAMY, dokud běží — dřív se
                  musely ručně připínat na plochu špendlíkem a po doběhnutí
                  tam zůstaly viset. Zbývající čas se přepisuje s tikem
                  obrazovky (forceTick výš); doběhnutý odpočet zčervená,
                  ať je ho vidět přes celou dílnu. */}
              {countdowns.filter((c) => c.targetAt !== null).map((c) => {
                const zbyva = countdownRemainingMs(c);
                const dobehl = zbyva === 0;
                return (
                  <button
                    key={`odpocet-${c.id}`}
                    type="button"
                    // Foukání CO2 bliká červeně po celou dobu, ne až po
                    // doběhnutí: dokud se fouká, má to být vidět přes celou
                    // dílnu, ne se to hledat mezi dlaždicemi.
                    className={`hs-tile ${dobehl || c.id === CO2_ID ? 'hs-tile-alert' : 'hs-tile-warn'} vlastni-vyska ${
                      c.id === CO2_ID || dobehl ? 'animate-pulse' : ''
                    }`}
                    // Klepnutí na upozornění odpočet ROVNOU ZASTAVÍ a smaže
                    // — u foukání CO2 je klepnutí to samé jako „přestal jsem
                    // foukat". Otevírat kvůli tomu Časovač a hledat v něm
                    // položku bylo o tři klepnutí navíc, přesně ve chvíli,
                    // kdy má člověk ruce plné. Ostatní odpočty se chovají
                    // stejně: doběhlý se odklepne, běžící zastaví.
                    onClick={() => {
                      zavibruj('odskrtnuto');
                      saveCountdowns(zastavOdpocetVSeznamu(getCountdowns(), c.id));
                      setCountdowns(getCountdowns());
                    }}
                    title={dobehl ? `Odpočet „${c.label}" doběhl — klepnutím zavřeš` : `Odpočet „${c.label}" — zbývá ${formatDurationMs(zbyva)}, klepnutím zastavíš`}
                  >
                    <div className="hs-tile-icon-box">
                      {c.id === CO2_ID ? <Wind /> : c.id === 'rychly-kotel' ? <Flame /> : c.id.startsWith('rychly-sud') ? <IkonaSud /> : <AlarmClock />}
                    </div>
                    <div className="hs-lbl">{rychlyOdpocet(c.id)?.kratce ?? c.label}</div>
                    <span className="hs-badge">{dobehl ? 'STOP' : `${formatDurationMs(zbyva)} · STOP`}</span>
                  </button>
                );
              })}
              {ukazatDlazdiciVerze && (
                <button
                  type="button"
                  className="hs-tile hs-tile-alert vlastni-vyska"
                  onClick={() => { void aktualizuj().then((v) => { const veta = textVysledkuObnovy(v); if (veta) oznam(veta); }); }}
                  title={`Nová verze v${newVersionInfo.version} (${newVersionInfo.date}) — klikni pro aktualizaci`}
                >
                  <div className="hs-tile-icon-box">
                    <Download />
                  </div>
                  <div className="hs-lbl">Nová verze {newVersionInfo.version}</div>
                </button>
              )}
              {monthlyCleanupPending && vidiMesicniUklid((profile as any)?.permissions) && (
                <button type="button" className="hs-tile hs-tile-alert vlastni-vyska" onClick={otevriMesicniUklid}>
                  <div className="hs-tile-icon-box">
                    <CalendarX2 />
                  </div>
                  {/* Název podle provozu 28. 9. 2026 („měsíční úklid
                      stáčečky/lahve"). Klepnutí otevře rovnou checklist. */}
                  <div className="hs-lbl">Měsíční úklid stáčečky/lahve</div>
                </button>
              )}
              {/* ☁️ Zápisy pořízené bez signálu čekají ve frontě v prohlížeči.
                  Odešlou se samy, ale dokud čekají, nejsou v cloudu ani pro
                  nikoho jiného — a to dosud bylo vidět jen v Nastavení. */}
              {frontaCeka > 0 && (
                <button
                  type="button"
                  className="hs-tile hs-tile-warn vlastni-vyska"
                  onClick={odesliFrontuTed}
                  title={`${frontaCeka} zápisů čeká na odeslání do cloudu. Klepni pro okamžité odeslání (jinak se odešlou samy, jakmile bude signál).`}
                >
                  <div className="hs-tile-icon-box">
                    <CloudUpload />
                  </div>
                  <div className="hs-lbl">Odeslat teď</div>
                  <span className="hs-badge">{frontaCeka > 99 ? '99+' : frontaCeka}</span>
                </button>
              )}
        </div>

        {/* 💡 Jednorázová nápověda. Ukáže se jednou v životě plochy a po
            odklepnutí zmizí navždy — trvalý pruh s tipem je po druhém dni
            šum a zabíral by místo přesně tam, kde ho je nejmíň. */}
        {ukazNapovedu && !editMode && (
          <div className="hs-napoveda">
            <Lightbulb size={16} aria-hidden="true" />
            <span>
              <b>Přidrž dlaždici</b> — otevřou se rychlé akce. <b>Táhni dolů</b> — otevře se hledání.
            </span>
            <button type="button" onClick={zavriNapovedu} className="hs-napoveda-ok">Rozumím</button>
          </div>
        )}

        <div className={zobrazVsechnyStrankyNajednou ? 'hs-stranky-vedle-sebe' : undefined}>
        {zobrazeneStranky.map((strankaIndex) => (
        <div
          key={strankaIndex}
          className={`hs-grid ${draggingId ? 'hs-mrizka-viditelna' : ''} ${zobrazVsechnyStrankyNajednou ? 'hs-grid-stranka-vedle-sebe' : ''}`}
          style={{
            ['--hs-tile-alpha' as any]: layout.tileOpacity,
            ['--hs-tile-gap' as any]: `${layout.tileGap}px`,
            ['--hs-sloupcu' as any]: cols,
            ['--hs-radek' as any]: `${rowHeight}px`,
            ...(zobrazVsechnyStrankyNajednou
              ? { gridTemplateColumns: `repeat(${strankaPouzitaSirka(strankaIndex)}, ${HS_SLOUPEC_PX}px)` }
              : null),
          }}
        >
          {/* Obrys buňky, kam dlaždice spadne. Kreslí se ve stejné velikosti
              jako přesouvaná dlaždice, aby bylo předem vidět, jestli se tam
              vejde — ne jen „někam sem". */}
          {draggingId && dropCell && strankaIndex === currentPageIndex && (
            <div
              className="hs-drop-ghost"
              aria-hidden="true"
              style={tileGridStyle(
                dropCell.x,
                dropCell.y,
                layout.overrides[draggingId]?.w ?? 1,
                layout.overrides[draggingId]?.h ?? 1,
              )}
            />
          )}
          {/* Během tažení se kreslí z náhledu — ostatní dlaždice v něm už
              uhnuly. Mimo tažení je `nahledLayout` null a platí uložený stav. */}
          {/* 'signout' se nevykresluje — odhlášení je nahoře u šipek jako
              ikona. V uloženém rozložení zůstává, ať jde vrátit beze ztráty. */}
          {(kreslenyLayout.pages[strankaIndex] ?? []).filter((id) => id !== 'signout' && id !== 'app_settings').map((id) => {
            const override = kreslenyLayout.overrides[id] ?? {};
            if (isGroupId(id)) {
              const group = layout.groups[id];
              if (!group) return null;
              const groupItems = group.memberIds.map((mid) => navById.get(mid)).filter((n): n is NavItem => !!n);
              if (groupItems.length === 0) return null;
              return (
                <LauncherTile
                  key={id}
                  id={id}
                  item={null}
                  groupItems={groupItems}
                  override={override}
                  isPresetColor={isPresetColor(override.color ?? defaultTileColor(id))}
                  editing={editMode}
                  selected={selectedTileId === id}
                  onSelect={() => setSelectedTileId((cur) => (cur === id ? null : id))}
                  tileOpacity={layout.tileOpacity}
                  onClick={() => setOpenGroupId(id)}
                  onDragPointerDown={(e) => handleTileDragPointerDown(id, e)}
                  isDragging={draggingId === id}
                  isPriming={primingId === id}
                  dragOver={dragOverId === id}
                  jiggling={editMode && draggingId !== null && draggingId !== id}
                  onMoveStep={(dir) => handleMoveTileStep(id, dir)}
                  onOpenEditor={() => setEditingTileId(id)}
                />
              );
            }
            const item = navById.get(id as Page) ?? (id === CO2_TILE_ID ? (CO2_ZAPNUTO ? CO2_ITEM : null) : isCountdownId(id) ? ({ id: id as any, label: countdowns.find((c) => c.id === id.slice(3))?.label ?? 'Odpočet', icon: AlarmClock, group: 'Nástroje' as const } as NavItem) : null);
            if (!item) return null;

            // Osobní poznámky i vzkazy celé směně dohromady — viz
            // lib/dlazdicePoznamek.ts. Na lístečku jsou i čerstvě odškrtnuté,
            // přeškrtnuté, ať je vidět, že se odškrtnutí podařilo, a dá se vzít
            // zpět. Samy zmizí do 24 h (viz uklidStareOdskrtnute).
            const notesTileList = polozkyDlazdice(homeNotes, sdilenePoznamky);
            const doneTasksCount = dailyTasks.filter((t) => t.completed).length;
            const runningTimers = countdowns.filter((c) => c.targetAt !== null && countdownRemainingMs(c) > 0);
            const doneTimers = countdowns.filter((c) => c.targetAt !== null && countdownRemainingMs(c) === 0);
            const shortestRunning = runningTimers.length > 0
              ? runningTimers.reduce((min, cur) => (countdownRemainingMs(cur) < countdownRemainingMs(min) ? cur : min))
              : null;

            const badge =
              id === 'male_sudy' && maleSudyStitek ? maleSudyStitek
              : id === 'cellar' && cellarLiveStats ? `${cellarLiveStats.totalHl} hl`
              : (id === 'bottling' || id === 'bottling_needs') && bottlingTodayCount ? `${bottlingTodayCount} plán`
              : id === 'checklists' && dailyTasks.length > 0 ? `${doneTasksCount}/${dailyTasks.length}`
              : (id === 'timer' || id === 'stopwatch') && doneTimers.length > 0 ? '⏰ Hotovo!'
              : (id === 'timer' || id === 'stopwatch') && runningTimers.length === 1 ? `⏱️ ${formatDurationMs(countdownRemainingMs(runningTimers[0]))}`
              : (id === 'timer' || id === 'stopwatch') && runningTimers.length > 1 ? `⏱️ ${runningTimers.length} běží (${formatDurationMs(countdownRemainingMs(shortestRunning!))})`
              : id === 'keg_timer' && kegLastDuration ? kegLastDuration
              : id === 'zaloha' && (nocniZaloha === 'selhala' || nocniZaloha === 'stara') ? '⚠ noční neběží'
              : id === 'zaloha' && zalohaChybi ? (zalohaDnu === null ? '⚠ nikdy' : `⚠ ${zalohaDnu} dní`)
              : id === 'obchod' && obchodUpozorneni && obchodUpozorneni.celkem > 0 ? `⚠ ${obchodUpozorneni.celkem}`
              : undefined;

            let customContent: React.ReactNode = undefined;

            // 💨 Foukání CO2: v klidu šedá dlaždice, za běhu červená s odpočtem
            // a nápisem STOP („už se přestalo foukat"). Po dvou minutách se
            // ozve alarm a dlaždice zůstane na 0:00, dokud ji někdo nezaklepne
            // — jinak by z plochy zmizel důvod, proč se to rozeznělo.
            if (id === CO2_TILE_ID) {
              const bezi = co2Bezi(countdowns);
              const zbyva = co2Zbyva(countdowns);
              // Na dlaždici je jen „CO2" a čas. Celé „Foukání CO2" se do
              // dlaždice na telefonu nevešlo a zbyla z něj nečitelná drť;
              // co to je, řekne ikona a hlavně pásek upozornění nahoře,
              // který za běhu červeně bliká.
              customContent = (
                <div className={`absolute inset-0 flex flex-col items-center justify-center gap-0.5 select-none overflow-hidden ${
                  bezi ? 'bg-rose-600 text-white' : 'bg-neutral-500 text-white'
                }`}>
                  <Wind size={22} className="shrink-0" />
                  <div className="text-lg font-black tracking-wide leading-none">CO2</div>
                  {bezi ? (
                    <>
                      <div className="text-base font-mono font-black tabular-nums leading-none">{formatDurationMs(zbyva)}</div>
                      <span className="px-2 py-0.5 rounded-full bg-white text-rose-700 text-[11px] font-black">STOP</span>
                    </>
                  ) : (
                    <div className="text-[11px] font-bold opacity-90 leading-none">2 min</div>
                  )}
                </div>
              );
            }

            // 🚗 Auta: propadlá nebo brzy končící STK / dálniční známka udělá
            // dlaždici červenou s textem, co je špatně (bez blikání).
            if (id === 'vehicles' && vehicleAlerts.length > 0) {
              customContent = (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-1.5 text-center select-none overflow-hidden rounded-[inherit]"
                  style={{ background: '#b91c1c', color: '#ffffff' }}
                  title={vehicleAlerts.map((a) => `${a.vehicleName} — ${a.label}`).join('\n')}
                >
                  <div className="flex items-center gap-1"><TriangleAlert size={18} className="shrink-0" /><Car size={18} className="shrink-0" /></div>
                  <div className="text-sm font-black leading-none">Auta</div>
                  {vehicleAlerts.slice(0, 2).map((a, i) => (
                    <div key={i} className="text-[11px] font-bold leading-tight line-clamp-2">{textUpozorneniAuta(a)}</div>
                  ))}
                  {vehicleAlerts.length > 2 && <div className="text-[11px] font-bold leading-none">+{vehicleAlerts.length - 2} další</div>}
                </div>
              );
            }

            // 🔎 Rozbor: žlutá dlaždice s červeně šrafovaným okrajem
            // (30. 9. 2026: „udělej to jako dlaždici, kliknu na to, jen když
            // budu potřebovat vidět pohyb"; 7. 10. 2026: „udělej žlutou barvou
            // a červený šrafování"). Ikona: šipka nahoru a dolů — fasování
            // a odvody (7. 10. 2026). Klepnutí otevře stránku Rozbor.
            if (id === 'rozbor') {
              customContent = (
                <div
                  className="absolute inset-0 select-none overflow-hidden rounded-[inherit]"
                  style={{ background: 'repeating-linear-gradient(-45deg, #dc2626 0 6px, #fde047 6px 12px)' }}
                >
                  {/* Barvy napevno (inline) — žlutá s černým písmem i v tmavém režimu. */}
                  <div className="absolute inset-[6px] flex flex-col items-center justify-center gap-1 rounded" style={{ background: '#fde047', color: '#0a0a0a' }}>
                    <ArrowUpDown size={22} className="shrink-0" />
                    <div className="text-base font-black leading-none">Rozbor</div>
                  </div>
                </div>
              );
            }

            // Vlastní widget Odpočtu (cd_*):
            if (isCountdownId(id)) {
              const timerId = id.slice(3);
              const timer = countdowns.find((c) => c.id === timerId);
              const remaining = timer ? countdownRemainingMs(timer) : 0;
              const running = timer?.targetAt !== null;
              const done = running && remaining === 0;
              const totalMs = timer?.initialDurationMs || timer?.durationMs || 1;
              const progress = running && !done ? Math.max(0, Math.min(1, 1 - remaining / totalMs)) : done ? 1 : 0;

              const timerLabel = timer?.label || 'Odpočet';
              const displayTime = formatDurationMs(remaining);

              customContent = (
                <div className="w-full h-full flex flex-col items-center justify-between p-1.5 py-2 text-center select-none overflow-hidden relative">
                  {/* Progress bar na spodním okraji dlaždice */}
                  {running && !done && (
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-black/15 overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all duration-1000 ease-linear" style={{ width: `${progress * 100}%` }} />
                    </div>
                  )}
                  {done && (
                    <span className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-udaj font-black shadow-xs animate-bounce">
                      🔔 Hotovo (reset)
                    </span>
                  )}
                  {done && <div className="absolute inset-0 bg-rose-500/15 animate-pulse rounded-xl pointer-events-none" />}

                  {/* Horní titulek odpočtu */}
                  <div className="flex items-center justify-center gap-1 opacity-85 text-udaj font-black uppercase tracking-wider max-w-full px-1 truncate leading-tight">
                    <AlarmClock size={12} className={`shrink-0 ${running && !done ? 'text-emerald-700' : done ? 'text-rose-600' : ''}`} />
                    <span className="truncate">{timerLabel}</span>
                  </div>

                  {/* Velký digitální čas */}
                  <div className={`text-xl sm:text-2xl font-mono font-black tabular-nums tracking-tight leading-none my-0.5 ${done ? 'text-rose-600 animate-pulse' : running ? 'text-emerald-800' : ''}`}>
                    {displayTime}
                  </div>

                  {/* Spodní akční tlačítko / stav */}
                  <div className="flex items-center justify-center max-w-full">
                    {done ? (
                      <span className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-udaj font-black shadow-xs animate-bounce">🔔 Hotovo</span>

                    ) : running ? (
                      <span className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-udaj font-black shadow-xs">
                        <Pause size={12} className="shrink-0" /> Pauza
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-udaj font-black shadow-xs active:scale-95">
                        <Play size={12} className="fill-current shrink-0 ml-0.5" /> Spustit
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            // Widget Stopky & Časovač (timer):
            if ((id === 'timer' || id === 'stopwatch') && ((override.w ?? 1) >= 2 || (override.h ?? 1) >= 2)) {
              customContent = (
                <div className="w-full h-full flex flex-col justify-between p-3 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-1">
                    <span className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 opacity-90">
                      <AlarmClock size={14} /> Časovače & Stopky
                    </span>
                    <span className="text-udaj font-bold opacity-75">
                      {runningTimers.length > 0 ? `${runningTimers.length} běží` : `${countdowns.length} nastaveno`}
                    </span>
                  </div>
                  <div className="my-auto py-1 space-y-1">
                    {countdowns.length === 0 ? (
                      <p className="text-xs font-semibold opacity-70 italic">Klepnutím nastavíte časovač</p>
                    ) : (
                      countdowns.slice(0, 2).map((c) => {
                        const rem = countdownRemainingMs(c);
                        const isRun = c.targetAt !== null;
                        const isDone = isRun && rem === 0;
                        return (
                          <div key={c.id} className="flex items-center justify-between gap-2 text-xs font-bold">
                            <span className="truncate flex items-center gap-1">
                              <span className={`w-2 h-2 rounded-full ${isDone ? 'bg-rose-500 animate-ping' : isRun ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-400'}`} />
                              {c.label}
                            </span>
                            <span className={`tabular-nums font-black ${isDone ? 'text-rose-700' : ''}`}>
                              {formatDurationMs(rem)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="text-udaj font-bold opacity-60 flex items-center justify-between pt-1 border-t border-black/10">
                    <span>{runningTimers.length > 0 ? 'Aktivní odpočty' : 'Časovač'}</span>
                    <span>Otevřít ➔</span>
                  </div>
                </div>
              );
            }

            // Widget Poznámky (notes):
            //
            // Lísteček ZÁMĚRNĚ neukazuje seznam poznámek ani jejich text.
            // Dřív ho ukazoval, ale jen na zvětšené dlaždici — na běžné
            // velikosti 1×1 se zadaná poznámka nezobrazila vůbec a vypadalo
            // to jako by se neuložila. Místo dvou různých podob podle
            // velikosti je tu jedna: lísteček je vstup do poznámek, číst a
            // odškrtávat se dá v okně. Kolik jich čeká, říká řádek dole —
            // odznak v rohu překrýval text první poznámky (simulace plochy
            // 28. 9. 2026), proto ho lísteček nemá. Kolik se jich na dlaždici
            // opravdu vejde, závisí na délce textu, takže se píše celkový
            // počet, ne „+N další".
            if (id === 'notes') {
              // Kolik se jich vejde — roste s plochou dlaždice, ať zvětšení
              // něco přineslo. Na nejmenší se vejde jedna, ale ta se ukáže
              // VŽDYCKY: dřív se na velikosti 1×1 nezobrazila žádná a
              // vypadalo to, jako by se poznámka neuložila.
              const sirkaDlazdice = override.w ?? 1;
              const sloupcu = sirkaDlazdice >= 2 ? 2 : 1;
              const kolikSeVejde = kolikPoznamekZobrazit(sirkaDlazdice, override.h ?? 1);
              const kZobrazeni = rozvrhniPoznamky(notesTileList.slice(0, kolikSeVejde), sloupcu);
              customContent = (
                <div className="absolute inset-0 flex flex-col p-2 gap-1 text-left select-none overflow-hidden">
                  {/* Hlavička „Poznámky" jen na prázdném lístečku. Jakmile
                      na něm něco je, je zbytečná — ukradla by řádek textu,
                      a co to je, se pozná podle poznámek samotných. */}
                  {kZobrazeni.length === 0 ? (
                    <>
                      <div className="flex items-center gap-1 shrink-0 opacity-80">
                        <StickyNote size={11} className="shrink-0" />
                        <span className="text-listek font-black uppercase tracking-wider truncate">Poznámky</span>
                      </div>
                      <div className="flex-1 grid place-items-center text-listek font-bold opacity-70 leading-tight px-1 text-center">
                        Klepnutím přidáte poznámku
                      </div>
                    </>
                  ) : (
                    /* Dva sloupce: krátká poznámka zabere půl řádku, delší
                       celý (viz rozvrhniPoznamky) — vejde se jich víc a
                       přitom se žádná neořízne v půlce slova. */
                    <div
                      className="flex-1 min-h-0 grid gap-x-2 gap-y-1 content-start overflow-hidden"
                      style={{ gridTemplateColumns: `repeat(${sloupcu}, minmax(0, 1fr))` }}
                    >
                      {kZobrazeni.map(({ poznamka: note, pres2Sloupce }) => (
                        <div
                          key={note.id}
                          className="flex items-start gap-1 min-w-0"
                          style={pres2Sloupce && sloupcu > 1 ? { gridColumn: 'span 2' } : undefined}
                        >
                          {/* Odškrtnutí přímo z plochy — kvůli tomu se nesmí
                              probublat klepnutí na dlaždici, které otevírá okno. */}
                          {/* Vlastní třídy místo velikostí z Tailwindu: v
                              HomeScreen.css je globální `.hs-tile svg { width:
                              24px; height: 24px }`, které nafoukne každou
                              ikonu v dlaždici — fajfka pak leze mimo rámeček. */}
                          {/* Odškrtnutí míří do té správné přihrádky: u vzkazu celé
                              směně platí pro všechny, u osobní poznámky jen pro mě. */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (note.sdilena) {
                                const vzkaz = sdilenePoznamky.find((v) => v.id === note.id);
                                if (vzkaz) void prepniHotovo(vzkaz, profile?.display_name || user?.email || null);
                              } else {
                                toggleHomeNote(note.id);
                              }
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="hs-note-check vlastni-vyska"
                            title={note.hotovo ? 'Vrátit jako nesplněné' : 'Odškrtnout'}
                            aria-label={note.hotovo ? 'Vrátit jako nesplněné' : 'Odškrtnout'}
                          >
                            {note.hotovo && <Check />}
                          </button>
                          {note.dulezite && !note.hotovo && (
                            <TriangleAlert className="hs-note-vykricnik" />
                          )}
                          {/* Menší písmo (28. 9. 2026: „nápis poznámky udělej mnohem menším
                              písmem") — na lísteček se tak vejde víc textu. */}
                          <span className={`text-listek font-semibold line-clamp-3 min-w-0 ${note.hotovo ? 'line-through opacity-45' : ''} ${note.sdilena ? 'italic' : ''}`}>
                            {note.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const ceka = pocetCekajicich(notesTileList);
                    return ceka >= 2 ? (
                      <div className="shrink-0 text-listek font-black opacity-75 leading-none text-right">
                        {ceka} {ceka <= 4 ? 'vzkazy' : 'vzkazů'}
                      </div>
                    ) : null;
                  })()}
                </div>
              );
            }

            // Widget Checklist (checklists):
            if (id === 'checklists' && ((override.w ?? 1) >= 2 || (override.h ?? 1) >= 2)) {
              const allDone = dailyTasks.length > 0 && doneTasksCount === dailyTasks.length;
              customContent = (
                <div className="w-full h-full flex flex-col justify-between p-3 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-1">
                    <span className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 opacity-90">
                      <ClipboardCheck size={14} /> Denní úkoly
                    </span>
                    <span className={`text-udaj font-bold ${allDone ? 'text-emerald-950 font-black' : 'opacity-80'}`}>
                      {doneTasksCount}/{dailyTasks.length} {allDone && '✓'}
                    </span>
                  </div>
                  <div className="my-auto py-1 space-y-1">
                    {dailyTasks.slice(0, 2).map((t) => (
                      <div key={t.id} className="flex items-center gap-2 text-xs font-bold truncate">
                        <span className={`w-3.5 h-3.5 rounded-sm border border-current grid place-items-center shrink-0 ${t.completed ? 'bg-current text-white font-black' : ''}`}>
                          {t.completed && <Check size={12} className="stroke-[3]" />}
                        </span>
                        <span className={`truncate ${t.completed ? 'line-through opacity-60' : ''}`}>{t.title}</span>
                      </div>
                    ))}
                  </div>
                  <div className="text-udaj font-bold opacity-60 flex items-center justify-between pt-1 border-t border-black/10">
                    <span>{allDone ? 'Vše splněno 🎉' : 'Dnešní rutina'}</span>
                    <span>Odškrtnout ➔</span>
                  </div>
                </div>
              );
            }

            // Widget Kalendář (calendar):
            if (id === 'calendar' && ((override.w ?? 1) >= 2 || (override.h ?? 1) >= 2)) {
              const now = new Date();
              const dayNum = now.getDate();
              const dayName = now.toLocaleDateString('cs-CZ', { weekday: 'long' });
              const monthName = now.toLocaleDateString('cs-CZ', { month: 'short' });
              customContent = (
                <div className="w-full h-full flex flex-col justify-between p-3 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-1">
                    <span className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 opacity-90">
                      <CalendarDays size={14} /> {dayName}
                    </span>
                    <span className="text-udaj font-bold opacity-80">{dayNum}. {monthName}</span>
                  </div>
                  <div className="my-auto py-1 text-xs font-bold leading-snug">
                    {bottlingTodayCount ? (
                      <span className="flex items-center gap-1.5">
                        <IkonaLahev className="shrink-0" /> Dnes: {bottlingTodayCount} šarže stáčení
                      </span>
                    ) : (
                      <span className="opacity-80">Plánovač & události</span>
                    )}
                  </div>
                  <div className="text-udaj font-bold opacity-60 flex items-center justify-between pt-1 border-t border-black/10">
                    <span>Plánovač</span>
                    <span>Kalendář ➔</span>
                  </div>
                </div>
              );
            }

            // Widget Sklad (dashboard) — co se dnes stalo.
            if (id === 'dashboard' && ((override.w ?? 1) >= 2 || (override.h ?? 1) >= 2) && souhrn) {
              const kolik = (override.h ?? 1) >= 3 ? 5 : 3;
              const vidno = souhrn.radky.slice(0, kolik);
              const zbyva = souhrn.radky.length - vidno.length;
              customContent = (
                <div className="w-full h-full flex flex-col justify-between p-3 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-1">
                    <span className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 opacity-90">
                      <BarChart3 size={14} /> Dnes
                    </span>
                    {!souhrn.prazdny && (
                      <span className="text-udaj font-bold opacity-80 tabular-nums">
                        +{souhrn.pribyloCelkem} / −{souhrn.ubyloCelkem}
                      </span>
                    )}
                  </div>
                  <div className="my-auto py-1 space-y-0.5">
                    {souhrn.prazdny ? (
                      <div className="text-xs font-bold opacity-80">Dnes zatím žádný zápis</div>
                    ) : (
                      <>
                        {vidno.map((r) => (
                          <div key={r.kind} className="flex items-baseline gap-1.5 text-xs font-bold leading-snug">
                            {/* Znaménko, ne barva: na barevné dlaždici, kterou
                                si uživatel může přebarvit, je zelená/červená
                                nespolehlivá. */}
                            <span className="shrink-0 tabular-nums">{r.smer === 'pribylo' ? '+' : '−'}</span>
                            <span className="truncate">{r.popis}</span>
                            <span className="ml-auto shrink-0 tabular-nums">{kusy(r.kusu)}</span>
                          </div>
                        ))}
                        {zbyva > 0 && <div className="text-udaj font-bold opacity-70">+{zbyva} další</div>}
                      </>
                    )}
                  </div>
                  <div className="text-udaj font-bold opacity-60 flex items-center justify-between pt-1 border-t border-black/10">
                    <span>{souhrn.prazdny ? 'Souhrn dne' : `${souhrn.radky.reduce((a, r) => a + r.zapisu, 0)} zápisů`}</span>
                    <span>Sklad ➔</span>
                  </div>
                </div>
              );
            }

            // Widget Objednávky (orders) — co se dnes veze.
            if (id === 'orders' && ((override.w ?? 1) >= 2 || (override.h ?? 1) >= 2) && dnesniZavoz) {
              const mista = dnesniZavoz.mista.slice(0, (override.h ?? 1) >= 3 ? 5 : 2);
              const dalsi = dnesniZavoz.mista.length - mista.length;
              customContent = (
                <div className="w-full h-full flex flex-col justify-between p-3 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-1">
                    <span className="font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5 opacity-90">
                      <Truck size={14} /> Dnešní závoz
                    </span>
                    <span className="text-udaj font-bold opacity-80">{kusy(dnesniZavoz.kusu)}</span>
                  </div>
                  <div className="my-auto py-1 space-y-0.5">
                    {mista.map((m) => (
                      <div key={m} className="text-xs font-bold leading-snug truncate">• {m}</div>
                    ))}
                    {dalsi > 0 && <div className="text-udaj font-bold opacity-70">+{dalsi} další</div>}
                    {mista.length === 0 && (
                      <div className="text-xs font-bold opacity-80">{dnesniZavoz.objednavek} objednávek</div>
                    )}
                  </div>
                  <div className="text-udaj font-bold opacity-60 flex items-center justify-between pt-1 border-t border-black/10">
                    <span>{dnesniZavoz.objednavek} obj.</span>
                    <span>Objednávky ➔</span>
                  </div>
                </div>
              );
            }

            // 🚚 Nakládka závoz — co naložit na nejbližší závoz (28. 9. 2026:
            // „ten rozvoz zhora vymaž, ale přidej na úvodní plochu dlaždici
            // nakládka závoz"). Klepnutí otevře Rozvoz na „Co naložit do auta".
            if (id === 'nakladka') {
              const den = nalozit ? new Date(nalozit.datum + 'T00:00:00').toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) : '';
              const siroka = (override.w ?? 1) >= 2;
              // Řádků se vejde: na výšku 1 jeden, na výšku 2 čtyři (+ hlavička a patička).
              const vyska = override.h ?? 1;
              const kolik = (siroka ? 2 : 1) * (vyska <= 1 ? 1 : vyska * 2);
              const vidno = nalozit?.polozky.slice(0, kolik) ?? [];
              const zbyva = (nalozit?.polozky.length ?? 0) - vidno.length;
              customContent = (
                <div className="absolute inset-0 flex flex-col p-2 text-left select-none overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-0.5">
                    <span className="font-black text-xs truncate">{nalozit ? `Nakládka · ${den}` : 'Nakládka závoz'}</span>
                    {nalozit && <span className="text-xs font-black shrink-0 tabular-nums">{kusy(nalozit.kusuCelkem)}</span>}
                  </div>
                  {nalozit ? (
                    <div className={`flex-1 min-h-0 overflow-hidden pt-1 grid gap-1 content-start ${siroka ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {vidno.map((p) => {
                        // Pivo v barvě z nastavení piv — rozdíl mezi pivy je
                        // vidět na první pohled.
                        const pivoRadku = { beer_color: barvyPiv.get(p.pivo.trim().toLowerCase()) ?? null };
                        const pismoRadku = beerText(pivoRadku);
                        return (
                          <div
                            key={`${p.pivo}__${p.obal}`}
                            className={`flex items-baseline gap-1 text-udaj font-bold leading-snug min-w-0 rounded px-1.5 py-0.5 ${pismoRadku}`}
                            style={{ backgroundColor: beerBg(pivoRadku) }}
                          >
                            <span className="truncate">{p.pivo}</span>
                            <span className="opacity-80 truncate">{p.obal}</span>
                            <span className="ml-auto shrink-0 tabular-nums">× {p.kusu}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="my-auto text-xs font-bold opacity-80">Na příštích 7 dní nic k závozu.</div>
                  )}
                  {nalozit && (
                    <div className="shrink-0 text-udaj font-bold opacity-70 pt-0.5 truncate">
                      {zbyva > 0 ? `+${zbyva} další · ` : ''}{nalozit.objednavek} obj. · {nalozit.mista.join(', ')}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <LauncherTile
                key={id}
                id={id}
                item={item}
                override={override}
                isPresetColor={isPresetColor(override.color ?? defaultTileColor(id))}
                editing={editMode}
                selected={selectedTileId === id}
                onSelect={() => setSelectedTileId((cur) => (cur === id ? null : id))}
                badge={badge}
                customContent={customContent}
                tileOpacity={layout.tileOpacity}
                onClick={() => handleTileClick(id)}
                onDragPointerDown={(e) => handleTileDragPointerDown(id, e)}
                isDragging={draggingId === id}
                isPriming={primingId === id}
                dragOver={dragOverId === id}
                jiggling={editMode && draggingId !== null && draggingId !== id}
                onMoveStep={(dir) => handleMoveTileStep(id, dir)}
                onOpenEditor={() => setEditingTileId(id)}
                onOpenQuickActions={() => setQuickActionsTile(id)}
              />
            );
          })}
        </div>
        ))}
        </div>
        </div>
      </div>

      {(editingItem || editingGroup) && editingOverride && editingTileId && (
        <Modal open onClose={() => setEditingTileId(null)} title={editingOverride.label || editingItem?.label || 'Skupina'}>
          {/* Nastavení dlaždice se vejde na jednu obrazovku telefonu:
              menší mezery, popisek a velikost vedle sebe — a hlavně lišta
              s „Hotovo" je přilepená dole. Dřív se pro potvrzení muselo
              rolovat až pod barvy a skupiny, takže se změna udělala a
              nepotvrdila. */}
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1">Popisek</label>
                <input
                  type="text"
                  className="w-full border border-neutral-300 rounded px-3 py-2 text-sm min-h-[44px]"
                  value={editingOverride.label ?? ''}
                  onChange={(e) => handleRenameTile(editingTileId, e.target.value)}
                  placeholder={editingItem?.label ?? 'Skupina'}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1">Velikost</label>
                <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-neutral-600">Šířka</span>
                  <button type="button" className="hs-modal-stepper-btn" disabled={(editingOverride.w ?? 1) <= MIN_W} onClick={() => handleResizeStep(editingTileId, 'w', -1)}>−</button>
                  <span className="w-5 text-center font-bold tabular-nums">{editingOverride.w ?? 1}</span>
                  <button type="button" className="hs-modal-stepper-btn" disabled={(editingOverride.w ?? 1) >= MAX_W} onClick={() => handleResizeStep(editingTileId, 'w', 1)}>+</button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-neutral-600">Výška</span>
                  <button type="button" className="hs-modal-stepper-btn" disabled={(editingOverride.h ?? 1) <= MIN_H} onClick={() => handleResizeStep(editingTileId, 'h', -1)}>−</button>
                  <span className="w-5 text-center font-bold tabular-nums">{editingOverride.h ?? 1}</span>
                  <button type="button" className="hs-modal-stepper-btn" disabled={(editingOverride.h ?? 1) >= MAX_H} onClick={() => handleResizeStep(editingTileId, 'h', 1)}>+</button>
                </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1">Barva</label>
              <div className="flex flex-wrap gap-2.5">
                {TILE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    className={`hs-modal-swatch ${editingOverride.color === c ? 'active' : ''}`}
                    style={{ background: COLOR_HEX[c] }}
                    onClick={() => handleRecolor(editingTileId, c)}
                  />
                ))}
                <label className="hs-modal-swatch hs-modal-swatch-custom" title="Vlastní barva">
                  <input type="color" value={colorInputValue(editingOverride.color ?? defaultTileColor(editingTileId))} onChange={(e) => handleRecolor(editingTileId, e.target.value)} />
                </label>
              </div>
            </div>

            {layout.pages.length > 1 && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1.5">Přesunout na stránku</label>
                <select
                  className="border border-neutral-300 rounded px-3 py-2 text-sm"
                  value={currentPageIndex}
                  onChange={(e) => handleMoveTileToPage(editingTileId, Number(e.target.value))}
                >
                  {layout.pages.map((_, i) => (
                    <option key={i} value={i}>Stránka {i + 1}</option>
                  ))}
                </select>
              </div>
            )}

            {editingGroup && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1.5">Dlaždice ve skupině</label>
                <div className="flex flex-col gap-1.5">
                  {editingGroup.memberIds.map((mid) => {
                    const memberItem = navById.get(mid);
                    if (!memberItem) return null;
                    return (
                      <div key={mid} className="flex items-center justify-between gap-2 bg-neutral-50 border border-neutral-200 rounded px-3 py-1.5">
                        <span className="text-sm font-semibold text-neutral-700 flex items-center gap-2">
                          <memberItem.icon size={14} /> {memberItem.label}
                        </span>
                        <button
                          type="button"
                          className="text-xs font-bold text-neutral-500 hover:text-rose-600"
                          onClick={() => handleRemoveFromGroup(editingTileId as GroupId, mid)}
                        >
                          Vyjmout
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {editingItem && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 mb-1.5">Sloučit s…</label>
                <div className="flex items-center gap-2">
                  <select
                    className="flex-1 min-w-0 border border-neutral-300 rounded px-3 py-2 text-sm"
                    value={mergeTarget}
                    onChange={(e) => setMergeTarget(e.target.value)}
                  >
                    <option value="">Vyber dlaždici…</option>
                    {(layout.pages[currentPageIndex] ?? []).filter((id) => id !== editingTileId && !isCountdownId(id)).map((id) => {
                      const label = isGroupId(id) ? (layout.overrides[id]?.label || 'Skupina') : navById.get(id as Page)?.label;
                      if (!label) return null;
                      return <option key={id} value={id}>{label}</option>;
                    })}
                  </select>
                  <button
                    type="button"
                    className="shrink-0 text-sm font-bold bg-neutral-200 hover:bg-neutral-300 text-neutral-800 rounded px-3 py-2 disabled:opacity-40"
                    disabled={!mergeTarget}
                    onClick={() => handleMergeInto(mergeTarget)}
                  >
                    Sloučit
                  </button>
                </div>
              </div>
            )}

            <div className="sticky bottom-0 -mb-1 flex justify-between items-center gap-3 pt-2 pb-1 border-t border-neutral-200 bg-white">
              {editingGroup ? (
                <button type="button" className="text-sm font-semibold text-rose-600 min-h-[44px]" onClick={() => handleDeleteGroup(editingTileId as GroupId)}>Zrušit skupinu</button>
              ) : (
                <button type="button" className="text-sm font-semibold text-rose-600 min-h-[44px]" onClick={() => handleHideTile(editingTileId)}>Skrýt dlaždici</button>
              )}
              <button type="button" className="text-sm font-black bg-amber-500 hover:bg-amber-400 text-neutral-950 rounded px-5 py-2 min-h-[44px]" onClick={() => setEditingTileId(null)}>Hotovo</button>
            </div>
          </div>
        </Modal>
      )}

      {openGroup && openGroupId && (
        <Modal open onClose={() => setOpenGroupId(null)} title={layout.overrides[openGroupId]?.label || 'Skupina'}>
          <div className="flex flex-col gap-2">
            {openGroup.memberIds.map((mid) => {
              const memberItem = navById.get(mid);
              if (!memberItem) return null;
              return (
                <button
                  key={mid}
                  type="button"
                  className="flex items-center gap-3 bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 rounded px-4 py-3 text-left"
                  onClick={() => { setOpenGroupId(null); handleTileClick(mid); }}
                >
                  <memberItem.icon size={18} className="text-neutral-600" />
                  <span className="font-bold text-sm text-neutral-800">{memberItem.label}</span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {oknoOdpoctu && (
        <Suspense fallback={null}>
          <RychleOdpoctyModal
            open
            onClose={() => setOknoOdpoctu(false)}
            nastaveni={nastaveniOdpoctu}
            onZmena={(n) => { setNastaveniOdpoctu(n); saveNastaveniRychlychOdpoctu(n); }}
            onSpustJednorazovy={(popis, delkaMs) => {
              zavibruj('odskrtnuto');
              // Jako u ikon v liště: při spuštění se zajistí upozornění na displej (lib/odpoctyPush.ts).
              void zajistiUpozorneniOdpoctu();
              saveCountdowns(spustJednorazovy(getCountdowns(), popis, delkaMs));
              setCountdowns(getCountdowns());
              setOknoOdpoctu(false);
            }}
            co2={CO2_ZAPNUTO}
          />
        </Suspense>
      )}

      {showAddTileModal && (
        <Modal open onClose={() => setShowAddTileModal(false)} title="Přidat dlaždici">
          <div className="flex flex-col gap-4">
            {addableItems.length === 0 ? (
              <p className="text-sm text-neutral-500">Všechny dostupné dlaždice už jsou na téhle stránce.</p>
            ) : (
              <div className="flex flex-col gap-4 max-h-[60vh] overflow-y-auto">
                {addableGroups.map(({ category, items }) => (
                  <div key={category} className="flex flex-col gap-1.5">
                    <span className="text-udaj font-black uppercase tracking-wide text-neutral-500 px-1">{category}</span>
                    {items.map(({ item: n, alreadyPlaced }, i) => (
                      <button
                        key={n.id}
                        type="button"
                        className="flex items-center justify-between gap-3 bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 rounded px-4 py-2.5 text-left"
                        onClick={() => handleAddTile(n.id)}
                        title={alreadyPlaced ? 'Už je na jiné stránce — výběr ji sem přesune' : undefined}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: shadeFor(category, i) }} />
                          <n.icon size={16} className="text-neutral-600 shrink-0" />
                          <span className="font-bold text-sm text-neutral-800 truncate">{n.label}</span>
                        </span>
                        {alreadyPlaced && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Už je umístěná na jiné stránce" />
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-2 border-t border-neutral-100">
              <button type="button" className="text-sm font-bold bg-amber-500 hover:bg-amber-400 text-neutral-950 rounded px-4 py-2" onClick={() => setShowAddTileModal(false)}>Hotovo</button>
            </div>
          </div>
        </Modal>
      )}

      {quickActionsTile && (
        <Modal
          open
          onClose={() => {
            setQuickActionsTile(null);
            setQaShowAddForm(false);
          }}
          title={
            isCountdownId(quickActionsTile)
              ? `Odpočet — ${countdowns.find((c) => c.id === quickActionsTile.slice(3))?.label ?? 'Odpočet'}`
              : quickActionsTile === 'timer' || quickActionsTile === 'stopwatch'
              ? '⏱️ Moje odpočty & Časovač'
              : `Rychlé akce — ${navById.get(quickActionsTile as Page)?.label ?? 'Modul'}`
          }
        >
          {quickActionsTile === 'timer' || quickActionsTile === 'stopwatch' ? (
            <div className="space-y-4 pt-1 pb-1">
              {/* Rychlý start předvolby */}
              <div className="space-y-1.5">
                <div className="text-udaj font-black uppercase tracking-wider text-neutral-500 flex items-center justify-between">
                  <span>⚡ Rychlý start odpočtu</span>
                  <button
                    type="button"
                    onClick={() => setQaShowAddForm(!qaShowAddForm)}
                    className="text-amber-700 hover:text-amber-800 font-bold"
                  >
                    {qaShowAddForm ? '✕ Zavřít' : '＋ Vlastní'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {[
                    { label: 'Kotel', min: 2 },
                    { label: 'Chmelení', min: 15 },
                    { label: 'Chmelovar', min: 60 },
                    { label: 'Máčení kvasnic', min: 10 },
                    { label: 'Pauza', min: 5 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        quickCreateCountdown(p.label, p.min, true, false);
                      }}
                      className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-bold text-xs shadow-xs transition active:scale-95 text-left"
                    >
                      <span className="truncate">{p.label}</span>
                      <span className="text-udaj font-black text-amber-700 bg-amber-200/70 px-1.5 py-0.5 rounded">{p.min}′</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Formulář pro rychlé vytvoření nového odpočtu */}
              {qaShowAddForm && (
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                  <div className="text-xs font-bold text-neutral-800">＋ Nový vlastní odpočet</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Název (např. Varna)"
                      value={qaNewTimerLabel}
                      onChange={(e) => setQaNewTimerLabel(e.target.value)}
                      className="flex-1 min-w-0 border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="300"
                      value={qaNewTimerMin}
                      onChange={(e) => setQaNewTimerMin(e.target.value)}
                      className="w-16 border border-neutral-300 rounded-lg px-2 py-1.5 text-xs text-center font-bold bg-white"
                      title="Minuty"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const m = Number(qaNewTimerMin);
                        if (!m || m <= 0) return;
                        quickCreateCountdown(qaNewTimerLabel || `${m} min`, m, true, false);
                        setQaNewTimerLabel('');
                        setQaNewTimerMin('2');
                        setQaShowAddForm(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-black shrink-0"
                    >
                      Spustit
                    </button>
                  </div>
                </div>
              )}

              {/* Seznam nastavených odpočtů */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-udaj font-black uppercase tracking-wider text-neutral-500">
                  <span>Moje aktivní a nastavené odpočty ({countdowns.length})</span>
                  {countdowns.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          startAllCountdowns();
                          setCountdowns(getCountdowns());
                          oznam('Všechny odpočty spuštěny');
                        }}
                        className="text-udaj text-emerald-700 hover:underline font-black"
                      >
                        Spustit vše
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => {
                          pauseAllCountdowns();
                          setCountdowns(getCountdowns());
                          oznam('Všechny odpočty pozastaveny');
                        }}
                        className="text-udaj text-amber-700 hover:underline font-black"
                      >
                        Pauza vše
                      </button>
                    </div>
                  )}
                </div>

                {countdowns.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-neutral-300 text-center text-xs text-neutral-500 bg-neutral-50">
                    Zatím nemáš vytvořený žádný odpočet. Vyber si nahoře rychlý start nebo klepni na <strong>＋ Vlastní</strong>.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[45vh] overflow-y-auto pr-0.5">
                    {countdowns.map((t) => {
                      const rem = countdownRemainingMs(t);
                      const isRun = t.targetAt !== null;
                      const isDone = isRun && rem === 0;
                      const pinned = isCountdownPinned(t.id);

                      return (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                            isDone
                              ? 'bg-rose-50 border-rose-300 shadow-xs'
                              : isRun
                              ? 'bg-amber-50/80 border-amber-300 shadow-xs'
                              : 'bg-white border-neutral-200'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-black text-xs text-neutral-900 truncate flex items-center gap-1.5">
                              <AlarmClock size={14} className={isRun && !isDone ? 'text-amber-600 animate-pulse' : 'text-neutral-500'} />
                              <span className="truncate">{t.label}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  toggleCountdown(t.id);
                                  setCountdowns(getCountdowns());
                                }}
                                className={`inline-flex items-center justify-center gap-1 rounded-full text-udaj font-black shadow-xs transition ${
                                  isDone
                                    ? 'px-2 py-0.5 bg-rose-600 text-white animate-bounce hover:bg-rose-500'
                                    : isRun
                                    ? 'px-2 py-0.5 bg-amber-500 text-neutral-950 hover:bg-amber-400'
                                    : 'px-2.5 py-0.5 bg-emerald-700 text-white hover:bg-emerald-500'
                                }`}
                              >
                                {isDone ? '🔔 Spustit znovu' : isRun ? 'Pauza' : 'Start'}
                              </button>
                              <span className={`text-sm font-mono font-black tabular-nums ${isDone ? 'text-rose-600 animate-pulse' : isRun ? 'text-amber-700' : 'text-neutral-600'}`}>
                                {formatDurationMs(rem)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                resetCountdown(t.id);
                                setCountdowns(getCountdowns());
                              }}
                              title="Resetovat čas" aria-label="Resetovat čas"
                              className="p-1.5 text-neutral-600 hover:text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                            >
                              <RotateCcw size={14} />
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleCountdownPin(t)}
                              title={pinned ? 'Odebrat z domovské plochy' : 'Připnout na domovskou plochu jako dlaždici'}
                              className={`p-1.5 rounded-lg border text-xs font-bold transition ${
                                pinned ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                              }`}
                            >
                              <Pin size={14} className={pinned ? 'rotate-45 fill-current text-amber-700' : ''} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Odkaz do celé obrazovky */}
              <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setQuickActionsTile(null);
                    setPage('timer');
                  }}
                  className="text-xs font-bold text-neutral-700 hover:text-neutral-950 flex items-center gap-1.5"
                >
                  <AlarmClock size={16} /> Otevřít celé nastavení časovačů ➔
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2 pt-1 pb-1">
              {(isCountdownId(quickActionsTile)
                ? (() => {
                    const timerId = quickActionsTile.slice(3);
                    const timer = countdowns.find((c) => c.id === timerId);
                    const running = timer?.targetAt !== null;
                    return [
                      {
                        id: 'toggle',
                        label: running ? 'Pozastavit odpočet' : 'Spustit odpočet',
                        sublabel: running ? 'Zastaví běžící čas' : 'Spustí zbývající čas',
                        icon: running ? Pause : Play,
                        onClick: () => {
                          toggleCountdown(timerId);
                          setCountdowns(getCountdowns());
                        },
                      },
                      {
                        id: 'reset',
                        label: 'Resetovat odpočet',
                        sublabel: 'Nastaví původní čas',
                        icon: RotateCcw,
                        onClick: () => {
                          resetCountdown(timerId);
                          setCountdowns(getCountdowns());
                        },
                      },
                      {
                        id: 'open_timers',
                        label: 'Otevřít Časovač',
                        sublabel: 'Všechny stopky a odpočty',
                        icon: AlarmClock,
                        onClick: () => setPage('timer'),
                      },
                      {
                        id: 'remove',
                        label: 'Odebrat z plochy',
                        sublabel: 'Schová dlaždici z domovské obrazovky',
                        icon: Trash2,
                        onClick: () => handleHideTile(quickActionsTile),
                      },
                    ];
                  })()
                : QUICK_ACTIONS[quickActionsTile as Page] ?? [
                    {
                      id: 'open',
                      label: `Otevřít ${navById.get(quickActionsTile as Page)?.label ?? ''}`,
                      sublabel: 'Přejít na hlavní stránku modulu',
                      icon: navById.get(quickActionsTile as Page)?.icon ?? PlusCircle,
                      onClick: () => setPage(quickActionsTile as Page),
                    },
                  ]
              ).map((qa) => {
                const QAIcon = qa.icon;
                return (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => {
                      setQuickActionsTile(null);
                      qa.onClick();
                    }}
                    className="w-full flex items-center gap-3.5 p-3 rounded-xl border border-neutral-200/80 bg-neutral-50/70 hover:bg-white hover:border-amber-400/80 hover:shadow-sm active:scale-[0.99] transition text-left"
                  >
                    <span className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-amber-50 text-amber-900 border border-amber-200/60 shadow-xs">
                      <QAIcon size={18} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-sm text-neutral-900 leading-snug">{qa.label}</span>
                      {qa.sublabel && <span className="block text-xs text-neutral-500 font-medium mt-0.5 leading-tight">{qa.sublabel}</span>}
                    </span>
                    <ChevronRight size={18} className="text-neutral-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </Modal>
      )}

      <OknoAzPriOtevreni otevreno={showNotesModal}>
        <HomeNotesModal
          isOpen={showNotesModal}
          onClose={() => setShowNotesModal(false)}
        />
      </OknoAzPriOtevreni>

      {/* 🛢️ Štítek dlaždice Malé sudy — nic nekreslí, jen pošle text (viz výš). */}
      {StitekMalychSudu && <StitekMalychSudu onStitek={setMaleSudyStitek} />}

      {/* Info a návod — stahuje se až při otevření (viz lazy výš). */}
      <Modal open={showNavodModal} onClose={() => setShowNavodModal(false)} title="Info a návod k použití" wide>
        <Suspense fallback={<div className="text-sm font-bold text-neutral-500 p-4">Načítám návod…</div>}>
          <NavodPouziti />
        </Suspense>
      </Modal>

      {CHECKLISTY_ZAPNUTE && (
        <HomeChecklistModal
          isOpen={showChecklistModal}
          onClose={() => setShowChecklistModal(false)}
        />
      )}

      <OknoAzPriOtevreni otevreno={showSearchModal}>
        <QuickSearchModal
          isOpen={showSearchModal}
          onClose={() => setShowSearchModal(false)}
          onSelectPage={setPage}
        />
      </OknoAzPriOtevreni>
    </div>
  );
}

/**
 * Živý pruh varny / kotel a odpočet na domovské obrazovce:
 * Zobrazuje se nahoře pouze tehdy, když běží stopky nebo odpočet.
 * Obsahuje ikonu pivovarského kotle s animací páry/plamene,
 * velký digitální čas, progress bar a přímá tlačítka Pauza/Start.
 */
function BrewKettleTopBanner({
  stopwatchState,
  countdowns,
  setPage,
}: {
  stopwatchState: StopwatchState;
  countdowns: CountdownTimer[];
  setPage: (p: Page) => void;
}) {
  const isStopwatchActive = stopwatchState.running || stopwatchState.elapsedBeforeMs > 0;
  const runningCountdown = countdowns.find((c) => c.targetAt !== null);
  const doneCountdown = countdowns.find((c) => c.targetAt !== null && countdownRemainingMs(c) === 0);

  const [pruhCasovaceSkryt, setPruhCasovaceSkryt] = useState(
    () => { try { return localStorage.getItem(KLIC_PRUH_CASOVACE) === '1'; } catch { return false; } },
  );
  function skryjPruh() {
    try { uloz(KLIC_PRUH_CASOVACE, '1'); } catch { /* plná paměť */ }
    setPruhCasovaceSkryt(true);
    try { navigator.vibrate?.(10); } catch {}
  }

  // Jednou zavřený pruh se už nevrací. Časovač patří na svou dlaždici — ta
  // ukazuje odpočet i stav — a ne přes celou šířku plochy na každé otevření.
  // Volba se pamatuje (localStorage), takže platí i po zavření appky.
  if (pruhCasovaceSkryt) return null;
  if (!isStopwatchActive && !runningCountdown && !doneCountdown) return null;

  return (
    <div
      onClick={() => setPage(runningCountdown || doneCountdown ? 'timer' : 'stopwatch')}
      className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-amber-950/90 via-neutral-900/95 to-amber-950/90 border-2 border-amber-500/50 p-3.5 shadow-xl backdrop-blur-md cursor-pointer hover:border-amber-400 transition group select-none text-white animate-in fade-in duration-300"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-500/15 via-transparent to-transparent pointer-events-none" />
      <div className="relative flex items-center justify-between gap-3">
        {/* Kotel ikona a animace plamene/pary */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex items-center justify-center w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/50 shrink-0 shadow-inner group-hover:scale-105 transition-transform">
            <svg
              viewBox="0 0 24 24"
              className="w-7 h-7 text-amber-400 fill-amber-400/20"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 3c0 1.5-1 2-1 3" className="animate-pulse opacity-80" />
              <path d="M12 2c0 1.5-1 2-1 3" className="animate-bounce opacity-100 text-amber-300" />
              <path d="M16 3c0 1.5-1 2-1 3" className="animate-pulse opacity-80" />
              <path d="M5 8h14" />
              <path d="M10 8V6a2 2 0 0 1 4 0v2" />
              <path d="M5 8v6a6 6 0 0 0 6 6h2a6 6 0 0 0 6-6V8" />
              <path d="M3 10h2" />
              <path d="M19 10h2" />
            </svg>
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500" />
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-black text-xs uppercase tracking-wider text-amber-300">
              <Flame size={14} className="text-primary-400 animate-pulse shrink-0" />
              <span className="truncate">
                {doneCountdown
                  ? `⏰ ${doneCountdown.label} — HOTOVO!`
                  : runningCountdown
                  ? `Varna / Kotel: ${runningCountdown.label}`
                  : stopwatchState.running
                  ? 'Varna / Kotel: Stopky běží'
                  : 'Stopky pozastaveny'}
              </span>
            </div>
            <div className="text-udaj text-neutral-300 font-semibold truncate">
              {doneCountdown
                ? 'Čas vypršel, klepnutím otevřít'
                : runningCountdown
                ? 'Živý odpočet na pozadí'
                : 'Měření času varny na pozadí'}
            </div>
          </div>
        </div>

        {/* Velký digitální čas a rychlé akce */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className={`font-mono font-black text-xl sm:text-2xl tracking-tight tabular-nums ${doneCountdown ? 'text-rose-400 animate-pulse' : 'text-amber-200'}`}>
              {doneCountdown
                ? '00:00'
                : runningCountdown
                ? formatDurationMs(countdownRemainingMs(runningCountdown))
                : formatDurationMs(stopwatchElapsedMs(stopwatchState))}
            </div>
            {runningCountdown && (runningCountdown.initialDurationMs || runningCountdown.durationMs) && (
              <div className="w-24 sm:w-32 bg-white/20 rounded-full h-1.5 mt-1 overflow-hidden">
                <div
                  className="bg-amber-400 h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(0, Math.min(100, (1 - countdownRemainingMs(runningCountdown) / (runningCountdown.initialDurationMs || runningCountdown.durationMs)) * 100))}%`,
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {runningCountdown ? (
              <button
                type="button"
                onClick={() => toggleCountdown(runningCountdown.id)}
                // podklad: bg-neutral-900 — tmavý přechod pruhu časovače. Text je
              // amber-100, ne amber-200: na 30% amber přes tmavý podklad
              // vycházel kontrast 4,3 — pod hranicí 4,5.
              className="p-2 rounded-xl bg-amber-500/30 hover:bg-amber-500/50 text-amber-100 border border-amber-500/40 transition active:scale-95"
                title="Pozastavit / Spustit odpočet" aria-label="Pozastavit / Spustit odpočet"
              >
                <Pause size={16} />
              </button>
            ) : isStopwatchActive ? (
              <button
                type="button"
                onClick={() => {
                  if (stopwatchState.running) {
                    saveStopwatchState({
                      ...stopwatchState,
                      running: false,
                      elapsedBeforeMs: stopwatchElapsedMs(stopwatchState),
                      startedAt: null,
                    });
                  } else {
                    saveStopwatchState({
                      ...stopwatchState,
                      running: true,
                      startedAt: Date.now(),
                    });
                  }
                }}
                // podklad: bg-neutral-900 — tmavý přechod pruhu časovače. Text je
              // amber-100, ne amber-200: na 30% amber přes tmavý podklad
              // vycházel kontrast 4,3 — pod hranicí 4,5.
              className="p-2 rounded-xl bg-amber-500/30 hover:bg-amber-500/50 text-amber-100 border border-amber-500/40 transition active:scale-95"
                title={stopwatchState.running ? 'Pozastavit' : 'Pokračovat'}
              >
                {stopwatchState.running ? <Pause size={16} /> : <Play size={16} />}
              </button>
            ) : null}

            {/* podklad: bg-neutral-900 — pruh časovače je tmavý přechod
                from-amber-950/90 via-neutral-900/95 (viz obal výš). */}
            <button
              type="button"
              onClick={() => setPage(runningCountdown || doneCountdown ? 'timer' : 'stopwatch')}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition active:scale-95"
              title="Otevřít stopky / časovač" aria-label="Otevřít stopky / časovač"
            >
              <ChevronRight size={16} />
            </button>

            {/* Zavření pruhu — NATRVALO. Časovač patří na svou dlaždici, ta
                ukazuje odpočet i to, že doběhl; pruh přes celou šířku plochy
                jen zabíral místo. Doběhnutý odpočet se u toho vrátí na
                výchozí dobu (resetCountdown ho NEMAŽE), ať pruh nezmizí a
                nenechá po sobě viset „HOTOVO!" ve stavu.
                Zpátky se pruh dá zapnout v nastavení plochy.
                podklad: bg-neutral-900 — viz tmavý přechod obalu výš. */}
            <button
              type="button"
              onClick={() => {
                if (doneCountdown) resetCountdown(doneCountdown.id);
                skryjPruh();
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/40 text-white transition active:scale-95"
              title="Skrýt pruh — časovač zůstane na dlaždici"
              aria-label="Skrýt pruh časovače"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
