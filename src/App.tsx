import { SkladZalozky } from './components/SkladZalozky';
import { jeStrankaSkryta } from './lib/skryteModuly';
import { lazy, useEffect, useState, Suspense } from 'react';
import { Package as PackageIcon, TrendingDown } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useAuth } from './lib/auth';
import { requestOpenHomeNotes } from './lib/homeNotes';
// Obrazovky se načítají až při otevření a přes lazyStranka — po nasazení nové
// verze mají kousky nové názvy a ten starý na serveru končí; helper to zkusí
// znovu a v krajním případě stránku jednou obnoví (viz lib/lazyStranka.ts).
import { lazyStranka, uklidPojistkuReloadu } from './lib/lazyStranka';
const AppSettingsScreen = lazyStranka(() => import('./screens/AppSettingsScreen'));
const ClaudePripojeni = lazyStranka(() => import('./components/bible/ClaudePripojeni'));
const RozborScreen = lazyStranka(() => import('./screens/RozborScreen'));
const HlaseniScreen = lazyStranka(() => import('./screens/HlaseniScreen'));
const AppVersionsScreen = lazyStranka(() => import('./screens/AppVersionsScreen'));

import Layout, { Page, NAV, EXTRA_NAV } from './components/Layout';
import { jeClaudePripojeni, zjistiPodstrankuZUrl, zjistiStrankuZUrl } from './lib/vstupniStranka';
import { nactiMistoPoAktualizaci, zapamatujMisto } from './lib/mistoPoAktualizaci';
// Přihlašovací obrazovku vidí jen nepřihlášený — přihlášeným se do startu nestahuje (úklid startu
// 5. 12. 2026, docs/udrzba.md). Než se stáhne, drží místo stejná značka pivovaru jako při načítání.
const AuthScreen = lazyStranka(() => import('./screens/AuthScreen'));
const Dashboard = lazyStranka(() => import('./screens/Dashboard'));
import HomeScreen from './screens/HomeScreen';
const Zavoz = lazyStranka(() => import('./screens/Zavoz'));
const PohybySkladu = lazyStranka(() => import('./components/PohybySkladu'));
const Stock = lazyStranka(() => import('./screens/Stock'));
const Users = lazyStranka(() => import('./screens/Users'));
const ZalohaScreen = lazyStranka(() => import('./screens/ZalohaScreen'));
const ZpetNaSpravce = lazy(() => import('./components/ZpetNaSpravce').then((m) => ({ default: m.ZpetNaSpravce })));
const KeggingScreen = lazyStranka(() => import('./screens/Kegging'));
const BottlingScreen = lazyStranka(() => import('./screens/BottlingScreen'));
const ProdejnaScreen = lazyStranka(() => import('./screens/ProdejnaScreen'));
const ObchodScreen = lazyStranka(() => import('./screens/ObchodScreen'));
const Statistika = lazyStranka(() => import('./screens/Statistika'));
const ExcelTabbed = lazyStranka(() => import('./screens/ExcelTabbed'));
const CellarScreen = lazyStranka(() => import('./screens/Cellar'));
const ConcentrationScreen = lazyStranka(() => import('./screens/BreweryScreens').then((m) => ({ default: m.ConcentrationScreen })));
const InventoryScreen = lazyStranka(() => import('./screens/InventoryScreen'));
const VycepyScreen = lazyStranka(() => import('./screens/VycepyScreen'));
const VehiclesTabbed = lazyStranka(() => import('./screens/VehiclesTabbed'));
const DepozitarTabbed = lazyStranka(() => import('./screens/DepozitarTabbed'));
const SanitaceTabbed = lazyStranka(() => import('./screens/SanitaceTabbed'));
const PlanningTabbed = lazyStranka(() => import('./screens/PlanningTabbed'));
const MarketingTabbed = lazyStranka(() => import('./screens/MarketingTabbed'));
const OrdersTabbed = lazyStranka(() => import('./screens/OrdersTabbed'));
const TimersScreen = lazyStranka(() => import('./screens/TimersScreen'));
const AuditScreen = lazyStranka(() => import('./screens/AuditScreen'));
const BibleScreen = lazyStranka(() => import('./screens/BibleScreen'));
import { KegTimerNotificationManager } from './components/KegTimerNotificationManager';
import { TimerDoneAlertModal } from './components/TimerDoneAlertModal';
import { ReminderNotificationManager } from './components/ReminderNotificationManager';
import { MandatoryAnnouncementModal } from './components/MandatoryAnnouncementModal';
import { CriticalMaterialAlertModal } from './components/CriticalMaterialAlertModal';
// Okno měsíčního úklidu se stahuje, až když je potřeba — ve startu je jen jeho brána.
import { MesicniUklidBrana } from './components/MesicniUklidBrana';
import { SetPasswordModal } from './components/SetPasswordModal';
import { JE_DRUHA_APLIKACE, JE_SLADEK } from './lib/profilAplikace';
import { ZnackaDruheAplikace } from './components/ZnackaDruheAplikace';
import { NahledBanner } from './components/NahledBanner';
import { jePrepnutyUcet } from './lib/uctyUlozene';
import { jeNahled } from './lib/nahledUzivatele';
const BottlingTasksSettings = lazyStranka(() => import('./components/BottlingTasksSettings').then((m) => ({ default: m.BottlingTasksSettings })));
import { Spinner, Kostra } from './components/ui';
import { scheduleNightlyCheck } from './lib/zavozDeduction';
import { nactiVPredstihu } from './lib/predstih';
import { uklidStareOdpovedi } from './lib/offlineCache';
import { hlidejPlynulost } from './lib/plynulost';
import { varovani, uspech } from './lib/toast';

