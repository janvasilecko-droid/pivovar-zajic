import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { Beer, Package, Place, fetchAllRows, formatPackageLabel, supabase, useRealtime } from '../lib/supabase';
import { sestavCoNalozit, jeSudovyObal, klicNakladky } from '../lib/coNalozit';
import { Spinner, EmptyState, Modal } from '../components/ui';
import { orderWeightKg, fmtKg } from '../lib/weight';
import { DAYS } from '../lib/shared';
import { AlertTriangle, ArrowRightLeft, Bird, Calendar, CalendarDays, Car, Check, CheckCircle2, Map as MapIcon, MapPin, MessageCircle, Package as PackageIcon, PenTool, Pencil, Phone, Printer, Scale, Search, StickyNote, TreePine, Truck, Wine, Droplet } from 'lucide-react';
import { isoWeekKey, weekRange, shiftWeek } from '../components/WeeklyOrderSummaryCard';
import type { StockSources } from '../lib/stockLedger';
import { chybiSklademTydne, schodkyObjednavky } from '../lib/tydenniZbytek';
import { bezSuduOdberatele } from '../lib/vlastniSudy';
import { toggleOrdersKachna, migrateSecondCarDatesToOrders, jeKachna, kachnaVDatabazi } from '../lib/zavozSecondCar';
import { zapisKachnu, preneseMistniKachnu } from '../lib/zavozKachnaDb';
import { PodpisModal } from '../components/PodpisModal';
import { KegReturnModal } from '../components/KegReturnModal';
import { saveKegReturns, fetchKegMovements, computeKegBalances, type KegBalance } from '../lib/kegAccount';
import { sudyVenku, DLOUHO_VENKU_DNI, type SudyVenku } from '../lib/sudyVenku';
import { useAuth } from '../lib/auth';
import { openNavigation, buildCustomerDeliveryWhatsAppText, openCustomerWhatsApp } from '../lib/navigation';
import { printDeliveryList } from '../lib/safePrint';
import { chyba, oznam, potvrd } from '../lib/toast';
import { jeNakladkaNaPlose, prepniPrehledNakladky } from '../lib/homeLayout';
import { queueHomeLayoutPatch } from '../lib/profileSync';
import { zavibruj } from '../lib/haptika';
import { UkolyObjednavky, UkolyDne } from '../components/ZavozUkoly';
import { nactiHotoveUkoly, nastavUkolHotovo, klicUkolu } from '../lib/zavozUkolyDb';
import type { UkolKlic } from '../lib/zavozUkoly';
import { IkonaSud } from '../components/ikony';
import { businessDateISO } from '../lib/businessDate';
import { nactiSdilenouTabulku } from '../lib/sdilenaData';
import { ZavozVolba } from '../components/zavoz/ZavozVolba';
import { datumProDenObjednavky } from '../lib/keggingPlan';
import { uloz } from '../lib/uloziste';
import { oznacMinuleZavezene } from '../lib/minuleZavezeno';
import { useOdskrtavani } from '../lib/useOdskrtavani';
import { denProRozvoz } from '../lib/nalozitNaZavoz';
import { cilNavigace, maViceMist, mistoObjednavky } from '../lib/mistaZavozu';
import { ulozMistoObjednavky } from '../lib/mistaZavozuDb';
import { shodaHledani } from '../lib/hledani';
import { VolbaMistaZavozu } from '../components/MistaZavozu';
import { FiltrPolozekChipy } from '../components/FiltrPolozekChipy';
import { BEZ_FILTRU, polozkyFiltru, popisFiltru, sestavChipy, souhrnFiltru, vyhovujeObjednavka, type FiltrPolozek } from '../lib/polozkovyFiltr';

// Stahuje se až při otevření — viz komentář u lazy() v Orders.tsx.
const EditOrderModal = lazy(() => import('../components/EditOrderModal').then((m) => ({ default: m.EditOrderModal })));

type Order = {
  id: string; order_date: string; place_id: string | null; place_name: string | null;
  status: string; delivery_day: string | null; is_prepared: boolean; is_packaged: boolean;
  is_delivered: boolean; note: string | null; source: string; delivered_at: string | null;
  created_at: string; delivery_date: string | null;
  place_phone?: string | null;
  signature_url?: string | null;
  signature_name?: string | null;
  /** 1. / 2. závoz toho dne (migrace 20261231180000). */
  zavoz_cislo?: number | null;
  /** Jede druhým autem (Kačena) — migrace 20261231390000; bez ní v řádcích chybí. */
  second_car?: boolean | null;
  /** Zvolené místo závozu odběratele (lib/mistaZavozu.ts) — migrace 20261231450000; bez ní chybí. */
  misto_zavozu?: string | null;
};
type OrderItem = { id: string; order_id: string; beer_id: string | null; beer_name: string | null; package_id: string | null; package_label: string | null; quantity: number; is_prepared: boolean; is_bottled: boolean };

