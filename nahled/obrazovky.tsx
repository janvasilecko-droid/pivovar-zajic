// Náhled celých částí obrazovek nad vymyšlenými daty — bez přihlášení.
//
// K čemu to je: appka se bez účtu zastaví na přihlašovací obrazovce, takže
// nová obrazovka šla dosud ověřit jen testem výpočtu, ne očima. Tady se
// vykreslí skutečná komponenta ze `src/` s podstrčenou Supabase a auth
// (vite.nahled.config.ts). Zápisy (nová várka, měření, mazání) se drží
// v paměti a po obnovení stránky zmizí.
//
//   npx vite --config vite.nahled.config.ts   →   http://localhost:5199/obrazovky.html?c=varky
//
// Přidat další obrazovku = položka v OBRAZOVKY + data v mock/data.ts
// (a v mock/supabase.ts jen to, co ta obrazovka opravdu zavolá).
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import ToastHost from '../src/components/ToastHost';
import { VarkySklep } from '../src/components/VarkySklep';
import { ZtratyTankuPrehled } from '../src/components/ZtratyTankuPrehled';
import OpravaObjemuTanku from '../src/components/OpravaObjemuTanku';
import type { OpravaObjemu } from '../src/lib/opravaObjemu';
import { StaceniBezTanku } from '../src/components/StaceniBezTanku';
import BudouciZapisyPruh from '../src/components/BudouciZapisyPruh';
import type { Movement } from '../src/lib/stockLedger';
import StatistikaOdberatelu from '../src/components/StatistikaOdberatelu';
import StatistikaPoPivech from '../src/components/StatistikaPoPivech';
import StatistikaProdejny from '../src/components/StatistikaProdejny';
import StatistikaMalychSudu from '../src/components/StatistikaMalychSudu';
import { KrokoveZadavani, PrepinacDne } from '../src/components/KrokoveZadavani';
import { businessDateISO } from '../src/lib/businessDate';
import { ulozJson } from '../src/lib/uloziste';
import CoStocitOkno from '../src/components/CoStocitOkno';
import RozborScreen from '../src/screens/RozborScreen';
import ProdejnaScreen from '../src/screens/ProdejnaScreen';
import { BottlingTasksSettings } from '../src/components/BottlingTasksSettings';
import Statistika from '../src/screens/Statistika';
import StatistikaVystav from '../src/components/StatistikaVystav';
import { bohatyVystav } from './mock/vystav';
import ExportExcelScreen from '../src/screens/ExportExcelScreen';
import InventoryScreen from '../src/screens/InventoryScreen';
import Orders from '../src/screens/Orders';
import Zavoz from '../src/screens/Zavoz';
import { nastavTabulku } from './mock/supabase';
import ArchivTabulekNahrani from '../src/components/ArchivTabulekNahrani';
import ArchivOdberateleOkno from '../src/components/ArchivOdberateleOkno';
import ArchivProtiAppce from '../src/components/ArchivProtiAppce';
import type { RadekArchivu } from '../src/lib/archivTabulek';
import type { RadekAppky } from '../src/lib/archivProtiAppce';
import ImportStaceniLahviExcel from '../src/components/ImportStaceniLahviExcel';
import ImportExcelScreen from '../src/screens/ImportExcelScreen';
import * as data from './mock/data';