const DEFAULT_PAGE: Page = 'home';

function readPageFromHistory(): Page {
  return (window.history.state && window.history.state.page) || DEFAULT_PAGE;
}

// Vnitřní záložka uvnitř stránky (např. Kegging: Zápis/Přehled/Potřeba/Přefuk),
// pro obrazovky, které NEmají vlastní Page hodnotu pro každou záložku — jinak
// tlačítko Zpět z takové záložky přeskočí rovnou o celou stránku výš (viz
// setPage níže).
function readSubTabFromHistory(): string {
  return (window.history.state && window.history.state.subTab) || '';
}

function wasOpenedViaShare(): boolean {
  return window.location.pathname === '/share';
}

// Platné cílové stránky pro zkratku na ploše i pro klik na push upozornění
// (public/sw.js posílá `./?page=orders` — ten odkaz byl mrtvý, appka to
// nikdy nečetla). Nové okno nemá `history.state`, jen tuhle adresu.
const VSECHNY_STRANKY = new Set<string>([...NAV, ...EXTRA_NAV].map((n) => n.id));

/* Načítání ukazuje značku pivovaru, ne jen kolečko. Než se appka
   přihlásí a stáhne data, je tahle obrazovka jediné, co je vidět —
   a dřív to bylo kolečko na prázdné ploše. Logo je vektor
   (public/logo-zajic.svg, vyrobené z firemního PDF), takže je ostré
   na telefonu i na monitoru a nemá kolem sebe žádný rámeček.
   Stejná značka drží místo, než se nepřihlášenému stáhne přihlašovací obrazovka. */
function ZnackaPriNacitani() {
  return (
    <div className="min-h-screen grid place-items-center bg-primary-50">
      <div className="flex flex-col items-center gap-4">
        <img
          src="/logo-zajic.svg"
          alt="Kynšperský pivovar"
          className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
        />
        <Spinner />
      </div>
    </div>
  );
}