export default function Zavoz({ setPage, nakladka = false, denNakladky }: {
  setPage?: (p: any, sec?: string) => void;
  /** Otevřeno z dlaždice „Nakládka závoz" — rovnou seznam „Co naložit do auta". */
  nakladka?: boolean;
  /** Den, na který dlaždice ukazovala: datum závozu (YYYY-MM-DD), u starších odkazů kód dne (po…ne). */
  denNakladky?: string;
} = {}) {
  const { profile, patchProfile } = useAuth();
  // ✅ „Přehled nakládky na ploše" — zaškrtnutím se dlaždice Nakládka závoz
  // přidá nahoru na plochu, odškrtnutím zmizí (28. 9. 2026: „dej možnost do
  // závozu dát tam zaškrtávací pole přidat přehled na plochu"). Provede to
  // plocha při dalším otevření (lib/homeLayout.ts, pouzijPozadavekNakladky).
  const nakladkaNaPlose = jeNakladkaNaPlose((profile as any)?.home_layout);
  // Odškrtnutí se ptá. Pole je hned vedle „Skrýt zavezené" a o výsledku dřív
  // řekla jen krátká hláška — 1. 12. 2026 majitel: „Proč mi zmizelo co
  // naložit?" Okno z plochy bylo pryč a nikdo nevěděl, kdy se to přepnulo.
  // Zaškrtnutí (přidání) zůstává na jedno klepnutí.
  //
  // Profil se po dotazu čte z odkazu, ne z proměnné: dotaz může být otevřený
  // dlouho a profil se mezitím může načíst znovu (změna plochy na jiném
  // zařízení). Se starou kopií by se ta změna v telefonu přepsala.
  const profilTed = useRef(profile);
  profilTed.current = profile;
  const prepniNakladkuNaPlose = async (chci: boolean) => {
    const zmena = await prepniPrehledNakladky(chci, {
      potvrd: () => potvrd(
        'Okno „Nakládka" (co naložit na závoz) zmizí z plochy. Vrátíš ho zaškrtnutím tady v Rozvozu.',
        { titulek: 'Schovat přehled nakládky z plochy?', potvrdit: 'Ano, schovat', zrusit: 'Nechat na ploše' },
      ),
      ted: new Date(),
    });
    if (!zmena) return;
    patchProfile({ home_layout: { ...((profilTed.current as any)?.home_layout ?? {}), ...zmena } as any });
    queueHomeLayoutPatch(zmena);
    oznam(chci ? 'Přehled nakládky bude nahoře na ploše.' : 'Přehled nakládky z plochy zmizí.');
  };
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<Record<string, OrderItem[]>>({});
  // ✅ Odškrtávání nakládky a příprav: nejdřív se překreslí, pak se ukládá
  // (lib/useOdskrtavani.ts). 14. 10. 2026: „nejde mi označovat, že mám
  // připravený lahve" — na telefonu se slabým signálem čekalo klepnutí na
  // server a po přenačtení se vrátilo zpátky.
  const { nastavPriznak, prekryj } = useOdskrtavani({ items, setItems, orders, setOrders });
  // Odškrtnuté úkoly k závozu (`objednávka:druh`) — viz lib/zavozUkolyDb.ts.
  const [hotoveUkoly, setHotoveUkoly] = useState<Set<string>>(new Set());
  const [packages, setPackages] = useState<Package[]>([]);
  const [beers, setBeers] = useState<Beer[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOrder, setEditOrder] = useState<Order | null>(null);
  // Z nakládky na ploše přijde datum závozu — Rozvoz se otevře na jeho
  // týdnu (5. 11. 2026: z „Čt 12. 11." se dřív otevřel čtvrtek tohoto týdne).
  const predvolbaDne = nakladka ? denProRozvoz(denNakladky) : null;
  const [weekKey, setWeekKey] = useState(() => isoWeekKey(predvolbaDne?.datum ?? businessDateISO()));
  const [hideDelivered, setHideDelivered] = useState(false);
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('all');
  const [mobileTab, setMobileTab] = useState<'routes' | 'loading'>(nakladka ? 'loading' : 'routes');
  const [searchTerm, setSearchTerm] = useState('');
  // 🔎 Filtr jedním klepnutím: pivo, obal, odběratel (lib/polozkovyFiltr.ts, majitel 8. 12. 2026).
  // Neukládá se do telefonu — schovaný filtr z minulého týdne by dělal, že objednávky „samy zmizely".
  const [filtrPolozek, setFiltrPolozek] = useState<FiltrPolozek>(BEZ_FILTRU);
  // 🚚 Víc závozů za den (29. 9. 2026): 0 = oba, 1 / 2 = jen ten závoz.
  const [zavozFiltr, setZavozFiltr] = useState<0 | 1 | 2>(0);
  // 🧺 Co naložit: sudy a lahve většinou chystají dva lidé (29. 9. 2026:
  // „ať se jim to neplete") — volba se pamatuje v telefonu.
  const [druhNakladky, setDruhNakladky] = useState<'vse' | 'sudy' | 'lahve'>(() => {
    try {
      const v = localStorage.getItem('pivovar_nakladka_druh');
      return v === 'sudy' || v === 'lahve' ? v : 'vse';
    } catch { return 'vse'; }
  });
  const zvolDruhNakladky = (d: 'vse' | 'sudy' | 'lahve') => { setDruhNakladky(d); uloz('pivovar_nakladka_druh', d); };
  /** Vrátí seznam do výchozího stavu: bez hledání, filtru piva / obalu / odběratele, dne, závozu a Sudy / Lahve. */
  const zrusitFiltry = () => {
    setSearchTerm(''); setFiltrPolozek(BEZ_FILTRU); setSelectedDayFilter('all'); setZavozFiltr(0); setHideDelivered(false);
    zvolDruhNakladky('vse');
  };
  /** Položky objednávky podle volby Sudy / Lahve (Vše = všechny) — bez filtru piva a obalu. */
  const polozkyPoDruhu = (orderId: string): OrderItem[] => {
    const vse = items[orderId] ?? [];
    if (druhNakladky === 'vse') return vse;
    return vse.filter((it) => {
      const pkg = packages.find((p) => p.id === it.package_id);
      const sud = jeSudovyObal(pkg?.kind, it.package_label ?? pkg?.label ?? '');
      return druhNakladky === 'sudy' ? sud : !sud;
    });
  };
  /** Položky, které se ukazují: po Sudy / Lahve i po filtru piva a obalu. */
  const polozkyDruhu = (orderId: string): OrderItem[] => polozkyFiltru(polozkyPoDruhu(orderId), filtrPolozek, packages);
  const [moveDay, setMoveDay] = useState<{ source: string | null; label: string; orderIds: string[] } | null>(null);
  const [moveTarget, setMoveTarget] = useState<string | null>(null);
  // 📒 Skladová kniha — jen pro odznak „chybí skladem" u objednávky (stejný
  // výpočet jako v Objednávkách, viz lib/tydenniZbytek.ts). Kdo tady odškrtává
  // "stočeno"/"připraveno", to dřív dělal naslepo: appka ví, kolik je
  // objednáno a kolik doopravdy stočeno, ale nikde to před závozem nesrovnala.
  const [stockRows, setStockRows] = useState<StockSources>({});
  const [moveBusy, setMoveBusy] = useState(false);
  // 🦆 Kačena: podle databáze (orders.second_car — vidí ji všechna zařízení; čte ji jen Kniha jízd, která je v úschově);
  // dokud se migrace nepustí, podle prohlížeče jako dřív. Verze přepočítá seznam, když
  // se označení v prohlížeči změní.
  const [kachnaMistniVerze, setKachnaMistniVerze] = useState(0);

  // Driver Tool Modals
  const [navTarget, setNavTarget] = useState<{ name: string; destination: string } | null>(null);
  const [signOrder, setSignOrder] = useState<Order | null>(null);
  const [kegReturnOrder, setKegReturnOrder] = useState<Order | null>(null);
  // Konto sudů — kdo má u sebe kolik prázdných KEGů (odvezeno − vráceno).
  const [kegBalances, setKegBalances] = useState<KegBalance[]>([]);
  const [showKegBalances, setShowKegBalances] = useState(false);
  // Jak dlouho už kdo sudy drží (lib/sudyVenku.ts) — klíč jako v kontě sudů.
  const [kegVenku, setKegVenku] = useState<Map<string, SudyVenku>>(new Map());

  async function load(silent = false) {
    if (!silent && !orders.length) setLoading(true);
    // Závoz v minulosti = zavezeno. Běží na pozadí a načtení seznamu na něj nečeká (lib/minuleZavezeno.ts).
    const dnes = businessDateISO();
    oznacMinuleZavezene(dnes, () => { void load(true); });
    const [{ data: o }, { data: p }, { data: b }, { data: pl }, sklad, { data: vsechnyPolozky }] = await Promise.all([
      fetchAllRows('orders', '*').neq('status', 'storno').order('order_date', { ascending: false }),
      supabase.from('packages').select('*'),
      supabase.from('beers').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('places').select('*').order('name'),
      Promise.all([
        nactiSdilenouTabulku('inventory'),
        nactiSdilenouTabulku('bottling'),
        nactiSdilenouTabulku('kegging'),
        nactiSdilenouTabulku('fasovani'),
        nactiSdilenouTabulku('fasovani_private'),
        nactiSdilenouTabulku('writeoffs'),
        nactiSdilenouTabulku('zavoz_deductions'),
        nactiSdilenouTabulku('akce'),
        nactiSdilenouTabulku('keg_prefuk'),
        nactiSdilenouTabulku('inventory_adjustments'),
      ]).then(([inventoryRows, bottlingRows, keggingRows, fasovaniRows, prodejnaRows, writeoffsRows, zavozDeductionRows, akceRows, prefukRows, adjustmentRows]) => ({
        inventoryRows: inventoryRows.data ?? [], bottlingRows: bottlingRows.data ?? [], keggingRows: keggingRows.data ?? [],
        fasovaniRows: fasovaniRows.data ?? [], prodejnaRows: prodejnaRows.data ?? [], writeoffsRows: writeoffsRows.data ?? [],
        zavozDeductionRows: zavozDeductionRows.data ?? [], akceRows: akceRows.data ?? [], prefukRows: prefukRows.data ?? [],
        adjustmentRows: adjustmentRows.data ?? [],
      })),
      // Položky současně s objednávkami (bez druhého kola přes .in()) —
      // filtr na nestornované objednávky se udělá níž podle jejich id.
      nactiSdilenouTabulku('order_items'),
    ]);
    setStockRows({ ...sklad, packages: (p as Package[]) ?? [] });
    const ords = ((o as Order[]) ?? []).map(order => {
      const place = (pl as Place[] ?? []).find(p => p.id === order.place_id);
      return { ...order, place_phone: place?.phone ?? null, delivery_group: (place as any)?.delivery_group };
    });
    setOrders(ords);
    // Jednorázová migrace ze starého (datumového) na nové (po objednávkách) označení
    // druhého auta — bez efektu, pokud už migrace proběhla nebo staré označení chybí.
    migrateSecondCarDatesToOrders(ords);
    setKachnaMistniVerze((v) => v + 1);
    // Označení Kačeny, která jsou jen v tomhle prohlížeči, se jednou přenesou do databáze.
    void preneseMistniKachnu(ords, dnes).then((preneseno) => {
      if (preneseno.length) setOrders((arr) => arr.map((o) => (preneseno.includes(o.id) ? { ...o, second_car: true } : o)));
    });
    setPackages((p as Package[]) ?? []);
    setBeers((b as Beer[]) ?? []);
    setPlaces((pl as Place[]) ?? []);
    if (ords.length) {
      const ids = new Set(ords.map((x) => x.id));
      const map: Record<string, OrderItem[]> = {};
      ((vsechnyPolozky as OrderItem[]) ?? []).forEach((i) => { if (ids.has(i.order_id)) (map[i.order_id] ??= []).push(i); });
      // Odškrtnutí, které se ještě nestihlo zapsat, přenačtení nevrátí zpět.
      setItems(prekryj(map));
      // Odškrtnutá „vyzvednout sudy" a spol. Když se to nepovede, štítky se
      // ukážou jako neodškrtnuté — to je horší než pravda, ale ne nebezpečné.
      try {
        setHotoveUkoly(await nactiHotoveUkoly(ords.map((x) => x.id)));
      } catch { /* nevadí */ }
    }
    if (!silent) setLoading(false);
  }

  async function prepniUkol(orderId: string, klic: UkolKlic, hotovo: boolean) {
    const k = klicUkolu(orderId, klic);
    // Nejdřív se překreslí, pak se ukládá: na mobilních datech v autě by
    // čekání na odpověď vypadalo, že klepnutí neprošlo, a klepalo by se znovu.
    setHotoveUkoly((m) => {
      const n = new Set(m);
      if (hotovo) n.add(k); else n.delete(k);
      return n;
    });
    zavibruj(hotovo ? 'odskrtnuto' : 'klik');
    try {
      await nastavUkolHotovo(orderId, klic, hotovo);
    } catch (e) {
      setHotoveUkoly((m) => {
        const n = new Set(m);
        if (hotovo) n.delete(k); else n.add(k);
        return n;
      });
      chyba(e);
    }
  }

  useEffect(() => { load(); }, []);
  useRealtime([
    'orders', 'order_items', 'packages', 'beers', 'places', 'keg_returns', 'zavoz_ukoly_hotovo',
    'inventory', 'bottling', 'kegging', 'fasovani', 'fasovani_private', 'writeoffs', 'zavoz_deductions', 'akce', 'akce_items', 'keg_prefuk', 'inventory_adjustments',
  ], () => load(true));

  // Stav skladu ke KONCI vybraného týdne — stejný výpočet jako u odznaku
  // „chybí skladem" v Objednávkách (lib/tydenniZbytek.ts), ne nový čtvrtý.
  // Audit 9. 10. 2026: dřív se tu každá objednávka porovnávala s celým
  // zbytkem zvlášť (o ostatních objednávkách týdne nevěděla) a „chybí" se
  // rozcházelo s Objednávkami. Teď stejný výpočet jako Objednávky
  // (chybiSklademTydne) — zásoba rozdělená podle dne závozu, bez sudů
  // odběratelů s vlastními sudy.
  const zbytekPodleObjednavky = useMemo(
    () => chybiSklademTydne({
      zdroje: stockRows,
      konecTydneISO: weekRange(weekKey).end.toISOString().slice(0, 10),
      objednavky: orders.filter((o) => o.status !== 'storno' && isoWeekKey(o.delivery_date || o.order_date) === weekKey),
      polozky: (id) => items[id] ?? [],
      vsechnyObjednavky: orders,
      vsechnyPolozky: Object.values(items).flat(),
      obaly: packages,
    }),
    [stockRows, weekKey, orders, items, packages]
  );

  // Konto sudů se počítá ze všech pohybů (odvezeno/vráceno) — načítá se zvlášť,
  // ať to nezdržuje hlavní seznam závozu.
  async function loadKegBalances() {
    try {
      const pohyby = await fetchKegMovements();
      setKegBalances(computeKegBalances(pohyby));
      setKegVenku(new Map(sudyVenku(pohyby, businessDateISO()).map((s) => [s.klic, s])));
    } catch { /* konto sudů je doplňkový přehled — chyba nesmí shodit obrazovku */ }
  }
  useEffect(() => { loadKegBalances(); }, []);
  useRealtime(['keg_returns'], loadKegBalances);

  // Týden podle DATA ZÁVOZU, ne data zadání — objednávka přijatá v pondělí
  // na příští pondělí patří do PŘÍŠTÍHO týdne v Závozu, ne do tohohle (z
  // provozu 16. 9. 2026: "zadal sem obednavku na pondeli, v obednavkach je
  // v dalsim tydnu, ale kdyz dam zavoz je v tomhle tydnu"). `delivery_date`
  // appka doplňuje sama, jakmile je znám den závozu (viz migrace
  // 20261215000000, ucinny_den_zavozu) — chybí jen u objednávek bez
  // uvedeného dne, tam se použije den zadání jako dřív. Stejný klíč jako
  // dřív generátor Knihy jízd (`delivery_date ?? order_date`).
  const activeOrders = useMemo(() => {
    return orders.filter((o) => isoWeekKey(o.delivery_date || o.order_date) === weekKey);
  }, [orders, weekKey]);

  const weekOrders = useMemo(
    () => orders.filter((o) => isoWeekKey(o.delivery_date || o.order_date) === weekKey && o.status !== 'storno'),
    [orders, weekKey]
  );

  const dayStats = useMemo(() => {
    const m = new Map<string, { count: number; qty: number }>();
    weekOrders.forEach((o) => {
      const key = o.delivery_day || '_none';
      const cur = m.get(key) ?? { count: 0, qty: 0 };
      cur.count += 1;
      const orderQty = (items[o.id] ?? []).reduce((s, i) => s + Number(i.quantity), 0);
      cur.qty += orderQty;
      m.set(key, cur);
    });
    return m;
  }, [weekOrders, items]);

  // Z dlaždice „Nakládka závoz": jednou předvybrat den, který dlaždice
  // ukazovala — ale jen když na něj v týdnu něco jede, jinak by seznam byl
  // prázdný a vypadalo by to, že není co nakládat.
  const denPredvybran = useRef(false);
  const denPredvolby = predvolbaDne?.den ?? null;
  useEffect(() => {
    if (!denPredvolby || denPredvybran.current || dayStats.size === 0) return;
    denPredvybran.current = true;
    if (dayStats.has(denPredvolby)) setSelectedDayFilter(denPredvolby);
  }, [denPredvolby, dayStats]);

  // Objednávky po všech filtrech KROMĚ piva, obalu a odběratele — z nich se skládá nabídka chipů
  // (lib/polozkovyFiltr.ts), ať ukazuje jen to, co v právě viditelném opravdu je.
  const zakladniObjednavky = useMemo(() => {
    return activeOrders.filter((o) => {
      if (hideDelivered && o.is_delivered) return false;
      if (zavozFiltr && (o.zavoz_cislo ?? 1) !== zavozFiltr) return false;
      // Filtr Sudy / Lahve: objednávka bez takových položek se neukazuje.
      if (druhNakladky !== 'vse' && polozkyPoDruhu(o.id).length === 0) return false;
      if (selectedDayFilter !== 'all') {
        if (selectedDayFilter === '_none' && o.delivery_day) return false;
        if (selectedDayFilter !== '_none' && o.delivery_day !== selectedDayFilter) return false;
      }
      if (searchTerm.trim()) {
        // Bez ohledu na diakritiku (lib/hledani.ts): „luzec" najde „Lužec".
        // Odběratel, piva a obaly se hledají dohromady („lužec světlá", „lužec 30l") — pole tak
        // opravdu hledá i obal, jak slibuje (8. 12. 2026: „12sv 30" nenašlo nic).
        const oItems = items[o.id] ?? [];
        if (!shodaHledani([o.place_name, ...oItems.flatMap((i) => [i.beer_name, i.package_label])], searchTerm)) return false;
      }
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrders, hideDelivered, selectedDayFilter, searchTerm, items, zavozFiltr, druhNakladky, packages]);

  const filteredOrders = useMemo(
    () => zakladniObjednavky.filter((o) => vyhovujeObjednavka(o, polozkyPoDruhu(o.id), filtrPolozek, packages)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zakladniObjednavky, filtrPolozek, items, packages, druhNakladky],
  );

  const chipyFiltru = useMemo(
    () => sestavChipy({
      objednavky: zakladniObjednavky, polozky: polozkyPoDruhu, f: filtrPolozek, piva: beers, obaly: packages, odberatele: places,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zakladniObjednavky, filtrPolozek, items, beers, packages, places, druhNakladky],
  );

  // Sloupec zavoz_cislo v databázi už je (bez migrace se 1./2. závoz neukáže).
  const zavozyDostupne = orders.some((o) => o.zavoz_cislo !== undefined);
  const kachnaDb = kachnaVDatabazi(orders);
  const secondCarOrderIds = useMemo(
    () => orders.filter((o) => jeKachna(o)).map((o) => o.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, kachnaMistniVerze],
  );
  // Kolik objednávek vybraného dne jede kterým závozem — pro přepínač nahoře.
  const zavozyDne = useMemo(() => {
    const vDni = activeOrders.filter((o) => selectedDayFilter === 'all' || (selectedDayFilter === '_none' ? !o.delivery_day : o.delivery_day === selectedDayFilter));
    return { 1: vDni.filter((o) => (o.zavoz_cislo ?? 1) === 1).length, 2: vDni.filter((o) => (o.zavoz_cislo ?? 1) === 2).length };
  }, [activeOrders, selectedDayFilter]);

  // 📍 Kam se veze — u odběratele s víc místy (Radek: Praha / Hradec, 5. 11. 2026).
  // Hned se překreslí; když uložení neprojde, vrátí se zpátky.
  async function nastavMistoZavozu(o: Order, mistoId: string | null) {
    const predtim = o.misto_zavozu ?? null;
    setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, misto_zavozu: mistoId } : x)));
    const potiz = await ulozMistoObjednavky(o.id, mistoId);
    if (potiz) {
      setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, misto_zavozu: predtim } : x)));
      chyba(potiz);
    }
  }

  /** Přepínač „Kam" pod objednávkou — jen u odběratele s víc místy závozu. */
  function volbaMista(o: Order) {
    const odberatel = places.find((p) => p.id === o.place_id);
    if (!maViceMist(odberatel)) return null;
    return (
      <div className="mt-2">
        <VolbaMistaZavozu odberatel={odberatel} mistoId={o.misto_zavozu} onVyber={(id) => void nastavMistoZavozu(o, id)} />
      </div>
    );
  }

  async function nastavZavozCislo(o: Order, cislo: number) {
    const { error } = await supabase.from('orders').update({ zavoz_cislo: cislo }).eq('id', o.id);
    if (error) { chyba('Závoz se nepodařilo změnit: ' + error.message); return; }
    setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, zavoz_cislo: cislo } : x)));
  }

  // Přesun jedné objednávky na jiný den tohoto týdne — s dnem i DATUM
  // (lib/keggingPlan.ts datumProDenObjednavky), ať objednávka nevisí jinde.
  async function presunNaDen(o: Order, den: string) {
    const datum = datumProDenObjednavky(den, o.delivery_date || o.order_date, businessDateISO());
    const patch: Record<string, unknown> = { delivery_day: den };
    if (datum) patch.delivery_date = datum;
    const { error } = await supabase.from('orders').update(patch).eq('id', o.id);
    if (error) { chyba('Přesun se nepovedl: ' + error.message); return; }
    setOrders((arr) => arr.map((x) => (x.id === o.id ? ({ ...x, ...patch } as Order) : x)));
    oznam(`${o.place_name ?? 'Objednávka'} → ${DAYS.find((d) => d.v === den)?.label ?? den}${datum ? ` ${new Date(datum + 'T00:00:00').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}` : ''}`);
  }

  // Výpočet je v lib/coNalozit.ts (má testy) — je to seznam, podle kterého
  // se nakládá auto, takže chyba v něm znamená nedovezené pivo.
  const nakladkaPro = (seznam: Order[]) => {
    const vsechnyPolozky = seznam.flatMap((o) => polozkyFiltru(items[o.id] ?? [], filtrPolozek, packages));
    const vse = sestavCoNalozit(vsechnyPolozky as any, packages as any, formatPackageLabel);
    // Filtr Sudy / Lahve — kdo chystá jen jedno, nevidí druhé.
    if (druhNakladky === 'vse') return vse;
    const kegs = druhNakladky === 'sudy' ? vse.kegs : [];
    const bottles = druhNakladky === 'lahve' ? vse.bottles : [];
    const radky = [...kegs, ...bottles];
    return {
      ...vse,
      kegs,
      bottles,
      totalCount: druhNakladky === 'sudy' ? vse.totalKegs : vse.totalBottles,
      totalLabels: radky.length,
      preparedCount: radky.filter((r) => r.preparedQty >= r.qty).length,
    };
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loadingListBreakdown = useMemo(() => nakladkaPro(filteredOrders), [filteredOrders, items, packages, druhNakladky, filtrPolozek]);
  // 🚚 Když něco jede 2. závozem a nahoře jsou „Oba", nakládka se rozdělí na
  // 1. a 2. závoz — jinak by se sudy Seeberga ze 2. závozu naložily do 1.
  // (29. 9. 2026).
  const nakladkaPoZavozech = useMemo(() => {
    if (zavozFiltr !== 0 || !filteredOrders.some((o) => (o.zavoz_cislo ?? 1) === 2)) return null;
    return ([1, 2] as const).map((c) => ({ cislo: c, b: nakladkaPro(filteredOrders.filter((o) => (o.zavoz_cislo ?? 1) === c)) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredOrders, items, packages, druhNakladky, zavozFiltr, filtrPolozek]);

  const totalWeight = useMemo(() => {
    return filteredOrders.reduce((sum, o) => {
      // S filtrem piva / obalu váha toho, co je na kartách vidět (jako „Celkem" u každé karty).
      const its = polozkyFiltru(items[o.id] ?? [], filtrPolozek, packages);
      return sum + orderWeightKg(its, packages);
    }, 0);
  }, [filteredOrders, items, packages, filtrPolozek]);

  const ordersGroupedByDay = useMemo(() => {
    const orderDays = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne', '_none']; // Keep this order
    const dayGroups: { dayKey: string; label: string; orders: any[] }[] = [];

    for (const dKey of orderDays) {
        const dayOrders = filteredOrders
          .filter((o) => (dKey === '_none' ? !o.delivery_day : o.delivery_day === dKey))
          // 1. závoz nahoře, 2. pod ním.
          .sort((a, b) => (a.zavoz_cislo ?? 1) - (b.zavoz_cislo ?? 1));
        if (dayOrders.length === 0) continue;

        const groupedByDelivery = new Map<string, any[]>();
        for (const order of dayOrders) {
            const groupKey = (order as any).delivery_group || order.id;
            if (!groupedByDelivery.has(groupKey)) {
                groupedByDelivery.set(groupKey, []);
            }
            groupedByDelivery.get(groupKey)!.push(order);
        }

        const finalOrders = Array.from(groupedByDelivery.values()).map(orderGroup => {
            if (orderGroup.length > 1) {
                return { isGroup: true, groupName: (orderGroup[0] as any).delivery_group, orders: orderGroup };
            }
            return orderGroup[0];
        });

        const label = dKey === '_none' ? 'Bez určeného dne' : (DAYS.find((d) => d.v === dKey)?.label ?? dKey);
        dayGroups.push({ dayKey: dKey, label, orders: finalOrders });
    }
    return dayGroups;
}, [filteredOrders]);

  // Odškrtnutí jedné položky (karta objednávky). Nejdřív se překreslí, pak se
  // ukládá — včetně příznaku „celá objednávka připravená" (lib/useOdskrtavani.ts).
  function toggleItemPrepared(o: Order, it: OrderItem) {
    zavibruj('odskrtnuto');
    void nastavPriznak([{ orderId: o.id, itemId: it.id }], 'is_prepared', !it.is_prepared);
  }

  function toggleItemBottled(o: Order, it: OrderItem) {
    zavibruj('odskrtnuto');
    void nastavPriznak([{ orderId: o.id, itemId: it.id }], 'is_bottled', !it.is_bottled);

    // ⛔ „Stočeno" JEN odškrtne položku — do stáčení KEG se nic nezapisuje.
    // Zrušeno 18. 9. 2026, viz stejné místo v Orders.tsx a lib/staceniZPolozky.ts.
  }

  // Odškrtnutí celého řádku nakládky (pivo × obal přes všechny objednávky dne).
  // Jeden zápis pro všechny položky řádku, ne jeden na položku.
  function toggleLoadingLabel(klic: string, currentlyAllPrepared: boolean, jenZavoz?: number) {
    // Najdi všechny položky objednávek, které patří k řádku — podle identity
    // pivo × obal, ne podle napsaného názvu (29. 9. 2026); při rozdělené
    // nakládce jen v tom jednom závozu.
    const cile: { orderId: string; itemId: string }[] = [];
    filteredOrders.filter((o) => !jenZavoz || (o.zavoz_cislo ?? 1) === jenZavoz).forEach((o) => {
      (items[o.id] ?? []).forEach((it) => {
        if (klicNakladky(it as any, packages as any) === klic) cile.push({ orderId: o.id, itemId: it.id });
      });
    });
    if (!cile.length) return;
    zavibruj('odskrtnuto');
    void nastavPriznak(cile, 'is_prepared', !currentlyAllPrepared);
  }

  async function toggleDelivered(o: Order, afterDeliveredCallback?: () => void) {
    zavibruj('hotovo');
    const nowDelivered = !o.is_delivered;
    const patch: Record<string, unknown> = { is_delivered: nowDelivered };
    if (nowDelivered) {
      patch.delivered_at = new Date().toISOString();
      // Auto-mark as 'vyrizeno_zavoz' for proper stock tracking
      if (o.status === 'nova' || o.status === 'pripravena') {
        patch.status = 'vyrizeno_zavoz';
      }
    } else {
      patch.delivered_at = null;
      // Revert to 'nova' if undelivered
      if (o.status === 'vyrizeno_zavoz') patch.status = 'nova';
    }
    await supabase.from('orders').update(patch).eq('id', o.id);
    setOrders((arr) => arr.map((x) => (x.id === o.id ? ({ ...x, ...patch } as Order) : x)));
    // After marking as delivered, offer keg return dialog
    if (nowDelivered && afterDeliveredCallback) afterDeliveredCallback();
  }


  // Konkrétní data CELÉHO závozu — pro každou objednávku dne stejný klíč, jaký používal
  // generátor Knihy jízd (delivery_date ?? order_date). Závoz může obsahovat objednávky
  // s více daty, proto vracíme VŠECHNA, aby se „Druhé auto (Kačena)“ vztáhlo na celý závoz.

  // Zaškrtnutí „Druhé auto (Kačena)“ pro celý den najednou (tlačítko u nadpisu dne) —
  // označí VŠECHNY objednávky toho dne. Jednotlivé objednávky lze pak dál doladit
  // zvlášť (viz toggleOrderKachnaFor) — např. jen 2 ze 3 skutečně jely Kačenou.
  function toggleSecondCarForDay(orderIds: string[]) {
    void prepniKachnu(orderIds);
  }

  // Zaškrtnutí „Druhé auto (Kačena)“ pro JEDNU konkrétní objednávku — umožní smíšený
  // den (část objednávek Kačenou, část velkým autem). Kniha jízd (v úschově) pak takový den
  // rozdělovala na dvě jízdy.
  function toggleOrderKachnaFor(orderId: string) {
    void prepniKachnu([orderId]);
  }

  // Je-li aspoň jedna z objednávek označená, odznačí se všechny; jinak se označí všechny.
  async function prepniKachnu(orderIds: string[]) {
    const ids = orderIds.filter(Boolean);
    if (!ids.length) return;
    if (!kachnaDb) {
      // Bez migrace: označení drží jen prohlížeč (jako dřív).
      toggleOrdersKachna(ids);
      setKachnaMistniVerze((v) => v + 1);
      return;
    }
    const jede = !ids.some((id) => secondCarOrderIds.includes(id));
    // Nejdřív se překreslí, pak se ukládá (na datech v autě by to jinak vázlo).
    setOrders((arr) => arr.map((o) => (ids.includes(o.id) ? { ...o, second_car: jede } : o)));
    const v = await zapisKachnu(ids, jede);
    if (!v.ok) {
      chyba(`Kačenu se nepodařilo ${jede ? 'označit' : 'odznačit'}: ${v.chyba}`);
      void load(true); // vrátit skutečný stav z databáze
    }
  }

  // Otevře dialog pro přesun celého dne závozu na jiný den (pouze objednávky aktuálního týdne)
  function openMoveDay(dayKey: string) {
    const source = dayKey === '_none' ? null : dayKey;
    const label = dayKey === '_none' ? 'Bez určeného dne' : (DAYS.find((d) => d.v === dayKey)?.label ?? dayKey);
    const orderIds = activeOrders
      .filter((o) => (source ? o.delivery_day === source : !o.delivery_day))
      .map((o) => o.id);
    if (!orderIds.length) return;
    setMoveTarget(null);
    setMoveDay({ source, label, orderIds });
  }

  // Hromadně přepíše delivery_day všem objednávkám přesouvaného dne
  async function confirmMoveDay() {
    if (!moveDay || moveTarget === null || moveBusy) return;
    setMoveBusy(true);
    const newDay = moveTarget === '_none' ? null : moveTarget;
    const { error } = await supabase.from('orders').update({ delivery_day: newDay }).in('id', moveDay.orderIds);
    if (!error) {
      const ids = new Set(moveDay.orderIds);
      setOrders((arr) => arr.map((x) => (ids.has(x.id) ? ({ ...x, delivery_day: newDay } as Order) : x)));
      setMoveDay(null);
      setMoveTarget(null);
    }
    setMoveBusy(false);
  }
  function printDeliveryListForOrders(toPrint: Order[], titleLabel: string) {
    printDeliveryList({
      title: `Zavážecí list — ${titleLabel}`,
      heading: `Zavážecí list — ${titleLabel}`,
      summary: `Celkem objednávek: ${toPrint.length}`,
      emptyMessage: 'Žádné objednávky k vytištění.',
      orders: toPrint.map((order) => ({
        // U odběratele s víc místy i kam (Radek — Hradec), ať řidič neveze jinam.
        placeName: (() => {
          const odberatel = places.find((p) => p.id === order.place_id);
          const cil = mistoObjednavky(order, odberatel);
          return maViceMist(odberatel) && cil.zvoleno && order.place_name ? `${order.place_name} — ${cil.nazev}` : order.place_name;
        })(),
        deliveryLabel: order.delivery_day
          ? DAYS.find((day) => day.v === order.delivery_day)?.label
          : 'Bez dne',
        note: order.note,
        items: (items[order.id] ?? []).map((item) => ({
          beerName: item.beer_name,
          quantity: item.quantity,
          packageLabel: item.package_label,
        })),
      })),
    });
  }

  const wr = weekRange(weekKey);
  const deliveredCount = activeOrders.filter((o) => o.is_delivered).length;

  return (
    <div className="space-y-6 pb-12">
      {/* 🛢️ KONTO SUDŮ — kdo má u sebe kolik prázdných KEGů.
          Dřív se vrácené sudy nikam neukládaly, takže se nedalo zjistit,
          kdo kolik dluží; sud přitom stojí 2–3 tisíce. */}
      {kegBalances.length > 0 && (
        <div className="card p-0 overflow-hidden border border-sky-300">
          <button
            type="button"
            onClick={() => setShowKegBalances((v) => !v)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-sky-50 hover:bg-sky-100 transition text-left"
          >
            <span className="flex items-center gap-2 font-black text-sm text-sky-950">
              <IkonaSud size={16} className="text-sky-700" />
              Konto sudů — u odběratelů je {kegBalances.reduce((s, b) => s + b.total, 0)} prázdných KEGů
              {(() => {
                const dlouho = [...kegVenku.values()].filter((v) => v.dni >= DLOUHO_VENKU_DNI).length;
                return dlouho > 0 ? (
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-900 border border-rose-300 text-xs font-black">
                    {dlouho}× déle než {DLOUHO_VENKU_DNI} dní
                  </span>
                ) : null;
              })()}
            </span>
            <span className="text-xs font-bold text-sky-800 shrink-0">
              {showKegBalances ? 'Skrýt ▲' : `Zobrazit (${kegBalances.length}) ▼`}
            </span>
          </button>
          {showKegBalances && (
            <div className="divide-y divide-neutral-200">
              {kegBalances.map((b) => (
                <div key={b.placeId ?? b.placeName} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <span className="font-bold text-sm text-neutral-900">
                    {b.placeName}
                    {(() => {
                      const v = kegVenku.get(b.placeId || `name:${b.placeName.toLowerCase()}`);
                      if (!v) return null;
                      const dlouho = v.dni >= DLOUHO_VENKU_DNI;
                      return (
                        <span
                          className={`ml-2 text-xs font-bold ${dlouho ? 'text-rose-700' : 'text-neutral-500'}`}
                          title="Dní od posledního vrácení sudu (když nikdy nevracel, od prvního odvozu)"
                        >
                          {v.dni === 0 ? 'vráceno dnes' : `${v.dni} dní bez vrácení`}
                        </span>
                      );
                    })()}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {Object.entries(b.byVolume)
                      .filter(([, n]) => n !== 0)
                      .sort((x, y) => Number(y[0]) - Number(x[0]))
                      .map(([vol, n]) => (
                        <span
                          key={vol}
                          className={`px-2 py-0.5 rounded-md text-xs font-black tabular-nums ${
                            n > 0 ? 'bg-sky-100 text-sky-950 border border-sky-300' : 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                          }`}
                          title={n > 0 ? 'Nevrácené sudy u odběratele' : 'Vráceno víc, než bylo evidováno odvezeno'}
                        >
                          {n > 0 ? `${n}× ` : `${n}× `}{vol}l
                        </span>
                      ))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AKTUÁLNÍ ZÁVOZOVÝ TÝDEN */}
      <>
        {/* Action Controls */}
          <div className="flex flex-wrap items-center justify-end gap-3 mb-2">
            <label className="flex items-center gap-2 text-xs font-extrabold text-amber-950 cursor-pointer px-3.5 py-2.5 rounded bg-white border border-amber-300/80 hover:bg-amber-50 transition shadow-xs">
              <input
                type="checkbox"
                checked={hideDelivered}
                onChange={(e) => setHideDelivered(e.target.checked)}
                className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 accent-amber-500"
              />
              <span>Skrýt zavezené</span>
            </label>

            {/* Přehled nakládky na plochu — hned vedle „Skrýt zavezené"
                (28. 9. 2026: „rozvoz objednávek vedle skrýt zavezené přidej
                pole: přehled na plochu"). */}
            <label className="flex items-center gap-2 text-xs font-extrabold text-amber-950 cursor-pointer px-3.5 py-2.5 rounded bg-white border border-amber-300/80 hover:bg-amber-50 transition shadow-xs">
              <input
                type="checkbox"
                checked={nakladkaNaPlose}
                onChange={(e) => { void prepniNakladkuNaPlose(e.target.checked); }}
                className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 accent-amber-500"
              />
              <span>Přehled na plochu</span>
            </label>

            <button
              onClick={() => printDeliveryListForOrders(filteredOrders, `týden ${weekKey}`)}
              disabled={!activeOrders.length}
              className="px-4 py-2.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-black text-xs transition shadow-md flex items-center gap-2"
            >
              <Printer size={16} />
              <span>Tisk rozvozového listu</span>
            </button>
          </div>

          {/* Week Selector Bar */}
          <div className="card p-3 shadow-sm border-neutral-200/80 bg-white flex flex-wrap items-center justify-between gap-3">
            <button onClick={() => setWeekKey(shiftWeek(weekKey, -1))} className="btn-ghost !rounded !py-2 !px-3 font-black text-base" title="Předchozí týden" aria-label="Předchozí týden">‹</button>
            <div className="text-center flex-1">
              <div className="font-display font-black text-neutral-900 text-sm flex items-center justify-center gap-1.5">
                <Calendar size={14} className="text-amber-600" />
                <span>Týden {weekKey.split('-')[1]} / {weekKey.split('-')[0]}</span>
              </div>
              <div className="text-udaj text-neutral-500 font-bold mt-0.5">{wr.label}</div>
            </div>
            <button onClick={() => setWeekKey(shiftWeek(weekKey, 1))} className="btn-ghost !rounded !py-2 !px-3 font-black text-base" title="Následující týden" aria-label="Následující týden">›</button>
            <button onClick={() => setWeekKey(isoWeekKey(businessDateISO()))} className="btn-ghost !rounded !py-2 !px-3 text-xs font-black text-amber-700">Dnes</button>
          </div>

          {/* Kompaktní přehled závozu — styl jako "Zbývá stočit keg" */}
          <div className="card p-3 mb-4 border-2 border-amber-300/80 bg-white">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="font-display font-black text-amber-950 text-xs"><Truck className="ikona-text" /> Závoz na tento týden</span>
                <span className="text-udaj text-amber-800/70">{wr.label}</span>
              </div>
              <span className="chip bg-amber-500 text-neutral-950 font-mono font-black text-xs">
                {activeOrders.length} objednávek
              </span>
            </div>

            {activeOrders.length === 0 ? (
              <div className="text-xs text-emerald-800 bg-emerald-100/80 border border-emerald-200 rounded px-3 py-2 font-bold flex items-center gap-1.5">
                <span><CheckCircle2 className="ikona-text" /></span>
                <span>Žádné objednávky k závozu tento týden.</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                {DAYS.map((d) => {
                  const stats = dayStats.get(d.v) ?? { count: 0, qty: 0 };
                  if (stats.count === 0) return null;
                  return (
                    <button
                      key={d.v}
                      onClick={() => setSelectedDayFilter(selectedDayFilter === d.v ? 'all' : d.v)}
                      className={`tap flex items-center gap-1 bg-amber-100/80 rounded px-2.5 py-1.5 border shadow-2xs transition ${
                        selectedDayFilter === d.v ? 'border-amber-500 bg-amber-200' : 'border-amber-300/60 hover:bg-amber-200'
                      }`}
                    >
                      <span className="text-udaj font-bold text-amber-950 whitespace-nowrap">{d.label}</span>
                      <span className="text-xs font-black text-amber-800">{stats.count}</span>
                    </button>
                  );
                })}
                {(() => {
                  const noneStats = dayStats.get('_none');
                  if (!noneStats || noneStats.count === 0) return null;
                  return (
                    <button
                      onClick={() => setSelectedDayFilter(selectedDayFilter === '_none' ? 'all' : '_none')}
                      className={`tap flex items-center gap-1 bg-neutral-200/80 rounded px-2.5 py-1.5 border shadow-2xs transition ${
                        selectedDayFilter === '_none' ? 'border-neutral-500 bg-neutral-300' : 'border-neutral-300/60 hover:bg-neutral-300'
                      }`}
                    >
                      <span className="text-udaj font-bold text-neutral-800 whitespace-nowrap">Bez dne</span>
                      <span className="text-xs font-black text-neutral-700">{noneStats.count}</span>
                    </button>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Interactive Day Filter Tabs — jediná ukotvená lišta v Zavozu (spolu s přepínačem Trasy/Co naložit níže). */}
          <div className="sticky top-0 z-20 flex items-center gap-2 overflow-x-auto scrollbar-thin bg-neutral-100 pb-2 pt-1">
            <button
              onClick={() => setSelectedDayFilter('all')}
              className={`px-4 py-2.5 rounded font-black text-xs shrink-0 transition-all flex items-center gap-2 shadow-xs ${
                selectedDayFilter === 'all'
                  ? 'bg-amber-500 text-neutral-950 scale-105'
                  : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              <CalendarDays size={14} />
              <span>Všechny</span>
            </button>

            {DAYS.map((d) => {
              const stats = dayStats.get(d.v) ?? { count: 0, qty: 0 };
              const isSelected = selectedDayFilter === d.v;

              return (
                <div key={d.v} className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setSelectedDayFilter(isSelected ? 'all' : d.v)}
                    className={`px-3.5 py-2 rounded font-black text-xs transition-all flex items-center gap-1.5 shadow-xs ${
                      isSelected
                        ? 'bg-amber-500 text-neutral-950 scale-105'
                        : stats.count > 0
                        ? 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                        : 'bg-neutral-200 text-neutral-600'
                    }`}
                  >
                    <Truck size={14} />
                    <span>{d.label}</span>
                  </button>
                  {stats.count > 0 && (
                    <button
                      onClick={() => openMoveDay(d.v)}
                      title={`Přesunout ${d.label} na jiný den`}
                      className="w-8 h-8 grid place-items-center rounded border border-neutral-200 bg-white text-neutral-500 hover:text-amber-700 hover:border-amber-300 hover:bg-amber-50 transition shadow-xs tap"
                    >
                      <ArrowRightLeft size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* 🚚 Víc závozů za den (29. 9. 2026) — přepínač se ukáže, jakmile
              má vybraný den něco ve 2. závozu. Filtruje trasu i Co naložit. */}
          {zavozyDostupne && (zavozyDne[2] > 0 || zavozFiltr !== 0) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-black text-neutral-700">Závoz:</span>
              {([0, 1, 2] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setZavozFiltr(c)}
                  className={`btn-zalozka !py-1 !px-3 text-xs ${zavozFiltr === c ? 'btn-zalozka-aktivni' : ''}`}
                >
                  {c === 0 ? `Oba (${zavozyDne[1] + zavozyDne[2]})` : `${c}. závoz (${zavozyDne[c]})`}
                </button>
              ))}
            </div>
          )}

          {/* 🧺 Sudy / Lahve — jeden chystá lahve, druhý sudy (29. 9. 2026).
              Platí pro trasy (lahve se chystají na každou objednávku zvlášť)
              i pro Co naložit. Volba se pamatuje v telefonu. */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Co chystám">
            {([['vse', 'Vše'], ['sudy', 'Sudy'], ['lahve', 'Lahve']] as const).map(([k, popis]) => (
              <button
                key={k}
                type="button"
                onClick={() => zvolDruhNakladky(k)}
                aria-pressed={druhNakladky === k}
                className={`btn-zalozka flex-1 text-xs ${druhNakladky === k ? 'btn-zalozka-aktivni' : ''}`}
              >
                {k === 'sudy' && <IkonaSud size={14} />}{k === 'lahve' && <Wine size={14} />} {popis}
              </button>
            ))}
          </div>

          {/* Top Quick Search & Weight Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded border border-neutral-200/90 shadow-xs">
            <div className="relative flex-1 min-w-[240px] flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Hledat hospodu, pivo nebo obal..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded border border-neutral-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
            {/* 🔎 Pivo, obal, odběratel jedním klepnutím (8. 12. 2026): „kliknu na 12sv 30 a uvidím všechny
                objednávky, kde jsou 12sv 30 l". Platí pro trasy i pro Co naložit. */}
            <div className="w-full min-w-0 empty:hidden">
              <FiltrPolozekChipy
                chipy={chipyFiltru}
                filtr={filtrPolozek}
                onZmena={setFiltrPolozek}
                ukazOdberatele
                souhrn={souhrnFiltru(popisFiltru(filtrPolozek, chipyFiltru), filteredOrders.length, loadingListBreakdown.totalCount)}
              />
            </div>
          </div>

          {/* Váha a počet zavezených — přilepené nahoře, ať jsou vidět při rolování seznamem. */}
          <div className="sticky top-[48px] z-30 flex items-center gap-2 text-udaj font-black text-neutral-700 bg-white/95 backdrop-blur px-3 py-1.5 rounded border border-neutral-200/90 shadow-sm">
            <div className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 border border-amber-200/80 text-amber-900">
              <Scale size={14} className="text-amber-600" />
              <span>Váha: <strong className="font-mono">{fmtKg(totalWeight)} kg</strong></span>
            </div>
            <div className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200/80 text-emerald-900">
              <CheckCircle2 size={14} className="text-emerald-600" />
              <span>Zavezeno: <strong className="font-mono">{deliveredCount}/{activeOrders.length}</strong></span>
            </div>
          </div>

          {loading ? (
            <Spinner />
          ) : activeOrders.length === 0 ? (
            <EmptyState text="Žádné objednávky k závozu pro zvolený filtr." icon={Truck} />
          ) : (
            <>
              {/* Mobile Tab Switcher — ukotvený hned pod dnovým filtrem výše. */}
              <div className="lg:hidden sticky top-[96px] z-20 flex items-center p-1.5 rounded bg-white border border-neutral-200 shadow-md">
                <button
                  onClick={() => setMobileTab('routes')}
                  className={`flex-1 py-3 px-3 rounded font-black text-xs transition-all flex items-center justify-center gap-2 ${
                    mobileTab === 'routes' ? 'bg-amber-500 text-neutral-950 shadow-md scale-[1.02]' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <Truck size={16} />
                  <span>Trasy & Hospody</span>
                </button>

                <button
                  onClick={() => setMobileTab('loading')}
                  className={`flex-1 py-3 px-3 rounded font-black text-xs transition-all flex items-center justify-center gap-2 ${
                    mobileTab === 'loading' ? 'bg-amber-500 text-neutral-950 shadow-md scale-[1.02]' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <PackageIcon size={16} />
                  <span>Co naložit ({loadingListBreakdown.totalCount} ks)</span>
                </button>
              </div>

              {/* MAIN 2-COLUMN DRIVER DASHBOARD */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: NAKLÁDKOVÝ LIST DO AUTA */}
                <div className={`lg:col-span-5 bg-white text-neutral-900 p-5 rounded border-2 border-amber-300 shadow-md space-y-5 sticky top-4 ${
                  mobileTab === 'loading' ? 'block' : 'hidden lg:block'
                }`}>
                  <div className="flex items-center justify-between pb-3 border-b border-amber-200/80">
                    <div>
                      <h2 className="font-display font-black text-lg text-neutral-950 flex items-center gap-2">
                        <PackageIcon size={18} className="text-amber-600" />
                        <span>Co naložit do auta</span>
                      </h2>
                      <p className="text-xs text-neutral-700 mt-0.5 font-bold">
                        {selectedDayFilter === 'all' ? 'Součet pro všechny dny' : `Nakládka pro: ${DAYS.find((d) => d.v === selectedDayFilter)?.label ?? 'Vybraný den'}`}
                      </p>
                    </div>

                    <span className="px-3 py-1 rounded-full bg-amber-500 text-neutral-950 font-mono font-black text-sm shadow-xs">
                      {loadingListBreakdown.totalCount} ks
                    </span>
                  </div>

                  {/* Progress indicator */}
                  {loadingListBreakdown.totalLabels > 0 && (
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <div className="flex-1 h-2 rounded-full bg-neutral-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${Math.round((loadingListBreakdown.preparedCount / loadingListBreakdown.totalLabels) * 100)}%` }}
                        />
                      </div>
                      <span className="text-emerald-700 font-black shrink-0">
                        {loadingListBreakdown.preparedCount}/{loadingListBreakdown.totalLabels} připraveno
                      </span>
                    </div>
                  )}

                  {(nakladkaPoZavozech ?? [{ cislo: 0, b: loadingListBreakdown }]).map(({ cislo, b }) => (
                  <div key={cislo} className={cislo ? 'space-y-4 rounded border-2 border-amber-300 p-3' : 'space-y-5'}>
                  {cislo > 0 && (
                    <div className="flex items-center justify-between font-display font-black text-neutral-950">
                      <span className="flex items-center gap-1.5"><Truck size={16} /> {cislo}. závoz</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-neutral-950 font-mono text-sm">{b.totalCount} ks</span>
                    </div>
                  )}
                  {cislo > 0 && b.totalCount === 0 && <p className="text-xs font-bold text-neutral-600">Nic k naložení.</p>}
                  {/* Kegs Section */}
                  {b.kegs.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-neutral-900 mb-2.5 pb-1 border-b border-amber-200/80">
                        <span className="flex items-center gap-1.5"><IkonaSud size={14} className="text-amber-700" /> Sudy & Kegy</span>
                        <span className="font-mono text-neutral-950 bg-amber-200 px-2 py-0.5 rounded-md font-bold">{b.totalKegs} ks</span>
                      </div>

                      <div className="space-y-1.5">
                        {b.kegs.map((k) => {
                          const allPrepared = k.preparedQty >= k.qty;
                          return (
                            <button
                              key={k.klic}
                              onClick={() => toggleLoadingLabel(k.klic, allPrepared, cislo || undefined)}
                              className={`w-full flex items-center justify-between p-2.5 rounded border shadow-xs transition text-left ${
                                allPrepared
                                  ? 'bg-emerald-50 border-emerald-300 opacity-80'
                                  : 'bg-white hover:bg-amber-50 border-amber-200/80'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-5 h-5 rounded border-2 flex items-center justify-center text-udaj shrink-0 ${
                                  allPrepared ? 'bg-emerald-700 border-emerald-600 text-white' : 'bg-white border-neutral-300'
                                }`}>{allPrepared ? <Check className="ikona-text" /> : ''}</span>
                                <span className={`font-extrabold text-xs truncate ${
                                  allPrepared ? 'text-emerald-800 line-through' : 'text-neutral-900'
                                }`}>{k.label}</span>
                              </div>
                              <span className={`px-2.5 py-1 rounded font-mono font-black text-xs shrink-0 shadow-xs ml-2 ${
                                allPrepared ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-neutral-950'
                              }`}>{k.qty} ks</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Bottles Section */}
                  {b.bottles.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-emerald-900 mb-2.5 pb-1 border-b border-emerald-200/80">
                        <span className="flex items-center gap-1.5"><Wine size={14} className="text-emerald-700" /> Lahve</span>
                        <span className="font-mono text-emerald-950 bg-emerald-200 px-2 py-0.5 rounded-md font-bold">{b.totalBottles} ks</span>
                      </div>

                      <div className="space-y-1.5 max-h-[350px] overflow-y-auto scrollbar-thin pr-1">
                        {b.bottles.map((lb) => {
                          const allPrepared = lb.preparedQty >= lb.qty;
                          return (
                            <button
                              key={lb.klic}
                              onClick={() => toggleLoadingLabel(lb.klic, allPrepared, cislo || undefined)}
                              className={`w-full flex items-center justify-between p-2.5 rounded border shadow-xs transition text-left ${
                                allPrepared
                                  ? 'bg-emerald-50 border-emerald-300 opacity-80'
                                  : 'bg-white hover:bg-emerald-50 border-emerald-200/80'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-5 h-5 rounded border-2 flex items-center justify-center text-udaj shrink-0 ${
                                  allPrepared ? 'bg-emerald-700 border-emerald-600 text-white' : 'bg-white border-neutral-300'
                                }`}>{allPrepared ? <Check className="ikona-text" /> : ''}</span>
                                <span className={`font-extrabold text-xs truncate ${
                                  allPrepared ? 'text-emerald-800 line-through' : 'text-neutral-900'
                                }`}>{lb.label}</span>
                              </div>
                              <span className={`px-2.5 py-1 rounded font-mono font-black text-xs shrink-0 shadow-xs ml-2 ${
                                allPrepared ? 'bg-emerald-700 text-white' : 'bg-emerald-700 text-white'
                              }`}>{lb.qty} ks</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  </div>
                  ))}
                </div>

                {/* RIGHT COLUMN: ODBĚRATELÉ A ROZVOZOVÉ TRASY */}
                <div className={`lg:col-span-7 space-y-6 ${mobileTab === 'routes' ? 'block' : 'hidden lg:block'}`}>
                  {filteredOrders.length === 0 && (
                    <EmptyState text="Žádná objednávka nevyhovuje filtrům." icon={Truck} akce={{ popis: 'Zrušit filtry', onClick: zrusitFiltry }} />
                  )}
                  {ordersGroupedByDay.map((group) => {
                    const gOrderIds = group.orders.flatMap((entry: any) => entry.isGroup ? entry.orders.map((o: Order) => o.id) : [entry.id]);
                    return (
                    <div key={group.dayKey} className="card p-5 shadow-sm border-neutral-200/90 bg-white rounded space-y-4">
                      {/* Day Section Header */}
                      <div className="flex items-center justify-between pb-3 border-b border-neutral-200/70">
                        <div
                          onClick={() => openMoveDay(group.dayKey)}
                          title={`Změnit den závozu — přesunout ${group.label} na jiný den`}
                          className="flex items-center gap-3 cursor-pointer group select-none"
                        >
                          <div className="w-10 h-10 rounded bg-amber-500 text-neutral-950 font-black text-lg flex items-center justify-center shadow-md group-hover:bg-amber-400 transition">
                            <Truck size={18} />
                          </div>
                          <div>
                            <h3 className="font-display font-extrabold text-lg text-neutral-900 group-hover:text-amber-700 transition flex items-center gap-1.5">
                              {group.label}
                              <ArrowRightLeft size={16} className="text-amber-500 opacity-0 group-hover:opacity-100 transition" />
                            </h3>
                            <p className="text-xs text-neutral-500 font-medium">{group.orders.length} objednávek v tento den</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 flex-wrap justify-end">
                          <span className="chip bg-amber-500 text-neutral-950 font-mono font-black text-xs">
                            {gOrderIds.reduce((s: number, id: string) => s + polozkyDruhu(id).reduce((x, i) => x + Number(i.quantity), 0), 0)} ks celkem
                          </span>
                          <button
                            onClick={() => toggleSecondCarForDay(gOrderIds)}
                            disabled={!gOrderIds.length}
                            title="Označit/odznačit Kačenu pro VŠECHNY objednávky tohoto dne najednou (jednotlivé objednávky lze pak doladit zvlášť u každé karty)"
                            className={`tap px-3 py-1.5 rounded font-black text-xs transition shadow-xs flex items-center gap-1.5 border disabled:opacity-40 disabled:cursor-not-allowed ${
                              gOrderIds.some((id) => secondCarOrderIds.includes(id))
                                ? 'bg-emerald-700 text-white border-emerald-600'
                                : 'bg-white border-neutral-300 text-neutral-700 hover:bg-emerald-50'
                            }`}
                          >
                            <span className={`w-4 h-4 rounded border flex items-center justify-center text-udaj ${
                              gOrderIds.some((id) => secondCarOrderIds.includes(id))
                                ? 'bg-white text-emerald-700 border-white'
                                : 'bg-white border-neutral-300'
                            }`}>
                              {gOrderIds.some((id) => secondCarOrderIds.includes(id)) ? <Check className="ikona-text" /> : ''}
                            </span>
                            <span>Druhé auto (Kačena) — celý den</span>
                          </button>
                          <button
                            onClick={() => openMoveDay(group.dayKey)}
                            className="px-3 py-1.5 rounded bg-white border border-amber-300 hover:bg-amber-100 text-amber-800 font-black text-xs transition shadow-xs flex items-center gap-1.5 tap"
                            title="Přesunout tento den na jiný den"
                          >
                            <ArrowRightLeft size={14} />
                            <span>Změnit den</span>
                          </button>
                          {group.orders.length > 0 && (
                            <a
                              href={`https://www.google.com/maps/dir/${group.orders.map((o) => encodeURIComponent(o.place_name ?? '')).filter(Boolean).join('/')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-800 text-white font-black text-xs transition shadow-xs flex items-center gap-1.5"
                              title="Otevřít celou trasu v Google Mapách"
                            >
                              <MapPin size={14} />
                              <span>Trasa dne ({group.orders.length})</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <UkolyDne
                        objednavky={group.orders.flatMap((e: any) => (e.isGroup ? e.orders : [e]))}
                        hotove={hotoveUkoly}
                      />

                      {/* Orders Cards List */}
                      <div className="space-y-4">
                        {group.orders.map((orderOrGroup, index) => {
                          if (orderOrGroup.isGroup) {
                            const { groupName, orders: groupOrders } = orderOrGroup;
                            // Součty v hlavičce jsou z toho, co je na kartách vidět (Sudy / Lahve, pivo, obal) — jako „Celkem“ u každé karty.
                            const allItems = groupOrders.flatMap((o: Order) => polozkyDruhu(o.id));
                            const totalWeight = orderWeightKg(allItems, packages);
                            const totalQty = allItems.reduce((s: number, i: OrderItem) => s + i.quantity, 0);
                            const allDelivered = groupOrders.every((o: Order) => o.is_delivered);

                            return (
                              <div key={`group-${groupName}-${index}`} className={`p-4 rounded border-2 transition-all shadow-sm ${allDelivered ? 'bg-emerald-50/60 border-emerald-300/80' : 'bg-amber-50/50 border-amber-300/80'}`}>
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <h4 className="font-display font-black text-lg text-neutral-900 flex items-center gap-2">
                                      <span className="text-emerald-700">SPOLEČNÝ ZÁVOZ:</span>
                                      <span>{groupName}</span>
                                      {allDelivered && <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white font-extrabold text-udaj"><Check className="ikona-text" /> Vše zavezeno</span>}
                                    </h4>
                                    <div className="text-xs text-neutral-600 font-medium mt-1">
                                      {groupOrders.map((o: Order) => o.place_name).join(', ')}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3 text-xs text-neutral-600 font-bold">
                                    <span>Celkem: {totalQty} ks</span>
                                    <span>Váha: {fmtKg(totalWeight)} kg</span>
                                  </div>
                                </div>
                                <div className="mt-3 pt-3 border-t border-amber-200/60 space-y-3">
                                  {groupOrders.map((o: Order) => {
                                    const orderItems = polozkyDruhu(o.id);
                                    // Appka ví, co je objednáno a kolik je doopravdy stočeno (skladová
                                    // kniha), ale dřív to nikde před závozem nesrovnala — jen se
                                    // ručně odškrtávalo "stočeno" bez ověření. Stejný výpočet jako
                                    // odznak "chybí skladem" v Objednávkách.
                                    const schodky = o.is_delivered ? [] : schodkyObjednavky(bezSuduOdberatele(o.place_name, orderItems, packages, o.note), zbytekPodleObjednavky.get(o.id) ?? new Map());
                                    return (
                                      <div key={o.id} className={`p-3 rounded border ${o.is_delivered ? 'bg-emerald-100/50 border-emerald-200' : 'bg-white border-neutral-200'}`}>
                                        {schodky.length > 0 && (
                                          <div className="mb-2 flex items-center gap-1.5 text-udaj font-black text-rose-950 bg-rose-100 border border-rose-300 rounded-lg px-2 py-1">
                                            <AlertTriangle size={13} className="shrink-0" />
                                            <span>Chybí skladem: {schodky.map((s) => `${s.beer_name} ${s.chybi} ks`).join(', ')}</span>
                                          </div>
                                        )}
                                        <div className="flex justify-between items-start">
                                          <div>
                                            <a onClick={() => setPage && setPage('orders', o.id)} className="font-bold text-sm text-neutral-900 hover:underline cursor-pointer">{o.place_name}</a>
                                            {o.note && <div className="text-xs text-neutral-600 font-medium mt-1 bg-amber-100/60 px-2.5 py-1 rounded italic flex items-start gap-1"><StickyNote size={12} className="mt-0.5 shrink-0" /> {o.note}</div>}
                                            <UkolyObjednavky poznamka={o.note} orderId={o.id} hotove={hotoveUkoly} onPrepni={prepniUkol} />
                                            <div className="mt-2"><ZavozVolba cislo={o.zavoz_cislo ?? 1} den={o.delivery_day} dostupne={zavozyDostupne} onCislo={(c) => nastavZavozCislo(o, c)} onDen={(d) => presunNaDen(o, d)} /></div>
                                            {volbaMista(o)}
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              onClick={() => toggleOrderKachnaFor(o.id)}
                                              title="Tato objednávka pojede druhým autem (Kačena)"
                                              className={`tap px-2.5 py-1.5 rounded font-black text-udaj transition shadow-xs flex items-center gap-1 border ${
                                                secondCarOrderIds.includes(o.id)
                                                  ? 'bg-emerald-700 text-white border-emerald-600'
                                                  : 'bg-white border-neutral-300 text-neutral-500 hover:bg-emerald-50'
                                              }`}
                                            >
                                              {/* Popisek je tu vždycky: dřív se při nevybraném druhém autě
                                                  vykreslovalo jen 🦆 a po jeho odstranění by zůstalo prázdné
                                                  tlačítko. Vybráno/nevybráno nese barva, ne text. */}
                                              <Bird className="ikona-text" /> Kačena
                                            </button>
                                            <button onClick={() => toggleDelivered(o)} className={`tap px-3 py-1.5 rounded font-black text-xs transition shadow-xs flex items-center gap-1.5 ${o.is_delivered ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-neutral-950 hover:bg-amber-400'}`}>
                                              {o.is_delivered ? <><Check className="ikona-text" /> Zavezeno</> : 'Označit'}
                                            </button>
                                          </div>
                                        </div>
                                        <div className="mt-2 space-y-1.5">
                                          {orderItems.map(it => (
                                            <div key={it.id} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-white/80 border border-neutral-100">
                                              {/* Stočeno — stejný sloupec, jaký odškrtávají Objednávky.
                                                  Kdo nakládá auto, bývá první, kdo pozná, že pivo hotové
                                                  není; musí to tedy jít odškrtnout i tady. */}
                                              <button
                                                onClick={() => toggleItemBottled(o, it)}
                                                title={it.is_bottled ? 'Stočeno — klepnutím zrušit' : 'Označit jako stočené'}
                                                aria-label={it.is_bottled ? 'Stočeno' : 'Označit jako stočené'}
                                                aria-pressed={!!it.is_bottled}
                                                className={`w-6 h-6 shrink-0 mr-2 grid place-items-center rounded border-2 transition ${
                                                  it.is_bottled ? 'bg-amber-500 border-amber-600 text-neutral-950' : 'bg-white border-neutral-400 text-neutral-600'
                                                }`}
                                              >
                                                <Droplet size={13} />
                                              </button>
                                              <button onClick={() => toggleItemPrepared(o, it)} className={`flex items-center gap-2 text-left font-bold transition flex-1 min-w-0 ${it.is_prepared ? 'text-emerald-700 line-through' : 'text-neutral-900'}`}>
                                                <span className={`w-4 h-4 rounded border flex items-center justify-center text-[11px] ${it.is_prepared ? 'bg-emerald-700 text-white border-emerald-600' : 'bg-white border-neutral-300'}`}>{it.is_prepared ? <Check className="ikona-text" /> : ''}</span>
                                                <span>{it.beer_name ?? '—'}</span>
                                              </button>
                                              <div className="flex items-center gap-3 font-mono">
                                                <span className="text-neutral-950 font-black text-udaj">{formatPackageLabel(it.package_label)}</span>
                                                <span className="font-black text-white bg-amber-700 px-2 py-0.5 rounded-md text-xs shadow-2xs">{it.quantity} ks</span>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }

                          const o = orderOrGroup;
                          const orderItems = polozkyDruhu(o.id);
                          const weightKg = orderWeightKg(orderItems, packages);
                          const totalQty = orderItems.reduce((s, i) => s + Number(i.quantity), 0);

                          return (
                            <div
                              key={o.id}
                              className={`p-4 rounded border-2 transition-all shadow-sm ${
                                o.is_delivered
                                  ? 'bg-emerald-50/60 border-emerald-300/80 text-emerald-950'
                                  : o.is_prepared
                                  ? 'bg-amber-50/50 border-amber-300/80 text-neutral-900'
                                  : 'bg-white border-neutral-200 hover:border-amber-400'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <a
                                    onClick={() => setPage && setPage('orders', o.id)}
                                    className="font-display font-black text-lg text-neutral-900 flex items-center gap-2 text-left hover:underline cursor-pointer"
                                    title="Zobrazit detail objednávky"
                                  >
                                    <span>
                                      {(o.place_name && o.place_name.trim())
                                        || (o.place_id && places.find((p) => p.id === o.place_id)?.name)
                                        || 'Neznámý odběratel'}
                                    </span>
                                    {o.is_delivered && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white font-extrabold text-udaj">
                                        <Check className="ikona-text" /> Zavezeno
                                      </span>
                                    )}
                                  </a>
                                  {/* Telefon zákazníka — klikatelný */}
                                  {o.place_phone && (
                                    <a
                                      href={`tel:${o.place_phone}`}
                                      className="text-xs font-mono font-bold text-amber-700 hover:text-amber-900 flex items-center gap-1 mt-1 w-fit"
                                      title="Zavolat zákazníkovi"
                                    >
                                      <Phone size={12} /> {o.place_phone}
                                    </a>
                                  )}
                                  {o.note && (
                                    <div className="text-xs text-neutral-600 font-medium mt-1 bg-amber-100/60 px-2.5 py-1 rounded italic flex items-start gap-1">
                                      <StickyNote size={12} className="mt-0.5 shrink-0" /> {o.note}
                                    </div>
                                  )}
                                  <UkolyObjednavky poznamka={o.note} orderId={o.id} hotove={hotoveUkoly} onPrepni={prepniUkol} />
                                  <div className="mt-2"><ZavozVolba cislo={o.zavoz_cislo ?? 1} den={o.delivery_day} dostupne={zavozyDostupne} onCislo={(c) => nastavZavozCislo(o, c)} onDen={(d) => presunNaDen(o, d)} /></div>
                                  {volbaMista(o)}
                                </div>
                              </div>

                              {/* Order Items Table */}
                              <div className="my-3 space-y-2">
                                {orderItems.map((it) => (
                                  <div key={it.id} className="flex items-center justify-between text-sm py-1.5 px-2.5 rounded bg-white/60 border border-neutral-200/80">
                                    <button
                                      onClick={() => toggleItemPrepared(o, it)}
                                      className={`flex items-center gap-2.5 text-left font-bold transition ${it.is_prepared ? 'text-emerald-800 line-through' : 'text-neutral-900'}`}
                                    >
                                      <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center text-xs font-black ${it.is_prepared ? 'bg-emerald-700 text-white border-emerald-600' : 'bg-white border-neutral-300'}`}>
                                        {it.is_prepared ? <Check className="ikona-text" /> : ''}
                                      </span>
                                      <span>{it.beer_name ?? '—'}</span>
                                    </button>

                                    <div className="flex items-center gap-2 font-mono">
                                      <span className="text-neutral-950 font-black text-xs">{formatPackageLabel(it.package_label)}</span>
                                      <span className="font-black text-white bg-amber-700 px-2.5 py-1 rounded text-sm shadow-sm">
                                        {it.quantity} ks
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-200/60">
                                <div className="flex items-center gap-3 text-xs text-neutral-600 font-bold">
                                  <span>Celkem: {totalQty} ks</span>
                                  <span>Váha: {fmtKg(weightKg)} kg</span>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {/* 🧭 1-Click Navigace — na zvolené místo závozu (lib/mistaZavozu.ts):
                                      adresa, jinak GPS, jinak název odběratele. */}
                                  {o.place_name && (() => {
                                    const placeRecord = places.find(p => p.id === o.place_id);
                                    const cil = mistoObjednavky(o, placeRecord);
                                    const navDest = cilNavigace(cil, o.place_name!);
                                    const navNazev = cil.id ? `${o.place_name} — ${cil.nazev}` : o.place_name!;
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setNavTarget({ name: navNazev, destination: navDest })}
                                        className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1 bg-amber-50 text-amber-950 border border-amber-300 shadow-2xs hover:bg-amber-100"
                                        title={`Navigovat: ${navDest}`}
                                      >
                                        <MapPin size={14} className="text-amber-700" /> Navigovat
                                      </button>
                                    );
                                  })()}

                                  {/* 💬 WhatsApp avízo zákazníkovi */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      // Avízo zákazníkovi vždy se VŠEMI položkami objednávky — ne jen s těmi, které
                                      // zrovna ukazuje filtr (Sudy / Lahve, pivo, obal).
                                      const text = buildCustomerDeliveryWhatsAppText(o.place_name || 'Vážený zákazníku', items[o.id] ?? [], o.note);
                                      openCustomerWhatsApp(o.place_phone || undefined, text);
                                    }}
                                    className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1 bg-emerald-50 text-emerald-950 border border-emerald-300 shadow-2xs hover:bg-emerald-100"
                                    title="Odeslat avízo o závozu na WhatsApp"
                                  >
                                    <MessageCircle size={14} className="text-emerald-700" /> WhatsApp
                                  </button>

                                  {/* 🛢️ Vrácené prázdné sudy */}
                                  <button
                                    type="button"
                                    onClick={() => setKegReturnOrder(o)}
                                    className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1 bg-sky-50 text-sky-950 border border-sky-300 shadow-2xs hover:bg-sky-100"
                                    title="Zaznamenat vrácené prázdné KEG sudy"
                                  >
                                    <IkonaSud size={14} className="text-sky-700" /> Sudy
                                  </button>

                                  {/* ✍️ Podpis zákazníka */}
                                  <button
                                    type="button"
                                    onClick={() => setSignOrder(o)}
                                    className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1 bg-neutral-100 text-neutral-900 border border-neutral-300 shadow-2xs hover:bg-neutral-200"
                                    title="Podepsat převzetí na sklo"
                                  >
                                    <PenTool size={14} /> Podpis
                                  </button>

                                  <button onClick={() => setEditOrder(o)} className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1" title="Upravit objednávku">
                                    <Pencil size={14} /> Upravit
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => toggleOrderKachnaFor(o.id)}
                                    title="Tato objednávka pojede druhým autem (Kačena)"
                                    className={`btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black flex items-center gap-1 border ${
                                      secondCarOrderIds.includes(o.id)
                                        ? 'bg-emerald-700 text-white border-emerald-600 hover:bg-emerald-800'
                                        : 'bg-white text-neutral-600 border-neutral-300 hover:bg-emerald-50'
                                    }`}
                                  >
                                    <Bird className="ikona-text" /> Kačena
                                  </button>

                                  <button
                                    onClick={() => toggleDelivered(o, () => {
                                      // Po zavezení: nabídni dialog pro vrácené sudy (pokud má KEGy)
                                      const hasKegs = (items[o.id] ?? []).some(it => {
                                        const pkg = packages.find(p => p.id === it.package_id);
                                        return pkg?.kind === 'keg' || (it.package_label || '').toLowerCase().includes('sud') || (it.package_label || '').toLowerCase().includes('keg');
                                      });
                                      if (hasKegs) setKegReturnOrder(o);
                                    })}
                                    className={`tap px-3.5 py-1.5 rounded font-black text-xs transition shadow-xs flex items-center gap-1.5 ${
                                      o.is_delivered
                                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                        : 'bg-amber-500 text-neutral-950 hover:bg-amber-400'
                                    }`}
                                  >
                                    <span>{o.is_delivered ? <><Check className="ikona-text" /> Zavezeno</> : 'Označit jako zavezené'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </>
          )}
        </>

      {editOrder && (
        <Suspense fallback={null}>
        <EditOrderModal
          order={editOrder as any}
          items={items[editOrder.id] ?? []}
          beers={beers}
          packages={packages}
          places={places}
          onClose={() => setEditOrder(null)}
          onSaved={() => { setEditOrder(null); load(); }}
          onPlacesChanged={load}
        />
        </Suspense>
      )}

      {moveDay && (
        <Modal open onClose={() => setMoveDay(null)} title={`Přesunout den závozu — ${moveDay.label}`}>
          <div className="space-y-4">
            <div className="text-xs font-bold text-neutral-700 bg-amber-50 border border-amber-200/80 rounded px-3.5 py-2.5 flex items-start gap-2">
              <AlertTriangle size={14} className="text-amber-600 mt-0.5 shrink-0" />
              <span>
                Přesune se <strong>{moveDay.orderIds.length} objednávek</strong> z <strong>{moveDay.label}</strong> na jiný den.
                Změní se jen den v týdnu (Po–Ne); konkrétní datum dodání zůstává beze změny.
              </span>
            </div>

            <div>
              <label className="label">Nový den závozu</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DAYS.filter((d) => d.v !== moveDay.source).map((d) => {
                  const cnt = dayStats.get(d.v)?.count ?? 0;
                  const active = moveTarget === d.v;
                  return (
                    <button
                      key={d.v}
                      onClick={() => setMoveTarget(d.v)}
                      className={`flex items-center justify-between gap-1 px-3 py-2.5 rounded border font-black text-xs transition shadow-xs ${
                        active
                          ? 'bg-amber-500 text-neutral-950 border-amber-600 ring-2 ring-amber-300'
                          : 'bg-white text-neutral-800 hover:bg-amber-50 border-neutral-200'
                      }`}
                    >
                      <span>{d.label}</span>
                      {cnt > 0 && (
                        <span className={`px-1.5 py-0.5 rounded-md font-mono text-udaj ${active ? 'bg-white/30 text-neutral-900' : 'bg-neutral-100 text-neutral-600'}`}>
                          {cnt}
                        </span>
                      )}
                    </button>
                  );
                })}
                {moveDay.source !== null && (
                  <button
                    onClick={() => setMoveTarget('_none')}
                    className={`flex items-center justify-between gap-1 px-3 py-2.5 rounded border font-black text-xs transition shadow-xs ${
                      moveTarget === '_none'
                        ? 'bg-amber-500 text-neutral-950 border-amber-600 ring-2 ring-amber-300'
                        : 'bg-white text-neutral-800 hover:bg-amber-50 border-neutral-200'
                    }`}
                  >
                    <span>Bez dne</span>
                    {(() => { const cnt = dayStats.get('_none')?.count ?? 0; return cnt > 0 ? <span className="px-1.5 py-0.5 rounded-md font-mono text-udaj bg-neutral-100 text-neutral-600">{cnt}</span> : null; })()}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button onClick={() => setMoveDay(null)} className="btn-ghost !rounded !py-2.5 !px-4 text-sm font-black">Zrušit</button>
              <button
                onClick={confirmMoveDay}
                disabled={moveTarget === null || moveBusy}
                className="flex-1 py-2.5 rounded bg-amber-700 hover:bg-amber-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-sm transition shadow-md flex items-center justify-center gap-2"
              >
                {moveBusy ? (
                  <>Přesouvám…</>
                ) : (
                  <><ArrowRightLeft size={16} /> Přesunout {moveDay.orderIds.length} objednávek</>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal pro výběr Navigační aplikace */}
      {navTarget && (
        <Modal open onClose={() => setNavTarget(null)} title={`Spustit navigaci — ${navTarget.name}`}>
          <div className="space-y-4">
            <p className="text-xs text-neutral-600 font-medium">
              Zvolte navigační aplikaci pro trasu k odběrateli <strong>{navTarget.destination}</strong>:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  openNavigation('google', navTarget.destination);
                  setNavTarget(null);
                }}
                className="p-4 rounded bg-white hover:bg-neutral-50 border-2 border-neutral-200 hover:border-amber-400 font-black text-xs text-neutral-900 shadow-sm flex flex-col items-center justify-center gap-2"
              >
                <span className="text-2xl"><MapIcon className="ikona-text" /></span>
                <span>Google Mapy</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  openNavigation('waze', navTarget.destination);
                  setNavTarget(null);
                }}
                className="p-4 rounded bg-white hover:bg-neutral-50 border-2 border-neutral-200 hover:border-sky-400 font-black text-xs text-neutral-900 shadow-sm flex flex-col items-center justify-center gap-2"
              >
                <span className="text-2xl"><Car className="ikona-text" /></span>
                <span>Waze</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  openNavigation('mapycz', navTarget.destination);
                  setNavTarget(null);
                }}
                className="p-4 rounded bg-white hover:bg-neutral-50 border-2 border-neutral-200 hover:border-emerald-400 font-black text-xs text-neutral-900 shadow-sm flex flex-col items-center justify-center gap-2"
              >
                <span className="text-2xl"><TreePine className="ikona-text" /></span>
                <span>Mapy.cz</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal pro podpis zákazníka na sklo */}
      {signOrder && (
        <PodpisModal
          open={!!signOrder}
          onClose={() => setSignOrder(null)}
          nazev={signOrder.place_name || 'Objednávka'}
          predvolenyPodpis={signOrder.place_name || ''}
          objednavkaId={signOrder.id}
          onUlozit={async ({ png, prevzal }) => {
            const { error } = await supabase.from('orders').update({
              signature_url: png,
              signature_name: prevzal || null,
              is_delivered: true,
              delivered_at: new Date().toISOString(),
            }).eq('id', signOrder.id);
            // Dřív se úspěch hlásil i tehdy, když zápis spadl.
            if (error) { chyba(`Podpis se nepodařilo uložit: ${error.message}`); return; }
            oznam(prevzal ? `Podpis ${prevzal} zaznamenán.` : 'Podpis převzetí zaznamenán.');
            load();
          }}
        />
      )}

      {/* Modal pro vrácené prázdné sudy */}
      {kegReturnOrder && (
        <KegReturnModal
          isOpen={!!kegReturnOrder}
          onClose={() => setKegReturnOrder(null)}
          customerName={kegReturnOrder.place_name || 'Odběratel'}
          onSaveReturns={async (returns) => {
            // Dřív se tady jen složil text do alert() a nikam se nic neuložilo,
            // přestože appka hlásila „✅ Zaznamenáno". Teď jde o skutečný zápis
            // a při chybě se úspěch NEHLÁSÍ.
            const err = await saveKegReturns({
              returns,
              placeId: kegReturnOrder.place_id,
              placeName: kegReturnOrder.place_name,
              orderId: kegReturnOrder.id,
              recordedBy: profile?.display_name || null,
            });
            if (err) {
              chyba(`Vrácené sudy se NEPODAŘILO uložit: ${err}\n\nZkuste to prosím znovu.`);
              return;
            }
            const summaryStr = returns.filter((r) => r.count > 0).map((r) => `${r.count}x ${r.size}`).join(', ');
            oznam(`Zaznamenáno vrácení prázdných sudů pro ${kegReturnOrder.place_name}: ${summaryStr}`);
            setKegReturnOrder(null);
          }}
        />
      )}
    </div>
  );
}