/** Vymyšlená historie objednávek tří odběratelů od července do dneška. */
function NahledOdberatelu({ rezim = 'jeden' }: { rezim?: 'jeden' | 'podil' }) {
  const dnes = businessDateISO();
  const orders: { id: string; place_name: string; delivery_date: string | null; order_date: string; status: string }[] = [];
  const orderItems: { order_id: string; beer_id: string; package_id: string; quantity: number }[] = [];
  const zacatek = new Date(Date.UTC(Number(dnes.slice(0, 4)), Number(dnes.slice(5, 7)) - 6, 3));
  let n = 0;
  for (const [misto, krok, pocet] of [['Lokálka Říčany', 9, 4], ['Maneo', 14, 6], ['Hospoda U Zajíce', 21, 3]] as const) {
    for (let d = new Date(zacatek); d.toISOString().slice(0, 10) <= dnes; d.setUTCDate(d.getUTCDate() + krok)) {
      const den = d.toISOString().slice(0, 10);
      const id = `no-${n++}`;
      orders.push({ id, place_name: misto, delivery_date: n % 7 === 0 ? null : den, order_date: den, status: n % 11 === 0 ? 'storno' : 'nova' });
      orderItems.push({ order_id: id, beer_id: 'b-12sv', package_id: 'p-keg50', quantity: pocet + (n % 3) });
      orderItems.push({ order_id: id, beer_id: 'b-11sv', package_id: 'p-keg30', quantity: (n % 4) + 1 });
      if (n % 2 === 0) orderItems.push({ order_id: id, beer_id: 'b-12tm', package_id: 'p-keg20', quantity: 2 });
    }
  }
  // 📊 Celek pro „Podíl z celku" (14. 12. 2026): navíc jedno jméno ze starých tabulek, které ještě není přiřazené, a stáčení po měsících.
  const nepriraz = { id: 'no-x', place_name: 'Neznámé jméno', delivery_date: `${dnes.slice(0, 7)}-01`, order_date: `${dnes.slice(0, 7)}-01`, status: 'archiv' };
  const neprirazPolozky = [{ order_id: 'no-x', beer_id: 'b-12sv', package_id: 'p-keg30', quantity: 3 }];
  orderItems.push({ order_id: 'no-0', beer_id: 'b-11sv', package_id: 'p-lah05', quantity: 60 });
  orderItems.push({ order_id: 'no-1', beer_id: 'b-11sv', package_id: 'p-lah05', quantity: 120 });
  // Skutečný seznam má kolem šedesáti odběratelů — v pohledu „Podíl z celku" jich je tolik i tady, ať je vidět, jak se vybírá.
  if (rezim === 'podil') {
    // Dlouhá jména (revize 14. 12. 2026): u osy grafu se mají zalomit podle šířky písma, ne uříznout po osmnácti znacích.
    ['Restaurace a penzion U Zlatého Lva', 'HOSPODA NA VÝHLEDECH SPOLEK PŘÁTEL PIVA', 'WWWWWWWWWWWWWWWWWWWWWWWW'].forEach((jmeno, k) => {
      const id = `no-d${k}`;
      const den = `${dnes.slice(0, 4)}-${String(8 + k).padStart(2, '0')}-12`; // srpen, září, říjen (dvouciferný měsíc)
      orders.push({ id, place_name: jmeno, delivery_date: den, order_date: den, status: 'nova' });
      orderItems.push({ order_id: id, beer_id: 'b-12sv', package_id: 'p-keg30', quantity: 20 - k * 5 });
    });
    for (let i = 1; i <= 55; i++) {
      const id = `no-m${i}`;
      const den = `${dnes.slice(0, 4)}-${String((i % 6) + 7).padStart(2, '0')}-10`;
      orders.push({ id, place_name: `Hospoda ${String(i).padStart(2, '0')}`, delivery_date: den, order_date: den, status: 'nova' });
      orderItems.push({ order_id: id, beer_id: 'b-12sv', package_id: 'p-keg30', quantity: 1 + (i % 4) });
    }
  }
  const sudy: any[] = [];
  const lahve: any[] = [];
  for (let m = 0; m < 6; m++) {
    const den = `${new Date(Date.UTC(Number(dnes.slice(0, 4)), Number(dnes.slice(5, 7)) - 1 - m, 1)).toISOString().slice(0, 8)}05`;
    sudy.push({ entry_date: den, beer_id: 'b-12sv', package_id: 'p-keg50', quantity: 24 }, { entry_date: den, beer_id: 'b-11sv', package_id: 'p-keg30', quantity: 20 }, { entry_date: den, beer_id: 'b-12tm', package_id: 'p-keg20', quantity: 8 });
    lahve.push({ entry_date: den, beer_id: 'b-11sv', package_id: 'p-lah05', quantity: 400 });
  }
  const celek = { objednavky: [...orders, nepriraz], polozky: [...orderItems, ...neprirazPolozky], sudy, lahve, neprirazenych: 1 };
  const sloucena = new Map([['Lokálka Říčany', ['Dadali', 'Jona']]]);
  // Pohled a výběr se pamatují v telefonu — scénář je nastaví napevno, ať vypadá pokaždé stejně.
  ulozJson('statistika_odberatele_rezim', rezim);
  if (rezim === 'podil') ulozJson('statistika_podil_vyber', ['Lokálka Říčany', 'Maneo']);
  return <div style={{ maxWidth: 760 }}><StatistikaOdberatelu key={rezim} orders={orders} orderItems={orderItems} obaly={data.packages as any} piva={data.beers as any} dnes={dnes} celek={celek} sloucena={sloucena} /></div>;
}

