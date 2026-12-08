

import { OdberatelTlacitko } from '../components/OdberatelTlacitko';
import { useEffect, useMemo, useState, useCallback, useRef, lazy, Suspense } from 'react';

import { AlertTriangle, Calendar, CalendarDays, Camera, Check, CheckCircle2, CheckSquare, ChevronLeft, ChevronRight, ClipboardList, Clock, Copy, FilePlus, Mail, MessageCircle, Package as PackageIcon, PackageCheck, Plus, Receipt, ShieldAlert, SlidersHorizontal, Trash2, Truck, User, X, Zap } from 'lucide-react';
import { Beer, EntryRow, Package, Place, beerName, fetchAllRows, formatPackageLabel, supabase, useRealtime } from '../lib/supabase';
import { useMaleSudy, useHlidaniMalychSudu } from '../lib/useMaleSudy';
import { volneProObjednavku, rozdelMaleSudyVObjednavce, silaPiva } from '../lib/maleSudy';
import { maVlastniObaly } from '../lib/vlastniSudy';
import { MaleSudyVolne, MaleSudyRadek, tridaRadkuSudu } from '../components/MaleSudyVolne';
import { EmptyState, Spinner } from '../components/ui';
import { isoWeekKey, weekRange, shiftWeek } from '../components/WeeklyOrderSummaryCard';
import { chybiSklademTydne } from '../lib/tydenniZbytek';
import type { StockSources } from '../lib/stockLedger';
import { consumeOrdersItemFilter, consumeOrdersAutoImportRequest, consumeOrdersOverdueFilter, consumeOrdersPendingFilter, consumeOrdersHledani, ORDERS_AUTO_IMPORT_EVENT, ORDERS_HLEDANI_EVENT } from '../lib/ordersFilter';
import { businessDateISO, posunMesic, posunDen } from '../lib/businessDate';
import { computeVariantTotals } from '../lib/variantTotals';
import { vyhovujeDruhu, type DruhObaluFiltr } from '../lib/druhObalu';
import { denZavozuProUlozeni, jeAutomatickyBezZavozu, jeBezZavozuZeZpravy } from '../lib/bezZavozu';
import { DEN_KDY, vychoziDenZavozu } from '../lib/denZavozu';

import { PlaceCombobox } from '../components/PlaceCombobox'; // Assuming this is needed
import { DAYS } from '../lib/shared';
import { useOdskrtavani } from '../lib/useOdskrtavani';
import { orderQuickQtys } from '../components/QuickQtySelect';
import { BeerTileGrid, BeerTilePanel } from '../components/BeerTileGrid';
import { nejcastejsiMnozstvi } from '../lib/quickQty';
import { parseVoiceOrder, parseOrderText, detectOrderNotes, parseDeliveryDayFromText, loadAliasMap, loadPlaceAliasMap, emptyAliasMap, getOrCreatePlace, matchBeerFromHints, matchPackage, normalize, type ParserAliasMap } from '../lib/orderParser';
import { poradiRadkuZadavani, seradVkladanePolozky, indexRadkuZadani, upravMnozstviRadku } from '../lib/poradiPolozek';

import { slozNavrh } from '../lib/whatsappAmendment';

import { shareOrderToWhatsApp } from '../lib/whatsapp';
import { oznacVlastniObjednavku } from '../lib/mojeObjednavky';
import { subscribeToWhatsAppMessages, fetchPendingWhatsAppMessages, ignoreWhatsAppMessage, WhatsAppIncoming, fetchWhatsAppSenders, isSenderAllowed, triggerAutoParse, type WhatsAppSender } from '../lib/whatsappApi';
import { autoReserveTapIfNeeded, isTapMentioned, detectTapType, propojRezervaciSObjednavkou } from '../lib/tapReservations';
import { smazRezervaci } from '../lib/vycepyData';
import { najdiDuplicitniObjednavky } from '../lib/orderDuplicates';
import { nazvyZKatalogu, zeptejSeNaDuplicitu, zeptejSeNaZdvojeneRadky } from '../lib/duplicityDialog';
import { najdiZdvojeneRadky } from '../lib/duplicityObjednavek';
import { datumProDenObjednavky, dayKeyFromISO, jeVMinulemTydnu } from '../lib/keggingPlan';
import { seskupDoObjednavek } from '../lib/fotkaObjednavky';
import { TapReservationModal } from '../components/TapReservationModal';
import { createReminder, getLocalReminders } from '../lib/reminders';
import { type AkceRow } from '../lib/inventoryHelper';
import { chyba, oznam, potvrd, uspech } from '../lib/toast';
import { popisVyskrtnuti, vyskrtniMaleSudy } from '../lib/vyskrtnuteSudy';

import { IkonaVycep } from '../components/ikony';
import { kartaOdberatele } from '../lib/kartaOdberatele';
import { kusy } from '../lib/cisla';

import { nactiJson, ulozJson } from '../lib/uloziste';
import { smazObjednavky } from '../lib/smazaniObjednavek';
import { navrhSlouceni } from '../lib/slucObjednavky';
import { nactiOdpocty, zrusOdepsaneSVracenim } from '../lib/zruseniObjednavky';
import { najdiZdvojene, popisZdvojeni } from '../lib/zdvojenePolozky';

import { type CenaPolozky } from '../lib/hodnotaObjednavky';

import { STAVY_OBJEDNAVKY } from '../lib/stavyObjednavek';
import { zalogujANahlas } from '../lib/chybyHlaseni';
import { nactiSdilenouTabulku } from '../lib/sdilenaData';

/**
 * 🐢 Těžké modály se stahují AŽ při otevření.
 *
 * Kus Objednávek měl 273 kB (75 kB gzip) a bylo v něm zapečené i to, co
 * většina lidí za den neotevře: čtení objednávky z fotky (1 324 řádků),
 * kontrola objednávky z WhatsAppu (1 328), audit objednávek (1 274),
 * automatické zpracování zpráv (645) a deník příjmu (237). Všechny se
 * vykreslují podmíněně (`{showImport && …}`), takže z nich `lazy()` udělá
 * samostatné kusy, které se stáhnou, až když na tlačítko někdo klikne.
 *
 * Fallback je `null`: modál se otevírá na klik, takže se ukáže o zlomek
 * vteřiny později — kolečko uprostřed obrazovky by na tu chvíli jen
 * bliklo. Vlastní obsah modálu si načítání řeší sám.
 */
const ImportFromImage = lazy(() => import('../components/ImportFromImage').then((m) => ({ default: m.ImportFromImage })));
const WhatsAppOrderReviewModal = lazy(() => import('../components/WhatsAppOrderReviewModal').then((m) => ({ default: m.WhatsAppOrderReviewModal })));
const WhatsAppAutoProcessorModal = lazy(() => import('../components/WhatsAppAutoProcessorModal').then((m) => ({ default: m.WhatsAppAutoProcessorModal })));
const WhatsAppAuditModal = lazy(() => import('../components/WhatsAppAuditModal').then((m) => ({ default: m.WhatsAppAuditModal })));
const OrderAuditModal = lazy(() => import('../components/OrderAuditModal').then((m) => ({ default: m.OrderAuditModal })));
const EditOrderModal = lazy(() => import('../components/EditOrderModal').then((m) => ({ default: m.EditOrderModal })));
const SplitOrderModal = lazy(() => import('../components/SplitOrderModal').then((m) => ({ default: m.SplitOrderModal })));
// Průvodce zadáním objednávky (třikrokové okno podle návrhu z 18. 11. 2026) se stáhne až po klepnutí.
const ObjednavkaPruvodce = lazy(() => import('../components/objednavky/ObjednavkaPruvodce').then((m) => ({ default: m.ObjednavkaPruvodce })));

import { type Order, type OrderItem, dayColor } from '../components/objednavky/spolecne';
import type { VolbyUlozeni, VyberVycepu, VysledekUlozeni } from '../components/objednavky/pruvodceTypy';
import { popisRezervaceVycepu, type KonceptObjednavky } from '../lib/objednavkaPruvodce';
import type { TapReservation } from './VycepyScreen';
import { VariantTotalsPanel } from '../components/objednavky/VariantTotalsPanel';
import { OrderCard } from '../components/objednavky/OrderCard';
import { IkonaBezZavozu, NadpisBezZavozu, PrepinacBezZavozu, jeBezZavozu, rozdelPodleZavozu } from '../components/objednavky/BezZavozu';
import { OrderTabulka } from '../components/objednavky/OrderTabulka';
import { VraceniPiva } from '../components/objednavky/VraceniPiva';
import { VratitPivoModal } from '../components/objednavky/VratitPivoModal';
import { OrderDetail } from '../components/objednavky/OrderDetail';
import { FiltrPolozekChipy } from '../components/FiltrPolozekChipy';
import { popisFiltru, sestavChipy, vyhovujePolozka, type FiltrPolozek } from '../lib/polozkovyFiltr';
import { PruhUlozeni } from '../components/PruhUlozeni';

// Pořadí obalů v plnoobrazovkovém panelu zadávání. Od 11. 10. 2026 OBRÁCENĚ:
// nejčastější 50 l a 30 l jsou dole u palce, ať jde panel ovládat jednou rukou
// („dej 50 dolů, ať se to dá líp ovládat jedním prstem"):
// 0,33l → 0,5l → 10l → 15l → 20l → 1l → 1,5l → 30l → 50l
/** Hodnota filtru dne „jen objednávky bez závozu" (vedle 'all', 'po'…'ne' a '_none' = bez dne). */
const FILTR_BEZ_ZAVOZU = '_bez';

const PKG_PANEL_ORDER = [0.33, 0.5, 10, 15, 20, 1, 1.5, 30, 50];
function pkgPanelIndex(p: Package): number {
  const i = PKG_PANEL_ORDER.indexOf(p.volume_l);
  return i === -1 ? 999 : i;
}

type BeerRowItem = { id: string; beerId: string; pkgId: string; qty: string; placeId?: string; placeNameFree?: string };

/**
 * Všechno, co ukládání objednávky potřebuje vědět. Starý formulář to skládá
 * ze svých polí, průvodce (components/objednavky/ObjednavkaPruvodce.tsx) ze svého
 * konceptu — ukládá se ale jednou funkcí (ulozObjednavku), ať se pravidla
 * (zdvojená objednávka, závoz v minulém týdnu, upomínky, výčep) nerozejdou.
 */
type KonceptKUlozeni = {
  beerRows: BeerRowItem[];
  manualText: string;
  deliveryDate: string;
  deliveryDay: string;
  noDelivery: boolean;
  placeId: string;
  placeNameFree: string;
  note: string;
  confirmNextMonth: boolean;
  /** Kam se veze (lib/mistaZavozu.ts); null = nevybráno / odběratel má jedno místo. */
  mistoZavozu: string | null;
  wantTap: boolean;
  tapReservedEarlyId: string | null;
};
let dalsiRadekId = 1;
function novyRadek(patch: Partial<Omit<BeerRowItem, 'id'>> = {}): BeerRowItem {
  return {
    id: `r${dalsiRadekId++}`,
    beerId: patch.beerId ?? '',
    pkgId: patch.pkgId ?? '',
    qty: patch.qty ?? '',
    placeId: patch.placeId ?? '',
    placeNameFree: patch.placeNameFree ?? '',
  };
}

