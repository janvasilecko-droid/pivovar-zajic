// 🗓️ Týdenní inventura — spočítat sklad každý týden, ne jednou za měsíc.
//
// Rozdíl se NEUKLÁDÁ jako nový stav. Řádek v `inventory` je podle skladové
// knihy reset a tiše by rozdíl spolkl — číslo by sedělo, ale stáčení KEG,
// stáčení lahví ani sklad by o něm nevěděly. Propisuje se proto TAM, KDE
// VZNIKL: přebytek jako chybějící zápis stáčení, manko jako záporný řádek.
// Do `tydenni_inventura` jde jen záznam o tom, že se počítalo a jak to
// dopadlo — aby šlo po týdnech dohledat, kde se rozdíl vzal.
//
// Zapisuje se stejnými funkcemi jako u měsíční uzávěrky (lib/inventoryFix.ts,
// lib/tankZapis.ts). Vlastní verze zápisu by byla druhá pravda o tomtéž.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarRange, Calculator, Check, ChevronLeft, ChevronRight, ClipboardList, Clock, ExternalLink, ListChecks, MinusCircle, Plus, RefreshCw, Save, Search, SkipForward, Wand2 } from 'lucide-react';
import { supabase, fetchAllRows, formatPackageLabel, beerBg, beerText } from '../lib/supabase';
import { Spinner } from './ui';
import { QuickCountModal } from './QuickCountModal';
import { businessDateISO } from '../lib/businessDate';
import { nactiSkladovouKnihu, type SkladovaKniha } from '../lib/skladovaKnihaData';
import { MOVEMENT_LABELS, movementsFor, stockAsOf, stockKey } from '../lib/stockLedger';
import { kegovaniZapisy, lahvoveZapisy } from '../lib/inventoryFix';
import { datumDoplnkuStaceni } from '../lib/odecteniZKegovani';
import { hlaskaOdectu, odectiZeStocenych } from '../lib/odecetStaceni';
import { rozdelSudyDoTanku, type TankProRozdeleni } from '../lib/tankRozdeleni';
import { odectiZTanku } from '../lib/tankZapis';
import {
  jenAktivni, ocekavanyStavTydne, popisTydne, posunDnu, radkyTydne, souhrnTydne, stitekTydne, tydenObdobi, vychoziTyden,
  zaznamKontroly, zaznamDorovnani, type MinulyTydenStav, type TydenniRadek, type TydenObdobi,
 poznamkaTydenniInventury } from '../lib/tydenniInventura';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { popisPolozek, objednavkaShoduje, zapisShoduje, type PrehledObjednavka, type PrehledZapis } from '../lib/tydenniPrehled';
import { StitekStavu } from './StitekStavu';
import { lzeUlozitKoncept, slucInventuru } from '../lib/rozepsanaInventura';
import { nactiJson, ulozJson } from '../lib/uloziste';
import { AUTOUKLADANI_MS, duvodBlokace, radkyNeulozene, rozdelNeulozene, vetyPruhu } from '../lib/autoulozeniUpravySkladu';
import { chyba, oznam, potvrd, uspech, varovani } from '../lib/toast';
import { zapamatujPozici } from '../lib/drzPozici';
import PoleSVypoctem from './PoleSVypoctem';
import { puvodStavu } from '../lib/puvodMinusu';
import { nactiSdilenouTabulku } from '../lib/sdilenaData';
import { cenaKusu, formatKc, hodnotaInventury } from '../lib/hodnotaInventury';
import StaraDataPruh from './StaraDataPruh';
import type { CenaPolozky } from '../lib/hodnotaObjednavky';
import { jeLimonada } from '../lib/limonady';