/** Sklad → pruh „zápisy na den po dnešku": vymyšlené pohyby dva až čtyři dny dopředu (14. 12. 2026). */
function NahledBudoucichZapisu() {
  const dnes = businessDateISO();
  const za = (n: number) => { const d = new Date(`${dnes}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const pohyby = [
    { kind: 'kegovani', date: za(2), qty: 63, beer_id: 'b-12sv', package_id: 'p-keg30' },
    { kind: 'staceni', date: za(4), qty: 120, beer_id: 'b-12sv', package_id: 'p-pet1' },
    { kind: 'fasovani', date: za(4), qty: -6, beer_id: 'b-12sv', package_id: 'p-pet1' },
  ] as Movement[];
  return <div style={{ maxWidth: 420 }}><BudouciZapisyPruh pohyby={pohyby} dnes={dnes} otevri={() => {}} /></div>;
}

/** Okno stáčení se skutečným přepínačem dne — plán je vymyšlený, datum zápisu drží stav. */
function OknoStaceniJine() {
  const dnes = businessDateISO();
  const [datum, setDatum] = useState(dnes);
  const [den, setDen] = useState('tyden');
  const [pocty, setPocty] = useState<Record<string, number>>({});
  const pondeli = (() => { const d = new Date(dnes + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d; })();
  const dnyPlanu = [['po', 'Po', 0], ['st', 'St', 2], ['pa', 'Pá', 4]].map(([day, label, o]) => {
    const d = new Date(pondeli); d.setUTCDate(d.getUTCDate() + (o as number));
    return { day: day as string, label: label as string, date: d.toISOString().slice(0, 10) };
  });
  return (
    <KrokoveZadavani
      beer={data.beers[0] as any}
      podtitul="Stáčení KEG"
      onZavrit={() => {}}
      den={datum === dnes ? 'dnes' : datum}
      kroky={[{
        stitek: 'Kolik sudů',
        otazka: 'Kolik sudů?',
        obaly: [{ id: 'p-keg50', label: '50 l' }, { id: 'p-keg30', label: '30 l' }, { id: 'p-keg20', label: '20 l' }],
        jednotka: (o) => `sudů ${o.label}`,
        mnozstvi: (id) => pocty[id] ?? 0,
        nastav: (id, n) => setPocty((p) => ({ ...p, [id]: n })),
        rychle: () => [2, 4, 6],
        dalsiText: '+ další velikost',
        nahore: (
          <PrepinacDne
            dny={dnyPlanu}
            vybrany={den}
            zmen={setDen}
            chybi={{ st: 3 }}
            bezTerminu="__bez__"
            datum={{ den: datum, dnes, zmen: setDatum }}
          />
        ),
      }]}
    />
  );
}

// Ruční opravy objemu tanku (2. 12. 2026) — vymyšlené, jen pro náhled.
const OPRAVY_UKAZKA: OpravaObjemu[] = [
  { id: 'op1', tank_id: 't8', tank_label: 'Tank 8', beer_id: 'b-12sv', beer_name: '12° Světlý ležák', cyklus_od: '2026-11-20T07:00:00Z', pocatek_l: 7000, objem_pred_l: 4262, objem_po_l: 4200, poznamka: 'změřeno stavoznakem', provedl_jmeno: 'Honza', created_at: '2026-12-02T13:05:00Z' },
  { id: 'op2', tank_id: 't7', tank_label: 'Tank 7', beer_id: 'b-jan', beer_name: 'Jantar', cyklus_od: '2026-11-01T07:00:00Z', pocatek_l: 3700, objem_pred_l: 2000, objem_po_l: 1900, poznamka: 'kvasnice na dně', provedl_jmeno: 'Petr', created_at: '2026-11-28T09:40:00Z' },
  { id: 'op3', tank_id: 't8', tank_label: 'Tank 8', beer_id: 'b-12sv', beer_name: '12° Světlý ležák', cyklus_od: '2026-10-05T07:00:00Z', pocatek_l: 7500, objem_pred_l: 300, objem_po_l: 320, poznamka: null, provedl_jmeno: 'Honza', created_at: '2026-11-12T16:20:00Z' },
];

/**
 * Týden objednávek pro náhled filtrů (Rozvoz, Objednávky): osm odběratelů, pět piv, sudy i lahve. VYMYŠLENÉ.
 * Dny od pondělí tohoto týdne, ať má seznam co ukázat, kdykoli se náhled otevře.
 */
function nastavTydenObjednavek() {
  const dnes = businessDateISO();
  const pondeli = new Date(`${dnes}T00:00:00Z`);
  pondeli.setUTCDate(pondeli.getUTCDate() - ((pondeli.getUTCDay() + 6) % 7));
  const den = (n: number) => { const d = new Date(pondeli); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const kody = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne'];
  const odberatele: [string, number][] = [
    ['Hospoda U Zajíce', 0], ['Restaurace Na Mlýně', 1], ['Pivnice Sokolovna', 2], ['Bistro Chmel', 3],
    ['Lokálka Říčany', 3], ['Duck and Dog', 3], ['Kavárna Slad', 4], ['Penzion Mlýn', 4],
  ];
  nastavTabulku('places', odberatele.map(([name], i) => ({ id: `pl-${i}`, name })));
  nastavTabulku('orders', odberatele.map(([name, d], i) => ({
    id: `ro-${i}`, place_id: `pl-${i}`, place_name: name, order_date: den(0), delivery_date: den(d), delivery_day: kody[d],
    status: 'nova', is_delivered: false, is_prepared: false, is_packaged: false, source: 'rucne', note: null, created_at: `${den(0)}T08:00:00Z`, zavoz_cislo: 1,
  })));
  const radky: [number, string, string, number][] = [
    [0, 'b-12sv', 'p-keg30', 4], [0, 'b-11sv', 'p-keg50', 2],
    [1, 'b-12sv', 'p-keg50', 1], [1, 'b-10de', 'p-keg30', 3], [1, 'b-12sv', 'p-lah05', 24],
    [2, 'b-11sv', 'p-keg30', 5], [2, 'b-12tm', 'p-keg20', 2],
    [3, 'b-12sv', 'p-keg30', 3], [3, 'b-08os', 'p-lah05', 12],
    [4, 'b-12sv', 'p-keg30', 2], [4, 'b-11sv', 'p-keg30', 2], [4, 'b-summ', 'p-keg20', 4],
    [5, 'b-11sv', 'p-keg50', 3], [5, 'b-11sv', 'p-keg20', 4],
    [6, 'b-12sv', 'p-lah033', 48], [6, 'b-10de', 'p-lah05', 24],
    [7, 'b-12tm', 'p-keg30', 2], [7, 'b-12sv', 'p-keg20', 2],
  ];
  nastavTabulku('order_items', radky.map(([o, beer, pkg, quantity], i) => ({
    id: `ri-${i}`, order_id: `ro-${o}`, beer_id: beer, beer_name: data.beers.find((b) => b.id === beer)?.name ?? beer,
    package_id: pkg, package_label: data.packages.find((p) => p.id === pkg)?.label ?? pkg, quantity, is_prepared: false, is_bottled: false,
  })));
}

const OBRAZOVKY = {
  varky: { popis: 'Sklep → Várky & kvašení', vykresli: () => <VarkySklep beers={data.beers as any} tanks={data.cellar_tanks as any} /> },
  ztraty: { popis: 'Sklep → Ztráty při stáčení (i výtraty z ručních oprav objemu)', vykresli: () => <ZtratyTankuPrehled cycles={data.cellar_tank_cycles as any} opravy={OPRAVY_UKAZKA} /> },
  // Okno „Opravit objem" u tanku (2. 12. 2026).
  opravaObjemu: {
    popis: 'Sklep → Opravit objem (okno)',
    vykresli: () => (
      <OpravaObjemuTanku
        tank={{ id: 't8', label: 'Tank 8', current_volume_l: 4200, initial_volume_l: 7000, current_beer_name: '12° Světlý ležák' }}
        kapacitaL={7500}
        opravyVCyklu={OPRAVY_UKAZKA.slice(0, 1)}
        onClose={() => {}}
        onUlozeno={() => {}}
      />
    ),
  },
  // Statistika → Odběratelé: jeden odběratel podrobně (2. 12. 2026). Vymyšlená historie od července.
  odberatele: { popis: 'Statistika → Odběratelé (jeden odběratel podrobně)', vykresli: () => <NahledOdberatelu /> },
  podilOdberatelu: { popis: 'Statistika → Odběratelé → Podíl z celku (víc odběratelů naklikaných)', vykresli: () => <NahledOdberatelu rezim="podil" /> },
  // Okno stáčení KEG s výběrem dne: „Jiné" místo „Týden" otevře kalendář (2. 12. 2026).
  staceniJine: { popis: 'Stáčení KEG — okno s výběrem dne („Jiné" = kalendář)', vykresli: () => <OknoStaceniJine /> },
  // Rovnou jen tento a minulý měsíc, starší pod „Starší (N)" (2. 12. 2026).
  bezTanku: {
    popis: 'Sklep → Stáčení bez tanku (tento a minulý měsíc, starší schované)',
    vykresli: () => {
      const dnes = new Date();
      const den = (mesicu: number, d: number) => new Date(Date.UTC(dnes.getFullYear(), dnes.getMonth() - mesicu, d)).toISOString().slice(0, 10);
      const radek = (id: string, entry_date: string, beer_id: string, beer_name: string, quantity: number) =>
        ({ id, entry_date, beer_id, beer_name, package_id: 'p-keg50', package_label: 'KEG 50l', quantity, cellar_tank_id: null });
      const kegging = [
        radek('bt1', den(0, 1), 'b-12sv', '12° Světlý ležák', 6),
        radek('bt2', den(1, 12), 'b-11sv', '11° Světlá', 4),
        radek('bt3', den(2, 20), 'b-10de', '10° Desítka', 3),
        radek('bt4', den(2, 6), 'b-12sv', '12° Světlý ležák', 8),
      ];
      return <div style={{ maxWidth: 640 }}><StaceniBezTanku kegging={kegging} tanks={data.cellar_tanks as any} beers={data.beers as any} packages={data.packages as any} onZmena={() => {}} /></div>;
    },
  },
  budouciZapisy: { popis: 'Sklad → pruh „zápisy na den po dnešku"', vykresli: () => <NahledBudoucichZapisu /> },
  rozbor: { popis: 'Rozbor (týden / měsíc)', vykresli: () => <div style={{ maxWidth: 520 }}><RozborScreen setPage={() => {}} /></div> },
  costocit: { popis: 'Domů → Co stočit', vykresli: () => <div style={{ maxWidth: 420 }}><CoStocitOkno setPage={() => {}} sudy lahve /></div> },
  // Výdej ze skladu — tatáž komponenta se jen přepíná tabulkou, takže
  // „Prodejna" (obchod) i „Personál" ukazují i tlačítko „Odfasovat".
  prodejna: { popis: 'Fasování → Prodejna (obchod)', vykresli: () => <ProdejnaScreen table="fasovani_private" title="Fasování" /> },
  personal: { popis: 'Fasování → Personál', vykresli: () => <ProdejnaScreen table="fasovani" title="Fasování" showVycep /> },
  odpis: { popis: 'Fasování → Odpis (důvod odpisu)', vykresli: () => <ProdejnaScreen table="writeoffs" title="Odpis" /> },
  potreby: { popis: 'Nastavení → Potřeby stáčení', vykresli: () => <BottlingTasksSettings setPage={() => {}} /> },
  statistika: { popis: 'Statistika', vykresli: () => <Statistika /> },
  // Grafy výstavu nad bohatšími daty (rok a půl stáčení) — na pár řádcích
  // běžného náhledu není vidět trend ani to, jak se sloupce vejdou na telefon.
  vystavGrafy: { popis: 'Statistika → Výstav (grafy, rok a půl dat)', vykresli: () => <VystavGrafy /> },
  // Statistika → Prodejna: kolik, kdy a co se fasovalo do obchodu (2. 12. 2026). Vymyšlené zápisy od července.
  prodejnaStat: { popis: 'Statistika → Prodejna (fasování do obchodu)', vykresli: () => <NahledProdejny /> },
  // Okno „Starší data do statistik" (Excel → Import, jen správce) — nahrání tabulek z Disku do 30. 6. 2026.
  archivNahrani: {
    popis: 'Excel → Import → Starší data do statistik (okno nahrání)',
    vykresli: () => {
      nastavTabulku('archiv_tabulek_nahrani', [{
        id: 'n-keg', zdroj: 'keg', soubor: 'Stáčení KEG.xlsx', stav: 'aktivni', radku_ocekavano: 921, nahral_jmeno: 'Majitel',
        aktivovano_at: '2026-12-02T19:00:00Z', souhrn: { litry: 248735, od: '2024-11-04', do: '2026-06-28' },
      }]);
      return <ArchivTabulekNahrani open onClose={() => {}} />;
    },
  },
  // Okno nahrání → „Po 30. 6. 2026: tabulka × appka" (3. 12. 2026). Řádky i zápisy jsou VYMYŠLENÉ.
  archivProtiAppce: {
    popis: 'Excel → Import → Starší data do statistik: tabulka × appka po 30. 6.',
    vykresli: () => <NahledProtiAppce />,
  },
  // Okno „Odběratelé z tabulek" (3. 12. 2026): jména z tabulky objednávek → odběratelé v appce.
  // Katalog i jména jsou VYMYŠLENÁ (obsah skutečných tabulek do gitu nesmí).
  archivOdberatele: {
    popis: 'Statistika / Excel → Import → Odběratelé z tabulek (přiřazení jmen)',
    vykresli: () => { nastavOdberateleZTabulek(); return <ArchivOdberateleOkno open onClose={() => {}} />; },
  },
  // Statistika se staršími objednávkami z tabulek: žebříček odběratelů a poznámka s „Přiřadit odběratele".
  statistikaTabulky: {
    popis: 'Statistika s objednávkami z tabulek (žebříček, záložka Odběratelé)',
    vykresli: () => { nastavOdberateleZTabulek(); return <Statistika />; },
  },
  // Malé sudy s odběrateli s vlastními sudy (3. 12. 2026): dlaždice „Do sudů odběratelů". Čísla vymyšlená.
  maleSudyOdberatele: { popis: 'Statistika → Malé sudy (dlaždice Do sudů odběratelů)', vykresli: () => <NahledMalychSudu /> },
  // Po pivech s grafem vývoje piv v čase a mezi sebou (2. 12. 2026).
  poPivech: { popis: 'Statistika → Po pivech (graf vývoje piv)', vykresli: () => <PoPivechGrafy /> },
  importStaceni: {
    popis: 'Stáčení lahví → Import z Excelu',
    vykresli: () => (
      <ImportStaceniLahviExcel open onClose={() => {}} beers={data.beers as any} packages={data.packages as any} onImported={() => {}} />
    ),
  },
  importExcel: { popis: 'Načíst z Excelu (rozcestník)', vykresli: () => <ImportExcelScreen /> },
  // Export s tlačítkem „Odeslat e-mailem" — edge funkce posli-export je tu
  // vymyšlená (viz falesnyPosliExport), nic se doopravdy neodesílá.
  // Objednávky a Rozvoz s filtrem piva, obalu a odběratele jedním klepnutím (8. 12. 2026).
  objednavkySeznam: {
    popis: 'Objednávky — seznam (chipy piva a obalu)',
    vykresli: () => { nastavTydenObjednavek(); return <Orders initialViewMode="detail" />; },
  },
  rozvoz: {
    popis: 'Rozvoz objednávek (chipy piva, obalu, odběratele)',
    vykresli: () => { nastavTydenObjednavek(); return <Zavoz />; },
  },
  maleSudyNadPocet: {
    popis: 'Objednávky — malé sudy nad počet a „Vyškrtnout"',
    // Naklikané jsou jen 4 dvacítky, otevřené objednávky jich chtějí víc → červený rámeček s „Vyškrtnout".
    vykresli: () => { nastavTabulku('male_sudy', [{ package_id: 'p-keg20', pocet: 4, updated_at: new Date().toISOString(), zapocitat_plne: false }]); return <Orders />; },
  },
  inventura: { popis: 'Inventura (měsíc) — počítání v poli 58+17×12+2', vykresli: () => <InventoryScreen setPage={() => {}} /> },
  exportExcel: { popis: 'Export do Excelu (+ e-mailem)', vykresli: () => { falesnyPosliExport(); return <ExportExcelScreen />; } },
} as const;

/** Vymyšlený katalog odběratelů a archiv objednávek z tabulek (do 30. 6. 2026) pro okno přiřazení a Statistiku. */
function nastavOdberateleZTabulek() {
  nastavTabulku('places', [
    { id: 'pl-zaj', name: 'Hospoda U Zajíce' }, { id: 'pl-kop', name: 'Restaurace Na Kopci' }, { id: 'pl-sud', name: 'Pivnice Sud' },
    { id: 'pl-chm', name: 'Bistro Chmel' }, { id: 'pl-sla', name: 'Kavárna Slad' }, { id: 'pl-mlyn', name: 'Penzion Mlýn' },
  ]);
  nastavTabulku('place_aliases', [{ wrong_name: 'mlynek', correct_name: 'Penzion Mlýn', place_id: 'pl-mlyn' }]);
  nastavTabulku('archiv_odberatele', [{
    jmeno_norm: 'stara posta', jmeno: 'Stará pošta', place_id: null, vlastni_jmeno: 'Stará pošta (zavřená)', neuvedeny: false,
    nastavil_jmeno: 'Majitel', updated_at: '2026-12-03T08:00:00Z',
  }]);
  const jmena: [string | null, number][] = [
    ['Hospoda U Zajíce', 9], ['U Zajice', 4], ['na kopci', 5], ['Pivnice Sut', 3], ['Chmel + Slad', 2], ['Kavarna', 3],
    ['Akce hasiči — ples v sokolovně, pivo na účet sboru', 1], ['Stará pošta', 3], ['mlynek', 2], [null, 1], ['Restaurace Na Kopci', 6],
  ];
  const radky: Record<string, unknown>[] = [];
  jmena.forEach(([jmeno, pocet], i) => {
    for (let k = 0; k < pocet; k++) {
      const mesic = String(1 + ((i + k) % 6)).padStart(2, '0');
      const rok = k % 2 === 0 ? 2026 : 2025;
      radky.push({
        zdroj: 'objednavky', den: `${rok}-${mesic}-${String(3 + k * 2).padStart(2, '0')}`, pivo: '12° Světlý ležák', beer_id: 'b-12sv',
        limonada: false, odberatel_text: jmeno, druh_obalu: 'keg', objem_l: 50, kusu: 2 + (k % 3), litry: 50 * (2 + (k % 3)),
      });
    }
  });
  // Tabulka objednávek začíná jako ostatní v listopadu 2024 — ať jde odběratele srovnat i za rok proti loňsku.
  radky.push({
    zdroj: 'objednavky', den: '2024-11-05', pivo: '12° Světlý ležák', beer_id: 'b-12sv', limonada: false,
    odberatel_text: 'Hospoda U Zajíce', druh_obalu: 'keg', objem_l: 50, kusu: 2, litry: 100,
  });
  // Stáčení, lahve a prodejna z tabulek od 4. 11. 2024 do 30. 6. 2026 (jako skutečné tabulky — rok 2024 jen
  // listopad a prosinec), ať je vidět porovnání let. Čísla jsou VYMYŠLENÁ: léto víc, zima míň.
  const sezona = [0.7, 0.65, 0.85, 0.95, 1.1, 1.35, 1.3, 1.2, 1.0, 0.8, 0.75, 0.8];
  const archivRadek = (zdroj: string, den: string, beer: string, pivo: string, druh: string, objem: number, kusu: number) => ({
    zdroj, den, pivo, beer_id: beer, limonada: false, odberatel_text: null, druh_obalu: druh, objem_l: objem, kusu, litry: objem * kusu,
  });
  for (let i = 0; i < 20; i++) {
    const rok = 2024 + Math.floor((10 + i) / 12);
    const m = ((10 + i) % 12) + 1;
    const mm = String(m).padStart(2, '0');
    const s = sezona[m - 1] * (rok === 2026 ? 1.08 : 1);
    radky.push(archivRadek('keg', `${rok}-${mm}-${m === 11 && rok === 2024 ? '04' : '10'}`, 'b-12sv', '12° Světlý ležák', 'keg', 50, Math.round(22 * s)));
    radky.push(archivRadek('keg', `${rok}-${mm}-17`, 'b-11sv', '11° Světlá', 'keg', 30, Math.round(14 * s)));
    radky.push(archivRadek('rezani', `${rok}-${mm}-20`, 'b-10de', '10° Desítka', 'keg', 30, Math.round(9 * s)));
    if (rok > 2024 && m >= 5 && m <= 9) radky.push(archivRadek('keg', `${rok}-${mm}-24`, 'b-summ', 'Summer Ale', 'keg', 30, Math.round(6 * s)));
    radky.push(archivRadek('lahve', `${rok}-${mm}-12`, 'b-12sv', '12° Světlý ležák', 'bottle', 0.5, Math.round(300 * s)));
    radky.push(archivRadek('prodejna', `${rok}-${mm}-14`, 'b-12sv', '12° Světlý ležák', 'bottle', 0.5, Math.round(60 * s)));
  }
  // `litry` v databázi dopočítává sloupec GENERATED (kusu × objem_l).
  nastavTabulku('archiv_tabulek', radky);
}

/** Vymyšlená edge funkce posli-export pro náhled: správce, e-mail nastavený, odeslání projde. */
function falesnyPosliExport() {
  const w = window as unknown as { __posliExport?: boolean };
  if (w.__posliExport) return;
  w.__posliExport = true;
  const puvodni = window.fetch.bind(window);
  let stav = { nastaveno: true, komu: ['ucetni@firma.cz'], kopie: ['majitel@gmail.com'], jeAdmin: true, odesilatel: 'majitel@gmail.com', server: 'smtp.gmail.com', maHeslo: true };
  window.fetch = async (vstup: RequestInfo | URL, init?: RequestInit) => {
    if (!String(vstup).includes('posli-export')) return puvodni(vstup, init);
    const telo = JSON.parse(String(init?.body ?? '{}'));
    const odpoved = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (telo.akce === 'nastav') { stav = { ...stav, komu: String(telo.komu).split(/[,;\s]+/).filter(Boolean), kopie: String(telo.kopie).split(/[,;\s]+/).filter(Boolean), odesilatel: telo.odesilatel, server: telo.server }; return odpoved(stav); }
    if (telo.akce === 'posli') return odpoved({ ok: true, prijemci: [...stav.komu, ...stav.kopie] });
    if (telo.akce === 'zkouska') return odpoved({ ok: true, prijemci: [stav.odesilatel] });
    return odpoved(stav);
  };
}

function NahledProdejny() {
  // Vymyšlené zápisy: od července dvakrát týdně (út a pá), kolem Vánoc víc.
  const dnes = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const zapisy: { entry_date: string; beer_id: string; package_id: string; quantity: number }[] = [];
  const piva = ['b-12sv', 'b-11sv', 'b-10de', 'b-12tm'];
  const obaly = ['p-lah1', 'p-lah15', 'p-lah05'];
  const start = new Date(Date.UTC(dnes.getUTCFullYear(), 6, 1));
  for (let d = new Date(start), i = 0; d <= dnes; d.setUTCDate(d.getUTCDate() + 1)) {
    const den = d.getUTCDay();
    if (den !== 2 && den !== 5) continue;
    i += 1;
    zapisy.push({ entry_date: iso(d), beer_id: piva[i % piva.length], package_id: obaly[i % obaly.length], quantity: 6 + (i % 5) * 2 + (d.getUTCMonth() >= 10 ? 4 : 0) });
  }
  const obalyNahled = [
    { id: 'p-lah1', label: '1l', kind: 'bottle', volume_l: 1 },
    { id: 'p-lah15', label: '1.5l', kind: 'bottle', volume_l: 1.5 },
    { id: 'p-lah05', label: '0.5l', kind: 'bottle', volume_l: 0.5 },
  ];
  // Limonády jdou zvlášť (jen součet pod souhrnem).
  const limonady = [{ entry_date: iso(new Date(Date.UTC(dnes.getUTCFullYear(), dnes.getUTCMonth(), 1))), beer_id: null, beer_name: 'Citron', package_id: 'p-lah05', quantity: 20 }];
  return <div style={{ maxWidth: 760 }}><StatistikaProdejny zapisy={zapisy} limonady={limonady} obaly={obalyNahled} piva={data.beers as any} dnes={businessDateISO()} /></div>;
}

/** Porovnání tabulky s appkou: červenec sedí, srpen se liší (tabulka přestala být úplná). Vymyšlená čísla. */
function NahledProtiAppce() {
  const ex = (den: string, pivo: string, objemL: number, kusu: number): RadekArchivu => ({
    zdroj: 'prodejna', den, radek: 20, pivo, pivoText: null, limonada: false, odberatelText: null, druhObalu: 'bottle', objemL, kusu, litry: kusu * objemL,
  });
  const ap = (den: string, pivo: string, objemL: number, kusu: number): RadekAppky => ({ den, pivo, druh: 'bottle', objemL, kusu });
  const radky = [
    ex('2026-07-03', '12° Světlá', 1, 24), ex('2026-07-03', 'Desítka', 0.5, 40), ex('2026-07-17', 'Jantar', 1, 12),
    ex('2026-08-07', '12° Světlá', 1, 18), ex('2026-08-21', 'Desítka', 0.5, 20),
  ];
  const appka = [
    ap('2026-07-03', '12° Světlá', 1, 24), ap('2026-07-03', 'Desítka', 0.5, 40), ap('2026-07-17', 'Jantar', 1, 12),
    ap('2026-08-07', '12° Světlá', 1, 18), ap('2026-08-14', 'Polotmavá 13°', 1.5, 12), ap('2026-08-21', 'Desítka', 0.5, 32),
  ];
  return (
    <div className="p-3 max-w-xl">
      <ArchivProtiAppce zdroj="prodejna" radky={radky} nacti={async () => ({ radky: appka })} />
    </div>
  );
}

function NahledMalychSudu() {
  const dnes = businessDateISO();
  const den = (n: number) => { const d = new Date(`${dnes}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const obj = (id: string, misto: string, n: number) => ({ id, place_name: misto, delivery_date: den(n), order_date: den(n + 2), status: 'nova', is_delivered: n > 0 });
  const orders = [obj('m1', 'Hospoda U Zajíce', 1), obj('m2', 'Duck and Dog', 2), obj('m3', 'MARTIN', 3), obj('m4', 'Kiosek u koupaliště', 4)];
  const items = [
    { order_id: 'm1', beer_id: 'b-12sv', package_id: 'p-keg20', quantity: 3 },
    { order_id: 'm2', beer_id: 'b-11sv', package_id: 'p-keg20', quantity: 6 },
    { order_id: 'm2', beer_id: 'b-11sv', package_id: 'p-keg15', quantity: 2 },
    { order_id: 'm3', beer_id: 'b-10de', package_id: 'p-keg10', quantity: 3 },
    { order_id: 'm4', beer_id: 'b-12sv', package_id: 'p-keg15', quantity: 2 },
  ];
  const stoceni = [
    { entry_date: den(4), package_id: 'p-keg20', quantity: 8, note: null },
    { entry_date: den(4), package_id: 'p-keg15', quantity: 4, note: null },
    { entry_date: den(3), package_id: 'p-keg10', quantity: 3, note: null },
    { entry_date: den(2), package_id: 'p-keg20', quantity: 1, note: 'do sudů odběratele (Duck and Dog)' },
  ];
  // Náhledová data mají jen 20 l — malé 15 l a 10 l se přidají jen sem.
  const obaly = [...(data.packages as any[]), { id: 'p-keg15', label: 'KEG 15l', kind: 'keg', volume_l: 15 }, { id: 'p-keg10', label: 'KEG 10l', kind: 'keg', volume_l: 10 }];
  return <div style={{ maxWidth: 760 }}><StatistikaMalychSudu orders={orders} orderItems={items} obaly={obaly} piva={data.beers as any} dnes={dnes} stoceni={stoceni} vyskrtnute={[]} /></div>;
}

function PoPivechGrafy() {
  const [d] = useState(bohatyVystav);
  return <div style={{ maxWidth: 760 }}><StatistikaPoPivech sudy={d.keggingRows} lahve={d.bottlingRows} obaly={d.obaly as any} piva={d.piva as any} dnes={d.dnes} /></div>;
}

function VystavGrafy() {
  const [data] = useState(bohatyVystav);
  const [obdobi, setObdobi] = useState<'tyden' | 'mesic' | 'rok' | 'vse'>('mesic');
  return <StatistikaVystav {...(data as any)} obdobi={obdobi} onObdobi={setObdobi} />;
}

type Klic = keyof typeof OBRAZOVKY;

function Obrazovky() {
  const zUrl = new URLSearchParams(window.location.search).get('c') as Klic | null;
  const [aktivni, setAktivni] = useState<Klic>(zUrl && zUrl in OBRAZOVKY ? zUrl : 'varky');

  function vyber(k: Klic) {
    setAktivni(k);
    const url = new URL(window.location.href);
    url.searchParams.set('c', k);
    window.history.replaceState(null, '', url);
  }

  return (
    <div style={{ padding: 12, minHeight: '100vh', background: '#f5f5f5' }}>
      <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, fontFamily: 'system-ui, sans-serif', fontSize: 14 }}>
        <strong style={{ alignSelf: 'center' }}>Náhled:</strong>
        {(Object.keys(OBRAZOVKY) as Klic[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => vyber(k)}
            aria-pressed={aktivni === k}
            style={{
              padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
              border: '1px solid #b45309',
              background: aktivni === k ? '#b45309' : '#fff',
              color: aktivni === k ? '#fff' : '#78350f',
            }}
          >
            {OBRAZOVKY[k].popis}
          </button>
        ))}
      </nav>
      {OBRAZOVKY[aktivni].vykresli()}
      <ToastHost />
    </div>
  );
}

createRoot(document.getElementById('obrazovky')!).render(<Obrazovky />);