export default function Orders({
  autoOpenShareImport,
  onShareImportHandled,
  mode = 'all',
  setPage,
  initialViewMode = 'summary',
  openOrderId,
}: {
  autoOpenShareImport?: boolean;
  onShareImportHandled?: () => void;
  mode?: 'entry_only' | 'overviews_only' | 'all';
  setPage?: (p: any) => void;
  initialViewMode?: 'summary' | 'detail' | 'celkem' | 'text' | 'vraceni';
  /** Proklik odjinud (např. z Týdenní inventury) na konkrétní objednávku. */
  openOrderId?: string;
} = {}) {

  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<Record<string, OrderItem[]>>({});
  // ✅ Odškrtnutí položky: nejdřív se překreslí, pak se ukládá (lib/useOdskrtavani.ts) —
  // na slabém signálu by klepnutí čekalo na server a po přenačtení se vrátilo.
  const { nastavPriznak, prekryj } = useOdskrtavani({ items, setItems, orders, setOrders });
  const [places, setPlaces] = useState<Place[]>([]);
  const [beers, setBeers] = useState<Beer[]>([]);
  const [priceList, setPriceList] = useState<CenaPolozky[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  // Malé sudy (KEG 20/15/10 l) nad naklikaný počet — lib/maleSudy.ts.
  const { zasoba: zasobaMalychSudu, zapocitatPlne, zadanoKdy: zadanoMalychSudu } = useMaleSudy();
  // Uvnitř objednávky dostane sud nejdřív nejsilnější pivo (29. 9. 2026).
  const silaPodleId = useMemo(() => new Map(beers.map((b) => [b.id, silaPiva(b)])), [beers]);
  const maleSudy = useHlidaniMalychSudu(zasobaMalychSudu, silaPodleId, zapocitatPlne, zadanoMalychSudu);
  const [bottling, setBottling] = useState<EntryRow[]>([]);
  const [kegging, setKegging] = useState<EntryRow[]>([]);
  const [inventory, setInventory] = useState<EntryRow[]>([]);
  const [writeoffs, setWriteoffs] = useState<EntryRow[]>([]);
  // "Chybí skladem" odznak (stockRemainingForOrder) dřív počítal jen stočeno −
  // objednáno − odpisy, bez fasování/prodejny/akcí — sklad tak vypadal
  // vyšší, než ve skutečnosti byl, a odznak se objevil pozdě nebo vůbec.
  const [fasovaniRows, setFasovaniRows] = useState<EntryRow[]>([]);
  const [prodejnaRows, setProdejnaRows] = useState<EntryRow[]>([]);
  const [akceRows, setAkceRows] = useState<AkceRow[]>([]);
  // Přefuk a dorovnání inventury: odznak „Chybí skladem" bez nich ukazoval
  // vyšší sklad, než jaký byl. Přefuk 20× 50l na 33× 30l se v něm neprojevil
  // vůbec, dorovnané manko taky ne.
  const [prefukRows, setPrefukRows] = useState<any[]>([]);
  const [adjustmentRows, setAdjustmentRows] = useState<any[]>([]);
  // ↩️ Objednávka, u které se právě otevřel „Vrátit pivo" (VratitPivoModal) —
  // viz zadání 21. 9. 2026 pod OrderCard.tsx.
  const [vratitObjednavka, setVratitObjednavka] = useState<Order | null>(null);
  // Nese i beer_id/package_id/quantity/deduct_date — skladová kniha z toho
  // počítá výdej na objednávku, `order_item_id` slouží k poznání, že položka
  // už fyzicky odjela.
  const [zavozDeductionRows, setZavozDeductionRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Order | null>(null);

  // Phone back button: when detail is open, close it; otherwise go home.
  useEffect(() => {
    if (!detail) return;
    history.pushState({ ordersDetail: true }, '');
    const onPop = () => setDetail(null);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (history.state?.ordersDetail) history.back();
    };
  }, [detail]);

  // businessDateISO(), NE new Date().toISOString() (vždycky UTC) — jinak
  // kolem půlnoci pražského času vyjde jiný týden než na ploše Domů
  // (CoStocitOkno) nebo ve Stáčení (z provozu 15. 9. 2026, viz Kegging.tsx).
  const [weekKey, setWeekKey] = useState(isoWeekKey(businessDateISO()));

  // inline quick-add
  // Datum objednávky se bere až při uložení (addOrder), ne z doby, kdy se
  // obrazovka otevřela: appka otevřená přes půlnoc uložila 16. 11. 2026
  // objednávku s včerejším datem. Tady zůstává jen datum z fotky pro okno
  // rezervace výčepu.
  const [datumProVycep, setDatumProVycep] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState('');
  const [placeNameFree, setPlaceNameFree] = useState('');
  // 🚚❌ Bez závozu — u jmenovaných odběratelů (viz lib/bezZavozu.ts) se
  // zaškrtne samo při výběru/napsání jména; `noDeliveryTouched` drží, že
  // uživatel pole už jednou přepnul ručně, ať mu další písmenko ve jméně
  // volbu tiše nepřepíše zpátky.
  const [noDelivery, setNoDelivery] = useState(false);
  const [noDeliveryTouched, setNoDeliveryTouched] = useState(false);
  useEffect(() => {
    if (noDeliveryTouched) return;
    setNoDelivery(jeAutomatickyBezZavozu(placeNameFree));
  }, [placeNameFree, noDeliveryTouched]);
  const [deliveryDay, setDeliveryDay] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  // Potvrzení, že závoz spadá do jiného (příštího) měsíce — viz banner u
  // výběru data níž. Musí se zaškrtnout znovu pokaždé, když se datum závozu
  // změní, ať nezůstane omylem zaškrtnuté z předchozí objednávky.
  const [confirmNextMonth, setConfirmNextMonth] = useState(false);
  const deliveryInFutureMonth = !!deliveryDate && deliveryDate.slice(0, 7) > businessDateISO().slice(0, 7);
  // 📅 Den, který objednávka dostane, když se žádný nevybere — ukáže se předem
  // (17. 11. 2026: „u objednávek nastav primárně závoz středa… automaticky se
  // označí středa, ale uživatel si ji může změnit"). Se závozem je to výchozí
  // den odběratele (středa; Seeberg a Lužec pátek; Restaurace a Prodejna žádný),
  // u „bez závozu" dnešek. Stejný výpočet jako při uložení (addOrder).
  const zavozBezVyberu = !deliveryDay && !deliveryDate
    ? denZavozuProUlozeni({
      bezZavozu: noDelivery, den: '', datum: '', datumObjednavky: businessDateISO(),
      vychoziDen: vychoziDenZavozu(places, placeId || null, placeNameFree || null),
    })
    : null;
  const vychoziDenFormulare = zavozBezVyberu && !noDelivery ? zavozBezVyberu.den : null;
  useEffect(() => { setConfirmNextMonth(false); }, [deliveryDate]);
  const [beerRows, setBeerRows] = useState<BeerRowItem[]>(() => Array.from({ length: 4 }, () => novyRadek()));
  // 🍺 Změna množství u dlaždice piva (obal + počet ks). `radekId` z souhrnu
  // míří na konkrétní řádek — po textu/hlasu můžou být duplicity beer+pkg.
  function setPkgQty(beerId: string, pkgId: string, delta: number, radekId?: string) {
    setBeerRows((prev) => {
      const i = indexRadkuZadani(prev, beerId, pkgId, radekId);
      if (i >= 0) {
        const next = Math.max(0, Number(prev[i].qty || 0) + delta);
        return upravMnozstviRadku(prev, beerId, pkgId, next, prev[i].id);
      }
      if (delta <= 0) return prev;
      return [...prev, novyRadek({ beerId, pkgId, qty: String(delta), placeId, placeNameFree })];
    });
  }
  // 🍺 Nastavení přesného počtu (z předdefinovaných rychlých voleb)
  function setPkgAbsolute(beerId: string, pkgId: string, qty: number, radekId?: string) {
    setBeerRows((prev) => {
      const i = indexRadkuZadani(prev, beerId, pkgId, radekId);
      if (i >= 0) return upravMnozstviRadku(prev, beerId, pkgId, qty, prev[i].id);
      if (qty <= 0) return prev;
      return [...prev, novyRadek({ beerId, pkgId, qty: String(qty), placeId, placeNameFree })];
    });
  }

  // 📅 Výběr dne závozu — nastaví den i konkrétní datum v aktuálně zvoleném týdnu
  function pickDeliveryDay(dayV: string) {
    setDeliveryDay(dayV);
    const idx = DAYS.findIndex((d) => d.v === dayV);
    if (idx >= 0) {
      // Den v týdnu, který je ve formuláři zvolený (výchozí je aktuální
      // týden) — i když už minul: „fasovalo se v pondělí tenhle týden"
      // (29. 9. 2026). Na jiný týden se přepíná šipkami.
      const start = weekRange(weekKey).start;
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + idx);
      setDeliveryDate(d.toISOString().slice(0, 10));
    }
  }

  // ◀▶ Přeřadit týden a zachovat zvolený den závozu
  function shiftWeekAndKeepDay(delta: number) {
    const wk = shiftWeek(weekKey, delta);
    setWeekKey(wk);
    const idx = DAYS.findIndex((d) => d.v === deliveryDay);
    if (idx >= 0) {
      const start = weekRange(wk).start;
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + idx);
      setDeliveryDate(d.toISOString().slice(0, 10));
    }
  }

  // 📅 Návrat na aktuální týden (klik na popisek týdne)
  function resetToCurrentWeek() {
    const wk = isoWeekKey(businessDateISO());
    setWeekKey(wk);
    const idx = DAYS.findIndex((d) => d.v === deliveryDay);
    if (idx >= 0) {
      const start = weekRange(wk).start;
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + idx);
      setDeliveryDate(d.toISOString().slice(0, 10));
    }
  }

  // Poznámka k objednávce — nahoře, protože „do jejich sudu" v ní mění hlídání
  // malých sudů níž (lib/vlastniSudy.ts).
  const [note, setNote] = useState('');
  const filledBeerRows = beerRows.filter((r) => r.beerId && r.pkgId && Number(r.qty) > 0);
  // Souhrn i uložení: nejdřív druh piva, v něm obal od největšího.
  // klicSudu = id řádku — duplicitní pivo+obal se v souhrnu neslepí.
  const radkyObjednavky = poradiRadkuZadavani(
    filledBeerRows.map((r) => ({ ...r, klicSudu: r.id })),
    packages,
    beers,
  );
  // 🛢️ Volné malé sudy rozdělené po řádcích zadávané objednávky — od
  // nejsilnějšího piva (lib/maleSudy.ts rozdelMaleSudyVObjednavce).
  // Odběratel řádku (do mřížky se píše i pro víc hospod naráz) — kdo má
  // vlastní sudy, malé sudy pivovaru nebere (lib/vlastniSudy.ts).
  const odberatelRadku = (r: BeerRowItem) => (r.placeId ? places.find((p) => p.id === r.placeId)?.name : r.placeNameFree)
    || placeNameFree || places.find((p) => p.id === placeId)?.name || '';
  const prideleniSudu = rozdelMaleSudyVObjednavce(
    maleSudy.souhrn,
    filledBeerRows.map((r) => ({ klic: r.id, pkgId: maVlastniObaly(odberatelRadku(r), note) ? null : r.pkgId, qty: Number(r.qty) || 0, sila: silaPodleId.get(r.beerId) ?? 0 })),
  );

  // Dvakrát totéž pivo ve stejném obalu pro TÉHOŽ odběratele (lib/zdvojenePolozky.ts).
  // Do jedné mřížky se píše i pro víc hospod naráz, proto se seskupuje i podle
  // odběratele — stejné pivo pro Louku a pro Maneo duplicita samozřejmě není.
  const zdvojeneRadky = najdiZdvojene(
    beerRows.map((r) => ({ beerId: r.beerId, pkgId: r.pkgId, qty: r.qty, skupina: r.placeId || r.placeNameFree || '' })),
  );
  // Pozn.: nativní window.confirm() je v nainstalované PWA (standalone mód na
  // telefonu) nespolehlivý — občas se vůbec nezobrazí a webview ho tiše sám
  // za uživatele "odklikne". U mazání objednávky to vypadalo jako "klikni
  // Smazat a nic se nestane", u kontroly duplicit naopak tiše proklouzlo bez
  // varování a vytvořilo druhou objednávku. Proto se všude potvrzuje přes
  // potvrd() z lib/toast.ts (vlastní dialog), ne přes prohlížeč.
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  // Orámování po zápisu zhasne za chvíli — při odchodu z obrazovky se časovač
  // zruší, jinak sahá na odpojenou komponentu (29. 10. 2026 tím padalo
  // nasazení: chyba až po konci testu Orders.zdvojeni, stejně jako u KEG).
  const flashCasovac = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashCasovac.current) clearTimeout(flashCasovac.current); }, []);
  const zhasniFlash = (ms: number) => {
    if (flashCasovac.current) clearTimeout(flashCasovac.current);
    flashCasovac.current = setTimeout(() => setFlash(false), ms);
  };
  // 📝 Ruční zadání objednávky textem — uživatel napíše objednávku a ta se
  // automaticky rozparsuje do tabulky položek (pivo, obal, množství).
  const [manualText, setManualText] = useState('');

  // 🍺 Dlaždice piv — rozbalené pivo v zadávacím formuláři
  const [expandedBeerId, setExpandedBeerId] = useState<string | null>(null);
  // Pivo aktuálně otevřené v plnoobrazovkovém editačním panelu
  const expandedBeer = expandedBeerId ? beers.find((b) => b.id === expandedBeerId) ?? null : null;

  // Historie objednaného množství (pivo+obal) ze VŠECH nestornovaných objednávek —
  // z ní se počítají tři nejčastější počty na tlačítkách u dlaždic (viz níže).
  const orderQtyHistory = useMemo(() => {
    const out: { beer_id: string | null; package_id: string | null; quantity: number | null; entry_date: string | null }[] = [];
    orders.forEach((o) => {
      if (o.status === 'storno') return;
      const entry_date = o.delivery_date || o.order_date;
      (items[o.id] ?? []).forEach((it) => {
        out.push({ beer_id: it.beer_id, package_id: it.package_id, quantity: it.quantity, entry_date });
      });
    });
    return out;
  }, [orders, items]);

  // 🔢 Tři nejčastější počty pro rozbalené pivo — pro každý obal zvlášť.
  // Počítá se jednou za změnu historie, ne při každém stisku klávesy
  // v políčku počtu (panel se překresluje při každé změně).
  const rychlePoctyMapa = useMemo(() => {
    const out = new Map<string, number[]>();
    if (!expandedBeer) return out;
    for (const p of packages) {
      out.set(p.id, nejcastejsiMnozstvi(orderQtyHistory, expandedBeer.id, p.id, orderQuickQtys(p) ?? []));
    }
    return out;
  }, [expandedBeer, packages, orderQtyHistory]);
  const rychlePocty = (pkgId: string) => rychlePoctyMapa.get(pkgId);

  // 📅 Datum rozpoznané z poznámky (kdy má být zavezeno)
  const [noteDateHint, setNoteDateHint] = useState<string | null>(null);

  // 🚰 Půjčení výčepu — zaškrtávací pole v zadávacím formuláři
  const [wantTap, setWantTap] = useState(false);
  // ID rezervace potvrzené dřív, než objednávka vznikla (okno z pole „Půjčení
  // výčepu“). Po uložení objednávky se podle něj naváže na objednávku.
  const [tapReservedEarlyId, setTapReservedEarlyId] = useState<string | null>(null);
  const [tapModalAfterSave, setTapModalAfterSave] = useState(false);

  // 🚰 Rezervace výčepu — stav pro modální okno
  const [showTapModal, setShowTapModal] = useState(false);
  const [tapModalOrderId, setTapModalOrderId] = useState<string | undefined>(undefined);
  const [tapModalCustomer, setTapModalCustomer] = useState('');
  // Okno rezervace výčepu otevřené z průvodce — před uložením (pole „Půjčení výčepu"
  // v souhrnu) i po něm. Má vlastní stav, aby se nemíchalo se starým formulářem pod ním.
  const [vycepZPruvodce, setVycepZPruvodce] = useState<{
    datum: string; zakaznik: string; poznamka: string; orderId?: string;
    konec: (rezervace: TapReservation | null) => void;
  } | null>(null);
  const [showImport, setShowImport] = useState(false);
  // 🧭 Průvodce zadáním objednávky (okno přes celou obrazovku).
  const [pruvodceOtevren, setPruvodceOtevren] = useState(false);
  const [showWhatsAppAutoProcessor, setShowWhatsAppAutoProcessor] = useState(false);
  const [showWhatsAppAudit, setShowWhatsAppAudit] = useState(false);
  const [showOrderAudit, setShowOrderAudit] = useState(false);

  // Automatické zobrazování nových WhatsApp objednávek
  const [autoWhatsAppModal, setAutoWhatsAppModal] = useState(false);
  const [autoWhatsAppMessage, setAutoWhatsAppMessage] = useState<WhatsAppIncoming | null>(null);
  const [whatsappListRefresh, setWhatsappListRefresh] = useState(0); // Obnovení seznamu Auto-Import po potvrzení/zamítnutí
  const [newWhatsAppCount, setNewWhatsAppCount] = useState(0);
  
  const [importTarget, setImportTarget] = useState<Order | null>(null);
  const [shareInitialFiles, setShareInitialFiles] = useState<File[] | undefined>(undefined);
  const [editOrder, setEditOrder] = useState<Order | null>(null);
  const [splitOrder, setSplitOrder] = useState<Order | null>(null);
  const [aliasMap, setAliasMap] = useState<ParserAliasMap>(emptyAliasMap());
  const [placeAliasMap, setPlaceAliasMap] = useState<Map<string, string>>(new Map());
  const [viewMode, setViewMode] = useState<'summary' | 'detail' | 'celkem' | 'text' | 'vraceni'>(initialViewMode); // New state for view mode
  const [itemFilterBeerId, setItemFilterBeerId] = useState<string | null>(null); // New state for item filter
  const [itemFilterPackageId, setItemFilterPackageId] = useState<string | null>(null); // New state for item filter
  useEffect(() => { loadAliasMap().then(setAliasMap).catch(() => {}); }, []);
  // S načteným katalogem odběratelů znovu: loadPlaceAliasMap pak zároveň uklidí
  // z paměti telefonu zkratky, které už v databázi nejsou a ukazují na cizího odběratele.
  const mamOdberatele = places.length > 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadPlaceAliasMap(mamOdberatele ? places : null).then(setPlaceAliasMap).catch(() => {}); }, [mamOdberatele]);

  // Povolení odesílatelé WhatsApp (whitelist) — prázdný seznam = povoleno vše.
  // Realtime subscription čte z ref, aby nemusela měnit dependency.
  const allowedSendersRef = useRef<WhatsAppSender[]>([]);
  useEffect(() => {
    fetchWhatsAppSenders().then((s) => { allowedSendersRef.current = s; }).catch(() => {});
  }, []);

  // Otevřít Auto-Import přímo z horní hlavičky nebo z dlaždice "Objednávky
  // k parsování" na Domů — obojí přepne stránku na Objednávky a POŽÁDÁ o
  // otevření (requestOrdersAutoImport), spotřebováno tady při mountu. Dřív se
  // to řešilo CustomEvent dispatchnutým hned po přepnutí stránky, ale Orders
  // se montuje až PO přepnutí, takže posluchač event nestihl zachytit a
  // appka skončila na obyčejném seznamu objednávek (viz lib/ordersFilter.ts).
  useEffect(() => {
    if (consumeOrdersAutoImportRequest()) setShowWhatsAppAutoProcessor(true);
  }, []);

  // A pro případ, že je tahle obrazovka už otevřená (kliknutí na WhatsApp
  // v hlavičce přímo na Objednávkách) — mount efekt výše se znovu nespustí.
  useEffect(() => {
    const otevri = () => {
      consumeOrdersAutoImportRequest();
      setShowWhatsAppAutoProcessor(true);
    };
    window.addEventListener(ORDERS_AUTO_IMPORT_EVENT, otevri);
    return () => window.removeEventListener(ORDERS_AUTO_IMPORT_EVENT, otevri);
  }, []);
  
  // Automatické sledování nových WhatsApp zpráv
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    
    try {
      unsubscribe = subscribeToWhatsAppMessages((message) => {
        // Zobraz pouze zprávy ve stavu 'parsed' (již rozparsované AI)
        // nebo 'pending' (nové, ještě nezpracované)
        if (message.status === 'parsed' || message.status === 'pending') {
          // Whitelist odesílatelů — zprávy od nepovolených se automaticky nenačítají
          // (zůstanou v seznamu pro ruční zpracování).
          if (!isSenderAllowed(allowedSendersRef.current, message.sender_name)) {
            return;
          }
          
          // Aktualizovat počítadlo
          setNewWhatsAppCount(prev => prev + 1);
          
          // Automaticky spustíme parsování, pokud je zpráva v pending stavu
          if (message.status === 'pending') {
            void triggerAutoParse().catch((err) => {
              zalogujANahlas('Chyba při automatickém parsování', err);
            });
          }

          // Modál s kontrolou/potvrzením se NEotevírá automaticky — uživatel
          // ho otevře sám (tlačítko WhatsApp / hromadné zpracování), jen
          // přibude do počítadla. Zvuk + systémovou notifikaci řeší globální
          // listener v Layout.tsx (funguje na všech obrazovkách).
        }
      });
    } catch (error) {
      zalogujANahlas('Chyba při připojení k WhatsApp zprávám', error);
    }
    
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  // Dočtení zpráv, které přišly, když byla aplikace zavřená nebo na jiné
  // obrazovce (realtime v tu chvíli neběžel) — jen dopočítá a spustí
  // serverové parsování na pozadí. Modál s kontrolou/potvrzením se
  // NEotevírá automaticky, uživatel ho otevře sám.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Nejprve načteme whitelist, aby se zprávy filtrovaly správně (nezávisle
        // na tom, kdy se načte ve vedlejším useEffectu).
        const senders = await fetchWhatsAppSenders().catch(() => [] as WhatsAppSender[]);
        if (cancelled) return;
        allowedSendersRef.current = senders;

        const pending = await fetchPendingWhatsAppMessages();
        if (cancelled) return;

        // Whitelist — zprávy od nepovolených odesílatelů zůstanou v seznamu
        // pro ruční zpracování (stejně jako u realtime).
        const allowed = pending.filter((m) => isSenderAllowed(allowedSendersRef.current, m.sender_name));
        if (allowed.length === 0) return;

        setNewWhatsAppCount((prev) => prev + allowed.length);

        // Pokud je mezi nimi nějaká 'pending', spustíme serverové parsování.
        const hasPending = allowed.some((m) => m.status === 'pending');
        if (hasPending) {
          try {
            await triggerAutoParse();
          } catch (err) {
            zalogujANahlas('Chyba při automatickém parsování (dočtení)', err);
          }
        }
      } catch (error) {
        zalogujANahlas('Chyba při dočítání čekajících WhatsApp zpráv', error);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleSaveWhatsAppOrder(ordersData: {
    placeId: string | null;
    placeNameFree: string;
    orderDate: string;
    deliveryDay: string;
    deliveryDate: string;
    note: string;
    whatsappMessageId?: string;
    /** Bez závozu — odběratel si bere pivo sám (lib/bezZavozu.ts). */
    bezZavozu?: boolean;
    items: { beerId: string; pkgId: string; qty: number }[];
  }[]) {
    const today = businessDateISO();
    const createdIds: string[] = [];

    // ⚠️ Kontrola duplicit PŘED vytvořením jakékoli objednávky — aby dva lidé
    // nezadali ve stejnou chvíli stejnou objednávku.
    for (const data of ordersData) {
      const jmeno = (data.placeId ? places.find((p) => p.id === data.placeId)?.name : null) || data.placeNameFree || null;
      const shody = await najdiDuplicitniObjednavky({
        placeId: data.placeId,
        placeName: jmeno,
        orderDate: data.orderDate || today,
        deliveryDate: data.deliveryDate || null,
        radky: (data.items || []).map((i) => ({ beerId: i.beerId, pkgId: i.pkgId, qty: i.qty })),
      });
      if (shody?.length && (await zeptejSeNaDuplicitu(shody, nazvyZKatalogu(beers, packages))) !== 'presto') {
        throw new Error('Import zrušen — objednávka je duplicitní (' + (jmeno ?? 'odběratel') + ').');
      }
    }

    for (const data of ordersData) {
      // Datum objednávky: z časového razítka zprávy (kdy byla objednávka zadána),
      // jinak dnešní datum.
      const orderDate = data.orderDate || today;

      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          order_date: orderDate,
          place_id: data.placeId || null,
          place_name: data.placeNameFree || null,
          source: 'whatsapp',
          status: 'nova',
          delivery_day: data.deliveryDay || null,
          delivery_date: data.deliveryDate || null,
          no_delivery: data.bezZavozu === true,
          is_prepared: false,
          is_packaged: false,
          note: data.note || null,
          whatsapp_message_id: data.whatsappMessageId || null,
        })
        .select()
        .single();

      if (error || !newOrder) throw new Error(error?.message || 'Chyba při vytváření objednávky');
      createdIds.push(newOrder.id);
      oznacVlastniObjednavku(newOrder.id);

      const rows = seradVkladanePolozky(data.items.map((i) => {
        const beer = beers.find((b) => b.id === i.beerId);
        const pkg = packages.find((p) => p.id === i.pkgId);
        return {
          order_id: newOrder.id,
          beer_id: i.beerId,
          beer_name: beer?.name || null,
          package_id: i.pkgId,
          package_label: pkg?.label || null,
          quantity: i.qty,
        };
      }), packages, beers);

      const { error: itemsErr } = await supabase.from('order_items').insert(rows);
      if (itemsErr) throw new Error(itemsErr.message);

      // 🚰 Pokud poznámka zmiňuje výčep, zobraz modální okno pro rezervaci
      const trimmedNote = (data.note || '').trim();
      const isVycepMentioned = isTapMentioned(trimmedNote);
      if (isVycepMentioned) {
        setTapModalOrderId(newOrder.id);
        setTapModalCustomer(data.placeNameFree || '');
        setShowTapModal(true);
        continue; // Modal will handle the rest
      }

      // Fallback: silent auto-reserve (original behavior)
      void autoReserveTapIfNeeded(data.placeNameFree, today, data.note, newOrder.id);
    }

    setWeekKey(isoWeekKey(today));
    setFlash(true);
    zhasniFlash(2000);
    load();
  }

  // Schválení WhatsApp objednávky - vytvoří objednávku z rozparsované zprávy
  const handleApproveWhatsAppOrder = useCallback(async (message: WhatsAppIncoming) => {
    // Zprávy z WhatsAppu se čtou bez „naučených zkratek" (viz whatsapp-auto-parse)
    // — ani záložní párování položky bez piva/obalu je tu proto nepoužije.
    const bezZkratek = emptyAliasMap();
    try {
      // Prázdná objednávka jde založit (Schválit jde vždycky, 2. 10. 2026) —
      // položky se doplní v Objednávkách. U ODPOVĚDI na existující objednávku
      // ale ne: přepis bez položek by ji vyprázdnil.
      if (message.amends_order_id && (!message.parsed_items || message.parsed_items.length === 0)) {
        throw new Error('Odpověď nemá žádné položky — upravovaná objednávka by se vyprázdnila. Schval ji jako novou, nebo zprávu ignoruj.');
      }

      const today = businessDateISO();
      const placeId = message.parsed_place_id || null;
      const placeNameFree = message.parsed_place_name || 'Neznámý odběratel';

      // ↩️ Odpověď, která UPRAVUJE dřívější objednávku („Bez summera",
      // „nakonec 9x30", „malé sudy budou…, petky sedí"). Odpověď ale často
      // mluví jen o ČÁSTI objednávky, ne o celé — proto se nesmí brát jako
      // celý nový obsah. Slož finální podobu přes slozNavrh: jmenované skupiny
      // se nahradí, o kterých odpověď říká „sedí"/nejmenuje je, zůstávají.
      // Dřív se objednávka přepsala JEN položkami z odpovědi, takže „petky
      // sedí" tiše smazalo petky (i třicítky), které měly zůstat.
      if (message.amends_order_id) {
        const nazvyOdpovedi = new Map<string, { beer_name: string | null; package_label: string | null }>();
        const zOdpovedi = (message.parsed_items || []).map((item) => {
          const beer =
            beers.find((b) => b.id === item.beer_id) ??
            matchBeerFromHints(normalize([item.raw_line, item.degree].filter(Boolean).join(' ')), beers, bezZkratek).beer ??
            matchBeerFromHints(normalize(item.beer_name || ''), beers, bezZkratek).beer;
          const pkg =
            packages.find((p) => p.id === item.pkg_id) ??
            matchPackage(normalize([item.package_label, item.raw_line].filter(Boolean).join(' ')), packages, bezZkratek);
          const beer_id = beer?.id ?? null;
          const package_id = pkg?.id ?? null;
          // Jméno/obal si drž stranou i pro nespárované položky (id = null),
          // ať se raw text z odpovědi neztratí při skládání zpět.
          nazvyOdpovedi.set(`${beer_id}|${package_id}`, {
            beer_name: beer?.name || item.beer_name || null,
            package_label: pkg?.label || item.package_label || null,
          });
          return { beer_id, package_id, quantity: item.qty || 0 };
        });

        // ⚠️ replace_order_with_items přepisuje i HLAVIČKU objednávky hodnotami
        // z p_order — prázdný objekt by objednávce vymazal datum, odběratele
        // i den závozu. Odpověď mění jen položky, takže se hlavička (a současné
        // položky kvůli sloučení) načtou a hlavička pošle beze změny.
        const { data: puvodni, error: ordErr } = await supabase
          .from('orders')
          .select('order_date, place_id, place_name, delivery_day, delivery_date, note, items:order_items(beer_id, package_id, quantity)')
          .eq('id', message.amends_order_id)
          .single();
        if (ordErr || !puvodni) throw new Error(ordErr?.message || 'Upravovaná objednávka už neexistuje.');

        const soucasne = ((((puvodni as any).items ?? []) as any[])).map((i) => ({
          beer_id: i.beer_id ?? null, package_id: i.package_id ?? null, quantity: Number(i.quantity || 0),
        }));

        // 🔀 Slož finální obsah: co odpověď jmenuje, se nahradí; co potvrzuje
        // („petky sedí") nebo nejmenuje, zůstává z původní objednávky.
        const navrh = slozNavrh({
          soucasne,
          zOdpovedi,
          text: message.message_text,
          obaly: packages.map((p) => ({ id: p.id, label: p.label, kind: (p as any).kind, volume_l: (p as any).volume_l })),
          // Položky z odpovědi jsou VÝSLEDNÝ stav objednávky (značka z whatsapp-auto-parse).
          zOdpovediJePlnyStav: (message.parsed_items ?? []).some((i) => i.plny_stav),
          zpusob: message.zpusob_napojeni,
        });

        const upraveneRadky = navrh.map((it) => {
          const beer = beers.find((b) => b.id === it.beer_id);
          const pkg = packages.find((p) => p.id === it.package_id);
          const fallback = nazvyOdpovedi.get(`${it.beer_id ?? null}|${it.package_id ?? null}`);
          return {
            beer_id: it.beer_id ?? null,
            beer_name: beer?.name ?? fallback?.beer_name ?? null,
            package_id: it.package_id ?? null,
            package_label: pkg?.label ?? fallback?.package_label ?? null,
            quantity: it.quantity || 0,
            is_prepared: false,
          };
        });

        if (upraveneRadky.length === 0) {
          throw new Error(
            'Po zapracování odpovědi by objednávka neměla žádnou položku. ' +
            'Pokud se má celá zrušit, stornujte ji přímo v objednávkách.'
          );
        }

        const hlavicka = {
          order_date: (puvodni as any).order_date,
          place_id: (puvodni as any).place_id,
          place_name: (puvodni as any).place_name,
          delivery_day: (puvodni as any).delivery_day,
          delivery_date: (puvodni as any).delivery_date,
          note: (puvodni as any).note,
        };

        // Stejné RPC jako ruční úprava objednávky — nahradí položky atomicky,
        // takže objednávka nikdy nezůstane rozepsaná napůl.
        const { error: replaceErr } = await supabase.rpc('replace_order_with_items', {
          p_order_id: message.amends_order_id,
          p_order: hlavicka,
          p_items: upraveneRadky,
        });
        if (replaceErr) throw new Error(replaceErr.message);

        const { data: authUpr } = await supabase.auth.getUser();
        await supabase
          .from('whatsapp_incoming')
          .update({
            status: 'imported',
            imported_order_id: message.amends_order_id,
            imported_at: new Date().toISOString(),
            readback_checked_at: new Date().toISOString(),
            readback_checked_by: authUpr?.user?.id || null,
          })
          .eq('id', message.id);

        setFlash(true);
        zhasniFlash(2000);
        load();
        return;
      }

      // 📅 Den závozu: co nepoznala AI, zkus vyčíst z textu zprávy.
      //
      // Bez tohohle skončila objednávka bez dne v přihrádce „bez termínu" —
      // v denním plánu stáčení ji nikdo neviděl (viz lib/coStocit.ts) a den
      // se musel doklikávat ručně v přehledu objednávek. AI den občas mine,
      // i když ho odběratel v textu napsal („Závoz v úterý"); tenhle záchyt
      // je nezávislý na AI a funguje i s diakritikou.
      const denZavozu = message.parsed_delivery_day
        || parseDeliveryDayFromText(message.message_text || '')
        || null;
      // 🚚❌ Bez závozu (23. 11. 2026): co je zaškrtnuté v kontrole zprávy. Kde se
      // okno neptalo (odpověď schválená jako nová objednávka), rozhodne jméno
      // odběratele (lib/bezZavozu.ts). Bez dne takové objednávce databáze doplní
      // den objednávky (doplnit_datum_zavozu) — pivo odchází dnes.
      const bezZavozu = message.bez_zavozu ?? jeBezZavozuZeZpravy(placeNameFree, message.message_text);

      // ⚠️ Kontrola duplicity — aby dva lidé nezadali ve stejnou chvíli stejnou
      // objednávku (např. oba kliknou na „Schválit“ u téže zprávy).
      const shody = await najdiDuplicitniObjednavky({
        placeId,
        // Bez jména (náhradní „Neznámý odběratel") se nic neporovnává — dvě
        // zprávy bez rozpoznaného odběratele nejsou jedna objednávka.
        placeName: (placeId ? places.find((p) => p.id === placeId)?.name : null) || message.parsed_place_name || null,
        orderDate: today,
        deliveryDate: message.parsed_delivery_date || null,
        radky: (message.parsed_items || []).map((it) => ({
          beerId: it.beer_id || null,
          pkgId: it.pkg_id || null,
          qty: it.qty ?? 0,
        })),
      });
      // Na „tohle už objednané je" byly dosud jen dvě odpovědi: přesto
      // vytvořit, nebo zrušit. Zrušení ale zprávu nechalo viset mezi
      // nevyřízenými a ignorovat se musela zvlášť — takže nejčastější
      // odpověď byla ta nejpracnější. Teď je ignorování rovnou v hlášce.
      if (shody?.length) {
        const co = await zeptejSeNaDuplicitu(shody, nazvyZKatalogu(beers, packages), { ignorovat: true });
        if (co === 'ignorovat') {
          await ignoreWhatsAppMessage(message.id);
          oznam('Zpráva označená jako vyřízená — duplicitní objednávka se nezaložila.');
          load();
          return;
        }
        if (co !== 'presto') {
          throw new Error('Objednávka je duplicitní — nebyla vytvořena.');
        }
      }

      if (jeVMinulemTydnu(message.parsed_delivery_date, today)
        && !(await potvrd(`Závoz ${datumKratce(message.parsed_delivery_date!)} je v MINULÉM týdnu. Opravdu tam objednávku uložit?`))) {
        throw new Error('Objednávka nebyla vytvořena — oprav den závozu.');
      }
      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          order_date: today,
          place_id: placeId,
          place_name: placeNameFree,
          source: 'whatsapp',
          status: 'nova',
          delivery_day: denZavozu,
          delivery_date: message.parsed_delivery_date || null,
          no_delivery: bezZavozu,
          is_prepared: false,
          is_packaged: false,
          note: message.parsed_note || null,
          whatsapp_message_id: message.id,
        })
        .select()
        .single();

      if (error || !newOrder) throw new Error(error?.message || 'Chyba při vytváření objednávky');
      oznacVlastniObjednavku(newOrder.id);
      // 2. závoz vybraný při kontrole zprávy (29. 9. 2026). Zvlášť, ať bez
      // migrace zavoz_cislo neselže celé schválení.
      if (message.zavoz_cislo && message.zavoz_cislo !== 1 && !bezZavozu) {
        await supabase.from('orders').update({ zavoz_cislo: message.zavoz_cislo }).eq('id', newOrder.id).then(() => {}, () => {});
      }

      // Převést rozparsované položky na formát pro order_items. Pokud položka
      // nemá ID piva/obalu, dohledáme je v katalogu podle názvu/stupně/balení.
      const rows = (message.parsed_items ?? []).map((item) => {
        const beer =
          beers.find((b) => b.id === item.beer_id) ??
          // Přednost má původní text objednávky (raw_line) — název od AI může být špatný
          matchBeerFromHints(
            normalize([item.raw_line, item.degree].filter(Boolean).join(' ')),
            beers,
            bezZkratek
          ).beer ??
          matchBeerFromHints(
            normalize(item.beer_name || ''),
            beers,
            bezZkratek
          ).beer;
        const pkg =
          packages.find((p) => p.id === item.pkg_id) ??
          matchPackage(
            normalize([item.package_label, item.raw_line].filter(Boolean).join(' ')),
            packages,
            bezZkratek
          );
        return {
          order_id: newOrder.id,
          beer_id: beer?.id ?? null,
          beer_name: beer?.name || item.beer_name || null,
          package_id: pkg?.id ?? null,
          package_label: pkg?.label || item.package_label || null,
          quantity: item.qty || 0,
        };
      });

      const serazeneRadky = seradVkladanePolozky(rows, packages, beers);
      if (serazeneRadky.length > 0) {
        const { error: itemsErr } = await supabase.from('order_items').insert(serazeneRadky);
        if (itemsErr) throw new Error(itemsErr.message);
      }

      // Označit zprávu jako importovanou + audit kontroly čtení (#10)
      const { data: authData } = await supabase.auth.getUser();
      await supabase
        .from('whatsapp_incoming')
        .update({
          status: 'imported',
          imported_order_id: newOrder.id,
          imported_at: new Date().toISOString(),
          readback_checked_at: new Date().toISOString(),
          readback_checked_by: authData?.user?.id || null,
        })
        .eq('id', message.id);

      // 🚰 Výčep v poznámce → otevřít rezervaci výčepu s ověřením dostupnosti
      const trimmedNote = (message.parsed_note || '').trim();
      if (isTapMentioned(trimmedNote)) {
        setTapModalOrderId(newOrder.id);
        setTapModalCustomer(placeNameFree);
        setShowTapModal(true);
      }

      setFlash(true);
      zhasniFlash(2000);
      load();

    } catch (error) {
      zalogujANahlas('Chyba při schvalování WhatsApp objednávky', error);
      throw error;
    }
  }, [beers, packages, load]);

  // Zamítnutí WhatsApp objednávky - označí jako ignorovanou
  const handleRejectWhatsAppOrder = useCallback(async (message: WhatsAppIncoming) => {
    try {
      await supabase
        .from('whatsapp_incoming')
        .update({
          status: 'ignored',
          error_message: 'Zamítnuto uživatelem',
        })
        .eq('id', message.id);
    } catch (error) {
      zalogujANahlas('Chyba při zamítnutí WhatsApp objednávky', error);
      throw error;
    }
  }, []);

  // Po potvrzení/zamítnutí/ignorování objednávky přeskočíme na další čekající
  // zprávu — aby šlo kontrolovat zprávy jednu po druhé, bez ručního otvírání.
  const advanceWhatsAppReview = useCallback(async () => {
    try {
      const pending = await fetchPendingWhatsAppMessages();
      // Whitelist — prázdný seznam = povoleno vše.
      const allowed = pending.filter((m) => isSenderAllowed(allowedSendersRef.current, m.sender_name));
      // Přednost má rozparsovaná zpráva; jinak nejstarší čekající (parsování
      // běží na pozadí). Seznam chodí od nejstarších, takže `allowed[0]` i
      // první nalezená 'parsed' je ta, co čeká nejdéle.
      const next = allowed.find((m) => m.status === 'parsed') ?? allowed[0];
      setNewWhatsAppCount(0);
      if (next) {
        setAutoWhatsAppMessage(next);
        setAutoWhatsAppModal(true);
      } else {
        setAutoWhatsAppModal(false);
        setAutoWhatsAppMessage(null);
      }
      // Obnovit seznam v pozadí (WhatsAppAutoProcessorModal), aby potvrzená/
      // zamítnutá zpráva zmizela ze seznamu.
      setWhatsappListRefresh((k) => k + 1);
    } catch (error) {
      zalogujANahlas('Chyba při přesunu na další WhatsApp zprávu', error);
      setAutoWhatsAppModal(false);
      setAutoWhatsAppMessage(null);
      setNewWhatsAppCount(0);
    }
  }, []);

  // Web Share Target hand-off: someone shared photo(s) from WhatsApp/e-mail
  // straight into the installed app. Grab them from IndexedDB and open the
  // import dialog automatically, pre-loaded with the shared photos.
  useEffect(() => {
    if (!autoOpenShareImport) return;
    let cancelled = false;
    (async () => {
      const { getPendingSharedFiles } = await import('../lib/sharedFiles');
      const files = await getPendingSharedFiles();
      if (cancelled) return;
      if (files.length) {
        setImportTarget(null);
        setShareInitialFiles(files);
        setShowImport(true);
      }
      onShareImportHandled?.();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenShareImport]);

  // 🛢️ Vyškrtnutí malých sudů nad počet (2. 12. 2026, lib/vyskrtnuteSudy.ts):
  // „Tlačítko Vyškrtnout od teď" — sníží objednávku a zapíše do statistiky,
  // kolik sudů chybělo, protože nebyl prázdný obal.
  async function vyskrtniNadPocet(o: Order, it: OrderItem, kusu: number) {
    const obal = packages.find((p) => p.id === it.package_id);
    const objemL = Number(obal?.volume_l ?? 0);
    const naRadku = Number(it.quantity);
    const den = o.delivery_date || o.order_date;
    const kdy = den ? new Date(`${String(den).slice(0, 10)}T00:00:00`).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) : '';
    // Název piva z řádku, jinak z katalogu (do otázky i do statistiky).
    const vstup = { order: o, item: { ...it, beer_name: it.beer_name ?? beers.find((b) => b.id === it.beer_id)?.name ?? null }, objemL, kusu };
    if (!(await potvrd(
      `Vyškrtnout ${popisVyskrtnuti(vstup)} z objednávky ${o.place_name ?? '?'}${kdy ? ` (${kdy})` : ''}?\n\n`
      + 'Není prázdný sud. '
      + (naRadku > kusu ? `Řádek se sníží z ${naRadku} na ${naRadku - kusu} ks` : 'Řádek se z objednávky smaže')
      + ' a ve Statistice → Malé sudy se to započítá jako vyškrtnuté (kolik sudů chybělo).',
      { titulek: 'Vyškrtnout — není prázdný sud', potvrdit: `Vyškrtnout ${kusu}×` },
    ))) return;
    const vysledek = await vyskrtniMaleSudy(vstup);
    if (!vysledek.ok) { chyba(vysledek.chyba, { trvani: 15000 }); return; }
    uspech(`Vyškrtnuto ${popisVyskrtnuti(vstup)} — ${o.place_name ?? ''}${vysledek.zbyva > 0 ? `, zbývá ${vysledek.zbyva} ks` : ', řádek smazán'}.`);
    if (vysledek.varovani) oznam(vysledek.varovani);
    void load(true);
  }

  async function load(silent = false) {
    if (!silent && !orders.length) setLoading(true);
    const [{ data: o }, { data: pl }, { data: b }, { data: pk }, { data: bt }, { data: kg }, { data: inv }, { data: wo }, { data: zd }, { data: fa }, { data: fp }, { data: ak }, { data: pc }, { data: vsechnyPolozky }] = await Promise.all([
      fetchAllRows('orders', '*').order('order_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('places').select('*').order('name'),
      supabase.from('beers').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('packages').select('*').order('sort_order'),
      // Sloupce musí stačit SKLADOVÉ KNIZE (lib/stockLedger.ts) — ta bez
      // `package_id` řádek zahodí. Dřív se tu načítalo jen `beer_id`, protože
      // starý odznak sčítal všechny obaly jednoho piva dohromady; po přechodu
      // na skladovou knihu by tím odznak tiše přestal vidět cokoli.
      // Inventura potřebuje i `note` (rozlišuje počáteční stav od napočítaného),
      // stáčení lahví `kegs_used*` (sudy spotřebované na lahve).
      nactiSdilenouTabulku('bottling'),
      nactiSdilenouTabulku('kegging'),
      nactiSdilenouTabulku('inventory'),
      nactiSdilenouTabulku('writeoffs'),
      nactiSdilenouTabulku('zavoz_deductions'),
      nactiSdilenouTabulku('fasovani'),
      nactiSdilenouTabulku('fasovani_private'),
      nactiSdilenouTabulku('akce'),
      // Jen pro "Hodnota objednávky" v detailu (lib/hodnotaObjednavky.ts) —
      // appka měla ceník hotový, ale nikde ho k objednávkám nepřipojila.
      fetchAllRows('price_list', 'beer_id,package_id,price_per_unit,currency,valid_from,valid_to'),
      // Položky SOUČASNĚ s objednávkami, ne až po nich přes .in(id objednávek):
      // načítají se tu všechny objednávky, takže to je stejná sada — jen bez
      // druhého kola čekání a sdílená s ostatními obrazovkami (sdilenaData.ts).
      nactiSdilenouTabulku('order_items'),
    ]);
    const rawPk = (pk as Package[]) ?? [];
    const sortedPk = [...rawPk].sort((a, b) => {
      const isAKeg = a.kind === 'keg' || (a.label ?? '').toLowerCase().includes('keg') || (a.label ?? '').toLowerCase().includes('sud');
      const isBKeg = b.kind === 'keg' || (b.label ?? '').toLowerCase().includes('keg') || (b.label ?? '').toLowerCase().includes('sud');
      if (!isAKeg && isBKeg) return -1;
      if (isAKeg && !isBKeg) return 1;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });
    setOrders((o as Order[]) ?? []); setPlaces((pl as Place[]) ?? []); setBeers((b as Beer[]) ?? []); setPackages(sortedPk);
    setPriceList((pc as CenaPolozky[]) ?? []);
    setBottling((bt as EntryRow[]) ?? []); setKegging((kg as EntryRow[]) ?? []);
    setInventory((inv as EntryRow[]) ?? []); setWriteoffs((wo as EntryRow[]) ?? []);
    setZavozDeductionRows((zd as { order_item_id: string | null }[]) ?? []);
    setFasovaniRows((fa as EntryRow[]) ?? []); setProdejnaRows((fp as EntryRow[]) ?? []);
    setAkceRows((ak as AkceRow[]) ?? []);
    // Přefuk a dorovnání se dotahují zvlášť — odznak „Chybí skladem" je
    // potřebuje, ale zbytek obrazovky ne, tak ať nezdržují první vykreslení.
    void Promise.all([
      nactiSdilenouTabulku('keg_prefuk'),
      nactiSdilenouTabulku('inventory_adjustments'),
    ]).then(([pf, adj]) => {
      setPrefukRows((pf.data as any[]) ?? []);
      setAdjustmentRows((adj.data as any[]) ?? []);
    }).catch(() => { /* odznak se dopočítá bez nich, appka kvůli tomu nepadá */ });
    const ids = new Set(((o as Order[]) ?? []).map((x) => x.id));
    if (ids.size) {
      const map: Record<string, OrderItem[]> = {};
      ((vsechnyPolozky as OrderItem[]) ?? []).forEach((i) => {
        if (ids.has(i.order_id)) (map[i.order_id] ??= []).push(i);
      });
      // Odškrtnutí, které se ještě nestihlo zapsat, přenačtení nevrátí zpět.
      setItems(prekryj(map));
    }
    if (!silent) setLoading(false);
  }
  useEffect(() => { load(); }, []);
  // Chybělo bottling/kegging/inventory/writeoffs — load() si je natahuje pro
  // výpočet skladových odznaků ("chybí skladem" atd.), ale bez nich v seznamu
  // se appka o nový zápis stáčení/inventury/odpisu nikdy nedozvěděla a čísla
  // zůstala stará, dokud uživatel ručně neobnovil stránku.
  useRealtime(['orders','order_items','beers','packages','places','zavoz_deductions','bottling','kegging','inventory','writeoffs','fasovani','fasovani_private','akce','akce_items','price_list'], () => load(true));

  // 🔀 Požadavek z „Potřeba stočit KEGy / lahve“ (Kegging / Bottling): uživatel
  // klikl na řádek „Chybí X ks“ → otevřeme přehled objednávek rovnou filtrovaný
  // na dané pivo + obal, v rozsahu AKTUÁLNÍHO TÝDNE (stejné objednávky, které
  // potřeba stočení počítá) — ať je vidět, kam objednávky jdou.
  useEffect(() => {
    const req = consumeOrdersItemFilter();
    if (!req) return;
    setItemFilterBeerId(req.beerId);
    setItemFilterPackageId(req.packageId);
    setViewMode('detail');
    setTimeScope('week');
    setSearchText('');
    setStatusFilter('');
    setDeliveryDayFilter('all');
    window.scrollTo({ top: 0 });
     
  }, []);

  // 🔀 Řádek „Dnešek" → „X nevyřízených objednávek po termínu" dřív jen
  // přepnul na Objednávky s výchozím pohledem (aktuální týden, bez filtru
  // stavu), takže se ty konkrétní objednávky ztratily v celém seznamu.
  // Otevřeme rovnou filtrováno na přesně to, co ten řádek počítal (stejná
  // podmínka jako v Dnesek.tsx: status Nová, závoz dnes nebo dřív).
  useEffect(() => {
    if (!consumeOrdersOverdueFilter()) return;
    setOverdueOnly(true);
    setTimeScope('all');
    setStatusFilter('nova');
    setDeliveryDayFilter('all');
    setSearchText('');
    setItemFilterBeerId(null);
    setItemFilterPackageId(null);
    window.scrollTo({ top: 0 });
     
  }, []);

  // 🔀 Odznak s počtem na dlaždici „Objednávky" na Domů (nevyřízené tento
  // týden) — kliknutí na dlaždici dřív jen otevřelo obyčejný seznam bez
  // filtru stavu. Rozsah (aktuální týden) je stejný jako výchozí pohled,
  // stačí tedy navíc dofiltrovat na status Nová.
  useEffect(() => {
    if (!consumeOrdersPendingFilter()) return;
    setStatusFilter('nova');
    setTimeScope('week');
    setDeliveryDayFilter('all');
    setSearchText('');
    setItemFilterBeerId(null);
    setItemFilterPackageId(null);
    window.scrollTo({ top: 0 });
     
  }, []);

  const [timeScope, setTimeScope] = useState<'week' | 'month' | 'all'>('week');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => businessDateISO().slice(0, 7));
  const [packageKindFilter, setPackageKindFilter] = useState<DruhObaluFiltr>('all');

  function orderWeekKey(o: Order): string {
    return isoWeekKey(o.delivery_date || o.order_date);
  }

  const filtered = useMemo(() => {
    if (timeScope === 'all') return orders;
    if (timeScope === 'month') {
      return orders.filter((o) => (o.delivery_date || o.order_date).slice(0, 7) === selectedMonth);
    }
    return orders.filter((o) => orderWeekKey(o) === weekKey);
  }, [orders, timeScope, selectedMonth, weekKey]);
  const wr = weekRange(weekKey);

  // 📦 „Chybí skladem" — stav ke konci týdne závozu, ze SKLADOVÉ KNIHY.
  //
  // Dřív tu byl vlastní výpočet (poslední inventura z měsíce před aktuálním +
  // stočené tenhle týden − objednané − výdeje). Byl to sedmý nezávislý způsob,
  // jak spočítat sklad, a jediný mimo skladovou knihu: chyběl mu přefuk, sudy
  // spotřebované na lahve i dorovnání inventury, míchal měsíc starý základ s
  // týdenní výrobou a sčítal všechny obaly jednoho piva do jednoho čísla —
  // takže sto lahví „přebilo" schodek tří sudů a odznak nesvítil.
  // Podrobnosti a testy: lib/tydenniZbytek.ts.
  const pohybySkladu = useMemo<StockSources>(() => ({
    inventoryRows: inventory,
    bottlingRows: bottling,
    keggingRows: kegging,
    fasovaniRows,
    prodejnaRows,
    writeoffsRows: writeoffs,
    zavozDeductionRows,
    akceRows,
    prefukRows,
    adjustmentRows,
    packages,
  }), [inventory, bottling, kegging, fasovaniRows, prodejnaRows, writeoffs, zavozDeductionRows, akceRows, prefukRows, adjustmentRows, packages]);

  // ↩️ Vrácení spárovaná ke KONKRÉTNÍ objednávce (order_id) — OrderCard z nich
  // dopočítá efektivní množství (viz vracenoPodleObjednavky) a VratitPivoModal
  // jimi omezí, kolik ještě jde vrátit. Vrácení bez vybrané objednávky (např.
  // ze záložky „Vrácení piva" bez objednávky) tu záměrně nejsou.
  const vraceniPodleObjednavky = useMemo(() => {
    const map: Record<string, { beer_id: string | null; package_id: string | null; quantity: number }[]> = {};
    for (const r of adjustmentRows) {
      if (!r.order_id) continue;
      (map[r.order_id] ??= []).push({ beer_id: r.beer_id, package_id: r.package_id, quantity: Number(r.quantity) || 0 });
    }
    return map;
  }, [adjustmentRows]);

  // Počítá se jednou za týden, ne pro každou kartu zvlášť — karet bývá v
  // seznamu desítky a starý výpočet se pro každou z nich spouštěl celý znovu.
  //
  // Nález z auditu 15. 9. 2026: dřív se každá objednávka kontrolovala zvlášť
  // proti STEJNÉMU `zbytekKeKonciTydne` — dvě objednávky na stejné pivo+obal
  // tak mohly OBĚ vyjít „v pořádku", i když dohromady sklad nestačil.
  // Rozhodnutí uživatele: priorita podle dne dovozu, viz zbytekPodleObjednavek
  // v lib/tydenniZbytek.ts.
  const zbytkyPodleTydne = useRef(new Map<string, Map<string, Map<string, number>>>());
  useEffect(() => { zbytkyPodleTydne.current = new Map(); }, [pohybySkladu, orders, items, packages]);
  function stockRemainingForOrder(o: Order): Map<string, number> {
    const wk = orderWeekKey(o);
    let hotove = zbytkyPodleTydne.current.get(wk);
    if (!hotove) {
      // Jeden výpočet s Závozem (lib/tydenniZbytek.ts, audit 9. 10. 2026) —
      // včetně vyřazení sudů odběratelů s vlastními sudy.
      const vsechnyPolozky = Object.values(items).flat();
      hotove = chybiSklademTydne({
        zdroje: pohybySkladu,
        konecTydneISO: weekRange(wk).end.toISOString().slice(0, 10),
        objednavky: orders.filter((ord) => ord.status !== 'storno' && orderWeekKey(ord) === wk),
        polozky: (id) => items[id] ?? [],
        vsechnyObjednavky: orders,
        vsechnyPolozky,
        obaly: packages,
      });
      zbytkyPodleTydne.current.set(wk, hotove);
    }
    return hotove.get(o.id) ?? new Map();
  }

  /** Uložení ze starého formuláře — pole formuláře se složí do konceptu a uloží společnou cestou. */
  async function addOrder(e?: React.FormEvent, sendWhatsApp = false) {
    e?.preventDefault();
    await ulozObjednavku({
      beerRows, manualText, deliveryDate, deliveryDay, noDelivery, placeId, placeNameFree, note,
      confirmNextMonth, mistoZavozu: null, wantTap, tapReservedEarlyId,
    }, { sendWhatsApp, zFormulare: true });
  }

  /**
   * Uložení z průvodce (components/objednavky/ObjednavkaPruvodce.tsx). Koncept se
   * převede na stejná pole jako ve formuláři a uloží STEJNOU funkcí — kontrola
   * zdvojené objednávky, potvrzení „závoz v minulém týdnu", upomínky i výčep
   * proto platí beze změny. Formulář se přitom nesahá (rozepsané v něm zůstane).
   */
  async function ulozZPruvodce(k: KonceptObjednavky, volby: VolbyUlozeni): Promise<VysledekUlozeni> {
    return ulozObjednavku({
      beerRows: k.radky.map((r) => novyRadek({ beerId: r.beerId, pkgId: r.pkgId, qty: String(r.qty) })),
      manualText: '',
      deliveryDate: k.datum,
      deliveryDay: k.den,
      noDelivery: k.bezZavozu,
      placeId: k.placeId,
      placeNameFree: k.placeName,
      note: k.poznamka,
      confirmNextMonth: k.potvrzenoDalsiMesic,
      mistoZavozu: k.mistoZavozu,
      wantTap: k.vycep,
      tapReservedEarlyId: k.vycepRezervace?.id ?? null,
    }, { sendWhatsApp: volby.whatsapp, zFormulare: false });
  }

  /** Otevře okno rezervace výčepu z průvodce a počká, až ho člověk potvrdí (rezervace) nebo zavře (null). */
  function otevriVycepZPruvodce(p: { datum: string; zakaznik: string; poznamka: string; orderId?: string }): Promise<TapReservation | null> {
    return new Promise((resolve) => {
      setVycepZPruvodce({ ...p, konec: (rezervace) => { setVycepZPruvodce(null); resolve(rezervace); } });
    });
  }

  /** Pole „Půjčení výčepu" v souhrnu průvodce: okno rezervace → rezervace s popisem pro souhrn. */
  const vyberVycepProPruvodce: VyberVycepu = async (p) => {
    const rezervace = await otevriVycepZPruvodce(p);
    return rezervace ? { id: rezervace.id, popis: popisRezervaceVycepu(rezervace.tap_name, rezervace.date_from, rezervace.date_to) } : null;
  };

  /**
   * Samotné uložení objednávky. `zFormulare`: chyby se ukazují v pruhu uložení
   * formuláře a po uložení se formulář vyčistí; z průvodce se chyba jen vrátí
   * (okno si ji ukáže samo) a formulář zůstává, jak byl.
   */
  async function ulozObjednavku(
    koncept: KonceptKUlozeni,
    { sendWhatsApp, zFormulare }: { sendWhatsApp: boolean; zFormulare: boolean },
  ): Promise<VysledekUlozeni> {
    // Pole konceptu přebijí stejnojmenná pole formuláře — tělo funkce se tím
    // nemusí přepisovat a žádné pole formuláře se do uložení z průvodce
    // nemůže dostat omylem.
    const { beerRows, manualText, deliveryDate, deliveryDay, noDelivery, placeId, placeNameFree, note, confirmNextMonth, mistoZavozu, wantTap, tapReservedEarlyId } = koncept;
    const deliveryInFutureMonth = !!deliveryDate && deliveryDate.slice(0, 7) > businessDateISO().slice(0, 7);
    const selhalo = (text: string): VysledekUlozeni => { if (zFormulare) setErr(text); return { stav: 'chyba', text }; };
    if (zFormulare) setErr(null);
    // 📝 Pokud uživatel napsal objednávku textem, ale tabulka je prázdná,
    // rozparsuj text automaticky při vytvoření objednávky.
    let rows = beerRows;
    if (manualText.trim()) {
      const parsed = parseOrderText(manualText, beers, packages, aliasMap);
      if (parsed.length) {
        rows = [...beerRows];
        let cursor = 0;
        for (const p of parsed) {
          while (cursor < rows.length && (rows[cursor].beerId || rows[cursor].pkgId || rows[cursor].qty)) cursor++;
          if (cursor >= rows.length) rows.push(novyRadek());
          rows[cursor] = {
            ...rows[cursor],
            beerId: p.beer_id ?? '',
            pkgId: p.package_id ?? '',
            qty: p.quantity != null ? String(p.quantity) : '',
            placeId: '',
            placeNameFree: '',
          };
          cursor++;
        }
      }
    }
    const filled = rows.filter((r) => r.beerId && r.pkgId && Number(r.qty) > 0);
    // Upomínky níž se skládají z toho, co se opravdu ukládá (i z rozparsovaného textu).
    const filledBeerRows = filled;
    if (!filled.length) return selhalo('Vyplň alespoň jednu položku (pivo, obal, množství) nebo napiš objednávku textem výše.');
    if (deliveryInFutureMonth && !confirmNextMonth) return selhalo('Potvrď zaškrtnutím výše, že závoz spadá do jiného měsíce, nebo uprav datum závozu.');
    // Závoz v minulém týdnu je skoro vždycky omyl (29. 9. 2026).
    if (jeVMinulemTydnu(deliveryDate, businessDateISO())
      && !(await potvrd(`Závoz ${datumKratce(deliveryDate)} je v MINULÉM týdnu. Opravdu tam objednávku uložit?`))) {
      // Člověk to sám odmítl — ve formuláři se nic neukazuje, průvodce text zobrazí.
      return { stav: 'chyba', text: 'Nic se neuložilo — závoz v minulém týdnu jsi nepotvrdil.' };
    }
    setSaving(true);
    // Datum objednávky = dnešek v okamžiku uložení. „Bez závozu" bez vybraného
    // dne odchází ten den (lib/bezZavozu.ts) — jinak by se ze skladu odečetla
    // až v pátek. Se závozem bez vybraného dne platí výchozí den odběratele
    // (středa, lib/denZavozu.ts) — pro každého odběratele zvlášť.
    const datumObjednavky = businessDateISO();
    const zavozPro = (g: { resolvedPlaceId: string | null; resolvedName: string | null }) => denZavozuProUlozeni({
      bezZavozu: noDelivery, den: deliveryDay, datum: deliveryDate, datumObjednavky,
      vychoziDen: vychoziDenZavozu(places, g.resolvedPlaceId, g.resolvedName),
    });

    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    // Group items by target place (if item specifies custom place, use it; otherwise use global form place)
    const groups = new Map<string, { resolvedPlaceId: string | null; resolvedName: string | null; rows: typeof filled }>();

    for (const r of filled) {
      const itemPlaceId = r.placeId !== undefined && r.placeId !== '' ? r.placeId : placeId;
      const itemPlaceName = r.placeNameFree !== undefined && r.placeNameFree !== '' ? r.placeNameFree : placeNameFree;

      let resolvedPlaceId = itemPlaceId || null;
      let resolvedName = itemPlaceId ? (places.find((p) => p.id === itemPlaceId)?.name ?? itemPlaceName.trim()) : itemPlaceName.trim();

      if (!itemPlaceId && resolvedName) {
        const existing = places.find((p) => norm(p.name) === norm(resolvedName));
        if (existing) {
          resolvedPlaceId = existing.id;
          resolvedName = existing.name;
        }
      }

      const key = resolvedPlaceId ? `id:${resolvedPlaceId}` : `name:${resolvedName.toLowerCase()}`;
      if (!groups.has(key)) {
        groups.set(key, { resolvedPlaceId, resolvedName: resolvedName || null, rows: [] });
      }
      groups.get(key)!.rows.push(r);
    }

    // 🔁 Zdvojená objednávka (lib/duplicityObjednavek.ts) — PŘED vytvořením
    // jakékoli objednávky, ať se při víc odběratelích nezaloží jen část. Ruční
    // zadání se dřív nekontrolovalo vůbec: Restaurace na 11. 10. se zadala
    // dvakrát (podruhé zpětně 13. 10.) a sklad se odepsal dvakrát. Nic se
    // nezakazuje — jen se zeptá a výchozí odpověď je „nezakládat".
    for (const group of groups.values()) {
      const shody = await najdiDuplicitniObjednavky({
        placeId: group.resolvedPlaceId,
        placeName: group.resolvedName,
        orderDate: datumObjednavky,
        deliveryDate: zavozPro(group).datum,
        radky: group.rows.map((r) => ({ beerId: r.beerId, pkgId: r.pkgId, qty: Number(r.qty) })),
      });
      if (shody?.length && (await zeptejSeNaDuplicitu(shody, nazvyZKatalogu(beers, packages))) !== 'presto') {
        setSaving(false);
        return selhalo(`Nic se neuložilo — ${group.resolvedName || 'odběratel'} už má podobnou objednávku. Zkontroluj ji v seznamu, nebo ulož znovu a potvrď „Přesto vytvořit".`);
      }
    }

    // Keep track of the first created order ID for tap reservation
    let firstOrderId: string | undefined;
    let firstPlaceName: string | undefined;
    let firstOrderItems: { beer_name: string | null; package_label: string | null; quantity: number }[] | undefined;
    let firstZavoz: { den: string | null; datum: string | null } | undefined;

    try {
      for (const group of groups.values()) {
        let pId = group.resolvedPlaceId;
        if (!pId && group.resolvedName) {
          const place = await getOrCreatePlace(group.resolvedName, places);
          if (place) pId = place.id;
        }

        const zavoz = zavozPro(group);
        if (!firstZavoz) firstZavoz = zavoz;
        const { data: order, error } = await supabase.from('orders').insert({
          order_date: datumObjednavky, place_id: pId, place_name: group.resolvedName || null,
          source: 'rucne', status: 'nova', delivery_day: zavoz.den,
          delivery_date: zavoz.datum,
          is_prepared: false, is_packaged: false, note: note.trim() || null,
          no_delivery: noDelivery,
          // Sloupec existuje až po migraci 20261231450000; bez zvoleného místa se do dotazu vůbec nedává.
          ...(mistoZavozu ? { misto_zavozu: mistoZavozu } : {}),
        }).select().single();
        if (error) throw new Error(error.message);
        oznacVlastniObjednavku(order.id);

        if (!firstOrderId) {
          firstOrderId = order.id;
          firstPlaceName = group.resolvedName || undefined;
        }

        const itemRows = seradVkladanePolozky(group.rows.map((r) => {
          const beer = beers.find((b) => b.id === r.beerId);
          const pkg = packages.find((p) => p.id === r.pkgId);
          return { order_id: order.id, beer_id: r.beerId, beer_name: beer?.name ?? null, package_id: r.pkgId, package_label: pkg?.label ?? null, quantity: Number(r.qty) };
        }), packages, beers);

        const { error: itemErr } = await supabase.from('order_items').insert(itemRows);
        if (itemErr) throw new Error(itemErr.message);

        if (!firstOrderItems) firstOrderItems = itemRows;
      }

      // 📤 Volitelné odeslání shrnutí (jen první vytvořené objednávky, pokud
      // se odesílá víc odběratelů najednou) přes WhatsApp — otevře appku
      // WhatsApp s předvyplněnou zprávou, uživatel jen vybere kam poslat.
      if (sendWhatsApp && firstOrderItems) {
        shareOrderToWhatsApp(
          { place_name: firstPlaceName || null, order_date: datumObjednavky, delivery_day: firstZavoz?.den ?? null, delivery_date: firstZavoz?.datum ?? null, note: note.trim() || null },
          firstOrderItems
        );
      }

      // Upomínka 48 hodin předem — ale JEN na závoz v příštím týdnu a dál.
      // Na závoz v probíhajícím týdnu upomínka nedává smysl: ten je vidět
      // v Objednávkách, v Závozu i v přehledu Dnešek a další hlášení z toho
      // dělá jen šum, který se odklikává bez čtení.
      const zavozTentoTyden = !!deliveryDate && isoWeekKey(deliveryDate) === isoWeekKey(businessDateISO());
      if (deliveryDate && !zavozTentoTyden) {
        try {
          const reminderDate = new Date(deliveryDate + 'T09:00:00');
          reminderDate.setDate(reminderDate.getDate() - 2); // 48 hodin předem
          const reminderDateTime = reminderDate.toISOString().slice(0, 16);
          const placeName = placeNameFree || places.find(p => p.id === placeId)?.name || 'Neznámý odběratel';
          const itemsSummary = poradiRadkuZadavani(filledBeerRows, packages, beers).map(r => {
            const beer = beers.find(b => b.id === r.beerId);
            const pkg = packages.find(p => p.id === r.pkgId);
            return `${beer?.name ?? '?'} ${pkg?.volume_l ?? '?'}L × ${r.qty}ks`;
          }).join(', ');
          await createReminder({
            title: `Závoz: ${placeName}`,
            note: `Objednávka na ${deliveryDate}\n${itemsSummary}${note ? `\nPoznámka: ${note}` : ''}`,
            date_time: reminderDateTime,
            target_role: 'all',
            display_mode: 'both',
            created_by: 'Systém (Objednávky)',
          });
        } catch (reminderErr) {
          // Tichá chyba — upomínka není kritická
          console.warn('Nepodařilo se vytvořit upomínku:', reminderErr);
        }
      }

      // 📅 UPOZORNĚNÍ NA ZAČÁTKU TÝDNE — když je objednávka na termín v BUDOUCÍM
      // týdnu (např. 25.8.), upozorníme na začátku toho týdne (pondělí 9:00),
      // že v něm proběhne závoz. Objednávka se jinak řadí už podle delivery_date
      // do správného týdne (25.8. = týden 25.8.), ne do aktuálního.
      if (deliveryDate) {
        try {
          const dT = new Date(deliveryDate + 'T00:00:00Z');
          if (!isNaN(dT.getTime())) {
            // Pondělí = začátek ISO týdne
            const dow = (dT.getUTCDay() + 6) % 7; // 0=pondělí
            const mondayMs = dT.getTime() - dow * 86400000;
            const startOfWeek = new Date(mondayMs);
            const startOfWeekIso = startOfWeek.toISOString().slice(0, 10);
            // Začátek týdne procesní nový (budoucí) vs dnes (místní den)
            const todayLocal = new Date();
            const todayStart = new Date(Date.UTC(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate()));
            if (startOfWeekIso > todayStart.toISOString().slice(0, 10)) {
              const existing = getLocalReminders();
              const already = existing.some((r) =>
                (r.title || '').includes('Závoz tento týden') && (r.note || '').includes(`týden ${startOfWeekIso}`)
              );
              if (!already) {
                const placeNameWk = placeNameFree || places.find((p) => p.id === placeId)?.name || 'Neznámý odběratel';
                const itemsSummaryWk = poradiRadkuZadavani(filledBeerRows, packages, beers).map((r) => {
                  const beer = beers.find((b) => b.id === r.beerId);
                  const pkg = packages.find((p) => p.id === r.pkgId);
                  return `${beer?.name ?? '?'} ${pkg?.volume_l ?? '?'}L × ${r.qty}ks`;
                }).join(', ');
                await createReminder({
                  title: `Závoz tento týden: ${placeNameWk}`,
                  note: `Závoz proběhne v týdnu od ${startOfWeekIso} (datum: ${deliveryDate}).\n${itemsSummaryWk}${note ? `\nPoznámka: ${note}` : ''}`,
                  date_time: `${startOfWeekIso}T09:00`,
                  target_role: 'all',
                  display_mode: 'both',
                  created_by: 'Systém (Objednávky)',
                });
              }
            }
          }
        } catch (weekReminderErr) {
          // Tichá chyba — upomínka není kritická
          console.warn('Nepodařilo se vytvořit týdenní upomínku:', weekReminderErr);
        }
      }

      // 🚰 Výčep — zaškrtnuto „Půjčení výčepu" nebo zmínka v poznámce
      const trimmedNote = note.trim();
      const isVycepMentioned = isTapMentioned(trimmedNote);
      if ((wantTap || isVycepMentioned) && firstOrderId) {
        if (tapReservedEarlyId) {
          // Rezervace byla potvrzena už před uložením — jen ji propojíme s objednávkou
          const chybaVazby = await propojRezervaciSObjednavkou(tapReservedEarlyId, firstOrderId);
          if (chybaVazby) chyba('Rezervaci výčepu se nepodařilo navázat na objednávku: ' + chybaVazby);
          finishOrderForm(zFormulare);
          return { stav: 'ulozeno' };
        }
        const zakaznikVycepu = firstPlaceName || placeNameFree || places.find(p => p.id === placeId)?.name || '';
        if (!zFormulare) {
          // Průvodce má vlastní okno: datum závozu a druh výčepu z JEHO poznámky
          // (starý formulář pod ním je prázdný). Po zavření se jen načtou data —
          // rozepsané ve formuláři zůstává.
          void otevriVycepZPruvodce({ zakaznik: zakaznikVycepu, datum: firstZavoz?.datum ?? datumObjednavky, poznamka: note, orderId: firstOrderId })
            .then(() => finishOrderForm(false));
          return { stav: 'ulozeno' };
        }
        setTapModalOrderId(firstOrderId);
        setTapModalCustomer(zakaznikVycepu);
        setTapModalAfterSave(true);
        setShowTapModal(true);
        setSaving(false);
        return { stav: 'ulozeno' }; // Stop — modal will handle the rest
      }

      // Bez výčepu — dokončíme normálně
      finishOrderForm(zFormulare);
      return { stav: 'ulozeno' };
    } catch (err: any) {
      return selhalo(err.message ?? 'Chyba při vytváření objednávky');
    } finally {
      if (!showTapModal) setSaving(false);
    }
  }

  /**
   * Dokončí zadání po vytvoření objednávky (znovu načte data). Formulář se
   * vyčistí jen po uložení z formuláře — rozepsané tam po uložení z průvodce zůstává.
   */
  function finishOrderForm(zFormulare = true) {
    if (zFormulare) {
      setBeerRows(Array.from({ length: 4 }, () => novyRadek()));
      setNote(''); setDeliveryDate(''); setDeliveryDay(''); setErr(null);
      setFlash(true); zhasniFlash(800);
      setWeekKey(isoWeekKey(deliveryDate || businessDateISO()));
      setWantTap(false); setTapReservedEarlyId(null);
    }
    setSaving(false);
    load();
  }

  /** Called after tap reservation modal is confirmed or skipped */
  function handleTapModalDone() {
    setShowTapModal(false);
    setTapModalOrderId(undefined);
    setDatumProVycep(null);
    // Okno otevřené ze zaškrtávacího pole „Půjčení výčepu" před uložením —
    // jen ho zavřeme a necháme formulář nedotčený.
    if (!tapModalAfterSave) return;
    setTapModalAfterSave(false);
    // Okno otevřené po uložení objednávky — dokončíme tok vytvoření.
    finishOrderForm();
  }

  async function updateDeliveryDay(o: Order, day: string) {
    // ⚠️ S dnem se musí posunout i DATUM. `delivery_day` a `delivery_date`
    // popisují tutéž věc a dřív se tady měnil jen den — takže si obě pole
    // mohla odporovat. Plán stáčení se řídí dnem, ale filtr týdne, Závoz
    // a přehledy datem: objednávka přehozená ze středy na úterý pak byla
    // v plánu na úterý a v datu pořád na středě.
    const patch: Record<string, unknown> = { delivery_day: day || null };
    // Den v AKTUÁLNÍM týdnu (objednávka z minulého týdne se přesune sem,
    // na budoucí týden zůstane) — lib/keggingPlan.ts datumProDenObjednavky.
    const noveDatum = day ? datumProDenObjednavky(day, o.delivery_date || o.order_date, businessDateISO()) : null;
    if (noveDatum) patch.delivery_date = noveDatum;
    // „Bez" a dny jsou v řádku Závoz jedna volba: vybraný den u objednávky bez
    // závozu znamená, že ten den pojede závozem.
    if (day && jeBezZavozu(o)) patch.no_delivery = false;
    await supabase.from('orders').update(patch).eq('id', o.id);
    setOrders((arr) => arr.map((x) => x.id === o.id ? { ...x, ...patch } as Order : x));
  }

  // 🚚❌ Tlačítko „Bez" na kartě (23. 11. 2026): přepne bez závozu u hotové
  // objednávky — do té doby to šlo nastavit jen při ručním zadání a pak už ne.
  // Mění se JEN příznak: den ani datum zůstávají, takže se odpočet ze skladu
  // nehýbe (databázové triggery na tenhle sloupec nereagují).
  async function prepniBezZavozu(o: Order) {
    const bez = !jeBezZavozu(o);
    // Nejdřív se překreslí, pak se ukládá (jako toggleFlag níž).
    setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, no_delivery: bez } : x)));
    const { error } = await supabase.from('orders').update({ no_delivery: bez }).eq('id', o.id);
    if (error) {
      setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, no_delivery: !bez } : x)));
      chyba('Nepovedlo se uložit: ' + error.message);
    }
  }
  // ↩️ Zrušit objednávky, které už jsou odepsané ze skladu: odpočet zůstane
  // (uzavřený týden), kusy se vrátí na sklad DNEŠNÍM dnem jako vrácení přes
  // formulář, objednávka → storno (lib/zruseniObjednavky.ts, 29. 9. 2026).
  // Vrací počet takto zrušených objednávek, null = žádná nebyla odepsaná.
  const zrusSVracenim = (vybrane: Order[], sePtat: boolean) => zrusOdepsaneSVracenim(vybrane, items, sePtat);

  // 🚚 1. / 2. závoz toho dne (29. 9. 2026: „dej ten druhý závoz i na objednávkách").
  async function updateZavoz(o: Order, cislo: number) {
    const { error } = await supabase.from('orders').update({ zavoz_cislo: cislo }).eq('id', o.id);
    if (error) { chyba('Závoz se nepodařilo změnit: ' + error.message); return; }
    setOrders((arr) => arr.map((x) => (x.id === o.id ? { ...x, zavoz_cislo: cislo } : x)));
  }

  async function setStatus(o: Order, status: string) {
    if (status === 'storno') {
      const zruseno = await zrusSVracenim([o], true);
      if (zruseno !== null) { load(); return; }
    }
    // Přes RPC, aby se při stornu zároveň uklidil odpočet závozu. Ten se
    // dělá automaticky v 1:00 ráno v den závozu — když odběratel objednávku
    // dopoledne zruší, odpočet dřív zůstal navždy a sklad byl trvale nižší
    // o zrušené sudy (v inventuře pak nevysvětlitelný přebytek).
    // Obojí v jedné transakci, takže nemůže nastat půl na půl.
    const { error } = await supabase.rpc('set_order_status', {
      p_order_id: o.id,
      p_status: status,
    });
    if (error) {
      setErr(`Změna stavu se nepovedla: ${error.message}`);
      return;
    }
    load();
  }
  async function toggleFlag(o: Order, key: 'is_prepared' | 'is_packaged' | 'is_delivered') {
    const patch: Record<string, unknown> = { [key]: !o[key] };
    if (key === 'is_delivered') patch.delivered_at = !o[key] ? new Date().toISOString() : null;
    const puvodni: Record<string, unknown> = { [key]: o[key] };
    if (key === 'is_delivered') puvodni.delivered_at = o.delivered_at;
    // Nejdřív se překreslí, pak se ukládá — na slabém signálu by klepnutí čekalo
    // na server (až 10 s) a vypadalo, že neprošlo. Zpátky se vrací jen když
    // server zápis odmítne; výpadek signálu řeší fronta v telefonu.
    setOrders((arr) => arr.map((x) => x.id === o.id ? { ...x, ...patch } as Order : x));
    const { error } = await supabase.from('orders').update(patch).eq('id', o.id);
    if (error) {
      setOrders((arr) => arr.map((x) => x.id === o.id ? { ...x, ...puvodni } as Order : x));
      chyba('Nepovedlo se uložit: ' + error.message);
    }
  }

  function toggleItemFlag(o: Order, it: OrderItem, key: 'is_bottled' | 'is_prepared') {
    // Nejdřív se překreslí, pak se ukládá; u „připraveno" se podle položek
    // přepíše i příznak celé objednávky (lib/useOdskrtavani.ts).
    void nastavPriznak([{ orderId: o.id, itemId: it.id }], key, !it[key]);

    // ⛔ „Stočeno" JEN odškrtne položku. Do 18. 9. 2026 tím appka rovnou
    // zakládala záznam ve stáčení KEG — a ve stáčení se pak objevila várka,
    // o které stáčeč nevěděl (ptal se na to 12. i 18. 9.). Zrušeno na pokyn
    // majitele: „appka nesmí přidávat stáčení, objednávky, nebo odepisovat
    // bez jasného povelu." Stáčení se zapisuje v KEG → Začátek stáčení.
  }

  async function del(id: string) {
    if (!(await potvrd('Smazat objednávku?'))) return;
    // Už odepsaná ze skladu → nemazat (změnil by se uzavřený týden), ale
    // zrušit a vrátit kusy dnešním dnem (29. 9. 2026).
    const objednavka = orders.find((x) => x.id === id);
    if (objednavka) {
      const zruseno = await zrusSVracenim([objednavka], true);
      if (zruseno !== null) { load(); return; }
    }
    const chybaMazani = await smazObjednavky([id]);
    if (chybaMazani) { chyba('Smazání se nepodařilo: ' + chybaMazani); return; }
    load();
  }

  const [zavozOnly, setZavozOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [deliveryDayFilter, setDeliveryDayFilter] = useState<string>('all');

  // 🔎 Přišli jsme z rychlého hledání („Maneo" → jeho objednávky).
  // Kromě textu se musí uvolnit i ostatní filtry a rozsah času na „vše" —
  // jinak by hledaný odběratel vypadal, že žádné objednávky nemá, protože
  // výchozí pohled je jen tenhle týden a to je nejčastější případ, kdy se
  // hledá objednávka starší.
  function nastavHledani(text: string) {
    setSearchText(text);
    setStatusFilter('');
    setDeliveryDayFilter('all');
    setItemFilterBeerId(null);
    setItemFilterPackageId(null);
    setPackageKindFilter('all');
    setZavozOnly(false);
    setOverdueOnly(false);
    setTimeScope('all');
  }
  useEffect(() => {
    const text = consumeOrdersHledani();
    if (text) nastavHledani(text);
     
  }, []);
  // Pro případ, že obrazovka UŽ je otevřená (hledání spuštěné z Objednávek) —
  // mount efekt výše se znovu nespustí.
  useEffect(() => {
    const naHledani = (e: Event) => {
      consumeOrdersHledani();
      const text = (e as CustomEvent).detail;
      if (typeof text === 'string' && text) nastavHledani(text);
    };
    window.addEventListener(ORDERS_HLEDANI_EVENT, naHledani);
    return () => window.removeEventListener(ORDERS_HLEDANI_EVENT, naHledani);
     
  }, []);
  const [groupByDay, setGroupByDay] = useState(false);
  // 📋 Karty, nebo tabulka (17. 10. 2026: „vyzkoušej přehled objednávek jako tabulku“); pamatuje se v telefonu.
  const [zobrazeni, setZobrazeni] = useState<'karty' | 'tabulka'>(() => (nactiJson<string>('objednavky_zobrazeni_v1', 'karty') === 'tabulka' ? 'tabulka' : 'karty'));
  useEffect(() => { ulozJson('objednavky_zobrazeni_v1', zobrazeni); }, [zobrazeni]);
  // Na telefonu jsou filtry pod hledáním schované, dokud se na ně neklepne.
  const [filtryOtevrene, setFiltryOtevrene] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  function norm(s: string): string {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  // Jedna položka objednávky vyhovuje AKTUÁLNÍ KOMBINACI filtrů obalu a druhu
  // piva zároveň (ne každý filtr zvlášť přes celou objednávku) — takže při
  // zadání obalu I piva se vyfiltrují jen objednávky, které mají DANÝ druh
  // piva v DANÉM obalu na stejném řádku, ne kteroukoli kombinaci napříč
  // různými řádky objednávky.
  function matchesItemFilters(item: OrderItem): boolean {
    // Pivo a obal rozhoduje lib/polozkovyFiltr.ts (stejná identita jako chipy a „Co naložit").
    if (!vyhovujePolozka(item, filtrPivaAObalu, packages)) return false;
    return polozkaVyhovujeDruhu(item);
  }
  // Sudy / petky / lahve rozhoduje lib/druhObalu.ts nad `skupinaObalu()`.
  // Dřív se tu porovnával jen label na „keg"/„sud" a všechno ostatní byla
  // jedna hromada, takže petky nešly oddělit od skla (převzato z PR #32).
  function polozkaVyhovujeDruhu(item: OrderItem): boolean {
    if (packageKindFilter === 'all') return true;
    return vyhovujeDruhu(packages.find((p) => p.id === item.package_id), packageKindFilter);
  }
  // 🔎 Pivo a konkrétní obal jako chipy (majitel 8. 12. 2026: „v objednávkách musím filtrovat jednotlivý obaly
  // nebo piva") — stav zůstává v itemFilterBeerId / itemFilterPackageId, chipy ho jen čtou a zapisují.
  const filtrPivaAObalu = useMemo<FiltrPolozek>(
    () => ({ pivo: itemFilterBeerId, obal: itemFilterPackageId, odberatel: null }),
    [itemFilterBeerId, itemFilterPackageId],
  );
  // Jestli je aktivní filtr piva/obalu/druhu (stejná podmínka jako
  // u searchedFiltered níž). Objednávka se do seznamu pustí celá, jakmile
  // jí vyhoví jeden řádek — karta pak dostane matchesItemFilters a schová
  // řádky, které nevyhoví. Z provozu 9. 9. 2026: „dal jsem filtr na sudy KEG
  // a stejně tam vidím objednávky na PET 1l" (převzato z PR #37).
  const polozkovyFiltrAktivni = !!(itemFilterBeerId || itemFilterPackageId || packageKindFilter !== 'all');

  // Objednávky po všech filtrech KROMĚ piva a konkrétního obalu — z nich se skládá nabídka chipů, ať ukazuje
  // jen to, co v právě viditelném opravdu je (lib/polozkovyFiltr.ts).
  const bezVyberuPivaAObalu = useMemo(() => {
    const q = norm(searchText);
    const dnes = businessDateISO();
    // Hledání textem prohledá VŠECHNY objednávky, ne jen ty ve zvoleném
    // období (týden/měsíc) — z provozu 15. 9. 2026: „ať to hledá všechny
    // objednávky toho odběratele". Bez textu se chová jako dřív (jen `filtered`).
    const zaklad = q ? orders : filtered;
    return zaklad.filter((o) => {
      if (zavozOnly && o.is_delivered) return false;
      // Stejná podmínka jako řádek „nevyřízené objednávky po termínu" v Dnesek.tsx.
      if (overdueOnly && (o.is_delivered || o.status !== 'nova' || !o.delivery_date || o.delivery_date > dnes)) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (deliveryDayFilter !== 'all') {
        if (deliveryDayFilter === FILTR_BEZ_ZAVOZU) { if (!jeBezZavozu(o)) return false; }
        else if (deliveryDayFilter === '_none') { if (o.delivery_day) return false; }
        else if (o.delivery_day !== deliveryDayFilter) return false;
      }
      const its = items[o.id] ?? [];
      // Druh obalu (sudy / petky / lahve) je filtr položek — objednávka bez takové položky se neukazuje.
      if (packageKindFilter !== 'all' && !its.some(polozkaVyhovujeDruhu)) return false;

      if (q) {
        const placeMatch = norm(o.place_name ?? '').includes(q);
        const beerMatch = its.some((i) => norm(i.beer_name ?? '').includes(q));
        const noteMatch = norm(o.note ?? '').includes(q);
        if (!placeMatch && !beerMatch && !noteMatch) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, orders, zavozOnly, overdueOnly, statusFilter, deliveryDayFilter, searchText, items, packageKindFilter, packages]);

  // Pivo + obal se vyhodnocují SPOLEČNĚ na jedné položce (viz matchesItemFilters výše).
  const searchedFiltered = useMemo(
    () => (itemFilterBeerId || itemFilterPackageId ? bezVyberuPivaAObalu.filter((o) => (items[o.id] ?? []).some(matchesItemFilters)) : bezVyberuPivaAObalu),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bezVyberuPivaAObalu, items, itemFilterBeerId, itemFilterPackageId, packageKindFilter, packages],
  );

  const chipyFiltru = useMemo(
    () => sestavChipy({
      objednavky: bezVyberuPivaAObalu,
      polozky: (id) => (items[id] ?? []).filter(polozkaVyhovujeDruhu),
      f: filtrPivaAObalu, piva: beers, obaly: packages, odberatele: places,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bezVyberuPivaAObalu, items, filtrPivaAObalu, packageKindFilter, beers, packages, places],
  );

  // 🔢 Souhrn nahoře: kolik kusů je v tom, co je právě vidět — s filtrem piva/obalu jen
  // vyhovující položky. Zadání 20. 10. 2026: „ať je líp vidět počet i nahoře celkový,
  // když filtruji konkrétní obal nebo den."
  const souhrnZobrazenych = useMemo(() => {
    let kusu = 0;
    const poObalech = new Map<string, { label: string; kusu: number }>();
    searchedFiltered.forEach((o) => {
      (items[o.id] ?? []).forEach((i) => {
        if (polozkovyFiltrAktivni && !matchesItemFilters(i)) return;
        const q = Number(i.quantity) || 0;
        kusu += q;
        const pkg = packages.find((p) => p.id === i.package_id);
        const key = i.package_id ?? '?';
        const prev = poObalech.get(key) ?? { label: pkg ? formatPackageLabel(pkg.label) : (i.package_label ?? '?'), kusu: 0 };
        prev.kusu += q;
        poObalech.set(key, prev);
      });
    });
    return { kusu, objednavek: searchedFiltered.length, poObalech: [...poObalech.values()].sort((a, b) => b.kusu - a.kusu) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchedFiltered, items, packages, polozkovyFiltrAktivni, itemFilterBeerId, itemFilterPackageId, packageKindFilter]);

  // 🧮 Záložka „Celkem“ — souhrn objednaného množství podle varianty (pivo + obal)
  // v aktuálně zvoleném rozsahu (týden / měsíc / vše). Storno se nepočítá.
  const variantTotals = useMemo(() => computeVariantTotals(filtered, items), [filtered, items]);

  // 🚚❌ Objednávky bez závozu stojí ve vlastní skupině NA KONCI seznamu
  // (23. 11. 2026, majitel k návrhu: „A a C") — nahoře zůstane to, co se veze.
  const podleZavozu = useMemo(() => rozdelPodleZavozu(searchedFiltered), [searchedFiltered]);

  const groupedByDay = useMemo(() => {
    if (!groupByDay) return null;
    const map = new Map<string, Order[]>();
    podleZavozu.seZavozem.forEach((o) => {
      const key = o.delivery_day || '_none';
      (map.get(key) ?? map.set(key, []).get(key)!).push(o);
    });
    const order = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne', '_none'];
    return order.filter((k) => map.has(k)).map((k) => ({ key: k, orders: map.get(k)! }));
  }, [groupByDay, podleZavozu]);

  // 📋 Karta objednávky + její otevřený detail — jedna věc pro seznam karet i pro tabulku
  // (components/objednavky/OrderTabulka.tsx rozbaluje pod řádkem právě tohle, ať se žádná funkce neztratí).
  function kartaObjednavky(o: Order) {
    return (
      <div key={o.id} id={`objednavka-${o.id}`} className="space-y-3">
        <OrderCard o={o} items={items[o.id] ?? []} stockRemainingForOrder={stockRemainingForOrder} nadPocetMalychSudu={maleSudy.nadPoPolozce} sudyPoPolozce={maleSudy.poPolozce}
          selected={selectedIds.has(o.id)} onToggleSelect={() => toggleSelect(o.id)}
          onClick={() => openDetail(o)} onToggleFlag={toggleFlag} onToggleItemFlag={toggleItemFlag} onUpdateDeliveryDay={updateDeliveryDay} onUpdateZavoz={updateZavoz}
          onPrepniBezZavozu={prepniBezZavozu}
          onSetStatus={setStatus} onDelete={del} onEdit={setEditOrder} onSplit={setSplitOrder} beers={beers} packages={packages} places={places}
          activeBeerId={itemFilterBeerId} activePackageId={itemFilterPackageId}
          onVratitPivo={setVratitObjednavka} vracenoZaznamy={vraceniPodleObjednavky[o.id]}
          itemMatchesFilter={polozkovyFiltrAktivni ? matchesItemFilters : undefined} />
        {detail?.id === o.id && (
          <div id="order-detail-card" className="scroll-mt-6 animate-scale-in pl-2 sm:pl-4 border-l-4 border-amber-500">
            <OrderDetail
              order={detail}
              items={items[detail.id] ?? []}
              beers={beers}
              packages={packages}
              places={places}
              priceList={priceList}
              remaining={stockRemainingForOrder(detail)}
              onClose={() => setDetail(null)}
              onChanged={load}
              onSplit={setSplitOrder}
              onToggleFlag={toggleFlag}
              onToggleItemFlag={toggleItemFlag}
              onImportImage={(o) => { setDetail(null); setImportTarget(o); setShowImport(true); }}
              setItems={setItems}
              setPage={setPage}
              allOrders={orders}
              allItems={items}
              weekKey={weekKey}
              setWeekKey={setWeekKey}
            />
          </div>
        )}
      </div>
    );
  }

  // Jeden úsek seznamu (den, „se závozem", „bez závozu") v právě zvoleném zobrazení.
  function seznamObjednavek(usek: Order[]) {
    return zobrazeni === 'tabulka'
      ? <OrderTabulka objednavky={usek} items={items} beers={beers} packages={packages} places={places} selectedIds={selectedIds} onToggleSelect={toggleSelect}
          stockRemainingForOrder={stockRemainingForOrder} otevrenaId={detail?.id ?? null} renderKarta={kartaObjednavky} itemMatchesFilter={polozkovyFiltrAktivni ? matchesItemFilters : undefined} />
      : usek.map((o) => kartaObjednavky(o));
  }

  // ---- Hromadné akce ----
  function toggleSelect(id: string) {
    setSelectedIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function selectAll() {
    setSelectedIds(new Set(searchedFiltered.map((o) => o.id)));
  }
  function clearSelection() { setSelectedIds(new Set()); }
  async function bulkSetStatus(status: string) {
    if (!selectedIds.size) return;
    // Přes RPC po jedné, stejně jako setStatus(). Hromadný UPDATE měnil jen
    // stav a při stornu nechával odpočet zavozu ležet — sklad pak zůstal
    // trvale nižší o zrušené zboží a v inventuře z toho byl nevysvětlitelný
    // přebytek. Hromadné RPC neexistuje a objednávek je málo, takže smyčka.
    let ids = [...selectedIds];
    // Storno u už odepsaných: vrácení dnešním dnem, odpočet zůstane.
    if (status === 'storno') {
      const { data: odpocty } = await nactiOdpocty(ids);
      const odepsane = new Set(odpocty.map((d) => d.order_id));
      if (odepsane.size > 0) {
        const zruseno = await zrusSVracenim(orders.filter((x) => odepsane.has(x.id)), true);
        if (!zruseno) { load(); return; }
        ids = ids.filter((x) => !odepsane.has(x));
      }
    }
    const nepovedlo: string[] = [];
    for (const id of ids) {
      const { error } = await supabase.rpc('set_order_status', { p_order_id: id, p_status: status });
      if (error) nepovedlo.push(error.message);
    }
    if (nepovedlo.length) setErr(`Změna stavu se nepovedla u ${nepovedlo.length} objednávek: ${nepovedlo[0]}`);
    clearSelection(); load();
  }
  async function bulkToggleFlag(key: 'is_prepared' | 'is_packaged' | 'is_delivered') {
    if (!selectedIds.size) return;
    const patch: Record<string, unknown> = { [key]: true };
    if (key === 'is_delivered') patch.delivered_at = new Date().toISOString();
    await supabase.from('orders').update(patch).in('id', [...selectedIds]);
    clearSelection(); load();
  }
  // 🔗 Sloučí vybrané objednávky TÉHOŽ odběratele do nejstarší z nich (stejné
  // pivo + obal se sečte), ostatní smaže. Když něco nesedí (jiný odběratel,
  // rozpracované objednávky, různé dny závozu), řekne proč a nic nezmění.
  async function slucVybrane() {
    const ids = [...selectedIds];
    if (ids.length < 2) return;
    const vybrane = orders.filter((x) => ids.includes(x.id));
    const navrh = navrhSlouceni(
      vybrane as any,
      Object.fromEntries(ids.map((id) => [id, (items[id] ?? []) as any])),
    );
    if (!navrh.ok) { chyba(navrh.duvod); return; }
    const { data: odpocty, chyba: chybaOdpoctu } = await nactiOdpocty(ids);
    if (chybaOdpoctu) { chyba('Odpočty ze skladu se nepodařilo načíst: ' + chybaOdpoctu); return; }
    if (odpocty.length > 0) { chyba('Některá z objednávek je už odepsaná ze skladu — takovou sloučit nejde.'); return; }
    if (!(await potvrd(`Sloučit: ${navrh.popis}?\n\nOstatní objednávky se smažou, jejich položky zůstanou v té nejstarší.`))) return;
    const { error: chybaRpc } = await supabase.rpc('replace_order_with_items', {
      p_order_id: navrh.cilId, p_order: navrh.hlavicka, p_items: navrh.polozky,
    });
    if (chybaRpc) { chyba('Sloučení se nepovedlo: ' + chybaRpc.message); load(); return; }
    const chybaMazani = await smazObjednavky(navrh.kSmazani);
    if (chybaMazani) {
      chyba('Položky jsou sloučené, ale ostatní objednávky se nepodařilo smazat: ' + chybaMazani + ' Smaž je ručně, ať se nedoplňují dvakrát.');
      clearSelection(); load(); return;
    }
    uspech('Objednávky sloučeny do jedné.');
    clearSelection(); load();
  }
  async function bulkDelete() {
    if (!selectedIds.size) return;
    if (!(await potvrd(`Smazat ${selectedIds.size} vybraných objednávek?`))) return;
    const ids = [...selectedIds];
    // Odepsané ze skladu se nemažou, ale ruší s vrácením dnešním dnem.
    const vybrane = orders.filter((x) => ids.includes(x.id));
    const { data: odpocty } = await nactiOdpocty(ids);
    const odepsaneIds = new Set(odpocty.map((d) => d.order_id));
    if (odepsaneIds.size > 0) {
      const zruseno = await zrusSVracenim(vybrane.filter((x) => odepsaneIds.has(x.id)), true);
      if (!zruseno) { load(); return; }
    }
    const kMazani = ids.filter((x) => !odepsaneIds.has(x));
    const chybaMazani = await smazObjednavky(kMazani);
    if (chybaMazani) { chyba('Smazání se nepodařilo: ' + chybaMazani); load(); return; }
    clearSelection(); load();
  }

  // ---- Duplikace objednávky ----
  // Dvojklik na „Zopakovat" by založil dvě kopie a sklad by se odečetl dvakrát.
  const kopirujeSe = useRef(false);
  async function duplicateOrder(o: Order) {
    const its = items[o.id] ?? [];
    if (!its.length || kopirujeSe.current) return;
    kopirujeSe.current = true;
    try {
      const today = businessDateISO();
      // 🔁 Kopie, která už existuje (první klepnutí, druhý telefon) — viz
      // lib/duplicityObjednavek.ts. Do porovnání patří i předloha: poslední
      // objednávka odběratele je po prvním klepnutí právě ta čerstvá kopie,
      // takže druhé klepnutí narazí na ni. Kopie objednávky z tohoto týdne
      // se zeptá taky — dvě stejné v jednom týdnu jsou podezřelé.
      const shody = await najdiDuplicitniObjednavky({
        placeId: o.place_id, placeName: o.place_name, orderDate: today, deliveryDate: null,
        radky: its.map((i) => ({ beerId: i.beer_id, pkgId: i.package_id, qty: Number(i.quantity) })),
      });
      if (shody?.length && (await zeptejSeNaDuplicitu(shody, nazvyZKatalogu(beers, packages))) !== 'presto') return;
      // 🚚❌ Kopie objednávky bez závozu (nebo jmenovaného odběratele) je taky bez
      // závozu a odchází dnes — den předlohy by ji poslal až na příští takový den.
      const bezZavozu = jeBezZavozu(o) || jeAutomatickyBezZavozu(o.place_name);
      const { data: newOrder, error } = await supabase.from('orders').insert({
        order_date: today, place_id: o.place_id, place_name: o.place_name,
        source: 'duplikat', status: 'nova', delivery_day: bezZavozu ? null : o.delivery_day,
        delivery_date: null, no_delivery: bezZavozu, is_prepared: false, is_packaged: false, note: o.note,
        // 📍 Kopie jede tam, kam předloha (Radek: Hradec / Praha). Hodnota je v řádku
        // jen po migraci 20261231450000 — do té doby se sloupec neposílá.
        ...(o.misto_zavozu ? { misto_zavozu: o.misto_zavozu } : {}),
      }).select().single();
      if (error || !newOrder) return;
      oznacVlastniObjednavku(newOrder.id);
      const rows = seradVkladanePolozky(its.map((i) => ({
        order_id: newOrder.id, beer_id: i.beer_id, beer_name: i.beer_name,
        package_id: i.package_id, package_label: i.package_label, quantity: i.quantity,
      })), packages, beers);
      await supabase.from('order_items').insert(rows);
      setWeekKey(isoWeekKey(today));
      setFlash(true); zhasniFlash(800);
      load();
    } finally {
      kopirujeSe.current = false;
    }
  }

  /**
   * 🏠 Karta odběratele. Ukáže se jen tehdy, když je ve výběru JEDEN
   * odběratel — tedy typicky po hledání („Maneo") nebo po klepnutí na
   * odběratele v rychlém hledání. Jinak by to byl panel bez obsahu nad
   * seznamem dvaceti hospod.
   *
   * Bere se ze VŠECH objednávek toho odběratele (ne z právě zobrazených),
   * protože rytmus a „co bere" se z jednoho týdne poznat nedá.
   */
  const karta = useMemo(() => {
    const jmena = new Set(
      searchedFiltered.map((o) => (o.place_name ?? '').trim()).filter((x) => x.length > 0),
    );
    if (jmena.size !== 1) return null;
    const jmeno = [...jmena][0];
    const jehoObjednavky = orders.filter((o) => (o.place_name ?? '').trim() === jmeno);
    if (jehoObjednavky.length === 0) return null;
    const jehoPolozky = jehoObjednavky.flatMap((o) => (items[o.id] ?? []).map((i) => ({
      order_id: o.id,
      beer_id: i.beer_id,
      beer_name: i.beer_name,
      package_id: i.package_id,
      package_label: i.package_label,
      quantity: i.quantity,
    })));
    const data = kartaOdberatele(
      jehoObjednavky.map((o) => ({
        id: o.id,
        datum: o.delivery_date || o.order_date,
        status: o.status,
      })),
      jehoPolozky,
      businessDateISO(),
    );
    // Poslední objednávka jako celý řádek — z ní se dělá „to co posledně"
    // a duplikuje se úplně stejně jako klepnutím na kopírování v kartě.
    const posledniRadek = data.posledni
      ? jehoObjednavky.find(
        (o) => o.status !== 'storno' && (o.delivery_date || o.order_date) === data.posledni,
      ) ?? null
      : null;
    return { jmeno, data, posledniRadek };
  }, [searchedFiltered, orders, items]);

  const openDetail = (o: Order) => {
    setDetail(o);
    setTimeout(() => {
      document.getElementById('order-detail-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // 🔗 Proklik odjinud na konkrétní objednávku (openOrderId). Detail card se
  // renderuje jen mezi objednávkami, co projdou filtrem — objednávka z jiného
  // týdne by tak proklikem otevřená být "měla", ale nic by se nezobrazilo.
  // Proto se zároveň zruší týdenní/měsíční omezení (timeScope 'all'), ať je
  // vidět jistě.
  const openedForIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openOrderId || loading || openedForIdRef.current === openOrderId) return;
    const o = orders.find((x) => x.id === openOrderId);
    if (!o) return;
    openedForIdRef.current = openOrderId;
    setTimeScope('all');
    openDetail(o);
  }, [openOrderId, orders, loading]);

  function handleVoiceResult(text: string) {
    const parsedOrder = parseVoiceOrder(text, beers, packages, places, undefined, placeAliasMap);
    const parsed = parsedOrder.items;
    if (!parsed.length && !parsedOrder.placeName) {
      setErr('Nerozpoznal jsem zadnou polozku z hlasu. Zkus to znovu, napr. "hospoda U Zajice 6x jantar 0.5".');
      return;
    }

    let resolvedPlaceId = parsedOrder.placeId;
    let resolvedPlaceName = parsedOrder.placeName;

    // If placeName is present but no placeId, try to find an existing place
    if (!resolvedPlaceId && resolvedPlaceName) {
      const normalizedParsedName = norm(resolvedPlaceName);
      const existingPlace = places.find(p => norm(p.name) === normalizedParsedName);
      if (existingPlace) {
        resolvedPlaceId = existingPlace.id;
        resolvedPlaceName = existingPlace.name;
      }
    }

    setPlaceId(resolvedPlaceId ?? '');
    setPlaceNameFree(resolvedPlaceName ?? '');

    if (parsed.length) {
      setBeerRows((rs) => {
        const next = [...rs];
        let cursor = 0;
        for (const p of parsed) {
          while (cursor < next.length && (next[cursor].beerId || next[cursor].pkgId || next[cursor].qty)) cursor++;
          if (cursor >= next.length) { next.push(novyRadek()); }
          next[cursor] = {
            ...next[cursor],
            beerId: p.beer_id ?? '',
            pkgId: p.package_id ?? '',
            qty: p.quantity != null ? String(p.quantity) : '',
          };
          cursor++;
        }
        return next;
      });
    }
    const autoNote = detectOrderNotes(text);
    if (autoNote) {
      setNote((prev) => (prev ? `${prev}, ${autoNote}` : autoNote));
    }
    setErr(null);
  }

  // 📝 Ruční zadání objednávky textem — uživatel napíše objednávku (např.
  // "2x KEG30 12svetly, 1x KEG50 10desitka") a ta se automaticky rozparsuje
  // do tabulky položek (pivo, obal, množství). Tím se aktivuje tlačítko
  // "Vytvořit objednávku", i když uživatel nechce vyplňovat tabulku ručně.
  function handleManualTextParse() {
    const text = manualText.trim();
    if (!text) { setErr('Napiš objednávku, např. "2x KEG30 12svetly, 1x KEG50 10desitka".'); return; }
    const parsed = parseOrderText(text, beers, packages, aliasMap);
    if (!parsed.length) {
      setErr('Nerozpoznal jsem žádnou položku. Zkus to napsat jinak, např. "2x KEG30 12svetly".');
      return;
    }
    setBeerRows((rs) => {
      const next = [...rs];
      let cursor = 0;
      for (const p of parsed) {
        while (cursor < next.length && (next[cursor].beerId || next[cursor].pkgId || next[cursor].qty)) cursor++;
        if (cursor >= next.length) next.push(novyRadek());
        next[cursor] = {
          ...next[cursor],
          beerId: p.beer_id ?? '',
          pkgId: p.package_id ?? '',
          qty: p.quantity != null ? String(p.quantity) : '',
          placeId: '',
          placeNameFree: '',
        };
        cursor++;
      }
      return next;
    });
    const autoNote = detectOrderNotes(text);
    if (autoNote) setNote((prev) => (prev ? `${prev}, ${autoNote}` : autoNote));
    // 📅 Den závozu přímo z textu ("Závoz v úterý") — rovnou nastaví a
    // zvýrazní tlačítko dne níž, ať se nemusí dohledávat ručně z věty
    // schované v poznámce. Nepřepisuje den, který už je vybraný ručně.
    if (!deliveryDay) {
      const den = parseDeliveryDayFromText(text);
      if (den) pickDeliveryDay(den);
    }
    setErr(null);
  }

  function handleItemClick(beerId: string, packageId: string) {
    setItemFilterBeerId(beerId);
    setItemFilterPackageId(packageId);
    setViewMode('detail');
    setSearchText(''); // Clear general search when applying item filter
    setStatusFilter(''); // Clear status filter
    setDeliveryDayFilter('all'); // Clear day filter
    setPackageKindFilter('all'); // Filtrujeme přesně pivo+obal, ne jen druh obalu
  }

  // Panel akcí (Nové / Hlasové / Text / WhatsApp / Kontrola / Audit / Fotka)
  // patří jen do zadávání nové objednávky, ne do Přehledu a Celkem — tam
  // je to jen clutter nad seznamem. „Nové" a „Text" jsou dva vstupní
  // režimy, oba panel ukazují; detail (Přehled) a celkem ne.
  const zadaniViditelne = viewMode === 'summary' || viewMode === 'text';

  return (
    <div className="space-y-6 pb-12">
      {/* Top Action Bar — bez nadpisu "Objednávky": to už říká záložka nahoře, duplicitní popisek by byl zbytečný. */}
      {viewMode !== 'vraceni' && (zadaniViditelne || (mode === 'overviews_only' && setPage)) && (
      <div className="flex flex-wrap items-center justify-end gap-2 bg-white p-2.5 rounded-2xl border border-neutral-200 shadow-2xs">
        <div className="flex flex-col gap-2 items-stretch sm:items-end w-full sm:w-auto">
          {mode === 'overviews_only' && setPage && (
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:flex-nowrap sm:justify-end w-full sm:w-auto">
              <button className="btn-primary !rounded text-xs font-black shadow-md" onClick={() => setPage('orders_entry')}>
                <FilePlus size={14} /> + Zadávání objednávek
              </button>
              <button className="btn-ghost !rounded !bg-emerald-50 border border-emerald-300 text-emerald-950 font-black text-xs shadow-xs" onClick={() => setPage('fasovani')}>
                <PackageCheck size={14} /> Fasování →
              </button>
            </div>
          )}

          {/* Nové / Hlasové zadání / Text / WhatsApp / Kontrola / Audit / Fotka —
              jeden řádek, jednotná velikost a styl (černé pozadí, bílý text),
              jedinou výjimkou zůstává zelený WhatsApp.

              Na telefonu mřížka 2×N, ne zalamovaný `flex justify-end`: ten
              každý zalomený řádek zarovnával doprava, takže sedm různě
              širokých tlačítek vytvořilo schody a nešlo v nich najet očima.
              V mřížce mají všechna stejnou šířku a hrany sedí pod sebou. */}
          {zadaniViditelne && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2 sm:items-center sm:flex-wrap sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            {mode !== 'entry_only' && (
              <button
                className={`btn-ghost !rounded !min-h-[44px] !py-1.5 font-black text-xs shadow-xs flex items-center gap-1.5 ${viewMode === 'summary' ? '!bg-amber-500 !border-amber-500 !text-[#0f172a]' : '!bg-amber-50 !border-amber-200 !text-amber-900 hover:!bg-amber-100'}`}
                onClick={() => setViewMode('summary')}
              >
                <Plus size={14} /> Nové
              </button>
            )}
            {mode !== 'entry_only' && (
              <button
                className={`btn-ghost !rounded !min-h-[44px] !py-1.5 font-black text-xs shadow-xs flex items-center gap-1.5 ${viewMode === 'text' ? '!bg-amber-500 !border-amber-500 !text-[#0f172a]' : '!bg-amber-50 !border-amber-200 !text-amber-900 hover:!bg-amber-100'}`}
                onClick={() => setViewMode('text')}
              >
                <Mail size={14} /> Text
              </button>
            )}
            {/* Klik rovnou otevře čtení/zpracování příchozích zpráv — ne
                mezikrok navíc (kontrola je samostatné tlačítko vedle). */}
            <button
              className="btn-ghost !rounded !min-h-[44px] !py-1.5 !bg-[#25D366] !border-[#25D366] !text-[#0f172a] font-black text-xs shadow-xs flex items-center gap-1.5 hover:!bg-[#1da851] relative"
              title="WhatsApp — čtení a zpracování příchozích zpráv"
              onClick={() => setShowWhatsAppAutoProcessor(true)}
            >
              <MessageCircle size={14} /> WhatsApp
              {newWhatsAppCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white text-udaj font-black rounded-full w-4 h-4 flex items-center justify-center">
                  {newWhatsAppCount}
                </span>
              )}
            </button>
            <button className="btn-ghost !rounded !min-h-[44px] !py-1.5 !bg-amber-50 !border-amber-200 !text-amber-900 font-extrabold text-xs shadow-xs flex items-center gap-1.5 hover:!bg-amber-100" title="Načíst z fotky/e-mailu" onClick={() => { setImportTarget(null); setShowImport(true); }}><Camera size={14} /> Fotka/AI</button>
          </div>
          )}
        </div>
      </div>
      )}

      {/* 🧭 Nová objednávka (18. 11. 2026: „udělej ty objednávky tak jako první návrh",
          19. 11.: „vše na jedné stránce", 23. 11.: „otevře se strana s odběrateli … další
          je záložka piva, pak potvrdit nebo zahodit … dej možnost kliknout po pořadě"):
          okno se otevírá po krocích (odběratel → kdy → piva → souhrn), v záhlaví jde
          přepnout na jednu stránku. Pivo zadává stejný panel jako Fasování a Lahve.
          Starý formulář je hned pod tím a funguje dál. */}
      {mode !== 'overviews_only' && viewMode === 'summary' && (
        <div className="rounded-2xl border border-primary-200 bg-primary-50 p-3 space-y-1.5">
          <button
            type="button"
            onClick={() => setPruvodceOtevren(true)}
            className="btn-primary w-full min-h-[56px] !text-base shadow-md"
            data-testid="spustit-pruvodce"
          >
            <Plus size={20} aria-hidden="true" /> Nová objednávka
          </button>
          <p className="text-xs font-semibold text-neutral-700">Po krocích: odběratel, den, piva a souhrn — uložit jde i s odesláním na WhatsApp. Podrobný formulář je níž.</p>
        </div>
      )}

      {/* 1. ZADÁVÁNÍ OBJEDNÁVEK (jen v záložce Zadání objednávek) — bez bílé
          "karty" kolem, ať dlaždice piv i zbytek formuláře sedí přímo na
          pozadí stránky, ne uvnitř dalšího ohraničeného panelu navíc. */}
      {mode !== 'overviews_only' && viewMode === 'summary' && (
        <form onSubmit={addOrder} className={`mb-5 transition-all duration-200 ${flash ? 'ring-4 ring-emerald-500/20 rounded' : ''}`}>
          {/* 💾 Uložit nahoře (30. 10. 2026: „to uložit… musí být všude nahoře,
              to samý u objednávek") — pruh se při rolování přilepí pod
              hlavičku, viz components/PruhUlozeni.tsx. Počet položek je vedle
              tlačítek, ať se obě vejdou na telefonu do jednoho řádku. */}
          <PruhUlozeni
            souhrn={filledBeerRows.length
              ? `${filledBeerRows.length} pol. · ${filledBeerRows.reduce((s, r) => s + Number(r.qty || 0), 0)} ks`
              : manualText.trim() ? 'z textu' : null}
            chyba={err}
          >
            <button type="submit" className="btn-primary !rounded text-xs font-black shadow-md" disabled={saving || (!filledBeerRows.length && !manualText.trim())}>
              {saving ? 'Ukládám…' : 'Vytvořit objednávku'}
            </button>
            <button
              type="button"
              className="!bg-[#25D366] hover:!bg-[#1da851] !border-[#25D366] !text-[#0f172a] text-xs font-black shadow-md flex items-center gap-1.5 px-3.5 py-2 rounded transition disabled:opacity-40"
              disabled={saving || (!filledBeerRows.length && !manualText.trim())}
              onClick={() => addOrder(undefined, true)}
              title="Vytvoří objednávku a otevře WhatsApp s předvyplněnou zprávou"
            >
              <MessageCircle size={14} /> {saving ? 'Ukládám…' : 'Vytvořit + WhatsApp'}
            </button>
          </PruhUlozeni>

          {/* Odběratel */}
          <div className="mb-4">
            <label className="label dark:text-white">Odběratel</label>
            <OdberatelTlacitko placeId={placeId} placeName={placeNameFree} places={places} objednavky={orders} onChange={(id, name) => { setPlaceId(id); setPlaceNameFree(name); }} onPlacesChanged={load} />

            {/* Chytrá doporučení: Duplicita v týdnu & Zopakovat objednávku */}
            {(placeId || placeNameFree.trim()) && (() => {
              const targetPId = placeId || null;
              const targetPName = (placeNameFree || '').toLowerCase().trim();
              const placeOrders = orders.filter((o) => {
                if (o.status === 'storno') return false;
                if (targetPId && o.place_id === targetPId) return true;
                if (targetPName && (o.place_name || '').toLowerCase().trim() === targetPName) return true;
                return false;
              });

              const targetWeek = isoWeekKey(deliveryDate);
              const dupOrder = placeOrders.find((o) => isoWeekKey(o.delivery_date || o.order_date) === targetWeek);
              const lastOrder = [...placeOrders].sort((a, b) => (b.order_date || '').localeCompare(a.order_date || ''))[0];
              const lastItems = lastOrder ? (items[lastOrder.id] || []) : [];

              return (
                <div className="mt-2 space-y-1.5">
                  {dupOrder && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="ikona-text" /> <strong>Upozornění:</strong> Tento odběratel již má objednávku na tento týden ({new Date(dupOrder.delivery_date || dupOrder.order_date).toLocaleDateString('cs-CZ')}).
                      </span>
                    </div>
                  )}

                  {lastItems.length > 0 && (
                    <div className="flex items-center justify-between p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                      <span className="text-neutral-600 dark:text-neutral-300 font-bold truncate">
                        Poslední závoz: {lastItems.map((i) => `${i.quantity}x ${i.beer_name || ''} ${i.package_label || ''}`).join(', ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const newRows: BeerRowItem[] = lastItems.map((it) => novyRadek({
                            beerId: it.beer_id || '',
                            pkgId: it.package_id || '',
                            qty: String(it.quantity || ''),
                            placeId: placeId,
                            placeNameFree: placeNameFree,
                          }));
                          while (newRows.length < 5) {
                            newRows.push(novyRadek({ placeId, placeNameFree }));
                          }
                          setBeerRows(newRows);
                        }}
                        className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-udaj shadow-2xs shrink-0 transition tap"
                      >
                        <Zap className="ikona-text" /> Zopakovat položky
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* 📅 Datum závozu — primárně aktuální týden + den závozu */}
          <div className="mb-4">
            <label className="label dark:text-white">Datum závozu</label>

            {/* Navigace týdnem — šipky, popisek týdne a dny závozu mají teď
                stejnou výšku (h-10), ať řádek nepůsobí rozeskákaně. */}
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => shiftWeekAndKeepDay(-1)} className="w-10 h-10 shrink-0 grid place-items-center rounded bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-neutral-700 font-black transition tap" title="Předchozí týden" aria-label="Předchozí týden">‹</button>
              <button
                type="button"
                onClick={resetToCurrentWeek}
                className="flex-1 h-10 text-center text-xs font-black bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded transition tap"
                title="Klikni pro návrat na aktuální týden"
              >
                <Calendar className="ikona-text" /> Týden {weekRange(weekKey).label}
              </button>
              <button type="button" onClick={() => shiftWeekAndKeepDay(1)} className="w-10 h-10 shrink-0 grid place-items-center rounded bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-neutral-700 font-black transition tap" title="Další týden" aria-label="Další týden">›</button>
            </div>

            {/* Den závozu — barevné (amber, stejně jako tlačítko týdne výš)
                místo černé, označený den je sytě amber s TMAVÝM textem — bílý
                text má na téhle (ztlumené) amber barvě appky slabý kontrast. */}
            <div className="flex gap-1.5 mt-2">
              {DAYS.map((d) => (
                <button
                  key={d.v}
                  type="button"
                  onClick={() => {
                    // Klepnutí na označený výchozí den ho potvrdí i s jeho datem
                    // (ve čtvrtek je to středa PŘÍŠTÍHO týdne, ne včerejšek).
                    if (vychoziDenFormulare === d.v && zavozBezVyberu?.datum) {
                      setDeliveryDay(d.v);
                      setDeliveryDate(zavozBezVyberu.datum);
                      setWeekKey(isoWeekKey(zavozBezVyberu.datum));
                      return;
                    }
                    pickDeliveryDay(d.v);
                  }}
                  aria-pressed={deliveryDay === d.v}
                  className={`tap flex-1 min-w-0 h-10 px-1 rounded font-black text-xs transition ${
                    deliveryDay === d.v
                      ? 'bg-amber-500 text-neutral-950 shadow-md'
                      : vychoziDenFormulare === d.v
                        ? 'bg-amber-200 text-amber-950 border-2 border-dashed border-amber-700'
                        : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            {vychoziDenFormulare && zavozBezVyberu?.datum && (
              <p data-testid="vychozi-den-zavozu" className="mt-1 text-[11px] font-bold text-neutral-700">
                Den není vybraný — závoz bude {DEN_KDY[vychoziDenFormulare] ?? vychoziDenFormulare} {datumKratce(zavozBezVyberu.datum)} (výchozí den). Jiný den vyber klepnutím.
              </p>
            )}

            <div className="mt-3">
              <label className="label" htmlFor="konkretni-datum-zavozu">Konkrétní datum závozu</label>
              <input
                id="konkretni-datum-zavozu"
                type="date"
                className="input"
                value={deliveryDate}
                onChange={(e) => {
                  setDeliveryDate(e.target.value);
                  if (e.target.value) {
                    setWeekKey(isoWeekKey(e.target.value));
                    const wd = (new Date(e.target.value + 'T00:00:00Z').getUTCDay() + 6) % 7;
                    setDeliveryDay(DAYS[wd].v);
                  }
                }}
              />
              <p className="text-[11px] font-bold text-neutral-500 mt-1">Podle tohohle dne se objednávka účtuje. Když ho vyplníš, den v týdnu výš se srovná sám.</p>
            </div>

            {/* Výchozí den závozu je st/čt/pá, ale ke konci měsíce (např.
                objednávka zadaná v pondělí poslední týden měsíce) může
                nejbližší středa/čtvrtek už spadat do PŘÍŠTÍHO měsíce —
                a to na první pohled není vidět. Objednávky se do měsíční
                uzávěrky počítají podle data závozu (viz zavoz_deductions),
                takže je potřeba to vidět a POTVRDIT hned při zadávání, ne
                až u uzávěrky. Zaškrtnutí se vynucuje v addOrder() níž a
                resetuje se při každé změně data (viz useEffect výš). */}
            {deliveryInFutureMonth && (
              <label className="mt-2 flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-900 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmNextMonth}
                  onChange={(e) => setConfirmNextMonth(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded text-rose-600 focus:ring-rose-500 accent-rose-600 shrink-0"
                />
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="ikona-text" />
                  Potvrzuji, že závoz {new Date(deliveryDate + 'T00:00:00Z').toLocaleDateString('cs-CZ')} spadá do {new Date(deliveryDate + 'T00:00:00Z').toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })} — objednávka se bude počítat do skladu/uzávěrky od 1. dne toho měsíce, ne do aktuálního.
                </span>
              </label>
            )}
          </div>

          {/* 🍺 Piva — dlaždice (klikni na pivo → obaly a množství) */}
          <BeerTileGrid
            beers={beers}
            onSelect={(b) => setExpandedBeerId(b.id)}
            summaryFor={(b) => {
              const rows = beerRows.filter((r) => r.beerId === b.id && Number(r.qty) > 0);
              // Rozpis podle obalů od největšího (např. "1×50 3×30 6×1,5"), ne jen
              // celkový počet — ať je na dlaždici hned vidět, co přesně je v
              // objednávce, bez nutnosti klikat dovnitř.
              const detail = poradiRadkuZadavani(rows, packages, beers)
                .map((r) => {
                  const vol = packages.find((p) => p.id === r.pkgId)?.volume_l;
                  return `${r.qty}×${vol != null ? vol.toLocaleString('cs-CZ') : '?'}`;
                })
                .join(' ');
              return { filled: rows.length > 0, label: detail };
            }}
          />

          {expandedBeer && (
            <BeerTilePanel beer={expandedBeer} onClose={() => setExpandedBeerId(null)}>
              {[...packages].sort((a, b) => pkgPanelIndex(a) - pkgPanelIndex(b)).map((p) => {
                const row = beerRows.find((r) => r.beerId === expandedBeer.id && r.pkgId === p.id);
                const qty = row ? Number(row.qty || 0) : 0;
                const qtyStr = row ? row.qty : '';
                const qtys = orderQuickQtys(p);
                // Tři nejčastější počty PRO TOHLE pivo a obal; pevná řada
                // podle typu obalu slouží jen jako výplň, když historie
                // nestačí (viz lib/quickQty.ts).
                const commonQtys = rychlePocty(p.id) ?? [];
                // 🛢️ Malé sudy: kolik jich tahle objednávka ještě smí (všechna
                // piva v tomhle obalu dohromady) — lib/maleSudy.ts.
                const volneSudy = volneProObjednavku(maleSudy.souhrn, p.id);
                const zadanoVObalu = beerRows.filter((r) => r.pkgId === p.id).reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
                let kryto = 0; let chybi = 0;
                filledBeerRows.forEach((r) => {
                  if (r.beerId !== expandedBeer.id || r.pkgId !== p.id) return;
                  const x = prideleniSudu.get(r.id);
                  if (x) { kryto += x.kryto; chybi += x.chybi; }
                });
                const sudyRadku = chybi > 0 ? { kryto, chybi } : undefined;
                const nadSudy = !!sudyRadku;
                return (
                  <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 dark:border-neutral-700 py-1.5 px-2 flex-wrap">
                    <span className="text-sm font-bold text-neutral-700 dark:text-neutral-200 truncate">{formatPackageLabel(p.label)}</span>
                    <div className="flex items-center gap-1">
                      {commonQtys.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setPkgAbsolute(expandedBeer.id, p.id, q)}
                          title="Rychlá volba množství"
                          className={`tap h-9 min-w-[1.75rem] px-1.5 rounded text-udaj font-black transition ${qty === q ? 'bg-emerald-700 text-white' : 'bg-neutral-100 hover:bg-emerald-200 text-neutral-600 hover:text-emerald-950'}`}
                        >
                          {q}
                        </button>
                      ))}
                      {qtys && (
                        <select
                          value={qtys.includes(qty) ? qty : ''}
                          onChange={(e) => { const v = e.target.value; if (v !== '') setPkgAbsolute(expandedBeer.id, p.id, Number(v)); }}
                          className="h-9 rounded-lg bg-white border border-amber-300 text-emerald-950 font-black text-sm px-1.5 cursor-pointer transition"
                          title={`Rychlé nastavení počtu (${qtys.join('/')})`}
                        >
                          <option value="" disabled>+ ks</option>
                          {qtys.map((q) => (
                            <option key={q} value={q}>{q} ks</option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setPkgQty(expandedBeer.id, p.id, -1)}
                        className="btn-pocet disabled:opacity-30"
                        disabled={qty <= 0}
                      >−</button>
                      <input
                        type="number" onWheel={(e) => e.currentTarget.blur()}
                        min={0}
                        inputMode="numeric"
                        value={qtyStr ?? 0}
                        placeholder="0"
                        onChange={(e) => {
                          const v = e.target.value.replace(/[^0-9]/g, '');
                          if (v === '') { setPkgAbsolute(expandedBeer.id, p.id, 0); return; }
                          setPkgAbsolute(expandedBeer.id, p.id, Number(v));
                        }}
                        className={`w-14 h-10 text-center text-lg font-black bg-white dark:bg-neutral-900/60 border-2 rounded-lg ${nadSudy ? (sudyRadku!.kryto > 0 ? 'border-amber-500 text-amber-900' : 'border-rose-500 text-rose-700') : 'border-amber-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-100'}`}
                        title="Napiš počet ručně"
                      />
                      <button
                        type="button"
                        onClick={() => setPkgQty(expandedBeer.id, p.id, 1)}
                        className="btn-pocet"
                      >+</button>
                    </div>
                    {sudyRadku
                      ? <MaleSudyRadek prideleni={sudyRadku} obal={formatPackageLabel(p.label)} />
                      : <MaleSudyVolne volne={volneSudy} zadano={zadanoVObalu} />}
                  </div>
                );
              })}
            </BeerTilePanel>
          )}

          {/* Bez závozu a Stočit dnes — pod pivy (5. 10. 2026: „bez závozu
              a stočit dnes dej dolů pod piva"). */}
          <div className="mb-4">
          {/* 🚚❌ Bez závozu — odběratel si pivo bere sám, nejde do trasy.
              Zadání 24. 9. 2026: „pridej zaskrtavaci volbu bez zavozu,
              automaticky ji zaskrtni kdyz bude mates,jitka,restaurace,
              terasa u zbytku se musi zadat rucne." U jmenovaných
              odběratelů se zaškrtne samo (lib/bezZavozu.ts) při psaní
              jména výš; jakmile se pole jednou přepne ručně, appka ho
              dál sama nepřepisuje. */}
          <div className="mt-2">
            <PrepinacBezZavozu zapnuto={noDelivery} naZmenu={(v) => { setNoDelivery(v); setNoDeliveryTouched(true); }} />
          </div>
          {/* Bez vybraného dne odchází pivo v den objednávky — 16. 11. 2026 se
              objednávka Restaurace bez dne ze skladu neodečetla (databáze jí
              dala pátek). Ať je vidět, co se stane, dřív než se uloží. */}
          {noDelivery && !deliveryDay && !deliveryDate && (
            <p data-testid="bez-zavozu-dnes" className="mt-1 text-[11px] font-bold text-neutral-700">
              Den není vybraný — objednávka se odečte ze skladu dnes ({datumKratce(businessDateISO())}). Jiný den vyber nahoře v „Datum závozu“.
            </p>
          )}

          {/* 🚨 Výjimka „Stočit dnes" — sud/lahev potřebuje den na dozrání,
              takže normálně se stáčí na den PŘED závozem (viz Domů, „Co
              stočit"). Tahle objednávka ale musí být hotová hned dneska
              (den závozu prošel, nebo se přidala pozdě) — zaškrtnutí ji
              zařadí do dnešního plánu stáčení (delivery_day = dnešek),
              ale ze skladu se odečte až zítra (delivery_date = zítřek),
              ať automatický noční odpočet neubere sklad dřív, než se
              doopravdy stočí a vyveze. Platí pro celou objednávku —
              lahve i sudy na ní. Odškrtnutí vrátí den i datum na dnešek. */}
          {(() => {
            const dnesKlic = dayKeyFromISO(businessDateISO());
            const zitrejsiDatum = posunDen(businessDateISO(), 1);
            const jeVyjimkaDnes = deliveryDay === dnesKlic && deliveryDate === zitrejsiDatum;
            return (
              <label className="mt-2 flex items-start gap-2 p-2.5 rounded-xl bg-sky-50 border-2 border-sky-200 text-sky-900 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={jeVyjimkaDnes}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setWeekKey(isoWeekKey(businessDateISO()));
                      setDeliveryDay(dnesKlic);
                      setDeliveryDate(zitrejsiDatum);
                    } else {
                      pickDeliveryDay(dnesKlic);
                    }
                  }}
                  className="w-4 h-4 mt-0.5 rounded text-sky-600 focus:ring-sky-500 accent-sky-600 shrink-0"
                />
                <span>
                  Stočit dnes (výjimka) — ze skladu se odečte až zítra, ať se to nesplete s dnešním ranním odpočtem.
                </span>
              </label>
            );
          })()}
          </div>

          {/* 📋 Souhrn objednávky — pod dlaždicemi, editovatelný jako dlaždice */}
          {filledBeerRows.length > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-white dark:bg-neutral-800 p-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 mb-2">
                <ClipboardList className="ikona-text" /> Objednávka ({filledBeerRows.reduce((s, r) => s + Number(r.qty || 0), 0)} ks)
              </div>
              <ul className="space-y-1.5">
                {radkyObjednavky.map((r) => {
                  const beer = beers.find((b) => b.id === r.beerId);
                  const pkg = packages.find((p) => p.id === r.pkgId);
                  // Malé sudy: část bez sudu oranžově, celé bez sudu červeně.
                  const sudy = prideleniSudu.get(r.klicSudu);
                  return (
                    <li key={r.id} className={`flex items-center justify-between gap-2 ${sudy && sudy.chybi > 0 ? 'flex-wrap' : ''} rounded px-2.5 py-1.5 border ${tridaRadkuSudu(sudy, 'bg-neutral-50 dark:bg-neutral-900/60 border-neutral-200/70 dark:border-neutral-700')}`}>
                      <button
                        type="button"
                        onClick={() => setExpandedBeerId(expandedBeerId === r.beerId ? null : r.beerId)}
                        className="flex items-center gap-1.5 text-xs font-bold text-neutral-800 dark:text-neutral-100 text-left truncate"
                        title="Klikni pro úpravu v dlaždici"
                      >
                        <span className="truncate">{beerName(beer)} · {formatPackageLabel(pkg?.label)}</span>
                        <span className="shrink-0">{r.qty}×</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => setPkgQty(r.beerId, r.pkgId, -1, r.id)} className="btn-pocet disabled:opacity-30" disabled={Number(r.qty) <= 1}>−</button>
                        <input
                          type="number" onWheel={(e) => e.currentTarget.blur()}
                          min={0}
                          inputMode="numeric"
                          value={r.qty}
                          placeholder="0"
                          onChange={(e) => {
                            const v = e.target.value.replace(/[^0-9]/g, '');
                            if (v === '') { setPkgAbsolute(r.beerId, r.pkgId, 0, r.id); return; }
                            setPkgAbsolute(r.beerId, r.pkgId, Number(v), r.id);
                          }}
                          className="w-14 h-10 text-center text-base font-black text-neutral-800 dark:text-neutral-100 bg-white dark:bg-neutral-900/60 border-2 border-amber-200 dark:border-neutral-700 rounded-xl"
                          title="Napiš počet ručně"
                        />
                        <button type="button" onClick={() => setPkgQty(r.beerId, r.pkgId, 1, r.id)} className="btn-pocet">+</button>
                        <button type="button" onClick={() => setPkgQty(r.beerId, r.pkgId, -Number(r.qty), r.id)} className="w-10 h-10 grid place-items-center rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-black text-xl transition select-none tap" title="Odebrat položku" aria-label="Odebrat položku"><X size={18} /></button>
                      </div>
                      <MaleSudyRadek prideleni={sudy} obal={formatPackageLabel(pkg?.label)} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* 📝 Poznámka — kdy má být zavezeno */}
          <div className="mt-4">
            <label className="label">Poznámka <span className="text-neutral-400 font-normal">(kdy má být zavezeno, odfasování, sklo…) — datum se doplní automaticky</span></label>
            <input
              type="text"
              className="input"
              placeholder="např. zavezt v pátek 16.8., vratný sud, podtacky"
              value={note}
              onChange={(e) => {
                const v = e.target.value;
                setNote(v);
                const detected = detectDeliveryDateFromNote(v, weekKey);
                if (detected) {
                  setDeliveryDate(detected);
                  setWeekKey(isoWeekKey(detected));
                  const wd = (new Date(detected + 'T00:00:00Z').getUTCDay() + 6) % 7;
                  setDeliveryDay(DAYS[wd].v);
                  setNoteDateHint(detected);
                } else if (noteDateHint) {
                  setNoteDateHint(null);
                }
              }}
            />
            {noteDateHint && (
              <div className="mt-1.5 text-udaj font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
                <Calendar className="ikona-text" /> Z poznámky nastaveno datum závozu: {new Date(noteDateHint + 'T00:00:00Z').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' })}
              </div>
            )}
          </div>

          {/* 🚰 Půjčení výčepu */}
          <label className="mt-3 flex items-center gap-2 cursor-pointer select-none rounded-2xl border border-neutral-200 bg-white dark:bg-neutral-800 p-3">
            <input
              type="checkbox"
              checked={wantTap}
              onChange={() => {
                if (wantTap) {
                  setWantTap(false);
                  // Rezervace z okna už je v databázi, ale objednávka ji nepoužije —
                  // zrušením zaškrtnutí se i ona zruší, ať výčep zbytečně neblokuje.
                  if (tapReservedEarlyId) {
                    const zrusit = tapReservedEarlyId;
                    setTapReservedEarlyId(null);
                    void smazRezervaci(zrusit).then((chybaMazani) => {
                      if (chybaMazani) chyba('Rezervaci výčepu se nepodařilo zrušit: ' + chybaMazani);
                    });
                  }
                  return;
                }
                setWantTap(true);
                setTapModalCustomer(placeNameFree || places.find((p) => p.id === placeId)?.name || '');
                setShowTapModal(true);
              }}
              className="accent-amber-500 w-4 h-4"
            />
            <span className="text-xs font-extrabold text-neutral-800 dark:text-neutral-100"><IkonaVycep className="ikona-text" /> Půjčení výčepu</span>
            <span className="text-udaj text-neutral-400 font-medium">(otevře rezervační systém výčepu)</span>
          </label>

          {/* Vytvořit je nahoře v pruhu (PruhUlozeni); dole zůstává jen mazání. */}
          <div className="flex items-center mt-4">
            <button type="button" className="btn-ghost !rounded text-xs" onClick={() => { setBeerRows(Array.from({ length: 4 }, () => novyRadek())); setExpandedBeerId(null); }}>
              <Trash2 className="ikona-text" /> Vymazat vše
            </button>
          </div>

          {zdvojeneRadky.length > 0 && (
            <div className="mt-3 rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-2.5">
              <div className="text-xs font-black text-amber-950 mb-1">Pozor, tohle máte v mřížce vícekrát:</div>
              <ul className="text-xs font-semibold text-amber-900 space-y-0.5">
                {zdvojeneRadky.map((z) => (
                  <li key={`${z.beerId}__${z.pkgId}__${z.indexy[0]}`}>
                    • {popisZdvojeni(
                      z,
                      beers.find((b) => b.id === z.beerId)?.name ?? 'Pivo',
                      packages.find((p) => p.id === z.pkgId)?.label ?? 'obal',
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {err && <div className="text-sm text-rose-700 mt-3 bg-rose-500/10 rounded-lg px-3 py-2 font-bold">{err}</div>}
          
          {flash && (
            <div className="mt-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-center justify-between shadow-xs">
              <span className="flex items-center gap-2 text-sm">
                <span><CheckCircle2 className="ikona-text" /></span>
                <span>Objednávka byla úspěšně vytvořena!</span>
              </span>
              {setPage && (
                <button type="button" className="btn-ghost !rounded text-xs font-black text-emerald-900 underline" onClick={() => setPage('orders')}>
                  Zobrazit v Přehledu →
                </button>
              )}
            </div>
          )}
        </form>
      )}

      {/* 📝 Ruční zápis objednávky textem (záložka Text) */}
      {viewMode === 'text' && (
        <div className="card p-4 mb-5">
          <div className="text-xs font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 mb-3 flex items-center gap-2">
            <Mail size={16} className="text-amber-700 dark:text-amber-400" />
            <span>Ruční zápis objednávky textem</span>
          </div>
          <textarea
            className="input w-full font-mono text-sm min-h-[120px]"
            placeholder='Např. "2x KEG30 12svetly, 1x KEG50 10desitka, 3x 0,33 tmava"'
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
          />
          {/* 📅 Den závozu rovnou tady, ne až po přepnutí na dlaždice —
              "Rozparsovat" ho sice sám pozná z textu (viz
              parseDeliveryDayFromText), ale bylo to vidět až o obrazovku
              dál. Klepnutím jde den i přebít/doplnit ručně, ještě než se
              stiskne Rozparsovat. Jen pracovní dny — pivovar o víkendu
              nerozváží. */}
          <div className="flex items-center gap-1.5 mt-3 flex-wrap">
            <span className="text-udaj font-extrabold text-neutral-700 shrink-0">Závoz:</span>
            {DAYS.slice(0, 5).map((d) => (
              <button
                key={d.v}
                type="button"
                className={`btn-den ${deliveryDay === d.v ? 'btn-den-aktivni' : ''}`}
                onClick={() => pickDeliveryDay(deliveryDay === d.v ? '' : d.v)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button type="button" className="btn-primary !rounded text-xs font-black shadow-md" onClick={() => { handleManualTextParse(); setViewMode('summary'); }} disabled={!manualText.trim()}>
              <Zap className="ikona-text" /> Rozparsovat a přidat do formuláře
            </button>
            <button type="button" className="btn-ghost !rounded text-xs font-black" onClick={() => setViewMode('summary')}>← Zpět na dlaždice</button>
          </div>
          <div className="text-udaj text-neutral-500 mt-2">
            Položky se vyplní do dlaždic piv ve formuláři. Pak už jen klikni na „Vytvořit objednávku“.
          </div>
        </div>
      )}

      {/* 🔄 ZÁLOŽKA VRÁCENÍ — vlastní horní záložka (OrdersTabbed.tsx), ne
          modální okno ani skrytý přepínač: zadává se do ní stejně dlouho
          jako objednávka (vybrat odběratele, projít položky) a v okně by se
          na telefonu nedalo rolovat seznamem objednávek. Zadání 24. 9. 2026:
          „pridej tam moznost do obejdnavek zalozku vratka" — dřív šlo
          vrácení zadat jen přes tlačítko schované v liště záložky Přehled/
          Celkem, teď je to samostatná záložka nahoře vedle Objednávky/
          Přehled/Celkem. „Zpět" proto jde přes setPage na záložku
          Objednávky, ne jen lokálním přepnutím viewMode — ať zůstane
          v historii stránek konzistentně se zbytkem záložkové lišty. */}
      {viewMode === 'vraceni' && (
        <VraceniPiva
          orders={orders}
          items={items}
          beers={beers}
          packages={packages}
          places={places}
          onZpet={() => (setPage ? setPage('orders') : setViewMode('summary'))}
          onChanged={() => load(true)}
        />
      )}

      {/* 2. PŘEHLEDY & SOUHRNY (Když není entry_only) */}
      {/* V záložce „Nové“ se zobrazuje pouze formulář zadávání objednávek (výše).
          Seznam a detaily objednávek jsou vidět jen v záložce „Objednávky“. */}

      {/* ⬅️➡️ Navigace Týden / Celý měsíc / Všechny objednávky — Detaily
          Přilepeno nahoře, ať jde přepínat období i uprostřed scrollování
          dlouhého seznamu objednávek (viz i den/vyhledávání níže). */}
      {mode !== 'entry_only' && (viewMode === 'detail' || viewMode === 'celkem') && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-2 px-1 py-1 sm:mb-2.5 sm:p-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setTimeScope('week')}
              className={`tap px-3 py-1.5 rounded font-black text-xs transition ${
                timeScope === 'week' ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} /> Týden</span>
            </button>
            <button
              type="button"
              onClick={() => setTimeScope('month')}
              className={`tap px-3 py-1.5 rounded font-black text-xs transition ${
                timeScope === 'month' ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} /> <span className="sm:hidden">Měsíc</span><span className="hidden sm:inline">Celý měsíc</span></span>
            </button>
            <button
              type="button"
              onClick={() => setTimeScope('all')}
              className={`tap px-3 py-1.5 rounded font-black text-xs transition ${
                timeScope === 'all' ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              <span className="inline-flex items-center gap-1.5"><PackageIcon size={14} /> Všechny</span>
            </button>
            {/* Tlačítko „Vrácení piva" bývalo tady (schované v liště téhle
                záložky). 24. 9. 2026 povýšeno na vlastní horní záložku
                „Vrácení" — viz OrdersTabbed.tsx a komentář u <VraceniPiva/>
                níž v tomhle souboru. */}
          </div>

          {timeScope === 'week' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setWeekKey(shiftWeek(weekKey, -1))}
                className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black hover:bg-amber-100 transition"
                title="Předchozí týden" aria-label="Předchozí týden"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="text-center flex items-center gap-1.5">
                <span className="text-xs font-bold text-amber-700">Týden</span>
                <span className="font-display font-black text-base text-amber-800">{weekKey.split('-')[1]}</span>
                <span className="text-xs text-neutral-500">({wr.label})</span>
              </div>
              <button
                onClick={() => setWeekKey(shiftWeek(weekKey, 1))}
                className="btn-ghost !rounded !py-1.5 !px-2.5 text-xs font-black hover:bg-amber-100 transition"
                title="Další týden" aria-label="Další týden"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          {timeScope === 'month' && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedMonth(posunMesic(selectedMonth, -1))}
                className="btn-ghost !rounded !py-1 !px-2 text-xs font-black hover:bg-amber-100 transition"
                title="Předchozí měsíc" aria-label="Předchozí měsíc"
              ><ChevronLeft size={16} /></button>
              <Calendar size={16} className="text-amber-800" />
              <span className="text-xs font-black text-amber-900">Měsíc:</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-amber-800 font-mono font-black border-none focus:outline-none text-sm"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth(posunMesic(selectedMonth, 1))}
                className="btn-ghost !rounded !py-1 !px-2 text-xs font-black hover:bg-amber-100 transition"
                title="Další měsíc" aria-label="Další měsíc"
              ><ChevronRight size={16} /></button>
            </div>
          )}
        </div>
      )}

      {/* Vyhledávání a filtry — NENÍ sticky prvek obalený v malém wrapperu:
          position:sticky drží prvek jen v rámci výšky SVÉHO rodiče, takže
          záložky dnů a vyhledávání níže musí být přímými sourozenci ve
          velkém kontejneru (celý seznam objednávek), ne v úzkém obalu jen
          kolem sebe navzájem — jinak by "sticky" přestalo fungovat hned po
          pár řádcích scrollování. */}
      {mode !== 'entry_only' && viewMode === 'detail' && ( // Render only in detail view
        <>
          {/* Žlutý panel „Aktivní filtry … Vyfiltrováno … Zrušit filtry" je pryč
              (majitel 13. 10. 2026: „tohle můžeš dát pryč, akorát to překáží,
              vidím v tom, kam zadávám, co hledám") — při psaní do hledání
              zabíral půlku displeje nad polem. Filtry se ruší přímo v chipech
              a v poli hledání. */}

        {/* Delivery Day quick selector tabs — jediná přilepená lišta v Objednávkách (přepínač období a vyhledávací filtry pod ní se scrollují normálně).
            Stejný jazyk jako zbytek tlačítek appky: černá/bílý text, označený
            (aktivní) filtr se pro odlišení obrátí na bílou s tmavým textem. */}
        <div className="sticky top-0 z-20 mb-2.5 bg-neutral-100 pt-1 flex items-center gap-1.5 overflow-x-auto scrollbar-thin pb-1">
          <button
            onClick={() => setDeliveryDayFilter('all')}
            className={`tap px-3.5 py-1.5 rounded font-extrabold text-xs shrink-0 transition-all ${
              deliveryDayFilter === 'all' ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            <span className="inline-flex items-center gap-1.5"><Truck size={14} /> Všechny dny</span>
          </button>
          {/* 🚚❌ Bez závozu — hned za „Všechny dny", ať je vidět bez posouvání lišty.
              Černý jako štítek na kartě; vybraný se přebarví jako ostatní filtry. */}
          {(() => {
            const pocet = filtered.filter((o) => jeBezZavozu(o) && o.status !== 'storno').length;
            const vybrany = deliveryDayFilter === FILTR_BEZ_ZAVOZU;
            return (
              <button
                data-testid="filtr-bez-zavozu"
                aria-pressed={vybrany}
                onClick={() => setDeliveryDayFilter(vybrany ? 'all' : FILTR_BEZ_ZAVOZU)}
                className={`tap btn-filtr-bez-tvar ${vybrany ? 'btn-filtr-bez-aktivni' : pocet > 0 ? 'btn-filtr-bez' : 'btn-filtr-bez-prazdny'}`}
              >
                <IkonaBezZavozu size={14} />
                <span>Bez závozu</span>
                {pocet > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-udaj ${vybrany ? 'bg-neutral-900/10 text-neutral-900' : 'bg-white/25'}`}>
                    {pocet}
                  </span>
                )}
              </button>
            );
          })()}
          {DAYS.map((d) => {
            const count = filtered.filter((o) => o.delivery_day === d.v && o.status !== 'storno').length;
            const hasOrders = count > 0;
            return (
              <button
                key={d.v}
                onClick={() => setDeliveryDayFilter(d.v)}
                className={`tap px-3 py-1.5 rounded font-black text-xs shrink-0 transition-all flex items-center gap-1.5 ${
                  deliveryDayFilter === d.v
                    ? 'bg-amber-500 text-neutral-950 shadow-xs'
                    : hasOrders
                      ? 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                      : 'bg-neutral-100 text-neutral-600 border border-neutral-200 hover:bg-neutral-200'
                }`}
              >
                <span>{d.label}</span>
                {hasOrders && (
                  <span className={`px-1.5 py-0.5 rounded-full text-udaj ${deliveryDayFilter === d.v ? 'bg-neutral-900/10 text-neutral-900' : 'bg-white/25'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
          <button
            onClick={() => setDeliveryDayFilter('_none')}
            className={`tap px-3 py-1.5 rounded font-bold text-xs shrink-0 transition-all ${
              deliveryDayFilter === '_none' ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            Bez dne
          </button>
        </div>

        {overdueOnly && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-semibold">
            <span><AlertTriangle className="ikona-text" /> Zobrazeny jen nevyřízené objednávky po termínu (závoz dnes nebo dřív)</span>
            <button className="btn-ghost !rounded !py-1 text-xs font-bold text-amber-900" onClick={() => setOverdueOnly(false)}>Zobrazit vše</button>
          </div>
        )}

        {/* Hledání a hned pod ním seznam. Filtry (i přepínač karet/tabulky)
            jsou schované, dokud se neotevřou — na telefonu i na počítači. */}
        <div className="card p-2.5 space-y-2 shadow-sm">
          <div className="flex items-center gap-2">
            <input
              type="text" placeholder="Hledat odběratele, pivo nebo poznámku"
              className="input flex-1 min-w-0" value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            {(() => {
              const zapnute = [statusFilter, packageKindFilter !== 'all', groupByDay].filter(Boolean).length;
              return (
                <button
                  type="button"
                  className="btn-ghost !rounded min-h-[44px] shrink-0 relative"
                  aria-expanded={filtryOtevrene}
                  onClick={() => setFiltryOtevrene((o) => !o)}
                >
                  <SlidersHorizontal size={16} /> Filtry
                  {zapnute > 0 && (
                    <span className="ml-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-amber-500 text-neutral-950 text-[11px] font-black">{zapnute}</span>
                  )}
                </button>
              );
            })()}
          </div>
          {/* 🔎 Pivo a obal jedním klepnutím (8. 12. 2026) — vidět hned, ne až za „Filtry". Jen to, co v právě
              viditelných objednávkách je, s počtem kusů; klepnutí na vybraný chip filtr zruší. */}
          <div className="empty:hidden">
            <FiltrPolozekChipy
              chipy={chipyFiltru}
              filtr={filtrPivaAObalu}
              onZmena={(f) => { setItemFilterBeerId(f.pivo); setItemFilterPackageId(f.obal); }}
              souhrn={popisFiltru(filtrPivaAObalu, chipyFiltru)}
            />
          </div>
          {filtryOtevrene && (
            <div className="flex items-center gap-1.5" role="group" aria-label="Zobrazení objednávek">
              <span className="text-udaj font-black text-neutral-600">Zobrazení:</span>
              {([['karty', 'Karty'], ['tabulka', 'Tabulka']] as const).map(([v, popisek]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={zobrazeni === v}
                  onClick={() => setZobrazeni(v)}
                  className={`btn-zalozka px-3 ${zobrazeni === v ? 'btn-zalozka-aktivni' : ''}`}
                >
                  {popisek}
                </button>
              ))}
            </div>
          )}
          <div className={`${filtryOtevrene ? 'flex' : 'hidden'} flex-wrap items-center gap-2`}>
            <select className="input w-auto font-bold text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Všechny statusy</option>
              {Object.entries(STAVY_OBJEDNAVKY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className="input w-auto font-bold text-xs" value={packageKindFilter} onChange={(e) => setPackageKindFilter(e.target.value as DruhObaluFiltr)}>
              <option value="all">Všechny druhy obalů</option>
              <option value="keg">Pouze sudy (KEG)</option>
              <option value="pet">Pouze petky (PET)</option>
              <option value="lahev">Pouze lahve (sklo)</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-primary-700 cursor-pointer px-2.5 py-1 rounded hover:bg-primary-50">
              <input type="checkbox" checked={groupByDay} onChange={(e) => setGroupByDay(e.target.checked)} className="w-4 h-4 rounded text-primary-600" />
              <Calendar className="ikona-text" /> Seskupit dle dne
            </label>
            {(searchText || statusFilter || deliveryDayFilter !== 'all' || itemFilterBeerId || itemFilterPackageId || packageKindFilter !== 'all' || overdueOnly) && (
              <button className="btn-ghost !rounded !py-1.5 text-xs font-bold text-amber-900" onClick={() => { setSearchText(''); setStatusFilter(''); setDeliveryDayFilter('all'); setItemFilterBeerId(null); setItemFilterPackageId(null); setPackageKindFilter('all'); setOverdueOnly(false); }}>Zrušit filtr</button>
            )}
          </div>
        </div>

      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
        <label className="flex items-center gap-2 text-sm text-primary-700 cursor-pointer px-2.5 py-1 rounded hover:bg-primary-50">
          <input type="checkbox" checked={zavozOnly} onChange={(e) => setZavozOnly(e.target.checked)} className="w-4 h-4 rounded text-primary-600" />
          <Truck className="ikona-text" /> Jen nezavezenné (pro závozníka)
        </label>
        {selectedIds.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 bg-primary-50 rounded-xl px-3 py-2">
            <span className="text-sm font-semibold text-primary-800">{selectedIds.size} vybráno</span>
            <button className="chip bg-emerald-100 text-emerald-700 hover:bg-emerald-200" onClick={() => bulkToggleFlag('is_prepared')}><Check className="ikona-text" /> Připraveno</button>
            <button className="chip bg-primary-200 text-primary-800 hover:bg-primary-300 flex items-center gap-1" onClick={() => bulkToggleFlag('is_packaged')}><PackageCheck size={12} /> Fasování</button>
            <button className="chip bg-emerald-200 text-emerald-800 hover:bg-emerald-300 flex items-center gap-1" onClick={() => bulkToggleFlag('is_delivered')}><Truck size={12} /> Zavezenné</button>
            <button className="chip bg-amber-100 text-amber-700 hover:bg-amber-200" onClick={() => bulkSetStatus('expedovana')}>Expedovat</button>
            {selectedIds.size >= 2 && (
              <button className="chip bg-sky-100 text-sky-800 hover:bg-sky-200 flex items-center gap-1" onClick={slucVybrane}><Copy size={12} /> Sloučit</button>
            )}
            <button className="chip bg-rose-50 text-rose-700 hover:bg-rose-100 flex items-center gap-1" onClick={bulkDelete}><Trash2 size={12} /> Smazat</button>
            <button className="chip bg-white border border-primary-200 text-primary-600 hover:bg-primary-50" onClick={clearSelection}><X className="ikona-text" /> Zrušit výběr</button>
          </div>
        ) : (
          searchedFiltered.length > 0 && <button className="btn-ghost !rounded !py-1.5 text-xs flex items-center gap-1" onClick={selectAll}><CheckSquare size={14} /> Vybrat vše ({searchedFiltered.length})</button>
        )}
      </div>
        </>
      )}

      {/* 🏠 Karta odběratele — ukáže se jen tehdy, když je ve výběru jeden
          odběratel. Odpovídá na to, na co se u telefonu ptá nejčastěji:
          kdy bral naposledy, jak často bere a co bere. */}
      {karta && mode !== 'entry_only' && viewMode !== 'vraceni' && (
        <div className="card p-3 mb-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="chip bg-amber-100 text-amber-900"><User className="ikona-text" /> {karta.jmeno}</span>
            <span className="text-xs font-bold text-neutral-700">
              {karta.data.objednavek} {karta.data.objednavek === 1 ? 'objednávka' : karta.data.objednavek < 5 ? 'objednávky' : 'objednávek'}
            </span>
            {karta.data.posledni && (
              <span className="text-xs font-bold text-neutral-700">
                <Calendar className="ikona-text" /> naposledy {new Date(`${karta.data.posledni}T00:00:00Z`).toLocaleDateString('cs-CZ')}
                {karta.data.dnuOdPosledni !== null && (
                  karta.data.dnuOdPosledni === 0 ? ' (dnes)' : ` (před ${karta.data.dnuOdPosledni} dny)`
                )}
              </span>
            )}
            <span className="text-xs font-bold text-neutral-700">
              <Clock className="ikona-text" />
              {karta.data.prumerneKazdychDni === null
                // Z jedné objednávky se rytmus vymyslet nedá a podle „bere
                // každých 7 dní" se plánuje závoz.
                ? ' rytmus zatím neznámý'
                : ` bere průměrně každých ${karta.data.prumerneKazdychDni} dní`}
            </span>
          </div>

          {karta.data.oblibene.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black text-neutral-600">Co bere:</span>
              {karta.data.oblibene.map((o) => (
                <span key={`${o.beer_id ?? '-'}__${o.package_id ?? '-'}`} className="chip bg-neutral-100 text-neutral-800">
                  {o.popis} · {kusy(o.kusu)} / {o.objednavek}×
                </span>
              ))}
            </div>
          )}

          {karta.posledniRadek && karta.data.posledniObjednavka.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { void duplicateOrder(karta.posledniRadek!); }}
                className="px-3 py-1.5 rounded font-black text-xs transition bg-amber-500 text-neutral-950 hover:bg-amber-400 tap"
                title="Založí k dnešnímu dni novou objednávku se stejnými položkami jako posledně"
              >
                <span className="inline-flex items-center gap-1.5"><Copy size={14} /> To co posledně</span>
              </button>
              <span className="text-xs text-neutral-600">
                {karta.data.posledniObjednavka.map((p) => `${p.popis} ${kusy(p.kusu)}`).join(', ')}
              </span>
            </div>
          )}
        </div>
      )}

      {viewMode === 'celkem' && mode !== 'entry_only' && (
        <VariantTotalsPanel totals={variantTotals} beers={beers} packages={packages} timeScope={timeScope} onPick={handleItemClick} />
      )}

      {/* 🛢️ Malé sudy nad počet (29. 9. 2026: „když mám 3× 15, hlídej, že můžu
          celkem použít jen 3× 15"). Počet se zadává ve stáčení KEG → Malé sudy. */}
      {viewMode !== 'celkem' && viewMode !== 'text' && maleSudy.souhrn.some((x) => x.nad > 0) && (
        <div className="rounded border-2 border-rose-300 bg-rose-50 p-3 text-sm text-rose-950 space-y-1" role="alert">
          <div className="font-black flex items-center gap-1.5"><AlertTriangle size={16} /> Malých sudů je objednáno víc, než máš</div>
          {maleSudy.souhrn.filter((x) => x.nad > 0).map((x) => {
            const obal = packages.find((p) => p.id === x.package_id);
            return (
              <div key={x.package_id}>
                <div className="font-bold">
                  {formatPackageLabel(obal?.label ?? '')}: máš {x.mame}, otevřené objednávky chtějí {x.objednano} — o {x.nad} víc
                </div>
                {/* Které objednávky ty sudy berou (30. 9. 2026: „to je blbost,
                    malé sudy byly přesně…") — ať je vidět, odkud číslo je. */}
                {/* U objednávky, které sud chybí, je „Vyškrtnout" (2. 12. 2026). */}
                <ul className="text-xs mt-0.5 space-y-1" data-testid="male-sudy-nad-pocet">
                  {orders
                    .flatMap((o) => (items[o.id] ?? [])
                      .filter((it) => it.package_id === x.package_id && maleSudy.poPolozce.has(it.id))
                      // Jen kusy, které berou prázdný sud — co pokryly
                      // započítané plné sudy skladem, se nevypisuje.
                      .map((it) => ({ o, it, kusu: Number(it.quantity) - (maleSudy.poPolozce.get(it.id)?.zeSkladu ?? 0), nad: maleSudy.nadPoPolozce.get(it.id) ?? 0 }))
                      .filter((r) => r.kusu > 0))
                    .map(({ o, it, kusu, nad }) => (
                      <li key={it.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          {o.place_name ?? '?'} {new Date((o.delivery_date || o.order_date) + 'T00:00:00').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}{' '}
                          <span className="font-bold">{it.beer_name ?? beers.find((b) => b.id === it.beer_id)?.name ?? ''}</span> {kusu}×
                          {nad > 0 && <span className="font-black"> — sud chybí pro {nad}</span>}
                        </span>
                        {nad > 0 && (
                          <button
                            type="button"
                            className="btn-danger !min-h-[44px] !py-1 !px-2.5 !text-xs"
                            title="Není prázdný sud: sníží objednávku a započítá se do Statistiky → Malé sudy jako vyškrtnuté"
                            onClick={() => void vyskrtniNadPocet(o, it, nad)}
                          >
                            Vyškrtnout {nad}×
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            );
          })}
          <div className="text-xs">Položky nad počet jsou u objednávek označené červeně (nejdřív se sudy přidělí nejbližším dovozům). Když prázdný sud opravdu není, klepni na „Vyškrtnout" — objednávka se sníží a ve statistice bude vidět, kolik sudů chybělo.</div>
        </div>
      )}

      {viewMode === 'detail' && !loading && searchedFiltered.length > 0 && (polozkovyFiltrAktivni || deliveryDayFilter !== 'all') && (
        <div data-testid="souhrn-zobrazenych" className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-display font-black text-lg text-amber-950 tabular-nums">{souhrnZobrazenych.kusu} ks</span>
          <span className="text-xs font-bold text-amber-900">
            {polozkovyFiltrAktivni ? 'podle filtru' : deliveryDayFilter === FILTR_BEZ_ZAVOZU ? 'bez závozu' : 'v tomto dni'} · {souhrnZobrazenych.objednavek} {souhrnZobrazenych.objednavek === 1 ? 'objednávka' : souhrnZobrazenych.objednavek < 5 ? 'objednávky' : 'objednávek'}
          </span>
          {souhrnZobrazenych.poObalech.length > 1 && (
            <span className="text-xs font-semibold text-amber-900 tabular-nums">
              {souhrnZobrazenych.poObalech.map((o) => `${o.label}: ${o.kusu}`).join(' · ')}
            </span>
          )}
        </div>
      )}

      {/* Při načítání se dřív nezobrazovalo nic — na pomalém připojení bylo pod
          filtry prázdno a objednávky se pak „samy objevily". Nešlo poznat,
          jestli se načítá, nebo je opravdu prázdno. */}
      {viewMode !== 'celkem' && viewMode !== 'text' && viewMode !== 'vraceni' && (loading ? <Spinner /> : searchedFiltered.length === 0 ? <EmptyState text="Žádné objednávky pro zvolené filtry." icon={Receipt} akce={{ popis: 'Zrušit filtry a hledání', onClick: () => { setSearchText(''); setStatusFilter(''); setDeliveryDayFilter('all'); setItemFilterBeerId(null); setItemFilterPackageId(null); setPackageKindFilter('all'); setZavozOnly(false); setOverdueOnly(false); } }} /> : viewMode === 'detail' && (
        <div className="space-y-6">
          {groupedByDay ? groupedByDay.map((grp) => (
            <div key={grp.key}>
              <div className="flex items-center gap-2 mb-2">
                <span className={`chip ${grp.key === '_none' ? 'bg-primary-100 text-primary-600' : dayColor(grp.key)!.chip}`}>
                  {grp.key === '_none' ? 'Bez dne' : DAYS.find((d) => d.v === grp.key)?.label}
                </span>
                <span className="text-xs text-primary-400">{grp.orders.length} objednávek</span>
              </div>
              <div className="space-y-3">{seznamObjednavek(grp.orders)}</div>
            </div>
          )) : podleZavozu.seZavozem.length > 0 && (
            <div className="space-y-3" data-testid="objednavky-se-zavozem">{seznamObjednavek(podleZavozu.seZavozem)}</div>
          )}
          {/* 🚚❌ Bez závozu — vlastní skupina na konci, pod tím, co se veze. */}
          {podleZavozu.bezZavozu.length > 0 && (
            <div className="space-y-3" data-testid="objednavky-bez-zavozu">
              <NadpisBezZavozu pocet={podleZavozu.bezZavozu.length} />
              {seznamObjednavek(podleZavozu.bezZavozu)}
            </div>
          )}
        </div>
      ))}

      {editOrder && (
        <Suspense fallback={null}>
        <EditOrderModal
          order={editOrder}
          items={items[editOrder.id] ?? []}
          beers={beers}
          packages={packages}
          places={places}
          onClose={() => setEditOrder(null)}
          onSaved={() => { setEditOrder(null); setWeekKey(isoWeekKey(editOrder.order_date)); load(); }}
          onPlacesChanged={load}
        />
        </Suspense>
      )}

      {splitOrder && (
        <Suspense fallback={null}>
        <SplitOrderModal
          order={splitOrder}
          items={items[splitOrder.id] ?? []}
          beers={beers}
          packages={packages}
          places={places}
          onClose={() => setSplitOrder(null)}
          onSaved={() => { setSplitOrder(null); setWeekKey(isoWeekKey(splitOrder.order_date)); load(); }}
          onPlacesChanged={load}
        />
        </Suspense>
      )}

      {vratitObjednavka && (
        <VratitPivoModal
          isOpen={!!vratitObjednavka}
          order={vratitObjednavka}
          items={items[vratitObjednavka.id] ?? []}
          beers={beers}
          vracenoZaznamy={vraceniPodleObjednavky[vratitObjednavka.id] ?? []}
          onClose={() => setVratitObjednavka(null)}
          onSaved={() => load(true)}
        />
      )}

      {showWhatsAppAutoProcessor && (
        <Suspense fallback={null}>
        <WhatsAppAutoProcessorModal
          isOpen={showWhatsAppAutoProcessor}
          onClose={() => setShowWhatsAppAutoProcessor(false)}
          beers={beers}
          packages={packages}
          places={places}
          onImport={handleSaveWhatsAppOrder}
          refreshKey={whatsappListRefresh}
          onOpenMessage={(message) => {
            setAutoWhatsAppMessage(message);
            setAutoWhatsAppModal(true);
          }}
        />
        </Suspense>
      )}

      {showWhatsAppAudit && (
        <Suspense fallback={null}>
        <WhatsAppAuditModal
          isOpen={showWhatsAppAudit}
          onClose={() => setShowWhatsAppAudit(false)}
          onOpenMessage={(message) => {
            setShowWhatsAppAudit(false);
            setAutoWhatsAppMessage(message);
            setAutoWhatsAppModal(true);
          }}
        />
        </Suspense>
      )}

      {showOrderAudit && (
        <Suspense fallback={null}>
        <OrderAuditModal
          isOpen={showOrderAudit}
          onClose={() => setShowOrderAudit(false)}
          beers={beers}
          packages={packages}
          selectedWeekKey={weekRange(weekKey).start.toISOString().slice(0, 10)}
          onRefreshOrders={() => load(true)}
        />
        </Suspense>
      )}

      {autoWhatsAppModal && autoWhatsAppMessage && (
        <Suspense fallback={null}>
        <WhatsAppOrderReviewModal
          isOpen={autoWhatsAppModal}
          onClose={() => {
            setAutoWhatsAppModal(false);
            setAutoWhatsAppMessage(null);
            setNewWhatsAppCount(0); // Reset counter when modal closes
          }}
          message={autoWhatsAppMessage}
          beers={beers}
          packages={packages}
          places={places}
          orders={orders}
          orderItems={items}
          onApprove={handleApproveWhatsAppOrder}
          onReject={handleRejectWhatsAppOrder}
          onDecision={advanceWhatsAppReview}
        />
        </Suspense>
      )}

      {pruvodceOtevren && (
        <Suspense fallback={null}>
          <ObjednavkaPruvodce
            data={{ places, beers, packages, orders, items, dnes: businessDateISO() }}
            historie={orderQtyHistory}
            onUlozit={ulozZPruvodce}
            onZavrit={() => setPruvodceOtevren(false)}
            vyberVycep={vyberVycepProPruvodce}
            zrusVycep={smazRezervaci}
            volneMaleSudy={(pkgId) => volneProObjednavku(maleSudy.souhrn, pkgId)}
            prideleniMalychSudu={(k) => rozdelMaleSudyVObjednavce(
              maleSudy.souhrn,
              k.radky.map((r) => ({
                klic: r.id,
                // Kdo má vlastní sudy, malé sudy pivovaru nebere (lib/vlastniSudy.ts).
                pkgId: maVlastniObaly(k.placeName, k.poznamka) ? null : r.pkgId,
                qty: r.qty,
                sila: silaPodleId.get(r.beerId) ?? 0,
              })),
            )}
          />
        </Suspense>
      )}

      {showImport && (
        <Suspense fallback={null}>
        <ImportFromImage
          beers={beers} packages={packages} places={places}
          existing={(importTarget ? items[importTarget.id] ?? [] : []).map((i) => ({ beer_id: i.beer_id, package_id: i.package_id, quantity: i.quantity }))}
          targetLabel={importTarget ? (importTarget.place_name ?? importTarget.order_date) : null}
          initialFiles={shareInitialFiles}
          onPlacesChanged={load}
          onClose={() => { setShowImport(false); setShareInitialFiles(undefined); }}

          onImport={async (items, meta) => {
            const orderId = importTarget?.id;
            const targetDate = importTarget?.order_date ?? meta.date;
            if (!orderId) {
              // Den závozu společný pro celou fotku; řádek z fotky může mít vlastní.
              const spolecnyZavoz = (meta.den ? meta.datumZavozu : deliveryDate) || null;
              // Objednávka = odběratel × den závozu (lib/fotkaObjednavky.ts). Odběratel se
              // dělí BEZ ohledu na velikost písmen, diakritiku a mezery — „Restaurace" a
              // „restaurace " jsou jedna objednávka, ne dvě (13. 10. 2026); jméno bere
              // první výskyt. Restaurace na úterý a na čtvrtek jsou dvě objednávky
              // (16. 10. 2026: víc dnů závozu na jedné fotce).
              const groups = seskupDoObjednavek(
                items.map((it) => ({ ...it, odberatel: (it.place_name && it.place_name.trim()) || meta.placeName || '' })),
                spolecnyZavoz,
              );
              // 🔁 Zdvojená objednávka (lib/duplicityObjednavek.ts) — všechny
              // skupiny se zkontrolují PŘEDEM, ať se při víc odběratelích na
              // jedné fotce nezaloží jen část a druhá část se nedoplňovala dvakrát.
              for (const { odberatel: recipient, zavoz, radky: rows } of groups) {
                const normNazev = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                const misto = recipient ? places.find((p) => normNazev(p.name) === normNazev(recipient)) : undefined;
                const jmeno = misto?.name ?? (recipient || meta.placeName || null);
                const shody = await najdiDuplicitniObjednavky({
                  placeId: misto?.id ?? null,
                  placeName: jmeno,
                  orderDate: rows.find((i) => i.date)?.date || meta.date,
                  deliveryDate: zavoz,
                  radky: rows.map((i) => ({ beerId: i.beer_id, pkgId: i.package_id, qty: i.quantity })),
                });
                if (shody?.length && (await zeptejSeNaDuplicitu(shody, nazvyZKatalogu(beers, packages))) !== 'presto') {
                  throw new Error(`Import zrušen — ${jmeno ?? 'odběratel'} už má podobnou objednávku. Nic se nezaložilo.`);
                }
              }
              const created: string[] = [];
              for (const { odberatel: recipient, zavoz, radky: rows } of groups) {
                const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                const place = recipient ? places.find((p) => norm(p.name) === norm(recipient)) : undefined;
                let placeId = place?.id ?? null;
                const placeName = recipient || meta.placeName || null;
                if (!placeId && placeName) {
                  const place = await getOrCreatePlace(placeName, places);
                  if (place) placeId = place.id;
                }
                // 🧠 DATUM OBJEDNÁVKY: Pokud AI rozpoznala datum u položek TÉTO
                // objednávky (např. "na 7.8"), použij ho. Jinak spadni na globální
                // datum (meta.date). Díky tomu se při více objednávkách na jedné
                // fotce přiřadí datum jen té objednávce, u které je napsané.
                const itemDate = rows.find((i) => i.date)?.date ?? null;
                const orderDate = itemDate || meta.date;
                const { data: order, error } = await supabase.from('orders').insert({
                  order_date: orderDate, place_id: placeId, place_name: placeName,
                  // Den závozu: ručně vybraný má přednost, jinak se zkusí
                  // vyčíst z poznámky přečtené z fotky („závoz v úterý“) —
                  // bez dne by objednávka spadla do přihrádky „bez termínu“
                  // a v denním plánu stáčení by ji nikdo neviděl.
                  source: 'fotka', status: 'nova',
                  // Den vybraný přímo u fotky má přednost (29. 9. 2026).
                  // Řádky s vlastním dnem (jiným než společný): den v týdnu vyjde z jeho data.
                  delivery_day: (zavoz && zavoz !== spolecnyZavoz ? dayKeyFromISO(zavoz) : null) || meta.den || deliveryDay || parseDeliveryDayFromText(meta.note || '') || null,
                  delivery_date: zavoz,
                  is_prepared: false, is_packaged: false,
                  note: meta.note || null,
                }).select().single();
                if (error) throw new Error(error.message);
                oznacVlastniObjednavku(order.id);
                const itemRows = seradVkladanePolozky(rows.map((i) => {
                  const b = beers.find((x) => x.id === i.beer_id);
                  const p = packages.find((x) => x.id === i.package_id);
                  return { order_id: order.id, beer_id: i.beer_id, beer_name: b?.name ?? null, package_id: i.package_id, package_label: p?.label ?? null, quantity: i.quantity };
                }), packages, beers);
                const { error: itemErr } = await supabase.from('order_items').insert(itemRows);
                if (itemErr) throw new Error(itemErr.message);
                created.push(order.id);
                // 🚰 Rezervace výčepu — spáruj s vytvořenou objednávkou (order_id)
                void autoReserveTapIfNeeded(placeName || meta.placeName, orderDate, meta.note, order.id);
                if (meta.note && isTapMentioned(meta.note)) {
                  setTapModalOrderId(order.id);
                  setTapModalCustomer(placeName || meta.placeName || '');
                  setDatumProVycep(orderDate);
                  setNote(meta.note);
                  setShowTapModal(true);
                }
              }

              if (!created.length) throw new Error('Nepodařilo se vytvořit objednávku.');

            } else {
              let rows = items.map((i) => {
                const b = beers.find((x) => x.id === i.beer_id);
                const p = packages.find((x) => x.id === i.package_id);
                return { order_id: orderId!, beer_id: i.beer_id, beer_name: b?.name ?? null, package_id: i.package_id, package_label: p?.label ?? null, quantity: i.quantity };
              });
              // 🔁 Řádky, které už v objednávce jsou (lib/duplicityObjednavek.ts):
              // 15. 10. 2026 se do objednávky Restaurace vložil fotkou Jantar
              // 1,5 l × 5 podruhé a sklad se odepsal dvakrát. Okno čtení fotky
              // zdvojené řádky značí samo, ale jen podle dat, která má; tady se
              // čtou čerstvě z databáze těsně před zápisem.
              const { data: ulozeneRadky } = await fetchAllRows('order_items', 'beer_id, package_id, quantity').eq('order_id', orderId);
              const zdvojene = najdiZdvojeneRadky((ulozeneRadky as { beer_id: string | null; package_id: string | null; quantity: number }[] | null) ?? [],
                rows.map((r) => ({ beerId: r.beer_id, pkgId: r.package_id, qty: Number(r.quantity) })));
              if (zdvojene.length) {
                const odpoved = await zeptejSeNaZdvojeneRadky(zdvojene, nazvyZKatalogu(beers, packages), { preskocit: true });
                if (odpoved === 'zrusit') throw new Error('Import zrušen — některé řádky už v objednávce jsou. Nic se nepřidalo.');
                if (odpoved === 'preskocit') {
                  const vynechat = new Set(zdvojene.map((z) => `${z.radek.beerId}|${z.radek.pkgId}`));
                  rows = rows.filter((r) => !vynechat.has(`${r.beer_id}|${r.package_id}`));
                  if (rows.length === 0) throw new Error('Všechny řádky už v objednávce jsou — nic se nepřidalo.');
                }
              }
              // Poznámka se zapisuje až po kontrole — zrušený import nesmí nic změnit.
              if (meta.note) {
                await supabase.from('orders').update({ note: meta.note }).eq('id', orderId);
              }
              const { error: itemErr } = await supabase.from('order_items').insert(seradVkladanePolozky(rows, packages, beers));
              if (itemErr) throw new Error(itemErr.message);
              // 🚰 Rezervace výčepu — spáruj s existující objednávkou (orderId)
              void autoReserveTapIfNeeded(meta.placeName, targetDate, meta.note, orderId);
              if (meta.note && isTapMentioned(meta.note)) {
                setTapModalOrderId(orderId);
                setTapModalCustomer(meta.placeName || '');
                setDatumProVycep(targetDate);
                setNote(meta.note);
                setShowTapModal(true);
              }
            }
            setImportTarget(null);
            setFlash(true); zhasniFlash(800);
            setWeekKey(isoWeekKey(targetDate));
            load();
          }}

        />
        </Suspense>
      )}

      {/* 🚰 Modální okno pro výběr výčepu k rezervaci */}
      {showTapModal && (
        <TapReservationModal
          orderDate={deliveryDate || datumProVycep || businessDateISO()}
          customerName={tapModalCustomer}
          orderId={tapModalOrderId}
          tapTypeHint={detectTapType(note)}
          onConfirm={(rezervace) => {
            if (!tapModalOrderId) setTapReservedEarlyId(rezervace.id);
            handleTapModalDone();
          }}
          onSkip={handleTapModalDone}
        />
      )}

      {/* 🚰 Totéž z průvodce objednávky (leží nad ním — je v DOMu později) */}
      {vycepZPruvodce && (
        <TapReservationModal
          orderDate={vycepZPruvodce.datum}
          customerName={vycepZPruvodce.zakaznik}
          orderId={vycepZPruvodce.orderId}
          tapTypeHint={detectTapType(vycepZPruvodce.poznamka)}
          onConfirm={(rezervace) => vycepZPruvodce.konec(rezervace)}
          onSkip={() => vycepZPruvodce.konec(null)}
        />
      )}
    </div>
  );
}


// 📅 Z poznámky rozpozná datum závozu (17.8. / 17.8.2026 / název dne v aktuálním týdnu)
function detectDeliveryDateFromNote(text: string, wk: string): string | null {
  const t = (text || '').trim();
  if (!t) return null;
  const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // České datum dd.mm. nebo dd.mm.yyyy (musí mít obě tečky, aby se nespletlo s desetinným číslem)
  const m = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{2,4})?/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const year = m[3] ? (parseInt(m[3], 10) < 100 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10)) : now.getFullYear();
      const check = new Date(year, month - 1, day);
      if (check.getMonth() !== month - 1 || check.getDate() !== day) return null; // neplatné datum (např. 31.2.)
      if (!m[3] && check < now) check.setFullYear(check.getFullYear() + 1); // bez roku a už uplynulo → příští rok
      return isoOf(check);
    }
  }

  // Název dne → datum v aktuálně zvoleném týdnu
  const names: Array<[string, number]> = [
    ['pondeli', 0], ['po', 0], ['utery', 1], ['ut', 1], ['streda', 2], ['st', 2],
    ['ctvrtek', 3], ['ct', 3], ['patek', 4], ['pa', 4], ['sobota', 5], ['so', 5], ['nedele', 6], ['ne', 6],
  ];
  const lower = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [name, idx] of names) {
    if (new RegExp(`(^|[^a-z0-9])${name}([^a-z0-9]|$)`).test(lower)) {
      const start = weekRange(wk).start;
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + idx);
      return d.toISOString().slice(0, 10);
    }
  }
  return null;
}

/** „22. 9." — krátké datum do otázek. */
function datumKratce(datum: string): string {
  return new Date(datum.slice(0, 10) + 'T00:00:00').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });
}