export default function TydenniInventuraPanel({ setPage }: { setPage?: (p: any, sec?: string, sub?: string) => void } = {}) {
  const dnes = businessDateISO();
  const [posun, setPosun] = useState(() => vychoziTyden(dnes));
  const obdobi = useMemo(() => tydenObdobi(dnes, posun), [dnes, posun]);

  const [kniha, setKniha] = useState<SkladovaKniha | null>(null);
  // Jména odběratelů k závozům — pro rozpis „odkud je mínus" (9. 10. 2026).
  const [mistoObjednavky, setMistoObjednavky] = useState<Map<string, string | null>>(new Map());
  // Poznámky objednávek: „do jejich sudu" dělá vlastní i odběratele mimo seznam.
  const [poznamkyObjednavek, setPoznamkyObjednavek] = useState<Map<string, string | null>>(new Map());
  useEffect(() => {
    nactiSdilenouTabulku('orders')
      .then(({ data }) => {
        const radky = (data as any[]) ?? [];
        setMistoObjednavky(new Map(radky.map((o) => [o.id as string, (o.place_name ?? null) as string | null])));
        setPoznamkyObjednavek(new Map(radky.map((o) => [o.id as string, (o.note ?? null) as string | null])));
      })
      .catch(() => {});
  }, [kniha]);
  /** Napočítáno minulý týden (beer__package → kusy) — základ očekávaného stavu. */
  const [minulyTyden, setMinulyTyden] = useState<Record<string, MinulyTydenStav>>({});
  const [tanky, setTanky] = useState<TankProRozdeleni[]>([]);
  // Ceník kvůli hodnotě inventury v Kč (lib/hodnotaInventury.ts). Když se
  // nenačte, hodnota jede na orientační ceny — inventura kvůli tomu nesmí stát.
  const [cenik, setCenik] = useState<CenaPolozky[]>([]);
  const [napocitano, setNapocitano] = useState<Record<string, string>>({});
  const [bezi, setBezi] = useState(true);
  /** Čísla „čekáno" jsou z paměti telefonu — server neodpověděl včas. */
  const [zPameti, setZPameti] = useState(false);
  /** Poslední načtení selhalo (kniha pak může být jen poslední úspěšná, nebo žádná). */
  const [chybaNacteni, setChybaNacteni] = useState<string | null>(null);
  const [uklada, setUklada] = useState<string | null>(null);
  const [hledat, setHledat] = useState('');
  const [jenRozdily, setJenRozdily] = useState(false);
  // 🍾/🛢️ Přepínač nahoře: počítání se dělá buď v chlaďáku (sudy), nebo ve
  // skladu lahví (PET) — jindy, jinde a jiný člověk. Zobrazit obojí najednou
  // jen prodlužuje scrollování k tomu, co se zrovna počítá.
  const [filtrObalu, setFiltrObalu] = useState<'vse' | 'lahve' | 'sudy'>(
    () => (nactiJson<'vse' | 'lahve' | 'sudy'>('tydenni_inventura_filtr_obalu', 'vse')),
  );
  useEffect(() => { ulozJson('tydenni_inventura_filtr_obalu', filtrObalu); }, [filtrObalu]);
  // 🚶 Popořadě — na sklepě/skladu se počítá tak, jak police jdou za sebou,
  // ne jak appka zrovna seřadila seznam. Zadání z provozu: "budou vyskakovat
  // jednotlivý obaly od piva, keg nebo lahve, zadám počet, potvrdím, skočí
  // další položka." Na rozdíl od sčítadla (QuickCountModal — volný výběr
  // z celého katalogu, tapání +1/+5) tohle prochází JEN položky, co se
  // v tomhle týdnu opravdu počítají (radkyKPocitani), v pořadí, v jakém je
  // appka řadí — a rovnou píše do stejného `napocitano`, co vidí Seznam.
  const [zpusobPocitani, setZpusobPocitani] = useState<'seznam' | 'poporade'>('seznam');
  const [indexPoporade, setIndexPoporade] = useState(0);
  // 💾 Rozepsané (ještě neuložené) napočítání se nesmí ztratit — viz
  // lib/rozepsanaInventura.ts. Bez tohohle `nacti()` (při přenačtení, po
  // zápisu i při návratu na stejný týden) tiše přepsalo naťukaná čísla jen
  // tím, co už je uložené v DB.
  const loadedTydenRef = useRef<string | null>(null);
  // Co je v databázi napočítané za TENHLE týden. Opakované uložení stejného
  // čísla nesmí posunout čas počítání (updated_at) — podle něj se k počtu
  // přičítají pohyby, které přišly po počítání (9. 10. 2026).
  const ulozenePoctyRef = useRef<Map<string, number>>(new Map());
  // 💾 Úprava skladu se ukládá sama (lib/autoulozeniUpravySkladu.ts). Samo se ukládají jen čísla zadaná v TOMHLE
  // otevření (psaní, Popořadě, sčítadlo) — číslo rozepsané dřív by se tichým uložením přiřadilo dnešku.
  const cerstveKlice = useRef<Set<string>>(new Set());
  /** Stav políček v okamžiku, kdy samočinné uložení selhalo — dokud se nezmění, nezkouší se dokola. */
  const [selhaloAuto, setSelhaloAuto] = useState<string | null>(null);
  /** Kolik položek se naposledy uložilo samo (null = nic nebo už se zase píše). */
  const [autoUlozeno, setAutoUlozeno] = useState<number | null>(null);
  // 🔎 Detail rozdílu — rozbalí se u řádku, který nesedí: odkud se vzal
  // (jaké pohyby se s ním za ten týden dělo) a proklik na objednávky, které
  // se do toho počítaly (viz zavoz_deductions.order_id).
  const [otevrenyRadek, setOtevrenyRadek] = useState<string | null>(null);
  const [objednavkyInfo, setObjednavkyInfo] = useState<Record<string, { place_name: string | null; delivery_date: string | null; status: string | null }>>({});

  // 📋 Přehled týdne (vedle počítání kusů) — viz lib/tydenniPrehled.ts.
  const [rezim, setRezim] = useState<'pocitani' | 'prehled'>('pocitani');
  /**
   * 🧮 Dotykové sčítadlo. Napočítané kusy jen PŘEDVYPLNÍ pole
   * „Napočítáno" — do databáze nic nejde. Člověk si čísla ještě prohlédne
   * a teprve „Uložit vše" / „Dopsat stáčení" s nimi něco udělá.
   */
  const [scitadlo, setScitadlo] = useState(false);
  /** Číslo zadané člověkem v tomhle otevření: smí se uložit samo (viz cerstveKlice). */
  function zapisPocet(klic: string, hodnota: string) {
    cerstveKlice.current.add(klic);
    setAutoUlozeno(null);
    setNapocitano((m) => ({ ...m, [klic]: hodnota }));
  }
  function vyplnZeScitadla(polozky: { beerId: string; packageId: string; count: number }[]) {
    if (polozky.length === 0) return;
    for (const p of polozky) cerstveKlice.current.add(stockKey(p.beerId, p.packageId));
    setAutoUlozeno(null);
    setNapocitano((m) => {
      const dalsi = { ...m };
      for (const p of polozky) dalsi[stockKey(p.beerId, p.packageId)] = String(p.count);
      return dalsi;
    });
    oznam(`Vyplněno ${polozky.length} položek do „Napočítáno". Uloží se samo za chvilku, nebo klepni na „Uložit vše".`);
  }
  // `tise` = opakování z pruhu „čísla nemusí být aktuální": nesmí schovat
  // seznam a vyhodit člověka z políčka, do kterého zrovna píše počet.
  const nacti = useCallback(async (tise: boolean = false) => {
    if (!tise) setBezi(true);
    try {
      const [k, { data: t }, { data: ulozene }, { data: minule }, { data: ceny }] = await Promise.all([
        nactiSkladovouKnihu(),
        supabase.from('cellar_tanks').select('id,label,current_beer_id,current_volume_l,status,started_at,kegging_active'),
        supabase.from('tydenni_inventura').select('beer_id,package_id,napocitano,updated_at').eq('tyden_od', obdobi.od),
        supabase.from('tydenni_inventura').select('beer_id,package_id,napocitano,updated_at').eq('tyden_od', posunDnu(obdobi.od, -7)),
        fetchAllRows<CenaPolozky>('price_list', 'beer_id,package_id,price_per_unit,currency,valid_from,valid_to'),
      ]);
      setCenik(ceny ?? []);
      const mt: Record<string, MinulyTydenStav> = {};
      for (const r of ((minule as any[]) ?? [])) {
        const n = Number(r.napocitano);
        if (r.napocitano == null || !Number.isFinite(n) || !r.updated_at) continue;
        mt[`${r.beer_id}__${r.package_id}`] = { kusu: n, den: businessDateISO(new Date(r.updated_at)), cas: r.updated_at };
      }
      setMinulyTyden(mt);
      setKniha(k);
      setZPameti(k.zPameti === true);
      setChybaNacteni(null);
      setTanky((t as TankProRozdeleni[]) ?? []);
      // Co se v tomhle týdnu už napočítalo, se vrátí do políček. Kontrola se
      // dělá po částech (sklep dnes, sklad zítra) a překlikáním týdne sem a
      // zpátky se rozdělaná práce nesmí ztratit.
      const mapaDB: Record<string, string> = {};
      for (const r of ((ulozene as any[]) ?? [])) mapaDB[`${r.beer_id}__${r.package_id}`] = String(r.napocitano);
      ulozenePoctyRef.current = new Map(((ulozene as any[]) ?? []).map((r) => [`${r.beer_id}__${r.package_id}`, Number(r.napocitano)]));
      // Základ = koncept z localStorage pro TENHLE týden (přežije refresh i
      // uspání telefonu), DB má přednost tam, kde už je něco oficiálně uloženo.
      const koncept = nactiJson<Record<string, string>>(`tydenni_napocitano_${obdobi.od}`, {});
      const nactene = { ...koncept, ...mapaDB };
      const zmenaTydne = loadedTydenRef.current !== obdobi.od;
      setNapocitano((prev) => slucInventuru(nactene, prev, zmenaTydne));
      loadedTydenRef.current = obdobi.od;
    } catch (e: any) {
      setChybaNacteni(String(e?.message || e));
      // Tiché opakování nehlásí toast znovu a znovu — stačí pruh nahoře.
      if (!tise) chyba('Úpravu skladu se nepodařilo načíst: ' + (e?.message || e));
    } finally {
      setBezi(false);
    }
  }, [obdobi.od]);

  useEffect(() => { nacti(); }, [nacti]);

  useEffect(() => {
    if (!lzeUlozitKoncept(loadedTydenRef.current, obdobi.od)) return;
    ulozJson(`tydenni_napocitano_${obdobi.od}`, napocitano);
  }, [napocitano, obdobi.od]);

  // Jiný týden = jiná čísla: co se zadalo v tom předchozím, se tu samo ukládat nesmí.
  useEffect(() => {
    cerstveKlice.current = new Set();
    setAutoUlozeno(null);
    setSelhaloAuto(null);
  }, [obdobi.od]);

  /**
   * „Čekáno" se počítá ze skladové knihy. Když je z paměti telefonu nebo se
   * poslední načtení nepovedlo, rozdíl proti napočítanému nemusí být pravdivý
   * (15. 10. 2026: Jantar 50 l „na začátku 3" místo 2) — a zápis, který z něj
   * vychází (dopsané stáčení, dorovnání), by tu chybu zapsal do evidence.
   * Proto se před ním appka zeptá.
   */
  async function smiZapsatZeStarychCisel(): Promise<boolean> {
    if (!zPameti && !chybaNacteni) return true;
    return potvrd(
      'Čísla „čekáno" jsou z paměti telefonu a nemusí být aktuální — rozdíl tak může být jiný, než ve skutečnosti je.\n\nDoporučuju nejdřív „Načíst znovu". Zapsat přesto?',
      { titulek: 'Čísla nemusí být aktuální', potvrdit: 'Zapsat přesto' },
    );
  }

  /** Pohyby bez vlastního promítnutí tohohle týdne do Skladu (viz vsechnyRadky). */
  function pohybyBezTohotoTydne(k: SkladovaKniha) {
    const vlastni = poznamkaTydenniInventury(obdobi.od);
    return k.pohyby.filter((m) => !(m.kind === 'inventura' && (m.note ?? '').startsWith(vlastni)));
  }

  const vsechnyRadky = useMemo(() => {
    if (!kniha) return [];
    // Základ = napočítáno minulý týden + pohyby tohoto týdne; kde se minulý
    // týden nepočítalo, stav skladu (jako Sklad). Viz ocekavanyStavTydne.
    // Bez vlastního promítnutí tohohle týdne do Skladu (tydenniJakoInventura) —
    // jinak by po uložení „čeká se" bylo rovno napočítanému a rozdíly zmizely.
    const sklad = ocekavanyStavTydne(pohybyBezTohotoTydne(kniha), obdobi.od, obdobi.doPocitani, minulyTyden);
    return jenAktivni(radkyTydne(sklad, kniha.piva, kniha.obaly, napocitano));
  }, [kniha, obdobi.od, obdobi.doPocitani, napocitano, minulyTyden]);

  // Přepínač nahoře (Lahve/Sudy) omezuje i souhrn a počítadlo „X / Y
  // spočítáno" — jinak by ukazovaly zbytek skladu, na který se teď vůbec
  // nekouká, a číslo by nesedělo s tím, co je vidět na obrazovce.
  const radkyObalu = useMemo(() => {
    return vsechnyRadky.filter((r) => {
      if (filtrObalu === 'lahve' && r.sud) return false;
      if (filtrObalu === 'sudy' && !r.sud) return false;
      return true;
    });
  }, [vsechnyRadky, filtrObalu]);

  const radky = useMemo(() => {
    const q = hledat.trim().toLowerCase();
    return radkyObalu.filter((r) => {
      if (jenRozdily && r.rozdil === 0) return false;
      if (!q) return true;
      return `${r.beer_name} ${r.package_label}`.toLowerCase().includes(q);
    });
  }, [radkyObalu, hledat, jenRozdily]);

  // Popořadě prochází VŠECHNO (bez „Jen rozdíly" — to je filtr na kontrolu
  // POTÉ, co je spočítáno, ne na počítání samotné), ale respektuje hledání
  // a přepínač Vše/Lahve/Sudy — stejný rozsah, jaký je vidět v Seznamu.
  const radkyKPocitani = useMemo(() => {
    const q = hledat.trim().toLowerCase();
    return radkyObalu.filter((r) => !q || `${r.beer_name} ${r.package_label}`.toLowerCase().includes(q));
  }, [radkyObalu, hledat]);

  useEffect(() => {
    setIndexPoporade((i) => Math.min(i, Math.max(0, radkyKPocitani.length - 1)));
  }, [radkyKPocitani.length]);

  const otevrenyRadekObj = useMemo(
    () => vsechnyRadky.find((r) => r.klic === otevrenyRadek) ?? null,
    [vsechnyRadky, otevrenyRadek],
  );

  /** Rozpad pohybů za týden pro rozbalený řádek — odkud se vzal rozdíl. */
  const pohybyOtevrenehoRadku = useMemo(() => {
    if (!kniha || !otevrenyRadekObj) return [];
    return movementsFor(kniha.pohyby, otevrenyRadekObj.beer_id, otevrenyRadekObj.package_id, obdobi.od, obdobi.doPocitani);
  }, [kniha, otevrenyRadekObj, obdobi.od, obdobi.doPocitani]);

  // Objednávky za pohyby typu 'zavoz' se dotahují až při rozbalení detailu —
  // stahovat je dopředu pro celý týden by zatěžovalo appku kvůli něčemu, na
  // co se člověk možná ani nepodívá.
  useEffect(() => {
    const chybejici = Array.from(new Set(
      pohybyOtevrenehoRadku.filter((m) => m.kind === 'zavoz' && m.orderId).map((m) => m.orderId as string),
    )).filter((id) => !objednavkyInfo[id]);
    if (chybejici.length === 0) return;
    let zruseno = false;
    // .limit() jako výslovný strop — `.in()` s pár konkrétními id sám o sobě
    // víc řádků vrátit nemůže, ale hlídač rostoucích tabulek (viz
    // strankovaniDotazu.test.ts) to nepozná, dokud strop nevidí.
    supabase.from('orders').select('id,place_name,delivery_date,status').in('id', chybejici).limit(chybejici.length).then(({ data }) => {
      if (zruseno || !data) return;
      setObjednavkyInfo((prev) => {
        const next = { ...prev };
        for (const o of data as any[]) next[o.id] = { place_name: o.place_name, delivery_date: o.delivery_date, status: o.status };
        return next;
      });
    });
    return () => { zruseno = true; };
  }, [pohybyOtevrenehoRadku, objednavkyInfo]);

  const souhrn = useMemo(() => souhrnTydne(radkyObalu), [radkyObalu]);

  // 💾 Napočítáno, ale NEULOŽENO: číslo leží jen v tomhle zařízení — Sklad ani Rozbor s ním nepočítají, dokud
  // se neuloží. Majitel 26. 11. 2026: „když dám reálný stav skladu, musí s tím počítat" — nula u Osmy 1 l se ale
  // nikdy neuložila: tlačítko se jmenovalo „Uložit kontrolu", nápověda jinde říkala „Uložit vše" a neuložená čísla
  // nikde nesvítila, takže Rozbor dál počítal původní stav. A: „…úprava skladu, z toho se to musí ukládat a počítat"
  // — teď se číslo uloží samo (autoulozit níž); tohle je pruh pro to, co se samo neuloží nebo ještě čeká. Počítá se
  // ze všech řádků, i těch, které filtr (Lahve / Sudy, hledání) zrovna schoval.
  const neulozene = radkyNeulozene(vsechnyRadky, ulozenePoctyRef.current);
  const neulozeno = neulozene.length;
  const { cerstve: neulozeneCerstve, starsi: neulozeneStarsi } = rozdelNeulozene(neulozene, cerstveKlice.current);
  const blokace = duvodBlokace({
    maKnihu: !!kniha, bezi, uklada: !!uklada, zPameti, chybaNacteni: !!chybaNacteni,
    selhaloUlozeni: selhaloAuto !== null && selhaloAuto === JSON.stringify(napocitano),
  });

  // 💰 Hodnota v Kč: cena z ceníku ke dni, ke kterému se počítá; kde chybí,
  // orientační podle obalu (jako měsíční inventura). Stejný rozsah řádků jako
  // souhrn výš (respektuje Lahve/Sudy).
  const objemObalu = useMemo(
    () => new Map((kniha?.obaly ?? []).map((o) => [o.id, Number(o.volume_l ?? 0)])),
    [kniha],
  );
  const cenaRadku = useCallback(
    (r: TydenniRadek) => cenaKusu(r, objemObalu.get(r.package_id) ?? 0, cenik, obdobi.doPocitani),
    [objemObalu, cenik, obdobi.doPocitani],
  );
  const hodnota = useMemo(() => hodnotaInventury(radkyObalu, cenaRadku), [radkyObalu, cenaRadku]);

  /**
   * Propíše rozdíl do stáčení — tam, kde vznikl.
   *
   * PŘEBYTEK = stočilo se a nezapsalo → chybějící zápis se doplní.
   * MANKO = zapsalo se víc, než se vyrobilo → sníží se stočené řádky
   *   (bez záporného řádku, viz lib/odecetStaceni.ts).
   *
   * Datum je konec kontrolovaného období, u běžícího týdne dnešek — zápis
   * výroby nikdy nesmí spadnout do budoucnosti (viz tydenObdobi.doPocitani).
   */
  async function srovnat(r: TydenniRadek) {
    if (uklada || r.rozdil === 0 || r.napocitano === null) return;
    if (!(await smiZapsatZeStarychCisel())) return;
    setUklada(r.klic);
    try {
      // Vyřešeno stáčením — kromě manka, ze kterého se část nedala odečíst
      // (zbytek zůstává k dorovnání, viz níž).
      let vyreseno: 'staceni' | null = 'staceni';
      const polozka = {
        beer_id: r.beer_id,
        beer_name: r.beer_name,
        package_id: r.package_id,
        package_label: r.package_label,
        package_kind: r.package_kind,
        diffQty: r.rozdil,
      };
      // Odečet jde ke dni kontroly; chybějící stočení (přebytek) se přičte k poslednímu
      // dni měsíce (v běžícím měsíci k dnešku, do budoucnosti ne).
      const kdy = r.rozdil > 0 ? datumDoplnkuStaceni(obdobi.doPocitani, dnes) : obdobi.doPocitani;
      const stitek = stitekTydne(obdobi.od);
      const zalogujUpravu = async (druh: 'odecteno' | 'doplneno', kusu: number, zdroje: unknown[]) => {
        // Deník úprav; když tabulka ještě neexistuje (migrace), nic se neděje.
        try {
          await supabase.from('stoceni_upravy').insert([{
            mesic: kdy.slice(0, 7), entry_date: kdy, beer_id: r.beer_id, beer_name: r.beer_name,
            package_id: r.package_id, package_label: r.package_label, druh, kusu, zdroje, tyden_od: obdobi.od,
          }]);
        } catch { /* deník je doplněk */ }
      };

      if (r.rozdil > 0 && r.sud) {
        // 🛢️ Sudy se berou z tanků se stejným pivem — bez toho zůstane sklep
        // nafouklý o pivo, které dávno odteklo.
        const objemL = Number(kniha?.obaly.find((p) => p.id === r.package_id)?.volume_l ?? 0);
        const rozdeleni = rozdelSudyDoTanku(tanky, r.beer_id, r.rozdil, objemL);
        const rady = kegovaniZapisy(polozka, kdy, stitek, rozdeleni);
        const { error } = await supabase.from('kegging').insert(rady);
        if (error) throw error;
        await zalogujUpravu('doplneno', r.rozdil, []);
        const tankChyba = await odectiZTanku(tanky, rozdeleni, r.beer_id);
        if (tankChyba) chyba(tankChyba);
        uspech(
          rozdeleni.dily.length === 0
            ? `Zapsáno ${r.rozdil} ks do „Stáčení KEG" (bez tanku — ve sklepě není z čeho).`
            : `Zapsáno ${r.rozdil} ks do „Stáčení KEG", odečteno z ${rozdeleni.dily.map((d) => d.label).join(' + ')}.`,
        );
      } else if (r.rozdil > 0) {
        // Lahve bez zdrojových sudů: kolik se jich načalo, se u týdenní
        // kontroly neví a hádat to by ubralo sudy, které nikdo neotevřel.
        const rady = lahvoveZapisy(polozka, kdy, stitek, []);
        const { error } = await supabase.from('bottling').insert(rady);
        if (error) throw error;
        uspech(`Zapsáno ${r.rozdil} ks do „Stáčení lahví" (sudy se neodečetly).`);
      } else {
        // MANKO bez záporného řádku: odečte se přímo od stočených řádků téhož
        // piva a obalu (sudy i lahve) — jen od těch, které se do „čeká se"
        // promítají (lib/odecetStaceni.ts). Co odečíst nejde, se nezapíše:
        // není to chyba stáčení, ale ztráta, a patří do „Dorovnat".
        if (!kniha) throw new Error('Kniha skladu se ještě načítá.');
        const pohyby = pohybyBezTohotoTydne(kniha);
        const odecet = await odectiZeStocenych({
          tabulka: r.sud ? 'kegging' : 'bottling',
          beer_id: r.beer_id, beer_name: r.beer_name, package_id: r.package_id, package_label: r.package_label,
          datum: kdy, kusy: Math.abs(r.rozdil), tydenOd: obdobi.od,
          pohyby,
          ocekavano: (pp) => ocekavanyStavTydne(pp, obdobi.od, obdobi.doPocitani, minulyTyden).get(r.klic)?.qty ?? 0,
        });
        const text = hlaskaOdectu(odecet, r.sud ? 'Stáčení KEG' : 'Stáčení lahví');
        if (odecet.zbytek > 0) varovani(text); else uspech(text);
        if (odecet.zbytek > 0) vyreseno = null;
      }

      await ulozZaznam(r, vyreseno);
      // Ať obrazovka po zápisu zůstane u řádku, u kterého se klikalo — viz
      // lib/drzPozici.ts. Bez tohohle zmizí tlačítka u srovnaného řádku
      // a všechno pod ním vyskočí nahoru.
      const vratPozici = zapamatujPozici(`[data-inv-radek="${r.klic}"]`);
      await nacti();
      vratPozici();
    } catch (e: any) {
      chyba('Zápis se nepovedl: ' + (e?.message || e));
    } finally {
      setUklada(null);
    }
  }

  /**
   * Dorovnání — pro rozdíl, který s výrobou nesouvisí (rozbité, ztracené,
   * nezapsaný výdej). Jde do `inventory_adjustments`, tedy vyrovnávací zápis
   * bokem: sklad srovná, ale výroba se nezmění. Proto je to druhá volba, ne
   * ta hlavní — schovat rozdíl sem je snadné a nic to nevysvětlí.
   */
  async function dorovnat(r: TydenniRadek) {
    if (uklada || r.rozdil === 0 || r.napocitano === null) return;
    if (!(await smiZapsatZeStarychCisel())) return;
    setUklada(r.klic);
    try {
      const { error } = await supabase.from('inventory_adjustments').insert([zaznamDorovnani(r, obdobi)]);
      if (error) throw error;
      await ulozZaznam(r, 'dorovnani');
      uspech(`Dorovnáno ${r.rozdil > 0 ? '+' : ''}${r.rozdil} ks. Výroba zůstala beze změny.`);
      // Viz lib/drzPozici.ts — bez tohohle vyskočí obrazovka nahoru, jakmile
      // po dorovnání zmizí tlačítka u řádku.
      const vratPozici = zapamatujPozici(`[data-inv-radek="${r.klic}"]`);
      await nacti();
      vratPozici();
    } catch (e: any) {
      chyba('Dorovnání se nepovedlo: ' + (e?.message || e));
    } finally {
      setUklada(null);
    }
  }

  /** Záznam o kontrole. Jedno pivo × obal má v týdnu jediný řádek — přepisuje se. */
  async function ulozZaznam(r: TydenniRadek, vyreseno: 'staceni' | 'dorovnani' | 'ponechano' | null) {
    const error = await upsertKontrol([r], () => vyreseno);
    if (error) chyba('Záznam o kontrole se neuložil: ' + error);
  }

  /**
   * Uloží záznamy kontroly. Řádky se STEJNÝM napočítaným číslem jako
   * v databázi si nechají původní čas počítání (zvlášť upsert bez
   * updated_at), nové a změněné dostanou nový čas.
   */
  async function upsertKontrol(radky: TydenniRadek[], vyreseno: (r: TydenniRadek) => 'staceni' | 'dorovnani' | 'ponechano' | null): Promise<string | null> {
    const stejne = radky.filter((r) => ulozenePoctyRef.current.get(r.klic) === r.napocitano);
    const zmenene = radky.filter((r) => ulozenePoctyRef.current.get(r.klic) !== r.napocitano);
    const davky = [
      stejne.map((r) => { const { updated_at: _cas, ...bezCasu } = zaznamKontroly(r, obdobi, vyreseno(r)); return bezCasu; }),
      zmenene.map((r) => zaznamKontroly(r, obdobi, vyreseno(r))),
    ];
    for (const davka of davky) {
      if (davka.length === 0) continue;
      const { error } = await supabase.from('tydenni_inventura').upsert(davka, { onConflict: 'tyden_od,beer_id,package_id' });
      if (error) return error.message;
    }
    for (const r of radky) if (r.napocitano !== null) ulozenePoctyRef.current.set(r.klic, r.napocitano);
    return null;
  }

  /**
   * Uloží všechno napočítané naráz. Uložené počty se do Skladu promítnou jako
   * stav v pondělí ráno po kontrolovaném týdnu (tydenniJakoInventura) — Sklad
   * pak ukazuje napočítané a k tomu, co se stočilo/zavezlo od pondělí.
   */
  async function ulozVse() {
    const spocitane = vsechnyRadky.filter((r) => r.napocitano !== null);
    if (spocitane.length === 0) { oznam('Není co uložit — zatím není nic napočítané.'); return; }
    if (!(await smiZapsatZeStarychCisel())) return;
    setUklada('vse');
    try {
      const error = await upsertKontrol(spocitane, (r) => (r.rozdil === 0 ? null : 'ponechano'));
      if (error) throw new Error(error);
      uspech(`Uloženo ${spocitane.length} napočítaných položek za týden ${popisTydne(obdobi.od, obdobi.do)}.`);
      setSelhaloAuto(null);
    } catch (e: any) {
      chyba('Uložení se nepovedlo: ' + (e?.message || e));
      return;
    } finally {
      setUklada(null);
    }
    // Sklad a ostatní obrazovky si uložené počty načtou znovu.
    await nacti();
  }

  /**
   * Samočinné uložení čerstvě zadaných čísel. Stejná cesta jako „Uložit vše" (upsertKontrol), jen potichu: bez
   * dotazů, bez přenačtení celé knihy (to je desítky dotazů při každé pauze v psaní) a bez zprávy o úspěchu —
   * úspěch je vidět v pruhu. Ostatní obrazovky se o zápisu dozvědí jako jindy: vlastní zápis zahodí sdílenou paměť
   * a realtime ohlásí změnu.
   */
  async function autoulozit() {
    if (blokace !== null) return;
    const k = neulozeneCerstve;
    if (k.length === 0) return;
    setUklada('auto');
    try {
      const error = await upsertKontrol(k, (r) => (r.rozdil === 0 ? null : 'ponechano'));
      if (error) throw new Error(error);
      setSelhaloAuto(null);
      setAutoUlozeno(k.length);
    } catch (e: any) {
      // Stav políček v okamžiku selhání: dokud se nezmění, nezkouší se to dokola (viz duvodBlokace).
      setSelhaloAuto(JSON.stringify(napocitano));
      chyba('Automatické uložení se nepovedlo: ' + (e?.message || e) + ' Klepni na „Uložit vše".');
    } finally {
      setUklada(null);
    }
  }
  // Odložené volání vidí vždycky poslední vykreslení (čerstvá čísla i čerstvá kniha), ne to z doby naplánování.
  const autoulozitRef = useRef(autoulozit);
  autoulozitRef.current = autoulozit;

  // Po krátké pauze od poslední změny se čerstvě zadané uloží samo. Každá změna odpočet začíná znovu.
  useEffect(() => {
    if (blokace !== null || neulozeneCerstve.length === 0) return;
    const casovac = setTimeout(() => { void autoulozitRef.current(); }, AUTOUKLADANI_MS);
    return () => clearTimeout(casovac);
  }, [blokace, vsechnyRadky, neulozeneCerstve.length]);

  // Zhasnutý displej / jiná aplikace / odchod z obrazovky dřív, než pauza doběhla: uložit hned, ne ztratit.
  useEffect(() => {
    const schovano = () => { if (document.visibilityState === 'hidden') void autoulozitRef.current(); };
    document.addEventListener('visibilitychange', schovano);
    return () => {
      document.removeEventListener('visibilitychange', schovano);
      void autoulozitRef.current();
    };
  }, []);

  return (
    <div className="space-y-4">
      {/* Čísla z paměti telefonu / neúspěšné načtení: bez varování by
          „čekáno" vypadalo stejně jako čerstvé (15. 10. 2026). */}
      {!bezi && (
        <StaraDataPruh
          zPameti={zPameti}
          chyba={chybaNacteni}
          onZnovu={() => nacti(true)}
        />
      )}

      {/* Volba týdne */}
      <div className="card p-3.5 space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPosun((p) => p - 1)}
            className="btn-secondary !rounded !px-3 min-h-[44px]"
            aria-label="Předchozí týden"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="flex-1 text-center">
            <p className="font-display font-black text-sm text-neutral-900 flex items-center justify-center gap-2">
              <CalendarRange size={16} className="text-amber-600" />
              {popisTydne(obdobi.od, obdobi.do)}
            </p>
            <p className="text-udaj font-bold text-neutral-500 mt-0.5">
              {obdobi.uzavreny
                ? (obdobi.doPocitani > obdobi.do
                  ? `Minulý týden — počítá se po dnešek (${obdobi.doPocitani}), i co odjelo po neděli`
                  : 'Minulý týden')
                : `Běžící týden — počítá se po dnešek (${obdobi.doPocitani})`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPosun((p) => Math.min(0, p + 1))}
            disabled={posun >= 0}
            className="btn-secondary !rounded !px-3 min-h-[44px] disabled:opacity-40"
            aria-label="Další týden"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Týden se neuzavírá (majitel 12. 10. 2026: „týdenní kontrolu
            neuzavírej, jen měsíční"). Napočítané kusy platí, jakmile se uloží,
            a jdou kdykoli přepsat a uložit znovu. Uzavírá se jen měsíc. */}
        {/* 📋 Počítání kusů, nebo přehled všeho, co se v týdnu dělo. */}
        <div className="flex items-stretch gap-1 rounded bg-neutral-100 border border-neutral-200 p-1">
          {([
            { klic: 'pocitani' as const, popisek: 'Počítání', Ikona: ListChecks },
            { klic: 'prehled' as const, popisek: 'Přehled týdne', Ikona: ClipboardList },
          ]).map(({ klic, popisek, Ikona }) => (
            <button
              key={klic}
              type="button"
              onClick={() => setRezim(klic)}
              className={`flex-1 !rounded !px-3 !py-2.5 !min-h-[44px] font-black text-xs transition flex items-center justify-center gap-1.5 ${
                rezim === klic ? 'btn-amber' : 'btn-ghost !border-none'
              }`}
            >
              <Ikona size={14} /> {popisek}
            </button>
          ))}
        </div>

        {rezim === 'pocitani' && (
          <>
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950" data-testid="napoveda-upravy-skladu">
              Napiš, kolik kusů je opravdu na skladě — uloží se samo, jakmile na chvilku přestaneš psát
              (tlačítko „Uložit vše“ uloží hned). Sklad se hned nastaví na tohle číslo (ukazoval 70,
              napočítáš 55 → ukáže 55) a od té chvíle se k němu počítá stáčení a výdeje.
              Rozdíl se uloží k dohledání, nic se nemaže.
            </p>
            {/* 🍾/🛢️ Nahoře, jako první — na telefonu se přepíná hned po
                otevření, ještě než se vůbec začne počítat. */}
            <div className="flex items-stretch gap-1 rounded bg-neutral-100 border border-neutral-200 p-1">
              {([
                { klic: 'vse', popisek: 'Vše' },
                { klic: 'lahve', popisek: 'Lahve' },
                { klic: 'sudy', popisek: 'Sudy' },
              ] as const).map(({ klic, popisek }) => (
                <button
                  key={klic}
                  type="button"
                  onClick={() => setFiltrObalu(klic)}
                  className={`flex-1 !rounded !px-3 !py-2.5 !min-h-[44px] font-black text-xs transition ${
                    filtrObalu === klic ? 'btn-amber' : 'btn-ghost !border-none'
                  }`}
                >
                  {popisek}
                </button>
              ))}
            </div>

            {/* 📋/🚶 Seznam (všechno naráz, jako dřív) vs. Popořadě (jedna
                položka na obrazovku, zadat, potvrdit, skočí další). */}
            <div className="flex items-stretch gap-1 rounded bg-neutral-100 border border-neutral-200 p-1">
              {([
                { klic: 'seznam' as const, popisek: 'Seznam', Ikona: ListChecks },
                { klic: 'poporade' as const, popisek: 'Popořadě', Ikona: Wand2 },
              ]).map(({ klic, popisek, Ikona }) => (
                <button
                  key={klic}
                  type="button"
                  onClick={() => setZpusobPocitani(klic)}
                  className={`flex-1 !rounded !px-3 !py-2.5 !min-h-[44px] font-black text-xs transition flex items-center justify-center gap-1.5 ${
                    zpusobPocitani === klic ? 'btn-amber' : 'btn-ghost !border-none'
                  }`}
                >
                  <Ikona size={14} /> {popisek}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex-1 min-w-[180px]">
                <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  value={hledat}
                  onChange={(e) => setHledat(e.target.value)}
                  placeholder="Hledat pivo nebo obal…"
                  className="input !pl-8 min-h-[44px] w-full"
                />
              </label>
              {zpusobPocitani === 'seznam' && (
                <button
                  type="button"
                  onClick={() => setJenRozdily((v) => !v)}
                  className={`px-3.5 py-2.5 rounded font-black text-xs transition min-h-[44px] ${
                    jenRozdily
                      ? 'bg-rose-600 text-white shadow-md'
                      : 'bg-neutral-100 text-neutral-700 border border-neutral-200 hover:bg-neutral-200'
                  }`}
                >
                  Jen rozdíly
                </button>
              )}
              {/* 🧮 Dotykové sčítadlo — stejné jako ve Skladu, ale TADY
                  jen VYPLNÍ pole „Napočítáno". Nic se nikam nezapisuje: co se
                  má se skladem stát, rozhoduje až „Dopsat stáčení" u konkrétního
                  rozdílu. Ve Skladu se týmž sčítadlem ukládá inventura, což je
                  RESET stavu — proto tam má dotaz navíc. */}
              <button type="button" onClick={() => setScitadlo(true)} className="btn-secondary !rounded min-h-[44px]">
                <Calculator size={16} /> Sčítadlo
              </button>
              <button type="button" onClick={() => { void nacti(); }} disabled={bezi} className="btn-secondary !rounded min-h-[44px]">
                <RefreshCw size={16} className={bezi ? 'animate-spin' : ''} /> Načíst znovu
              </button>
              <button type="button" onClick={ulozVse} disabled={!!uklada || bezi} className="btn-primary !rounded min-h-[44px]">
                <Save size={16} /> Uložit vše{neulozeno > 0 ? ` (${neulozeno})` : ''}
              </button>
            </div>

            {!bezi && neulozeno > 0 && (
              <div
                data-testid="tydenni-neulozeno"
                role="status"
                className="rounded border-2 border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 flex items-start gap-2"
              >
                {blokace === null && neulozeneStarsi.length === 0
                  ? <Clock size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                  : <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />}
                <div className="space-y-1">
                  {vetyPruhu({ cerstve: neulozeneCerstve.length, starsi: neulozeneStarsi.length, blokace }).map((veta) => <p key={veta}>{veta}</p>)}
                </div>
              </div>
            )}

            {!bezi && neulozeno === 0 && autoUlozeno !== null && (
              <div
                data-testid="tydenni-ulozeno-auto"
                role="status"
                className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 flex items-center gap-2"
              >
                <Check size={16} className="shrink-0" aria-hidden="true" />
                <span>Uloženo — Sklad i Rozbor s napočítaným už počítají.</span>
              </div>
            )}

            {!bezi && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="chip bg-neutral-100 text-neutral-700 border-neutral-300">
                  {souhrn.spocitano} / {radkyObalu.length} spočítáno
                </span>
                <span className="chip bg-emerald-100 text-emerald-900 border-emerald-300">
                  <Check size={14} /> {souhrn.sedi} sedí
                </span>
                {souhrn.prebytku > 0 && (
                  <span className="chip bg-sky-100 text-sky-900 border-sky-300">
                    <Plus size={14} /> {souhrn.prebytku} přebytků (+{souhrn.prebytekKusu} ks, {formatKc(hodnota.prebytekKc, true)})
                  </span>
                )}
                {souhrn.manek > 0 && (
                  <span className="chip bg-rose-100 text-rose-900 border-rose-300">
                    <MinusCircle size={14} /> {souhrn.manek} manek (−{souhrn.mankoKusu} ks, {formatKc(-hodnota.mankoKc)})
                  </span>
                )}
              </div>
            )}

            {/* 💰 Hodnota inventury (10. 10. 2026: „přidej do týdenní inventury
                i hodnotu"). Cena z ceníku; kde chybí, orientační podle obalu. */}
            {!bezi && hodnota.spocitano > 0 && (
              <div data-hodnota-inventury className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="text-sm font-black text-neutral-900">
                    Hodnota napočítaného: <span className="tabular-nums">{formatKc(hodnota.napocitanoKc)}</span>
                  </p>
                  {souhrn.sedi < souhrn.spocitano && (
                    <p className={`text-sm font-black tabular-nums ${hodnota.rozdilKc < 0 ? 'text-rose-700' : hodnota.rozdilKc > 0 ? 'text-sky-700' : 'text-neutral-700'}`}>
                      Rozdíl proti skladu: {formatKc(hodnota.rozdilKc, true)}
                    </p>
                  )}
                </div>
                <p className="text-udaj font-semibold text-neutral-600">
                  {hodnota.orientacnichRadku === 0
                    ? 'Podle ceníku.'
                    : hodnota.orientacnichRadku === hodnota.spocitano
                      ? 'Orientačně — v ceníku chybí ceny, počítá se podle velikosti obalu (jako v měsíční inventuře).'
                      : `Podle ceníku; u ${hodnota.orientacnichRadku} ${hodnota.orientacnichRadku === 1 ? 'položky' : 'položek'} cena v ceníku chybí, počítá se orientačně podle velikosti obalu.`}
                  {souhrn.spocitano < radkyObalu.length && ` Jen spočítané řádky (${souhrn.spocitano} z ${radkyObalu.length}).`}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {rezim === 'prehled' && <PrehledTydne obdobi={obdobi} kniha={kniha} setPage={setPage} />}

      {rezim === 'pocitani' && bezi && <Spinner />}

      {rezim === 'pocitani' && !bezi && zpusobPocitani === 'poporade' && (
        <PoporadeVstup
          radky={radkyKPocitani}
          index={indexPoporade}
          setIndex={setIndexPoporade}
          napocitano={napocitano}
          zapisPocet={zapisPocet}
        />
      )}

      {rezim === 'pocitani' && zpusobPocitani === 'seznam' && !bezi && radky.length === 0 && !(chybaNacteni && !kniha) && (
        <div className="card p-6 text-center text-sm font-bold text-neutral-500">
          {vsechnyRadky.length === 0
            ? 'Za tenhle týden není co počítat — sklad je prázdný a nic se nehýbalo.'
            : 'Nic neodpovídá filtru.'}
        </div>
      )}

      {rezim === 'pocitani' && zpusobPocitani === 'seznam' && !bezi && radky.length > 0 && (
        <div className="space-y-2">
          {radky.map((r) => {
            const sedi = r.napocitano !== null && r.rozdil === 0;
            const jeRozdil = r.napocitano !== null && r.rozdil !== 0;
            // 🎨 Pozadí podle barvy piva (Nastavení) — stejné pivo ve
            // 38řádkovém seznamu je pak vidět na první pohled, ne jen podle
            // jména. Stav (sedí/přebytek/manko) dál nese barva RÁMEČKU, ať se
            // barvy nepřebíjí — čísla mají vlastní světlou podložku, ať jejich
            // barvy (červená/modrá) zůstanou čitelné na tmavším pivu.
            const inkTrida = beerText({ beer_color: r.beer_color });
            return (
              <div
                key={r.klic}
                data-inv-radek={r.klic}
                className={`card p-3 border ${
                  jeRozdil ? (r.rozdil > 0 ? 'border-sky-300' : 'border-rose-300')
                    : sedi ? 'border-emerald-200' : 'border-neutral-200'
                }`}
                style={{ backgroundColor: beerBg({ beer_color: r.beer_color }) }}
              >
                {/* Na telefonu má název piva CELÝ ŘÁDEK, čísla jdou pod něj.
                    Tři sloupečky s pevnou šířkou (~210 px i s mezerami) jinak
                    ukrojí ze 390px displeje tolik, že na jméno zbude 150 —
                    a ořízne se přesně tam, kde se pivo pozná: „12° Světlý…",
                    „12° Tmav…". Přitom podle jména se řádek hledá. Od `sm`
                    výš se místa dost, tak zůstávají v jedné řadě. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                    <p className={`font-black text-sm break-words ${inkTrida}`}>{r.beer_name}</p>
                    <p className={`text-xs font-bold opacity-80 ${inkTrida}`}>{formatPackageLabel(r.package_label)}</p>
                  </div>

                  {/* Čísla drží pohromadě: na telefonu roztažená přes šířku,
                      ať políčko „napočítáno" padne pod palec a nelepí se
                      k okraji. Vlastní světlá podložka nezávisle na barvě
                      piva — ať je vidět kurzor v poli i červená/modrá čísla. */}
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end bg-neutral-50 rounded-lg px-2.5 py-2">
                    <div className="text-center shrink-0">
                      <p className="text-udaj font-black uppercase tracking-wider text-neutral-400">Čeká se</p>
                      <p className={`font-display font-black text-base tabular-nums ${r.ocekavano < 0 ? 'text-rose-600' : 'text-neutral-800'}`}>
                        {r.ocekavano}
                      </p>
                    </div>

                    <div className="text-center shrink-0">
                      <p className="text-udaj font-black uppercase tracking-wider text-neutral-400">Napočítáno</p>
                      {/* Desetinné ANO: lahve se počítají po kusech, ale načatý
                          sud se běžně zapisuje na půlky. */}
                      {/* 🧮 Jde i počítat: „58+17×12+2" (2. 12. 2026, components/PoleSVypoctem.tsx). */}
                      <PoleSVypoctem
                        value={napocitano[r.klic] ?? ''}
                        onZmena={(v) => zapisPocet(r.klic, v)}
                        placeholder="—"
                        ariaLabel={`Napočítáno — ${r.beer_name} ${formatPackageLabel(r.package_label)}`}
                        className="input !w-20 !px-2 text-center font-black tabular-nums min-h-[44px]"
                        obalClassName="relative inline-block w-20 align-top"
                      />
                    </div>

                    <div className="text-center shrink-0 w-16">
                      <p className="text-udaj font-black uppercase tracking-wider text-neutral-400">Rozdíl</p>
                      <p className={`font-display font-black text-base tabular-nums ${
                        !jeRozdil ? 'text-neutral-300' : r.rozdil > 0 ? 'text-sky-700' : 'text-rose-700'
                      }`}>
                        {r.napocitano === null ? '—' : r.rozdil > 0 ? `+${r.rozdil}` : r.rozdil}
                      </p>
                    </div>
                  </div>
                </div>

                {/* ➖ Mínus v „Čeká se" = vydalo se víc, než se zapsalo do
                    stáčení. Rozpis pohybů od poslední inventury ukáže, který
                    závoz/výdej ho udělal (9. 10. 2026: „mám mínus 12 sv 50 l"). */}
                {r.ocekavano < 0 && kniha && (
                  <details className="mt-2.5 rounded-lg border border-rose-300 bg-white px-3 py-2">
                    <summary className="cursor-pointer min-h-[44px] flex items-center text-xs font-black text-rose-800">
                      Odkud je mínus {r.ocekavano}? Vydalo se víc, než se zapsalo do stáčení.
                    </summary>
                    <ul className="mt-1 space-y-0.5 text-xs text-neutral-800">
                      {puvodStavu(kniha.pohyby, r.beer_id, r.package_id, obdobi.doPocitani, mistoObjednavky, poznamkyObjednavek).map((p, i) => (
                        <li key={i} className="flex justify-between gap-2 tabular-nums">
                          <span className="min-w-0">
                            {p.datum.slice(8, 10)}. {p.datum.slice(5, 7)}. {p.popis}
                            {p.vlastniSudy && <span className="font-black text-rose-800"> — vlastní sudy: chybí k tomu zápis stáčení „Do jejich sudů“?</span>}
                          </span>
                          <span className="shrink-0 font-bold">
                            {p.popis.startsWith('Inventura') ? '' : p.kusu > 0 ? `+${p.kusu}` : p.kusu} → <span className={p.stavPo < 0 ? 'text-rose-700' : ''}>{p.stavPo}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-xs text-neutral-700">
                      Když sudy fyzicky stočené jsou, ale nejsou zapsané: zapiš je ve stáčení (u odběratele s vlastními sudy volbou „Do jejich sudů“). Když se nestočily, sklad pivovaru opravdu chybí.
                    </p>
                  </details>
                )}

                {jeRozdil && (
                  <div className="mt-2.5 pt-2.5 border-t border-black/10 flex flex-wrap items-center gap-2">
                    <p className={`text-xs font-bold opacity-90 flex-1 min-w-[180px] ${inkTrida}`}>
                      {r.rozdil > 0
                        ? `Přebytek ${r.rozdil} ks (${formatKc(r.rozdil * cenaRadku(r).cena, true)}) — nejspíš se stočilo a nezapsalo.`
                        : `Manko ${Math.abs(r.rozdil)} ks (${formatKc(r.rozdil * cenaRadku(r).cena)}) — nejspíš se zapsalo víc, než se vyrobilo.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => srovnat(r)}
                      disabled={!!uklada}
                      className="btn-primary !rounded !text-xs min-h-[44px]"
                    >
                      {uklada === r.klic ? '…' : r.rozdil > 0 ? 'Zapsat do stáčení' : 'Odečíst ze stáčení'}
                    </button>
                    <button
                      type="button"
                      onClick={() => dorovnat(r)}
                      disabled={!!uklada}
                      className="btn-secondary !rounded !text-xs min-h-[44px]"
                    >
                      Dorovnat
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtevrenyRadek((k) => (k === r.klic ? null : r.klic))}
                      className="btn-secondary !rounded !text-xs min-h-[44px]"
                    >
                      {otevrenyRadek === r.klic ? 'Skrýt detail' : 'Odkud se to vzalo?'}
                    </button>
                  </div>
                )}

                {jeRozdil && otevrenyRadek === r.klic && (
                  <DetailRozdilu pohyby={pohybyOtevrenehoRadku} objednavkyInfo={objednavkyInfo} setPage={setPage} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 🧮 Sčítadlo — vyplní pole „Napočítáno", nic neukládá. */}
      <QuickCountModal
        isOpen={scitadlo}
        onClose={() => setScitadlo(false)}
        beers={((kniha?.piva ?? []) as any[]).filter((b) => !jeLimonada(b.name)) as any}
        packages={(kniha?.obaly ?? []) as any}
        onConfirmCount={vyplnZeScitadla}
        titulek="Sčítadlo — Úprava skladu"
        popisUlozeni="Vyplní se tím pole ‚Napočítáno‘. Uloží se samo za chvilku (tlačítko ‚Uložit vše‘ uloží hned) — čísla si ještě projdi, jdou přepsat."
        potvrditPopisek="Vyplnit do kontroly"
      />
    </div>
  );
}

/**
 * 🚶 Popořadě — jedna položka na obrazovku, velké pole, Potvrdit skočí na
 * další. Zapisuje se do STEJNÉHO `napocitano`, jaké vidí Seznam — je to jen
 * jiný způsob, jak se do něj dostat, ne druhá pravda o tom, co je spočítáno.
 */
function PoporadeVstup({
  radky,
  index,
  setIndex,
  napocitano,
  zapisPocet,
}: {
  radky: TydenniRadek[];
  index: number;
  setIndex: Dispatch<SetStateAction<number>>;
  napocitano: Record<string, string>;
  /** Zapíše číslo jako zadané člověkem (smí se uložit samo, viz cerstveKlice). */
  zapisPocet: (klic: string, hodnota: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const r = radky[index] ?? null;
  const [hodnota, setHodnota] = useState('');

  // Při skoku na novou položku (potvrzením, šipkou, i návratem přes Zpět)
  // se pole vyplní tím, co v napočítáno případně už je, a focusne se — ruce
  // jsou volné jen na psaní čísla, ne na hledání pole prstem.
  useEffect(() => {
    if (!r) return;
    setHodnota(napocitano[r.klic] ?? '');
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [r?.klic]); // eslint-disable-line react-hooks/exhaustive-deps

  if (radky.length === 0) {
    return (
      <div className="card p-6 text-center text-sm font-bold text-neutral-500">
        Za tenhle týden (a zvolený filtr) není co počítat.
      </div>
    );
  }

  function potvrdit() {
    if (!r) return;
    zapisPocet(r.klic, hodnota);
    setIndex((i) => i + 1);
  }

  if (!r) {
    return (
      <div className="card p-6 text-center space-y-3">
        <p className="font-black text-lg text-emerald-700">
          <Check className="ikona-text" /> Hotovo — projel jsi celý seznam.
        </p>
        <button type="button" onClick={() => setIndex(0)} className="btn-secondary !rounded">
          <RefreshCw size={16} /> Začít znovu od první položky
        </button>
      </div>
    );
  }

  const inkTrida = beerText({ beer_color: r.beer_color });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-black text-neutral-500 px-1">
        <span>{index + 1} / {radky.length}</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
            className="btn-ghost !rounded !py-1.5 !px-2.5 disabled:opacity-30"
            aria-label="Předchozí položka"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(radky.length - 1, i + 1))}
            disabled={index >= radky.length - 1}
            className="btn-ghost !rounded !py-1.5 !px-2.5 disabled:opacity-30"
            aria-label="Další položka"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div
        className="card p-5 border-2 border-amber-300 text-center space-y-4"
        style={{ backgroundColor: beerBg({ beer_color: r.beer_color }) }}
      >
        <div>
          <p className={`font-display font-black text-2xl break-words ${inkTrida}`}>{r.beer_name}</p>
          <p className={`text-sm font-bold opacity-80 mt-0.5 ${inkTrida}`}>{formatPackageLabel(r.package_label)}</p>
        </div>

        <p className={`text-xs font-bold opacity-70 ${inkTrida}`}>Čeká se: {r.ocekavano} ks</p>

        {/* Desetinné ANO — stejně jako v Seznamu: lahve po kusech, načatý sud na půlky. */}
        {/* 🧮 Jde i počítat: „58+17×12+2" (2. 12. 2026, components/PoleSVypoctem.tsx). */}
        <PoleSVypoctem
          inputRef={inputRef}
          value={hodnota}
          onZmena={setHodnota}
          onEnter={potvrdit}
          placeholder="—"
          ariaLabel={`Napočítáno — ${r.beer_name} ${formatPackageLabel(r.package_label)}`}
          className="input !text-center !text-3xl !font-black !py-4 !w-44 mx-auto tabular-nums bg-white"
          obalClassName="relative"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIndex((i) => i + 1)}
            className="btn-secondary !rounded flex-1 min-h-[48px]"
          >
            <SkipForward size={16} /> Přeskočit
          </button>
          <button type="button" onClick={potvrdit} className="btn-primary !rounded flex-[2] min-h-[48px] text-base">
            <Check size={18} /> Potvrdit a další
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Přehled týdne — vedle počítání kusů i vidět VŠECHNO, co se v týdnu dělo:
 * objednávky (se stavem a proklikem na detail), stočení KEG, stočení lahví.
 * Kegging/bottling se NEnačítá znovu — obojí je už v `kniha` (celá skladová
 * kniha, viz nactiSkladovouKnihu), tenhle panel jen filtruje na týden.
 * Objednávky s položkami se táhnou zvlášť — kniha je nepotřebuje.
 */
function PrehledTydne({
  obdobi,
  kniha,
  setPage,
}: {
  obdobi: TydenObdobi;
  kniha: SkladovaKniha | null;
  setPage?: (p: any, sec?: string, sub?: string) => void;
}) {
  const [nacitaji, setNacitaji] = useState(true);
  const [objednavky, setObjednavky] = useState<PrehledObjednavka[]>([]);
  const [hledat, setHledat] = useState('');

  useEffect(() => {
    let zruseno = false;
    (async () => {
      setNacitaji(true);
      try {
        const { data: orders } = await fetchAllRows(
          'orders', 'id, order_date, delivery_date, place_name, status',
        ).or(`and(delivery_date.gte.${obdobi.od},delivery_date.lte.${obdobi.do}),and(delivery_date.is.null,order_date.gte.${obdobi.od},order_date.lte.${obdobi.do})`)
          .neq('status', 'storno');
        const seznam = (orders as any[]) ?? [];
        const ids = seznam.map((o) => o.id);
        let polozky: any[] = [];
        if (ids.length > 0) {
          const { data } = await fetchAllRows('order_items', 'order_id, beer_name, package_label, quantity').in('order_id', ids);
          polozky = (data as any[]) ?? [];
        }
        if (zruseno) return;
        setObjednavky(seznam.map((o) => ({
          id: o.id,
          place_name: o.place_name,
          order_date: o.order_date,
          delivery_date: o.delivery_date,
          status: o.status,
          polozky: polozky.filter((p) => p.order_id === o.id).map((p) => ({
            beer_name: p.beer_name ?? '?', package_label: p.package_label ?? '', quantity: Number(p.quantity) || 0,
          })),
        })).sort((a, b) => (a.delivery_date ?? a.order_date).localeCompare(b.delivery_date ?? b.order_date)));
      } finally {
        if (!zruseno) setNacitaji(false);
      }
    })();
    return () => { zruseno = true; };
  }, [obdobi.od, obdobi.do]);

  const { keggingZapisy, bottlingZapisy } = useMemo(() => {
    if (!kniha) return { keggingZapisy: [] as PrehledZapis[], bottlingZapisy: [] as PrehledZapis[] };
    const pivoPodleId = new Map(kniha.piva.map((b) => [b.id, b]));
    const obalPodleId = new Map(kniha.obaly.map((p) => [p.id, p.label]));
    const preved = (radky: any[]): PrehledZapis[] => radky
      .filter((r) => r.entry_date >= obdobi.od && r.entry_date <= obdobi.do)
      .map((r, i) => ({
        id: String(i),
        entry_date: r.entry_date,
        beer_name: pivoPodleId.get(r.beer_id)?.name ?? '?',
        beer_color: pivoPodleId.get(r.beer_id)?.beer_color ?? null,
        package_label: obalPodleId.get(r.package_id) ?? '?',
        quantity: Number(r.quantity) || 0,
        note: r.note ?? null,
      }))
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date));
    return { keggingZapisy: preved(kniha.kegging), bottlingZapisy: preved(kniha.bottling) };
  }, [kniha, obdobi.od, obdobi.do]);

  const objednavkyView = useMemo(() => objednavky.filter((o) => objednavkaShoduje(o, hledat)), [objednavky, hledat]);
  const keggingView = useMemo(() => keggingZapisy.filter((z) => zapisShoduje(z, hledat)), [keggingZapisy, hledat]);
  const bottlingView = useMemo(() => bottlingZapisy.filter((z) => zapisShoduje(z, hledat)), [bottlingZapisy, hledat]);

  if (nacitaji) return <div className="card p-6"><Spinner /></div>;

  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
        <input
          value={hledat}
          onChange={(e) => setHledat(e.target.value)}
          placeholder="Hledat odběratele, pivo, obal, poznámku…"
          className="input !pl-8 min-h-[44px] w-full"
        />
      </label>

      <SekcePrehledu nadpis={`Objednávky (${objednavkyView.length})`}>
        {objednavkyView.length === 0 ? (
          <p className="text-xs font-bold text-neutral-400 p-2">Žádné objednávky za tenhle týden.</p>
        ) : objednavkyView.map((o) => (
          <div key={o.id} className="flex flex-wrap items-start gap-2 p-2.5 rounded border border-neutral-200 bg-white">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-black text-sm text-neutral-900">{o.place_name ?? 'bez odběratele'}</span>
                  <span className="text-udaj font-bold text-neutral-400 tabular-nums">{o.delivery_date ?? o.order_date}</span>
                  <StitekStavu status={o.status ?? 'nova'} tridy="!text-udaj" />
                </div>
                <p className="text-xs font-medium text-neutral-600 mt-0.5">{popisPolozek(o.polozky)}</p>
              </div>
              <button
                type="button"
                onClick={() => setPage?.('orders_detail', undefined, `order:${o.id}`)}
                disabled={!setPage}
                className="btn-ghost !rounded !text-udaj !py-1.5 shrink-0 disabled:opacity-40"
              >
                <ExternalLink size={12} /> Detail
              </button>
          </div>
        ))}
      </SekcePrehledu>

      <SekcePrehledu nadpis={`Stočení KEG (${keggingView.length})`}>
        {keggingView.length === 0 ? (
          <p className="text-xs font-bold text-neutral-400 p-2">Žádné stočení sudů za tenhle týden.</p>
        ) : keggingView.map((z) => <RadekZapisu key={z.id} z={z} />)}
      </SekcePrehledu>

      <SekcePrehledu nadpis={`Stočení lahví (${bottlingView.length})`}>
        {bottlingView.length === 0 ? (
          <p className="text-xs font-bold text-neutral-400 p-2">Žádné stočení lahví za tenhle týden.</p>
        ) : bottlingView.map((z) => <RadekZapisu key={z.id} z={z} />)}
      </SekcePrehledu>
    </div>
  );
}

function SekcePrehledu({ nadpis, children }: { nadpis: string; children: ReactNode }) {
  return (
    <div className="card p-3 space-y-1.5">
      <p className="text-xs font-black uppercase tracking-wider text-neutral-500">{nadpis}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

/** Pozadí podle barvy piva — stejný princip jako dlaždice piv (BeerTileGrid), ať jde pivo od piva rozeznat na první pohled, ne jen podle jména v textu. */
function RadekZapisu({ z }: { z: PrehledZapis }) {
  const inkTrida = beerText({ beer_color: z.beer_color });
  return (
    <div
      className="flex items-center gap-2 p-2 rounded border border-black/10 text-xs"
      style={{ backgroundColor: beerBg({ beer_color: z.beer_color }) }}
    >
      <span className={`font-bold tabular-nums shrink-0 opacity-70 ${inkTrida}`}>{z.entry_date}</span>
      <span className={`font-black flex-1 min-w-0 truncate ${inkTrida}`}>{z.beer_name} {z.package_label}</span>
      <span className={`font-black tabular-nums shrink-0 ${inkTrida}`}>{z.quantity} ks</span>
      {z.note && <span className={`font-medium truncate max-w-[40%] opacity-80 ${inkTrida}`} title={z.note}>{z.note}</span>}
    </div>
  );
}

/** Rozpad pohybů za týden pro rozbalený řádek — a proklik na objednávky. */
function DetailRozdilu({
  pohyby,
  objednavkyInfo,
  setPage,
}: {
  pohyby: ReturnType<typeof movementsFor>;
  objednavkyInfo: Record<string, { place_name: string | null; delivery_date: string | null; status: string | null }>;
  setPage?: (p: any, sec?: string, sub?: string) => void;
}) {
  {/* Vlastní světlá podložka nezávisle na barvě piva karty nad tím —
      stejný důvod jako u čísel výš (červená/modrá musí zůstat čitelná). */}
  if (pohyby.length === 0) {
    return (
      <div className="mt-2.5 bg-neutral-50 rounded-lg p-2.5 text-xs font-bold text-neutral-500">
        Za tenhle týden k téhle položce neleží žádný pohyb — rozdíl je z předchozího období.
      </div>
    );
  }
  return (
    <div className="mt-2.5 bg-neutral-50 rounded-lg p-2.5 space-y-1.5">
      {pohyby.map((m, i) => {
        const info = m.orderId ? objednavkyInfo[m.orderId] : undefined;
        return (
          <div key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-bold text-neutral-400 tabular-nums shrink-0">{m.date}</span>
            <span className="font-bold text-neutral-700 flex-1 min-w-[120px]">{MOVEMENT_LABELS[m.kind]}</span>
            <span className={`font-black tabular-nums shrink-0 ${m.qty < 0 ? 'text-rose-700' : 'text-sky-700'}`}>
              {m.qty > 0 ? `+${m.qty}` : m.qty}
            </span>
            {m.kind === 'zavoz' && m.orderId && (
              <button
                type="button"
                onClick={() => setPage?.('orders_detail', undefined, `order:${m.orderId}`)}
                disabled={!setPage}
                className="chip badge-amber !text-udaj shrink-0 disabled:opacity-40"
                title={info ? `${info.place_name ?? 'bez odběratele'} — ${info.delivery_date ?? '?'}` : 'Otevřít objednávku'}
              >
                <ExternalLink size={11} />
                {info ? (info.place_name ?? 'bez odběratele') : 'Otevřít objednávku'}
              </button>
            )}
          </div>
        );
      })}
    </div>

  );
}