export default function App() {
  const { session, loading } = useAuth();
  // Po Aktualizovat se stránka obnoví. Místo z té chvíle má přednost před
  // historií prohlížeče; odkaz z notifikace (?page=) a sdílení pořád vyhrají.
  const mistoPoAktualizaci = nactiMistoPoAktualizaci();
  const [page, setPageState] = useState<Page>(() => {
    if (wasOpenedViaShare()) return 'orders';
    const zUrl = zjistiStrankuZUrl(window.location.search, VSECHNY_STRANKY);
    if (zUrl) return zUrl as Page;
    if (mistoPoAktualizaci && VSECHNY_STRANKY.has(mistoPoAktualizaci.page)) {
      return mistoPoAktualizaci.page as Page;
    }
    return readPageFromHistory();
  });
  const [autoOpenShareImport, setAutoOpenShareImport] = useState(() => wasOpenedViaShare());
  const [pageSubTab, setPageSubTabState] = useState<string>(() => {
    if (wasOpenedViaShare()) return '';
    if (zjistiStrankuZUrl(window.location.search, VSECHNY_STRANKY)) {
      return zjistiPodstrankuZUrl(window.location.search) ?? readSubTabFromHistory();
    }
    if (mistoPoAktualizaci && VSECHNY_STRANKY.has(mistoPoAktualizaci.page)) {
      return mistoPoAktualizaci.subTab;
    }
    return readSubTabFromHistory();
  });

  // Appka se rozběhla — pojistka proti smyčce obnovování může jít pryč,
  // ať platí zase pro příští nasazení (viz lib/lazyStranka.ts).
  useEffect(() => { uklidPojistkuReloadu(); }, []);

  useEffect(() => { zapamatujMisto(page, pageSubTab); }, [page, pageSubTab]);

  useEffect(() => {
    if (wasOpenedViaShare()) {
      window.history.replaceState({ page: 'orders' }, '', '/');
      return;
    }
    // Schválení připojení Claude potřebuje adresu i s parametry OAuth beze změny.
    if (jeClaudePripojeni(window.location.pathname)) return;
    // Zkratka na ploše / klik na push upozornění otevřou nové okno s
    // `?page=…` v adrese. Jakmile se podle toho appka rozjela (viz
    // `useState` výš), adresu i history.state se srovná na stejný tvar,
    // jaký appka běžně používá (setPage) — jinak by tlačítko Zpět a
    // obnovení stránky skončily zpátky na tom `?page=` místo na Domů.
    if (zjistiStrankuZUrl(window.location.search, VSECHNY_STRANKY)) {
      window.history.replaceState({ page, subTab: pageSubTab }, '', window.location.pathname);
    } else if (mistoPoAktualizaci && VSECHNY_STRANKY.has(mistoPoAktualizaci.page)) {
      window.history.replaceState({ page, subTab: pageSubTab }, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 🏃 Přednačtení obrazovek, na které se stejně klikne, a 📉 měření
  // plynulosti na tomhle konkrétním telefonu.
  //
  // Obojí až po přihlášení: bez něj se stejně nic neotevře, a měřit start
  // přihlašovací obrazovky nemá smysl. Obojí je jen zrychlení/nabídka —
  // když se to nepovede, appka se chová přesně jako dřív.
  useEffect(() => {
    if (!session) return;
    let zruseno = false;
    void nactiVPredstihu();
    // Úklid offline úložiště až po startu, ať nekonkuruje prvnímu načtení.
    const uklid = setTimeout(() => { void uklidStareOdpovedi(); }, 20_000);
    void hlidejPlynulost((text, zapnout) => {
      if (zruseno) return;
      varovani(text, {
        trvani: 20000,
        akce: {
          label: 'Vypnout efekty',
          onClick: () => { zapnout(); uspech('Efekty vypnuté. Zpátky je zapneš v Nastavení → Plynulost.'); },
        },
      });
    });
    return () => { zruseno = true; clearTimeout(uklid); };
  }, [session]);

  // Automatický odpočet závozu ze skladu (spuštěn po přihlášení, každý den v 01:00)
  useEffect(() => {
    if (!session) return;
    const cleanup = scheduleNightlyCheck();
    return cleanup;
  }, [session]);

  // 📴 Kopie provozních dat pro práci BEZ SIGNÁLU (objednávky, závoz, stáčení, sklad…). Stahuje se sama na
  // pozadí, kdykoliv je signál (lib/offlineKopie.ts) — majitel 27. 11. 2026: „offline si to má držet aspoň
  // objednávky na daný týden, závozy, stáčení, sklad aktuální". Závisí jen na tom, KDO je přihlášený, ne na
  // každé obnově tokenu. Samostatný AI sládek ji nepotřebuje.
  const idPrihlaseneho = session?.user?.id;
  useEffect(() => {
    if (!idPrihlaseneho || JE_SLADEK) return;
    // Samostatný kus aplikace (lib/offlineUdrzba.ts) — do startu nepatří. Když se nenačte (bez signálu hned po
    // spuštění a kus v telefonu chybí), není co stahovat; zkusí se to při příštím spuštění.
    let zruseno = false;
    let uklid: (() => void) | null = null;
    void import('./lib/offlineUdrzba').then(
      (m) => { if (!zruseno) uklid = m.spustOfflineUdrzbu(); },
      () => undefined,
    );
    return () => { zruseno = true; if (uklid) uklid(); };
  }, [idPrihlaseneho]);

  // subTab: vnitřní záložka v rámci stránky (viz readSubTabFromHistory výše).
  // Běžná navigace (klik na položku menu) subTab nezadává → vždy se vynuluje,
  // ať si nová stránka neponese cizí záložku z předchozí. Kliknutí na vnitřní
  // záložku volá setPage(stejná stránka, undefined, 'nazev-zalozky').
  function setPage(p: Page, targetSection?: string, subTab?: string) {
    // Zatím skryté části (sanitace, check-listy, Sklo/Etikety/Podtáčky) — viz lib/skryteModuly.ts.
    if (jeStrankaSkryta(p)) p = 'home';
    // ⚠️ POZNÁMKY JSOU JEDNY. Bývaly tři: samostatná stránka (tabulka `notes`),
    // dlaždice na Domů (lib/homeNotes.ts) a vzkazy směně (sdilene_poznamky).
    // Stránka měla vlastní tlačítko „Uložit", jenže zapisovala do úložiště,
    // které dlaždice na hlavní straně vůbec nečte — z provozu 19. 9. 2026:
    // „poznámka se má objevit v tom bloku na hlavní straně, ale když dám
    // uložit, nic se nestane." Cesta na ni je proto zavřená: kdokoli zavolá
    // setPage('notes') NEBO setPage('reminders') odkudkoli (vyhledávání, menu,
    // záložky, stará historie prohlížeče), skončí na Domů s otevřeným blokem
    // poznámek — tam, kde se poznámka opravdu uloží a hned ukáže.
    if (p === 'notes' || p === 'reminders') {
      requestOpenHomeNotes();
      p = 'home';
    }
    // Přehledové dlaždice plochy nejsou obrazovky — vedou na svoji stránku.
    const nextSubTab = subTab ?? '';
    if (p === page && !targetSection && nextSubTab === pageSubTab) return;
    window.history.pushState({ page: p, targetSection, subTab: nextSubTab }, '', '');
    setPageState(p);
    setPageSubTabState(nextSubTab);
  }

  useEffect(() => {
    if (!window.history.state || !window.history.state.page) {
      window.history.replaceState({ page, subTab: pageSubTab }, '', '');
    }
    const onPopState = (e: PopStateEvent) => {
      const p: Page = (e.state && e.state.page) || DEFAULT_PAGE;
      setPageState(p);
      setPageSubTabState((e.state && e.state.subTab) || '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hardwarové tlačítko Zpět na Androidu (bez tohoto Capacitor bez
  // registrovaného posluchače aplikaci rovnou ukončí — po opětovném otevření
  // se pak WebView natvrdo restartuje na DEFAULT_PAGE, což vypadá jako
  // "skok do menu" místo očekávaného kroku zpět). Místo ukončení jdeme
  // o krok zpět v historii stránek (stejná historie, kterou plní setPage);
  // teprve na výchozí stránce se aplikace jen minimalizuje.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapacitorApp.addListener('backButton', () => {
      // I na výchozí stránce může být otevřený modal (viz Modal v ui.tsx,
      // který si pro sebe připojí vlastní krok do historie) — v tom případě
      // jde hardwarové tlačítko Zpět taky o krok zpět (zavře modal), ne
      // rovnou minimalizovat appku.
      if (page !== DEFAULT_PAGE || (window.history.state && window.history.state.modalOpen)) {
        window.history.back();
      } else {
        CapacitorApp.minimizeApp();
      }
    });
    return () => { listenerPromise.then((l) => l.remove()); };
  }, [page]);

  if (loading) return <ZnackaPriNacitani />;
  if (!session) {
    return (
      <Suspense fallback={<ZnackaPriNacitani />}>
        <AuthScreen />
      </Suspense>
    );
  }
  if (jeClaudePripojeni(window.location.pathname)) {
    return (
      <Suspense fallback={<div className="p-6 text-sm">Načítám…</div>}>
        <ClaudePripojeni />
      </Suspense>
    );
  }

  return (
    <Layout page={page} setPage={setPage}>
      <SetPasswordModal />
      {JE_DRUHA_APLIKACE && <ZnackaDruheAplikace />}
      {jeNahled() && <NahledBanner />}
      {jePrepnutyUcet(session?.user?.id) && <Suspense fallback={null}><ZpetNaSpravce /></Suspense>}
      <ReminderNotificationManager />
      <KegTimerNotificationManager />
      <TimerDoneAlertModal />
      <MandatoryAnnouncementModal />
      <CriticalMaterialAlertModal />
      <MesicniUklidBrana
        onOpenMonthlyChecklist={() => setPage('bottling')}
        onOpenKegMonthlyChecklist={() => setPage('kegging')}
      />
      {/* Obrazovky se stahuji az pri prvnim otevreni (React.lazy). Drive se
          vsech ~40 nacetlo najednou pri startu — 2,9 MB, i kdyz uzivatel
          otevrel jen Domu. Nez se stahne, drzi misto kostra obrazovky (ui.tsx) — kolecko
          nechavalo stranku prazdnou a obsah pak poskocil. */}
      <Suspense fallback={<Kostra className="px-3" />}>
      {page === 'home' && <HomeScreen setPage={setPage} />}
      {(page === 'dashboard' || page === 'sklo_promo') && (
        <Dashboard setPage={setPage} initialTab={page === 'sklo_promo' ? 'sklo_promo' : 'sklad'} />
      )}
      {page === 'concentration' && <ConcentrationScreen setPage={setPage} initialSubTab={pageSubTab} />}
      {(page === 'checklists' || page === 'haccp' || page === 'sanitation_log' || page === 'sanitace_lahve' || page === 'sanitace_kegy' || page === 'sanitace_vycepy') && (
        <SanitaceTabbed
          initialTab={
            page === 'haccp' ? 'haccp'
            : page === 'checklists' ? 'checklists'
            : page === 'sanitace_lahve' ? 'lahve'
            : page === 'sanitace_kegy' ? 'kegy'
            : page === 'sanitace_vycepy' ? 'vycepy'
            : 'sanitation_log'
          }
          setPage={setPage}
          pageSubTab={pageSubTab}
        />
      )}
      {(page === 'orders' || page === 'orders_entry' || page === 'orders_detail' || page === 'orders_celkem' || page === 'orders_vraceni' || page === 'male_sudy') && (
        <OrdersTabbed
          initialTab={
            page === 'orders_detail' ? 'detail'
              : page === 'orders_celkem' ? 'celkem'
              : page === 'orders_vraceni' ? 'vraceni'
              : page === 'male_sudy' ? 'male'
              : 'orders'
          }
          autoOpenShareImport={autoOpenShareImport}
          onShareImportHandled={() => setAutoOpenShareImport(false)}
          setPage={setPage}
          pageSubTab={pageSubTab}
        />
      )}

      {/* Výčepy a Závoz jsou teď samostatné dlaždice/stránky (viz Layout.tsx
          EXTRA_NAV), ne vnitřní záložky Objednávek — čistá obrazovka bez
          záložkové lišty Objednávek nahoře. 'orders_zavoz' je starší Page
          název téhož cíle (kvůli už umístěným dlaždicím), vede na stejnou
          obrazovku jako 'zavoz'. */}
      {page === 'vycepy' && <VycepyScreen />}
      {(page === 'zavoz' || page === 'orders_zavoz') && <Zavoz setPage={setPage} />}
      {/* Dlaždice „Nakládka závoz" — Rozvoz rovnou na „Co naložit do auta"
          pro den, který dlaždice ukazuje (pageSubTab = datum závozu, např.
          „2026-11-12"; starší odkazy kód dne, např. „ut"). */}
      {page === 'nakladka' && <Zavoz setPage={setPage} nakladka denNakladky={pageSubTab} />}
      {page === 'stock' && <Stock setPage={setPage} />}
      {page === 'rozbor' && <RozborScreen setPage={setPage} />}
      {/* Pohyby a Inventura jsou záložky Skladu (components/SkladZalozky.tsx,
          28. 9. 2026) — nahoře stejná lišta jako na Stavu skladu. */}
      {page === 'stock_pohyby' && (
        <div>
          <SkladZalozky aktivni="stock_pohyby" setPage={setPage} />
          <PohybySkladu />
        </div>
      )}
      {page === 'bottling' && <BottlingScreen setPage={setPage} initialSubTab={pageSubTab} />}

      {page === 'kegging' && <KeggingScreen mode="all" setPage={setPage} initialSubTab={pageSubTab} />}
      {/* Fasování, Odpis a Prodejna jsou tentýž formulář, liší se jen tabulkou,
          do které zapisuje. Schválně se vykresluje z JEDNOHO místa: kdyby to
          byly tři samostatné větve, React by při přepnutí druhu komponentu
          odmountoval a rozepsané řádky by se ztratily. Takhle zůstanou —
          když někdo zjistí, že to měl být odpis, přepne a uloží. */}
      {(page === 'fasovani' || page === 'writeoffs' || page === 'prodejna') && (
        <ProdejnaScreen
          setPage={setPage}
          {...(page === 'fasovani'
            ? { table: 'fasovani', title: 'Fasování', Ikona: PackageIcon, showVycep: true }
            : page === 'writeoffs'
            ? { table: 'writeoffs', title: 'Odpis', Ikona: TrendingDown }
            : {})}
        />
      )}
      {page === 'obchod' && <ObchodScreen setPage={setPage} pageSubTab={pageSubTab} />}
      {(page === 'akce' || page === 'exkurze') && (
        <MarketingTabbed
          initialTab={
            page === 'exkurze' ? 'exkurze' : 'akce'
          }
          setPage={setPage}
        />
      )}
      {page === 'inventory' && (
        <div>
          <SkladZalozky aktivni="inventory" setPage={setPage} />
          <InventoryScreen setPage={setPage} initialSubTab={pageSubTab} />
        </div>
      )}
      {page === 'audit' && <AuditScreen setPage={setPage} />}
      {(page === 'calendar' || page === 'feedback') && (
        <PlanningTabbed
          initialTab={page === 'feedback' ? 'feedback' : 'calendar'}
          setPage={setPage}
          pageSubTab={pageSubTab}
        />
      )}
      {page === 'history' && <Statistika setPage={setPage} initialSubTab={pageSubTab} />}
      {(page === 'export_excel' || page === 'import_excel') && (
        <ExcelTabbed initialTab={page === 'import_excel' ? 'import_excel' : 'export_excel'} setPage={setPage} />
      )}
      {(page === 'pricelist' || page === 'places' || page === 'beers' || page === 'packages' || page === 'depozitar') && (
        <DepozitarTabbed
          initialTab={
            page === 'beers' ? 'beers' : page === 'packages' ? 'packages' : page === 'pricelist' ? 'pricelist' : 'places'
          }
          setPage={setPage}
        />
      )}
      {page === 'bottling_needs' && <BottlingTasksSettings setPage={setPage} />}
      {page === 'cellar' && <CellarScreen setPage={setPage} initialSubTab={pageSubTab} />}
      {(page === 'vehicles' || page === 'kniha_jizd' || page === 'historie_tras') && (
        <VehiclesTabbed
          initialTab={page === 'kniha_jizd' ? 'kniha_jizd' : page === 'historie_tras' ? 'historie_tras' : 'vehicles'}
          setPage={setPage}
          uvodniAkce={pageSubTab}
        />
      )}
      {page === 'users' && <Users setPage={setPage} initialSubTab={pageSubTab} />}
      {page === 'zaloha' && <ZalohaScreen />}
      {page === 'bible' && <BibleScreen setPage={setPage} pageSubTab={pageSubTab} />}
      {(page === 'stopwatch' || page === 'timer' || page === 'keg_timer') && (
        <TimersScreen
          initialTab={page === 'timer' ? 'timer' : page === 'keg_timer' ? 'keg' : 'stopwatch'}
          setPage={setPage}
        />
      )}
      {page === 'hlaseni' && <HlaseniScreen setPage={setPage} />}
      {page === 'app_settings' && <AppSettingsScreen setPage={setPage} />}
      {page === 'app_versions' && <AppVersionsScreen />}
      </Suspense>
    </Layout>
  );
}
