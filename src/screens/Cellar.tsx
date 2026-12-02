import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/auth';
import { AlertTriangle, ArrowLeftRight, Beer as BeerIcon, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, Droplet, Factory, FlaskConical, NotebookPen, Play, SprayCan, Square, TrendingDown, Unlink, Warehouse, type LucideIcon } from 'lucide-react';
import { VarkySklep } from '../components/VarkySklep';
import { StaceniBezTanku, type RadekStaceni } from '../components/StaceniBezTanku';
import { ZtratyTankuPrehled } from '../components/ZtratyTankuPrehled';
import OpravaObjemuTanku from '../components/OpravaObjemuTanku';
import { kdyCesky, litryCesky, opravyCyklu, popisSouhrnuCyklu, souhrnOprav, vytrataOpravy, TABULKA_OPRAV, type OpravaObjemu } from '../lib/opravaObjemu';
import { isoWeekKey, weekRange, shiftWeek } from '../components/WeeklyOrderSummaryCard';

import { souhrnCyklu, cilPoPrecerpani, cyklusSPrecerpanim, STAVY_S_PIVEM } from '../lib/tankCyklus';
import { Beer, CellarTank, CellarTankCycle, CellarTransfer, EntryRow, Package, beerBorder, fetchAllRows, supabase, useRealtime } from '../lib/supabase';
import { EmptyState, Field, Kostra, Modal, UkazatelPlnosti } from '../components/ui';
import { PivoVTanku } from '../components/PivoVTanku';
import { chyba, oznam, potvrd } from '../lib/toast';
import { usePosledniNacteni, prvniChyba } from '../lib/nacitani';
import { IkonaSud } from '../components/ikony';
import { businessDateISO } from '../lib/businessDate';
import { uloz } from '../lib/uloziste';
import { objednavkyZTanku, popisChybi } from '../lib/objednavkyZTanku';
import { usePlanStaceni } from '../lib/usePlanStaceni';
import StaraDataPruh from '../components/StaraDataPruh';
import { mergeWeekPlan } from '../lib/keggingPlan';
import { SKLEP_OD, vNovemSklepu } from '../lib/sklepOd';
import { kapacitaTanku, plnostTanku } from '../lib/tankPlnost';
import { cekaNaTank, obdobiBezTanku } from '../lib/tankUZapisu';
import { cilSklepa, type ZalozkaSklepaId } from '../lib/cilTanku';

const STATUS_LABELS: Record<CellarTank['status'], string> = {
  empty: 'Prázdný', filling: 'Plní se', active: 'Aktivní', emptying: 'Stáčí se',
  sanitizing: 'Po H2O', rinsing: 'Po Oplachu', cleaning: 'Po Louhu',
};
const STATUS_COLORS: Record<CellarTank['status'], string> = {
  empty: 'bg-primary-100 text-primary-600',
  filling: 'bg-amber-50 text-amber-700',
  active: 'bg-emerald-50 text-emerald-700',
  emptying: 'bg-primary-50 text-primary-700',
  sanitizing: 'bg-primary-50 text-primary-700',
  rinsing: 'bg-neutral-100 text-neutral-600',
  cleaning: 'bg-rose-50 text-rose-700',
};


type ZalozkaSklepa = ZalozkaSklepaId;

const ZALOZKY_SKLEPA: { id: ZalozkaSklepa; popis: string; Ikona: LucideIcon | typeof BeerIcon }[] = [
  { id: 'lezacke', popis: 'Ležácké tanky (1–8)', Ikona: BeerIcon },
  { id: 'spilka', popis: 'Spilka (3 kvasné tanky)', Ikona: Factory },
  { id: 'varky', popis: 'Várky & kvašení', Ikona: FlaskConical },
  { id: 'ztraty', popis: 'Ztráty při stáčení', Ikona: TrendingDown },
  { id: 'bez_tanku', popis: 'Stáčení bez tanku', Ikona: Unlink },
];

const DEFAULT_INITIAL_VOLUME = 7500;
const LOW_VOLUME_THRESHOLD = 300; // l — upozornění na blížící se konec stáčení


function fmtHours(h: number | null | undefined): string {
  if (h == null) return '—';
  if (h < 24) return `${h.toFixed(1)} h`;
  const days = h / 24;
  return `${days.toFixed(1)} dní`;
}

export default function CellarScreen({ setPage, initialSubTab }: { setPage?: (p: any, sec?: string, sub?: string) => void; initialSubTab?: string } = {}) {
  const vychozi = cilSklepa(initialSubTab);
  const [activeTab, setActiveTab] = useState<ZalozkaSklepa>(vychozi.zalozka);
  /** Id tanku z plochy (subTab `tank:<id>`) — mřížka ukáže jen jeho kartu s rozbaleným detailem. */
  const [otevrenyTankId, setOtevrenyTankId] = useState<string | null>(vychozi.tankId);

  function selectTab(t: ZalozkaSklepa) {
    if (setPage) setPage('cellar', undefined, t);
    else {
      setActiveTab(t);
      setOtevrenyTankId(null);
    }
  }
  const [tanks, setTanks] = useState<CellarTank[]>([]);
  const [transfers, setTransfers] = useState<CellarTransfer[]>([]);
  const [cycles, setCycles] = useState<CellarTankCycle[]>([]);
  const [kegging, setKegging] = useState<EntryRow[]>([]);
  const [beers, setBeers] = useState<Beer[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferFromId, setTransferFromId] = useState('');
  const [transferBeerId, setTransferBeerId] = useState('');
  const [transferVolume, setTransferVolume] = useState('');
  const [showStart, setShowStart] = useState<CellarTank | null>(null);
  const [editTank, setEditTank] = useState<CellarTank | null>(null);
  /** Ruční opravy objemu (lib/opravaObjemu.ts) — z nich výtrata u tanku a v Ztrátách. */
  const [opravy, setOpravy] = useState<OpravaObjemu[]>([]);
  /** Tank, u kterého je otevřené okno „Opravit objem". */
  const [opravaTank, setOpravaTank] = useState<CellarTank | null>(null);
  /** Tanky s rozbaleným detailem (stočené sudy, poslední cykly). */
  const [detailTanky, setDetailTanky] = useState<Set<string>>(() => new Set(vychozi.tankId ? [vychozi.tankId] : []));

  useEffect(() => {
    const cil = cilSklepa(initialSubTab);
    setActiveTab(cil.zalozka);
    setOtevrenyTankId(cil.tankId);
    if (cil.tankId) setDetailTanky(new Set([cil.tankId]));
  }, [initialSubTab]);

  // Inline úprava piva a objemu přímo na kartě tanku (bez otevírání modalu)
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineBeerId, setInlineBeerId] = useState('');
  const [inlineVolume, setInlineVolume] = useState('');
  const [inlineBusy, setInlineBusy] = useState(false);

  // Objednávky (pro propojení: kolik kegů z aktuálního piva je objednáno)
  const [weekKey, setWeekKey] = useState(isoWeekKey(businessDateISO()));
  /** Nepodařilo se načíst data (na rozdíl od „ve sklepě nic není"). */
  const [chybaNacteni, setChybaNacteni] = useState<string | null>(null);

  // Zámek proti zápisu ze zastaralého načtení — viz lib/nacitani.ts.
  const zacniNacteni = usePosledniNacteni();
  async function load(silent = false) {
    const smiZapsat = zacniNacteni();
    if (!silent && !tanks.length) setLoading(true);
    const [t, tr, cy, kg, b, pkg, op] = await Promise.all([
      supabase.from('cellar_tanks').select('*').order('label'),
      // Přečerpávání se načítá CELÉ, ne posledních 50: souhrn cyklu tanku
      // a přepočet ztrát potřebují všechna přečerpání aktuálního cyklu.
      // S oříznutím na 50 chyběla starší odchozí přečerpání, takže tank
      // vycházel plnější, než je, a upozornění hlásilo schodek u tanků,
      // které ve skutečnosti sedí.
      fetchAllRows('cellar_transfers', '*').order('transfer_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('cellar_tank_cycles').select('*').order('ended_at', { ascending: false }).limit(200),
      fetchAllRows('kegging', 'id,entry_date,beer_id,beer_name,package_id,package_label,quantity,cellar_tank_id,source_volume_l,loss_l,tank_id,created_at').order('created_at', { ascending: false }),
      supabase.from('beers').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('packages').select('*').order('sort_order'),
      // Ruční opravy objemu. Do chyby načtení se nepočítají: dokud správce
      // nespustí migraci (tabulka chybí), Sklep funguje jako dřív, jen bez výtrat z oprav.
      supabase.from(TABULKA_OPRAV).select('*').order('created_at', { ascending: false }).limit(500),
    ]);
    // Mezitím mohlo začít novější načtení (realtime po cizím zápisu),
    // nebo už obrazovka není vidět. Výsledek se pak zahodí.
    if (!smiZapsat()) return;
    // Selhaný dotaz se dřív tvářil jako prázdný sklep.
    setChybaNacteni(prvniChyba(t, tr, cy, kg, b, pkg));

    let tankList = (t.data as CellarTank[]) ?? [];

    // Zajištění existence Spilka 1–3 a Ležácké Tanky 1–8
    const existingLabels = new Set(tankList.map((x) => x.label));
    const newTanksToInsert = [];

    // 1. Spilka 1-3 (kvasné tanky - kapacita 8000 l)
    //
    // Samotná existence Spilka 1–3 / Tank 1–8 je reálný fyzický layout
    // sklepa, ne výmysl — appka na tyhle konkrétní nádoby (jejich objemy
    // a čísla) odkazuje na spoustě dalších míst. Fiktivní ale bylo, ČÍM
    // appka nově vytvořené tanky rovnou naplnila: náhodně přiřazené pivo,
    // vymyšlený objem a datum začátku stáčení — tank, který ve
    // skutečnosti nikdy nikdo nezaložil, tak vypadal jako aktivně
    // vystočený. Nalezeno 10. 9. 2026
    // (docs/50-navrhu-2026-09-10-treti.md, bod 7) — nové tanky se teď
    // zakládají prázdné a nepoužité, ať appka netvrdí nic, co neví.
    for (let s = 1; s <= 3; s++) {
      const label = `Spilka ${s}`;
      if (!existingLabels.has(label)) {
        newTanksToInsert.push({
          label,
          capacity_l: 8000,
          current_volume_l: 0,
          status: 'empty',
          current_beer_id: null,
          current_beer_name: null,
          started_at: null,
          initial_volume_l: 8000,
        });
      }
    }

    // 2. Ležácké Tanky 1-8 (kapacita primárně 7500 l)
    for (let i = 1; i <= 8; i++) {
      const label = `Tank ${i}`;
      if (!existingLabels.has(label)) {
        const initialVol = 7500;
        newTanksToInsert.push({
          label,
          capacity_l: initialVol,
          current_volume_l: 0,
          status: 'empty',
          current_beer_id: null,
          current_beer_name: null,
          started_at: null,
          initial_volume_l: initialVol,
        });
      }
    }

    if (newTanksToInsert.length > 0) {
      try {
        const { data: inserted } = await supabase.from('cellar_tanks').insert(newTanksToInsert).select();
        if (inserted && inserted.length > 0) {
          tankList = [...tankList, ...(inserted as CellarTank[])].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
        }
      } catch {
        const mockTanks = newTanksToInsert.map((nt, idx) => ({
          id: `mock-${idx + 1}`,
          ...nt,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })) as CellarTank[];
        tankList = [...tankList, ...mockTanks];
      }
    }

    // Úprava kapacit pro zobrazení podle požadavku: Spilka 8000 l, Ležácké tanky 7500 l.
    //
    // POZOR na initial_volume_l: tady stálo `tk.initial_volume_l ? targetCap : targetCap`
    // — ternární výraz se dvěma stejnými větvemi, takže se skutečný počáteční
    // objem VŽDYCKY přepsal nominální kapacitou. Tank naplněný 3 000 l se pak
    // po celý cyklus tvářil jako 7 500 l, což křivilo „% vystočeno“ i ztrátu
    // dopočítanou při ukončení tanku. Kapacita je vlastnost nádoby, počáteční
    // objem je to, co se do ní skutečně napustilo — plést je dohromady nejde.
    const adjustedTankList = tankList.map((tk) => {
      const targetCap = kapacitaTanku(tk.label);
      return {
        ...tk,
        capacity_l: targetCap,
        // Chybějící počáteční objem se NEdoplňuje kapacitou. Dřív tu stálo
        // `?? targetCap` a přečerpání do prázdného tanku pak převzalo 7 500 l
        // jako počátek cyklu, i když přiteklo 3 000 l (lib/tankCyklus.ts).
        initial_volume_l: tk.initial_volume_l ?? null,
      };
    });

    setTanks(adjustedTankList);
    // Sklep od 1. 10. 2026 znovu (lib/sklepOd.ts) — starší historie zůstává
    // v databázi, jen se tu neukazuje.
    setTransfers(((tr.data as CellarTransfer[]) ?? []).filter((x) => vNovemSklepu(x.transfer_date)));
    setCycles(((cy.data as CellarTankCycle[]) ?? []).filter((x) => vNovemSklepu(x.ended_at)));
    setKegging(((kg.data as EntryRow[]) ?? []).filter((x) => vNovemSklepu(x.entry_date)));
    setBeers((b.data as Beer[]) ?? []);
    setPackages((pkg.data as Package[]) ?? []);
    if (!op.error) setOpravy(((op.data as OpravaObjemu[]) ?? []).filter((x) => vNovemSklepu(x.created_at)));
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  useRealtime(['cellar_tanks', 'cellar_transfers', 'cellar_tank_cycles', 'kegging', 'beers'], () => load(true));


  // Plán stáčení vybraného týdne — tentýž jako okno „Co stočit" na ploše
  // a obrazovky KEG a Lahve (lib/usePlanStaceni.ts).
  const { planySudy, planyLahve, zPameti: planZPameti, chyba: planChyba, nacti: nactiPlan } = usePlanStaceni(weekKey);
  const planyTydne = useMemo(() => ({ sudy: mergeWeekPlan(planySudy, ''), lahve: mergeWeekPlan(planyLahve, '') }), [planySudy, planyLahve]);
  const orderedHlByBeer = useMemo(() => objednavkyZTanku(planyTydne, beers), [planyTydne, beers]);

  // U kterého tanku se řádek „Objednáno na týden" ukáže. Číslo je za PIVO, ne
  // za tank — když bylo stejné pivo ve dvou tancích, stálo u obou a vypadalo
  // to jako dvojnásobek (simulace 28. 9. 2026). Ukáže se u tanku, ze kterého
  // se stáčí (zahájené stáčení); když se z žádného nestáčí, u nejplnějšího.
  const tankSObjednavkou = useMemo(() => {
    const pivoTanku = (t: CellarTank) => t.current_beer_id ?? beers.find((b) => b.name === t.current_beer_name)?.id ?? null;
    const vProvozu = tanks.filter((t) => (t.status === 'active' || t.status === 'emptying' || t.status === 'filling') && pivoTanku(t));
    const vybrane = new Map<string, CellarTank>();
    for (const t of vProvozu) {
      const pivo = pivoTanku(t)!;
      const dosud = vybrane.get(pivo);
      const lepsi = !dosud
        || (t.kegging_active && !dosud.kegging_active)
        || (!!t.kegging_active === !!dosud.kegging_active && Number(t.current_volume_l || 0) > Number(dosud.current_volume_l || 0));
      if (lepsi) vybrane.set(pivo, t);
    }
    return new Set([...vybrane.values()].map((t) => t.id));
  }, [tanks, beers]);

  // Souhrn stáčení z tanku (kegging) — jen pro AKTUÁLNÍ (nedokončený) cyklus
  // daného tanku, ne kumulativně napříč všemi cykly, co kdy z tabulky kegging
  // přes daný cellar_tank_id prošly. Bez tohohle omezení se po opakovaném
  // použití tanku (nový cyklus, nové pivo) sčítalo stočené i ze VŠECH
  // předchozích cyklů — % vystočeno šplhalo přes 100 % a ztráta při
  // ukončení tanku vycházela vždy jako 0 (initialVol - kumulativníKeggedL
  // ořízlé Math.max na 0).
  const cycleStartByTank = useMemo(() => {
    const m = new Map<string, string>();
    tanks.forEach((t) => {
      if (t.started_at) m.set(t.id, t.started_at.slice(0, 10));
    });
    return m;
  }, [tanks]);

  const tankSummary = useMemo(() => {
    const m = new Map<string, { kegCount: number; sourceL: number; lossL: number; bySize: Record<number, number> }>();
    kegging.forEach((r) => {
      const id = r.cellar_tank_id ?? '_none';
      const cycleStart = cycleStartByTank.get(id);
      if (cycleStart && r.entry_date < cycleStart) return; // patří k předchozímu cyklu tanku
      if (!m.has(id)) m.set(id, { kegCount: 0, sourceL: 0, lossL: 0, bySize: {} });
      const s = m.get(id)!;
      s.kegCount += Number(r.quantity ?? 0);
      s.sourceL += Number(r.source_volume_l ?? 0);
      s.lossL += Number(r.loss_l ?? 0);
      const sizeMatch = (r.package_label ?? '').match(/(\d+(?:[.,]\d+)?)\s*l/i);
      const size = sizeMatch ? Number(sizeMatch[1].replace(',', '.')) : 0;
      if (size > 0) s.bySize[size] = (s.bySize[size] ?? 0) + Number(r.quantity ?? 0);
    });
    return m;
  }, [kegging, cycleStartByTank]);

  // Poslední cykly podle tanku (pro mini historii pod kartou)
  // Starší cykly mají ve ztrátě započtený i přefuk do jiného tanku — pro
  // zobrazení se přepočítají s přečerpáním (lib/tankCyklus.ts).
  const cyklySPrecerpanim = useMemo(
    () => cycles.map((c) => cyklusSPrecerpanim(c, transfers as any[])),
    [cycles, transfers],
  );

  const cyclesByTank = useMemo(() => {
    const m = new Map<string, CellarTankCycle[]>();
    cyklySPrecerpanim.forEach((c) => {
      if (!c.tank_id) return;
      if (!m.has(c.tank_id)) m.set(c.tank_id, []);
      m.get(c.tank_id)!.push(c);
    });
    return m;
  }, [cyklySPrecerpanim]);


  // Ukončit aktivní tank -> spočítat stočeno/ztrátu/dobu trvání, uložit do historie cyklů, přejít do sanitace
  //
  // Oprava 27. 9. 2026: (1) potvrzení se nečekalo (`!potvrd(...)` je vždy
  // false, protože potvrd vrací Promise) — tank se zavřel hned, i když
  // člověk v dialogu dal Zrušit. (2) Ztráta nepočítala přečerpání — přefuk
  // do jiného tanku se zapsal jako ztracené pivo. Teď lib/tankCyklus.ts.
  async function endTank(t: CellarTank) {
    const c = souhrnCyklu(t, kegging as any[], transfers as any[]);
    const initialVol = Number(t.initial_volume_l ?? t.capacity_l);
    const startedAt = t.started_at ? new Date(t.started_at) : null;
    const endedAt = new Date();
    const durationHours = startedAt ? (endedAt.getTime() - startedAt.getTime()) / 3600000 : null;
    const precerpanoText = c.precerpanoL !== 0
      ? `\nPřečerpáno: ${c.precerpanoL > 0 ? '+' : ''}${(c.precerpanoL / 100).toFixed(2)} hl`
      : '';
    // Kolik z té ztráty člověk zapsal jako výtratu ručními opravami objemu.
    const zOprav = souhrnOprav(opravyCyklu(opravy, t.id, t.started_at));
    const opravyText = zOprav.pocet > 0 ? `\nz toho ruční opravy objemu: ${litryCesky(zOprav.cistaL)}` : '';

    if (!(await potvrd(`Zavřít ${t.label}?\n\nStočeno: ${(c.stocenoL / 100).toFixed(2)} hl (${c.sudu} sudů)${precerpanoText}\nZtráta: ${c.ztrataL.toFixed(0)} l (${c.ztrataPct.toFixed(1)} %)${opravyText}\nDoba: ${durationHours != null ? fmtHours(durationHours) : '—'}\n\nTank přejde do sanitace (nejdřív oplach).`))) return;

    const { error: errCyklus } = await supabase.from('cellar_tank_cycles').insert({
      tank_id: t.id,
      tank_label: t.label,
      beer_id: t.current_beer_id,
      beer_name: t.current_beer_name,
      initial_volume_l: initialVol,
      kegged_volume_l: c.stocenoL,
      keg_count: c.sudu,
      loss_l: c.ztrataL,
      loss_pct: c.ztrataPct,
      started_at: t.started_at,
      ended_at: endedAt.toISOString(),
      duration_hours: durationHours,
    });
    if (errCyklus) { chyba(`Tank se nepodařilo zavřít: ${errCyklus.message}`); return; }

    const { error: errTank } = await supabase.from('cellar_tanks').update({
      status: 'sanitizing', // Po H2O
      current_volume_l: 0,
      kegging_active: false,
      kegging_ended_at: endedAt.toISOString(),
      updated_at: endedAt.toISOString(),
    }).eq('id', t.id);
    if (errTank) { chyba(`Historie cyklu se uložila, ale tank se nepřepnul do sanitace: ${errTank.message}`); }
    load();
  }

  const { profile, user } = useAuth();
  const userName = profile?.display_name || user?.email?.split('@')[0] || 'Obsluha';

  const getCurrentTimeStr = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const [sanitationModalTank, setSanitationModalTank] = useState<CellarTank | null>(null);
  const [sanitationMethod, setSanitationMethod] = useState<'louh' | 'kyselina_dusicna' | 'oplach_vodou' | 'persteril' | 'kombinovana'>('louh');
  const [sanitationTime, setSanitationTime] = useState(getCurrentTimeStr);
  const [sanitationDuration, setSanitationDuration] = useState<number | ''>(20);
  const [sanitationNote, setSanitationNote] = useState('');
  const [sanitationConcentration, setSanitationConcentration] = useState<number | ''>('');
  const [sanitationBusy, setSanitationBusy] = useState(false);

  const DEFAULT_CONCENTRATION: Record<string, number | null> = {
    louh: 2, kyselina_dusicna: 2, kombinovana: 2, oplach_vodou: null, persteril: 0.5,
  };
  // Výchozí doba trvání podle metody — oplach vodou je kratší krok než chemická sanitace.
  const DEFAULT_DURATION: Record<string, number> = {
    oplach_vodou: 10, louh: 20, kyselina_dusicna: 20, kombinovana: 20, persteril: 15,
  };

  // Co se o kroku sanitace zapíše do Sanitačního deníku — přesný postup
  // podle provozu (zadání 27. 9. 2026: „louhová do deníku se napíše Louh 2 %
  // 20 min, poté 3× 2 min oplach vodou; kyselinou kyselina dusičná 2 %, poté
  // oplach vodou 3× 2 minuty"). Oplach vodou jde zapsat i samostatně.
  const POSTUP_SANITACE: Partial<Record<string, string>> = {
    oplach_vodou: 'Oplach vodou',
    louh: 'Louh 2 % 20 min, poté oplach vodou 3× 2 min',
    kyselina_dusicna: 'Kyselina dusičná 2 %, poté oplach vodou 3× 2 min',
  };

  async function recordSanitation(methodToSave: 'louh' | 'kyselina_dusicna' | 'oplach_vodou' | 'persteril' | 'kombinovana', targetTank: CellarTank, customNote?: string, concentrationPct?: number | '', durationMinutes?: number | '') {
    const labels: Record<string, string> = {
      louh: 'Louh (NaOH)',
      kyselina_dusicna: 'Kyselina dusičná',
      oplach_vodou: 'Oplach vodou',
      persteril: 'Persteril',
      kombinovana: 'Kombinovaná sanitace',
    };
    const effectiveDuration = durationMinutes !== undefined
      ? (durationMinutes !== '' ? Number(durationMinutes) : DEFAULT_DURATION[methodToSave])
      : (sanitationDuration !== '' ? Number(sanitationDuration) : DEFAULT_DURATION[methodToSave]);
    const logItem = {
      sanitation_date: businessDateISO(),
      sanitation_time: sanitationTime || getCurrentTimeStr(),
      duration_minutes: effectiveDuration,
      tank_id: targetTank.id,
      tank_label: targetTank.label,
      method: methodToSave,
      method_label: labels[methodToSave] ?? methodToSave,
      concentration_pct: concentrationPct !== undefined && concentrationPct !== '' ? Number(concentrationPct) : DEFAULT_CONCENTRATION[methodToSave],
      performed_by: userName,
      note: customNote?.trim() || POSTUP_SANITACE[methodToSave] || null,
      created_at: new Date().toISOString(),
    };

    // Vždy zapíšeme i do localStorage pro garantované zobrazení
    const local = localStorage.getItem('sanitation_logs_data');
    const arr = local ? JSON.parse(local) : [];
    const itemWithId = { id: String(Date.now()), ...logItem };
    arr.unshift(itemWithId);
    uloz('sanitation_logs_data', JSON.stringify(arr));

    try {
      await supabase.from('sanitation_logs').insert([logItem]);
    } catch {
      // ignoruj chybu DB, v localStorage již zapsáno
    }
  }

  // Inline uložení piva a počátečního objemu přímo z karty tanku
  async function saveInlineTank(t: CellarTank) {
    if (!inlineBeerId) { oznam('Vyber pivo.'); return; }
    const v = Number(inlineVolume);
    if (!v || v <= 0) { oznam('Zadej počáteční objem v litrech.'); return; }
    setInlineBusy(true);
    const beer = beers.find((b) => b.id === inlineBeerId);
    const now = new Date();
    // Tank, ve kterém už běží cyklus: jde o OPRAVU piva nebo počátečního
    // objemu, ne o nové naplnění. Dřív se tu stav tanku přepsal na počáteční
    // objem (co se mezitím stočilo, zmizelo) a navíc se zapsalo přečerpání
    // do tanku — Sklep pak hlásil „nesedí objem" o celý objem tanku
    // (27. 9. 2026: „co je to, že nesedí objem"). Teď se oprava počátku
    // promítne do stavu jen rozdílem a žádné přečerpání se nezapisuje.
    const bezi = !!t.started_at && (STAVY_S_PIVEM as readonly string[]).includes(t.status)
      && t.initial_volume_l != null && Number(t.initial_volume_l) > 0;
    if (bezi) {
      const posun = v - Number(t.initial_volume_l);
      const { error } = await supabase.from('cellar_tanks').update({
        current_beer_id: inlineBeerId,
        current_beer_name: beer?.name ?? null,
        initial_volume_l: v,
        current_volume_l: Math.max(0, Number(t.current_volume_l ?? 0) + posun),
        updated_at: now.toISOString(),
      }).eq('id', t.id);
      setInlineBusy(false);
      if (error) { chyba(`Tank se nepodařilo upravit: ${error.message}`); return; }
      setInlineEditId(null);
      load();
      return;
    }
    // Prázdný tank: nový cyklus začíná teď.
    await supabase.from('cellar_tanks').update({
      current_beer_id: inlineBeerId,
      current_beer_name: beer?.name ?? null,
      current_volume_l: v,
      initial_volume_l: v,
      started_at: now.toISOString(),
      status: 'active',
      kegging_date: now.toISOString().slice(0, 10),
      updated_at: now.toISOString(),
    }).eq('id', t.id);
    await supabase.from('cellar_transfers').insert({
      transfer_date: now.toISOString().slice(0, 10),
      to_tank_id: t.id,
      beer_id: inlineBeerId,
      beer_name: beer?.name ?? null,
      volume_l: v,
      loss_l: 0,
      note: 'Nastavení piva a objemu z karty tanku',
    });
    setInlineBusy(false);
    setInlineEditId(null);
    load();
  }

  // Zahájit stáčení z tanku — vypne stáčení na všech ostatních tancích se stejným pivem
  async function startKegging(t: CellarTank) {
    if (!t.current_beer_id) { oznam('Tank nemá přiřazené pivo — nejprve nastav pivo.'); return; }
    const now = new Date().toISOString();
    try {
      // Vypnout stáčení na ostatních tancích se stejným pivem (aby byl vždy jen jeden aktivní zdroj)
      const others = tanks.filter((x) => x.id !== t.id && x.current_beer_id === t.current_beer_id);
      if (others.length > 0) {
        const { error: errOthers } = await supabase.from('cellar_tanks')
          .update({ kegging_active: false, kegging_ended_at: now, updated_at: now })
          .in('id', others.map((x) => x.id));
        if (errOthers) throw errOthers;
      }
      // Zapnout stáčení na tomto tanku
      const { error } = await supabase.from('cellar_tanks').update({
        kegging_active: true,
        kegging_started_at: now,
        kegging_ended_at: null,
        updated_at: now,
      }).eq('id', t.id);
      if (error) throw error;
      load();
    } catch (e: any) {
      chyba(`Chyba při zahájení stáčení: ${e?.message ?? e}`);
    }
  }

  // Ukončit stáčení z tanku
  async function stopKegging(t: CellarTank) {
    const now = new Date().toISOString();
    try {
      const { error } = await supabase.from('cellar_tanks').update({
        kegging_active: false,
        kegging_ended_at: now,
        updated_at: now,
      }).eq('id', t.id);
      if (error) throw error;
      load();
    } catch (e: any) {
      chyba(`Chyba při ukončení stáčení: ${e?.message ?? e}`);
    }
  }


  // Počet stáčení bez tanku za tento a minulý měsíc — na záložce, ať je vidět,
  // že tam něco čeká na přiřazení (components/StaceniBezTanku.tsx). Starší
  // jsou na záložce schované pod „Starší" a do čísla nepatří (2. 12. 2026).
  const pocetBezTanku = useMemo(() => {
    const { nedavneOd } = obdobiBezTanku(businessDateISO(), SKLEP_OD);
    // Stejné pravidlo jako seznam na záložce — limonády (Citron…) se nepočítají.
    return (kegging as unknown as RadekStaceni[])
      .filter((r) => cekaNaTank(r, nedavneOd, (id) => beers.find((b) => b.id === id)?.name)).length;
  }, [kegging, beers]);

  const displayedTanks = useMemo(() => {
    if (otevrenyTankId) {
      const jeden = tanks.filter((t) => t.id === otevrenyTankId);
      if (jeden.length > 0) return jeden;
    }
    if (activeTab === 'spilka') {
      return tanks.filter((t) => t.label.toLowerCase().includes('spilka'));
    }
    return tanks.filter((t) => !t.label.toLowerCase().includes('spilka'));
  }, [tanks, activeTab, otevrenyTankId]);

  return (
    <div>
      {/* Upozornění „nesedí objem" (kontrola evidovaného objemu tanku proti
          zápisům stáčení a přečerpání, lib/tankKontrola.ts) je z obrazovky
          pryč na přání z provozu (28. 9. 2026: „jak se tam vypisují ty
          nesrovnalosti ve stáčení z tanku, to vymaž"). Stáčení, které by
          tank přečerpalo, se dál neodečítá a čeká na záložce „Stáčení bez
          tanku". */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        {/* Na telefonu se nadpis nekreslí — jméno obrazovky nese horní lišta
            (stejně jako u KEG a Lahví). Na počítači zůstává i s popiskem. */}
        <div className="hidden sm:block">
          <h1 className="text-2xl font-display font-bold text-primary-900"><Warehouse className="ikona-text" /> Sklep & Spilka — tanky</h1>
          <p className="text-sm text-primary-500 mt-1">Kvasné tanky na Spilce (Spilka 1–3) & Ležácké tanky (Tanky 1–8).</p>
        </div>

        <div className="sticky top-0 z-20 bg-neutral-100 py-1 flex flex-wrap items-center gap-2 w-full">
          {/* Výběr záložky sklepa — přilepený nahoře. */}
          <div className="flex items-center gap-1.5 p-1 rounded w-full sm:w-auto sm:flex-1 min-w-0 overflow-x-auto scrollbar-thin flex-nowrap">
            {ZALOZKY_SKLEPA.map(({ id, popis, Ikona }) => (
              <button
                key={id}
                type="button"
                onClick={() => selectTab(id)}
                aria-pressed={activeTab === id}
                className={`px-3.5 py-2 rounded text-xs font-black transition shrink-0 min-h-[44px] ${
                  activeTab === id ? 'bg-amber-500 text-neutral-950 shadow-xs' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                <span className="inline-flex items-center gap-1.5"><Ikona size={14} /> {popis}{id === 'bez_tanku' && pocetBezTanku > 0 ? ` (${pocetBezTanku})` : ''}</span>
              </button>
            ))}
          </div>

          {/* Týden objednávek: na kartě tanku se podle něj ukáže „Objednáno na
              týden N · zbývá stočit" z plánu stáčení (stejné číslo jako „Co
              stočit" na ploše). Má smysl jen u tanků, proto se u Várek a Ztrát
              neukazuje. */}
          {(activeTab === 'lezacke' || activeTab === 'spilka') && (
          <div className="flex items-center gap-1 bg-white p-1 rounded border border-neutral-200 shadow-2xs" title="Kolik piva z tanku je objednáno na vybraný týden a ještě není stočené — ukazuje se na kartě tanku">
            <button
              type="button"
              onClick={() => setWeekKey(shiftWeek(weekKey, -1))}
              className="p-1.5 rounded text-neutral-600 hover:bg-neutral-100 tap"
              title="Předchozí týden" aria-label="Předchozí týden"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="px-2 text-xs font-bold text-amber-800 text-center min-w-[90px]">
              Objednáno na týden {weekKey.split('-')[1]}
              <div className="text-udaj text-neutral-500 font-normal">
                ({weekRange(weekKey).label})
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWeekKey(shiftWeek(weekKey, 1))}
              className="p-1.5 rounded text-neutral-600 hover:bg-neutral-100 tap"
              title="Následující týden" aria-label="Následující týden"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          )}

          <button className="btn-primary !rounded" onClick={() => setShowTransfer(true)}><ArrowLeftRight className="ikona-text" /> Přetáčení (Přefuk ze Spilky)</button>
        </div>
      </div>

      {loading ? <Kostra radku={4} /> : chybaNacteni && tanks.length === 0 ? (
        <EmptyState
          varianta="chyba"
          text={`Sklep se nepodařilo načíst: ${chybaNacteni}`}
          akce={{ popis: 'Zkusit znovu', onClick: () => load() }}
        />
      ) : activeTab === 'varky' ? (
        <VarkySklep beers={beers} tanks={tanks} />
      ) : activeTab === 'ztraty' ? (
        <ZtratyTankuPrehled cycles={cyklySPrecerpanim} opravy={opravy} />
      ) : activeTab === 'bez_tanku' ? (
        <StaceniBezTanku
          kegging={kegging as unknown as RadekStaceni[]}
          tanks={tanks}
          beers={beers}
          packages={packages}
          onZmena={() => load(true)}
        />
      ) : (
        <>
          {/* „Objednáno na týden / chybí stočit" u tanků jde z plánu stáčení —
              z paměti telefonu nebo po neúspěšném načtení nemusí platit. */}
          <StaraDataPruh
            className="mb-4"
            zPameti={planZPameti}
            chyba={planChyba ? 'Plán stáčení se nepodařilo načíst, „Objednáno na týden" u tanků nemusí platit.' : null}
            onZnovu={nactiPlan}
          />
          {otevrenyTankId && displayedTanks.length === 1 && displayedTanks[0].id === otevrenyTankId && (
            <button
              type="button"
              className="mb-3 text-sm font-bold text-amber-900 underline"
              onClick={() => selectTab(displayedTanks[0].label.toLowerCase().includes('spilka') ? 'spilka' : 'lezacke')}
            >
              Všechny tanky
            </button>
          )}
          {/* Tanky grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {displayedTanks.map((t) => {
              const s = tankSummary.get(t.id) ?? { kegCount: 0, sourceL: 0, lossL: 0, bySize: {} };
              const initialVol = Number(t.initial_volume_l ?? t.capacity_l);
              // Aktuální objem v tanku — snižuje se při stáčení keg (Kegging.tsx odečítá z current_volume_l).
              // Fallback: pokud tank je aktivní/plní se a current_volume_l je 0, ale ještě se nic nestočilo,
              // použijeme počáteční objem (tank ještě nebyl stáčen, current_volume_l nebyl nastaven).
              const currentVol = Number(t.current_volume_l ?? 0);
              const remaining = currentVol > 0 || s.sourceL > 0
                ? Math.max(currentVol, 0)
                : Math.max(initialVol, 0);
              // Tank bez piva (prázdný nebo ve fázi sanitace) — pruh plnosti se nekreslí
              const isEmpty = t.status === 'empty' || t.status === 'sanitizing' || t.status === 'rinsing' || t.status === 'cleaning';
              // Procenta náplně z VÝSTAVU (počáteční objem várky = 100 %), ne
              // z celého tanku. 30. 10. 2026: „když tam bude mít jen 3 700 l…
              // nepočítej procenta z celýho tanku, ale 100 % je 3 700, jen
              // zobraz, kolik objemu na obrázku je 3 700 z plného tanku."
              // (Mění zadání z 6. 10. „počítej vždy procenta z 7 500 l".)
              // Obrázek tanku dál kreslí skutečnou výšku hladiny v nádobě
              // (7 500 l, spilka 8 000 l) a čárou ukáže, kde je výstav.
              const kapacitaNadoby = kapacitaTanku(t.label);
              const naplnPct = isEmpty ? 0 : plnostTanku(remaining, initialVol).procent;
              const vystavPctNadoby = Math.round(Math.min(1, Math.max(0, initialVol / kapacitaNadoby)) * 100);
              const sizeKeys = Object.keys(s.bySize).map(Number).sort((a, b) => b - a);
              const isLow = t.status === 'active' && remaining > 0 && remaining < LOW_VOLUME_THRESHOLD;
              // Starší tanky mají u piva jen jméno bez ID — dohledá se podle jména.
              const pivoId = t.current_beer_id ?? beers.find((b) => b.name === t.current_beer_name)?.id ?? null;
              // Pivo z katalogu — dává barvu plakety s názvem i rámečku karty.
              const pivoTanku = pivoId ? beers.find((b) => b.id === pivoId) ?? null : null;
              const objednavkyPiva = pivoId ? orderedHlByBeer.get(pivoId) : undefined;
              const recentCycles = (cyclesByTank.get(t.id) ?? []).slice(0, 3);
              // Ruční opravy objemu v běžícím cyklu → výtrata (lib/opravaObjemu.ts).
              const opravyTanku = opravyCyklu(opravy, t.id, t.started_at);
              const vytrataZOprav = popisSouhrnuCyklu(souhrnOprav(opravyTanku, Number(t.initial_volume_l) || null));
              const lzeOpravitObjem = !!t.current_beer_name && (STAVY_S_PIVEM as readonly string[]).includes(t.status);

              return (
                <div key={t.id} className={`card border-2 p-4 flex flex-col ${isLow ? 'ring-2 ring-amber-400' : ''}`}
                  style={{
                    borderColor: beerBorder(t.current_beer_name ? pivoTanku : null),
                  }}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-display font-bold text-lg text-primary-900">{t.label}</div>
                      <div className="text-xs text-primary-500">Kapacita {t.capacity_l.toLocaleString('cs-CZ')} l</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className={`chip text-udaj ${STATUS_COLORS[t.status]}`}>{STATUS_LABELS[t.status]}</span>
                      {t.kegging_active && (
                        <span className="chip text-udaj bg-amber-100 text-amber-800 border border-amber-300"><IkonaSud className="ikona-text" /> Stáčení aktivní</span>
                      )}
                    </div>
                  </div>

                  {/* Fáze sanitace tanku — zvýraznění aktuálního kroku */}
                  {t.status === 'sanitizing' && (
                    <div className="mt-2 text-xs font-bold text-rose-700 bg-rose-50 rounded px-2.5 py-1.5 flex items-center gap-1.5 animate-pulse border border-rose-200">
                      <AlertTriangle className="ikona-text" /> Po uzavření tanku — MUSÍ SE OPLÁCHNOUT
                    </div>
                  )}
                  {t.status === 'rinsing' && (
                    <div className="mt-2 text-xs font-bold text-sky-800 bg-sky-50 rounded px-2.5 py-1.5 flex items-center gap-1.5 border border-sky-200">
                      <Droplet className="ikona-text" /> Po oplachu — další krok: <span className="underline">Louh (NaOH)</span>
                    </div>
                  )}
                  {t.status === 'cleaning' && (
                    <div className="mt-2 text-xs font-bold text-amber-800 bg-amber-50 rounded px-2.5 py-1.5 flex items-center gap-1.5 border border-amber-200">
                      <SprayCan className="ikona-text" /> Po louhu — další krok: <span className="underline">Kyselina dusičná</span>
                    </div>
                  )}

                  {/* Pivo + počáteční objem + zbývající objem (HL) — s možností přímé editace */}
                  {inlineEditId === t.id ? (
                    <div className="mt-2 space-y-2">
                      <div>
                        <div className="text-udaj font-extrabold uppercase tracking-wider text-primary-400 mb-1">Pivo</div>
                        <select className="input" value={inlineBeerId} onChange={(e) => setInlineBeerId(e.target.value)}>
                          <option value="">— vyber pivo —</option>
                          {beers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.degree ? ` (${b.degree})` : ''}</option>)}
                        </select>
                      </div>
                      <div>
                        <div className="text-udaj font-extrabold uppercase tracking-wider text-primary-400 mb-1">Počáteční objem (l)</div>
                        <input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={inlineVolume} onChange={(e) => setInlineVolume(e.target.value)} placeholder={`např. ${t.capacity_l}`} />
                      </div>
                      <div className="flex gap-1.5">
                        <button className="text-xs px-2.5 py-1 rounded bg-emerald-700 text-white font-bold hover:bg-emerald-800 disabled:opacity-50 tap" disabled={inlineBusy} onClick={() => saveInlineTank(t)}>
                          {inlineBusy ? 'Ukládám…' : 'Uložit pivo'}
                        </button>
                        <button className="text-xs px-2.5 py-1 rounded bg-neutral-200 text-neutral-700 hover:bg-neutral-300 font-medium tap" onClick={() => setInlineEditId(null)}>Zrušit</button>
                      </div>
                    </div>
                  ) : (
                    <>
                    {/* 🍺 Pivo v tanku jako plaketa v barvě piva — dřív stálo jméno obyčejným
                        písmem mezi popisky a splývalo s nimi (23. 11. 2026: „ať je výrazněji
                        vidět, co tam je za pivo, moc to splývá s tím textem"). */}
                    <PivoVTanku className="mt-2" jmeno={t.current_beer_name} pivo={pivoTanku} />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="text-sm text-primary-700 min-w-0">
                        {t.current_beer_name && (
                          <div className="text-udaj text-primary-500 mt-0.5">
                            Počáteční objem: <span className="font-semibold text-primary-700">{(initialVol / 100).toFixed(2)} hl</span>
                            {' · '}Zbývá: <span className={`font-semibold ${remaining <= 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{(remaining / 100).toFixed(2)} hl</span>
                          </div>
                        )}
                        {/* Výtrata z ručních oprav objemu v tomhle cyklu (2. 12. 2026:
                            „dej možnost ručně opravit objem… z toho můžeš počítat výtraty"). */}
                        {t.current_beer_name && vytrataZOprav && (
                          <div className="text-udaj mt-0.5 font-semibold text-rose-700" data-testid="vytrata-oprav">{vytrataZOprav}</div>
                        )}
                        {/* 🛢️ Na kolik sudů zbývající objem vyjde — ať se
                            nepočítá z hlavy, na co to ještě stačí. Ukazuje se
                            jen dokud v tanku něco je. */}
                        {t.current_beer_name && remaining > 0 && (
                          <div className="text-udaj text-primary-500 mt-0.5 tabular-nums">
                            Na sudy: <span className="font-semibold text-primary-700">{[50, 30, 20].map((v) => `${Math.floor(remaining / v)}×${v}`).join(' · ')}</span>
                          </div>
                        )}
                        {t.kegging_active && t.kegging_started_at && (
                          <div className="text-udaj text-amber-700 mt-0.5">
                            <IkonaSud className="ikona-text" /> Stáčí se od {new Date(t.kegging_started_at).toLocaleDateString('cs-CZ')} {new Date(t.kegging_started_at).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <button
                          className="text-udaj px-2 py-1 rounded bg-primary-100 text-primary-800 hover:bg-primary-200 font-bold shrink-0 tap"
                          onClick={() => {
                            setInlineEditId(t.id);
                            setInlineBeerId(t.current_beer_id ?? '');
                            setInlineVolume(String(t.initial_volume_l ?? t.capacity_l));
                          }}
                        >
                          {t.current_beer_name ? 'Změnit pivo' : 'Nastavit pivo'}
                        </button>
                        {/* Skutečný zbytek v tanku; rozdíl proti zápisům = výtrata. */}
                        {lzeOpravitObjem && (
                          <button type="button" className="btn-secondary btn-sm tap" data-testid="opravit-objem" onClick={() => setOpravaTank(t)}>
                            Opravit objem
                          </button>
                        )}
                      </div>
                    </div>
                    </>
                  )}

                  {/* 🛢️ Plnost tanku pruhem — dřív tu byly jen litry a to,
                      jestli je tank skoro plný nebo na dojezdu, se dopočítávalo
                      v hlavě. Kreslí se jen u tanku, ve kterém něco je: u
                      prázdného nebo sanitovaného by prázdný pruh nic neřekl. */}
                  {!isEmpty && t.capacity_l > 0 && (
                    <UkazatelPlnosti zbyvaLitru={remaining} kapacitaLitru={initialVol > 0 ? initialVol : Number(t.capacity_l)} />
                  )}

                  {t.started_at && (
                    <div className="mt-1.5 text-xs text-primary-600 flex items-center gap-1.5">
                      <span><CalendarDays className="ikona-text" /></span><span>Spuštěno: {new Date(t.started_at).toLocaleDateString('cs-CZ')}</span>
                    </div>
                  )}

                  {isLow && (
                    <div className="mt-2 text-xs font-semibold text-amber-700 bg-amber-50 rounded px-2.5 py-1.5 flex items-center gap-1.5 animate-pulse">
                      <AlertTriangle className="ikona-text" /> Blíží se konec — zbývá {remaining.toFixed(0)} l
                    </div>
                  )}

                  {/* Objednávky vybraného týdne (přepínač nahoře) — u každého
                      tanku s pivem, i když je týden už stočený nebo nic
                      objednané, ať je vidět, že se to počítá. */}
                  {(t.status === 'active' || t.status === 'emptying' || t.status === 'filling') && pivoId && tankSObjednavkou.has(t.id) && (() => {
                    const o = objednavkyPiva ?? { objednanoHl: 0, pokrytoHl: 0, zbyvaHl: 0 };
                    const tyden = weekKey.split('-')[1];
                    const remainingHl = remaining / 100;
                    const chybiHl = o.zbyvaHl - remainingHl;
                    const souhrn = `Objednáno na týden ${tyden}: ${o.objednanoHl.toFixed(1)} hl`;
                    // Co přesně chybí (a odkud je 0,5 hl rezervy) — ať číslo není hádanka.
                    const cojeChybi = o.zbyvaHl > 0 ? popisChybi(planyTydne, pivoId) : '';
                    if (o.zbyvaHl > 0 && chybiHl > 0) {
                      return (
                        <div className="mt-2 text-xs text-rose-700 bg-rose-50 rounded px-2.5 py-1.5 font-bold border border-rose-200">
                          <AlertTriangle className="ikona-text" /> {souhrn} · na skladě chybí {o.zbyvaHl.toFixed(1)} hl — v tanku je o {chybiHl.toFixed(1)} hl méně, nutno stočit i z jiného tanku{cojeChybi && ` (${cojeChybi})`}
                        </div>
                      );
                    }
                    return (
                      <div className={`mt-2 text-xs rounded px-2.5 py-1.5 font-bold ${o.zbyvaHl > 0 ? 'text-amber-800 bg-amber-50' : 'text-primary-700 bg-primary-50'}`}>
                        <ClipboardList className="ikona-text" /> {souhrn}
                        {o.zbyvaHl > 0
                          ? ` · na skladě chybí — stočit ${o.zbyvaHl.toFixed(1)} hl${cojeChybi ? ` (${cojeChybi})` : ''}`
                          : o.objednanoHl > 0 ? ' · vše stočeno' : ''}
                      </div>
                    );
                  })()}

                  {/* Grafické znázornění nerezového ležáckého tanku */}
                  <div className="my-3 p-3 bg-neutral-900/90 rounded border border-neutral-800 text-white flex items-center gap-4 shadow-inner">
                    {/* SVG 3D Tank Cylindrical Graphic */}
                    <div className="relative w-20 h-32 shrink-0 flex items-center justify-center">
                      <svg viewBox="0 0 60 100" className="w-full h-full drop-shadow-md">
                        {/* Outer Tank Steel Shell */}
                        <path d="M 10 20 C 10 5, 50 5, 50 20 L 50 80 L 30 95 L 10 80 Z" fill={remaining === 0 || isEmpty ? '#1e293b' : '#334155'} stroke="#94a3b8" strokeWidth="2.5" />
                        {/* Top Cap Curved Lines */}
                        <path d="M 10 20 C 10 10, 50 10, 50 20" fill="none" stroke="#64748b" strokeWidth="1.5" />
                        
                        {/* Beer Liquid Level Clip Area (Pokud zbývá 0 l nebo je tank prázdný, zůstane vnitřek průhledný / bílo-šedý) */}
                        {remaining > 0 && !isEmpty && (() => {
                          // Výška hladiny = skutečný objem v nádobě, ne procenta z výstavu.
                          const liquidPct = Math.min(1, Math.max(0, remaining / kapacitaNadoby));
                          const fillH = liquidPct * 65;
                          const fillY = 80 - fillH;
                          // Barva piva podle typu — tmavé = hnědá, světlé = jantarová
                          const isDark = t.current_beer_name?.toLowerCase().includes('tmav');
                          const baseColor = isDark ? '#78350f' : '#f59e0b';
                          // Intenzita barvy podle procenta naplnění — čím méně piva, tím světlejší
                          const intensity = 0.35 + liquidPct * 0.6; // 0.35 (málo) až 0.95 (plný)
                          return (
                            <g clipPath={`url(#tank-clip-${t.id})`}>
                              <rect
                                x="12"
                                y={fillY}
                                width="36"
                                height={fillH}
                                fill={baseColor}
                                opacity={intensity}
                              />
                              {/* Liquid Surface Wave Shimmer */}
                              <line
                                x1="12"
                                y1={fillY}
                                x2="48"
                                y2={fillY}
                                stroke="#fef08a"
                                strokeWidth="2"
                              />
                            </g>
                          );
                        })()}

                        {/* Čára výstavu — kam sahala várka na začátku (= 100 %). */}
                        {!isEmpty && initialVol > 0 && (
                          <line
                            data-testid="cara-vystavu"
                            x1="10"
                            y1={80 - Math.min(1, initialVol / kapacitaNadoby) * 65}
                            x2="50"
                            y2={80 - Math.min(1, initialVol / kapacitaNadoby) * 65}
                            stroke="#e2e8f0"
                            strokeWidth="1.5"
                            strokeDasharray="3 2"
                          />
                        )}

                        <clipPath id={`tank-clip-${t.id}`}>
                          <path d="M 12 20 C 12 8, 48 8, 48 20 L 48 78 L 30 92 L 12 78 Z" />
                        </clipPath>

                        {/* Tank Valve Legs */}
                        <line x1="20" y1="92" x2="16" y2="99" stroke="#64748b" strokeWidth="2" />
                        <line x1="40" y1="92" x2="44" y2="99" stroke="#64748b" strokeWidth="2" />
                      </svg>

                      {/* Percentage Badge */}
                      <span className={`absolute text-udaj font-black font-mono px-1.5 py-0.5 rounded border ${remaining === 0 || isEmpty ? 'bg-neutral-800 text-neutral-300 border-neutral-600' : 'bg-neutral-950/90 text-amber-300 border-neutral-700'}`}>
                        {`${naplnPct}%`}
                      </span>
                    </div>

                    {/* Right details panel inside tank graphic */}
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400 font-medium">Stav náplně:</span>
                        <span className={`font-bold font-mono ${remaining === 0 || isEmpty ? 'text-neutral-300' : 'text-amber-400'}`}>
                          {`${naplnPct} %`}
                          <span className="ml-1 text-neutral-400">· {isEmpty ? '0 hl' : `${(remaining / 100).toFixed(2)} hl`}</span>
                        </span>
                      </div>
                      <div className="w-full bg-neutral-800 h-2 rounded-full overflow-hidden border border-neutral-700">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${isEmpty ? 'bg-neutral-600' : isLow ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: isEmpty ? '0%' : `${Math.max(naplnPct, 2)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-udaj text-neutral-300 font-medium pt-0.5">
                        <span>Výstav {t.current_beer_name ? `${(initialVol / 100).toFixed(1)} hl = 100 %` : `z ${t.capacity_l.toLocaleString('cs-CZ')} l`}</span>
                        {t.current_beer_name && initialVol > 0 && (
                          <span className="text-neutral-400">{`${vystavPctNadoby} % tanku (${(kapacitaNadoby / 100).toFixed(0)} hl)`}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Fill bar (active/emptying) — kolik zbývá v tanku */}
                  {(t.status === 'active' || t.status === 'emptying') && (
                    <div className="mt-1">
                      <div className="flex items-end justify-between mb-1">
                        <div>
                          <span className="text-xl font-display font-extrabold text-primary-900 tabular-nums">{Math.min(100, initialVol > 0 ? (souhrnCyklu(t, kegging as any[], transfers as any[]).stocenoL / initialVol) * 100 : 0).toFixed(0)}<span className="text-sm text-primary-500">%</span></span>
                          <span className="ml-2 text-xs text-primary-500">vystočeno</span>
                        </div>
                        <span className="text-xs font-semibold text-primary-700 tabular-nums">{(souhrnCyklu(t, kegging as any[], transfers as any[]).stocenoL / 100).toFixed(2)} hl stočeno</span>
                      </div>
                    </div>
                  )}

                  {/* Co se z tanku za tenhle cyklus stočilo. Grafika tanku
                      a „% vystočeno" nad tím jsou vrácené na přání z provozu
                      (27. 9. 2026: „vrať ty vizualizace tanku, jak tam byly");
                      „% vystočeno" se počítá ze stejného souhrnu cyklu. */}
                  {/* Stočené sudy a poslední cykly jsou pod „Detail" (28. 9. 2026:
                      „víc funkční, jednodušší ovládání") — na kartě zůstává
                      obrázek tanku, objednávky a akce. */}
                  {detailTanky.has(t.id) && (t.status === 'active' || t.status === 'emptying' || t.status === 'filling') && (() => {
                    const c = souhrnCyklu(t, kegging as any[], transfers as any[]);
                    return (
                      <div className="mt-3 pt-3 border-t border-primary-100 text-xs space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="text-primary-500">Stočeno z tanku:</span>
                          <span className="font-semibold text-primary-800 tabular-nums">{c.sudu} sudů · {(c.stocenoL / 100).toFixed(2)} hl</span>
                        </div>
                        {sizeKeys.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {sizeKeys.map((sz) => (
                              <span key={sz} className="chip bg-primary-100 text-primary-700 text-udaj">{sz} l × {s.bySize[sz]}</span>
                            ))}
                          </div>
                        )}
                        {c.precerpanoL !== 0 && (
                          <div className="flex justify-between gap-2">
                            <span className="text-primary-500">Přečerpáno:</span>
                            <span className="font-semibold text-primary-800 tabular-nums">{c.precerpanoL > 0 ? '+' : ''}{(c.precerpanoL / 100).toFixed(2)} hl</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Ruční opravy objemu v běžícím cyklu: kdy, appka → skutečně, výtrata, kdo. */}
                  {detailTanky.has(t.id) && opravyTanku.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-primary-100" data-testid="opravy-tanku">
                      <div className="text-udaj uppercase tracking-wider text-primary-400 mb-1">Opravy objemu v tomhle cyklu</div>
                      <ul className="space-y-1">
                        {opravyTanku.map((o) => {
                          const v = vytrataOpravy(o);
                          return (
                            <li key={o.id} className="text-udaj text-primary-700">
                              <span className="tabular-nums">{kdyCesky(o.created_at)}</span>
                              {' · '}<span className="tabular-nums">{litryCesky(Number(o.objem_pred_l))} → {litryCesky(Number(o.objem_po_l))}</span>
                              {' · '}<span className={`font-semibold ${v > 0 ? 'text-rose-700' : 'text-sky-800'}`}>{v > 0 ? `výtrata ${litryCesky(v)}` : `navíc ${litryCesky(-v)}`}</span>
                              {o.provedl_jmeno ? ` · ${o.provedl_jmeno}` : ''}
                              {o.poznamka ? <span className="text-primary-500"> · {o.poznamka}</span> : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {/* Mini historie posledních cyklů */}
                  {detailTanky.has(t.id) && recentCycles.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-primary-100">
                      <div className="text-udaj uppercase tracking-wider text-primary-400 mb-1">Poslední cykly</div>
                      <div className="space-y-1">
                        {recentCycles.map((c) => (
                          <div key={c.id} className="flex items-center justify-between text-udaj">
                            <span className="text-primary-600 truncate max-w-[45%]">{c.beer_name ?? '—'}</span>
                            <span className="text-primary-700 font-medium">{(Number(c.kegged_volume_l) / 100).toFixed(1)} hl</span>
                            <span className={`font-medium ${Number(c.loss_pct) > 3 ? 'text-rose-600' : 'text-emerald-600'}`}>{Number(c.loss_pct).toFixed(1)}%</span>
                            <span className="text-primary-400">{fmtHours(c.duration_hours)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Hlavní akce — velké, snadno klepnutelné (stáčení, spuštění/ukončení tanku) */}
                  <div className="mt-3 space-y-2">
                    {(t.status === 'active' || t.status === 'emptying' || t.status === 'filling') && t.current_beer_id && (
                      t.kegging_active ? (
                        <button
                          className="w-full min-h-[48px] text-sm px-3 py-3 rounded bg-rose-600 text-white hover:bg-rose-700 font-black border border-rose-700 shadow-md flex items-center justify-center gap-2 transition-all"
                          onClick={() => stopKegging(t)}
                          title="Zastaví odebírání piva z tohoto tanku při stáčení keg"
                        >
                          <Square size={16} />
                          <span>Ukončit stáčení</span>
                        </button>
                      ) : (
                        <button
                          className="w-full min-h-[48px] text-sm px-3 py-3 rounded bg-emerald-700 text-white hover:bg-emerald-800 font-black border border-emerald-700 shadow-md flex items-center justify-center gap-2 transition-all"
                          onClick={() => startKegging(t)}
                          title="Aktivuje tento tank jako zdroj pro stáčení keg — pivo se bude odebírat z něj"
                        >
                          <Play size={16} />
                          <span>Zahájit stáčení</span>
                        </button>
                      )
                    )}

                    {t.status === 'empty' && (
                      <button className="w-full min-h-[48px] text-sm px-3 py-3 rounded bg-emerald-700 text-white hover:bg-emerald-800 font-black shadow-md flex items-center justify-center gap-2" onClick={() => setShowStart(t)}>
                        <Play className="ikona-text" /><span>Spustit tank</span>
                      </button>
                    )}
                    {(t.status === 'active' || t.status === 'emptying' || t.status === 'filling') && (
                      <button className="w-full min-h-[48px] text-sm px-3 py-3 rounded bg-rose-600 text-white hover:bg-rose-700 font-black shadow-md flex items-center justify-center gap-2" onClick={() => endTank(t)}>
                        <Check className="ikona-text" /><span>Zavřít tank</span>
                      </button>
                    )}

                    {/* Sanitace tanku — postup: oplach → louh → kyselina */}
                    <div className="pt-1">
                      <div className="text-udaj font-extrabold uppercase tracking-wider text-neutral-400 mb-1"><SprayCan className="ikona-text" /> Sanitace tanku</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          className="min-h-[44px] text-xs px-1.5 py-2 rounded bg-sky-100 text-sky-900 font-bold hover:bg-sky-200 shadow-xs border border-sky-300 flex flex-col items-center justify-center gap-0.5"
                          onClick={async () => {
                            await recordSanitation('oplach_vodou', t, POSTUP_SANITACE.oplach_vodou, undefined, 10);
                            // Oplach může být i samostatný (běžné propláchnutí
                            // prázdného tanku) — do postupu „další krok: Louh" se
                            // tank posune jen hned po zavření, ne pokaždé.
                            if (t.status === 'sanitizing') {
                              await supabase.from('cellar_tanks').update({ status: 'rinsing', updated_at: new Date().toISOString() }).eq('id', t.id);
                            }
                            load();
                            oznam(`Oplach vodou pro ${t.label} byl zapsán (Provedl: ${userName})`);
                          }}
                        >
                          <span className="text-base leading-none"><Droplet className="ikona-text" /></span>
                          <span>Oplach</span>
                        </button>
                        <button
                          className="min-h-[44px] text-xs px-1.5 py-2 rounded bg-amber-100 text-amber-950 font-bold hover:bg-amber-200 shadow-xs border border-amber-300 flex flex-col items-center justify-center gap-0.5"
                          onClick={async () => {
                            await recordSanitation('louh', t, POSTUP_SANITACE.louh, 2, 20);
                            await supabase.from('cellar_tanks').update({ status: 'cleaning', updated_at: new Date().toISOString() }).eq('id', t.id);
                            load();
                            oznam(`Sanitace louhem pro ${t.label} byla zapsána (Provedl: ${userName})`);
                          }}
                        >
                          <span className="text-base leading-none"><SprayCan className="ikona-text" /></span>
                          <span>Louh</span>
                          <span className="text-udaj font-semibold leading-tight">2 % 20 min + 3× voda</span>
                        </button>
                        <button
                          className="min-h-[44px] text-xs px-1.5 py-2 rounded bg-rose-100 text-rose-950 font-bold hover:bg-rose-200 shadow-xs border border-rose-300 flex flex-col items-center justify-center gap-0.5"
                          onClick={async () => {
                            // Tohle tlačítko kromě zápisu sanitace tank i VYPRÁZDNÍ
                            // (zahodí pivo, počáteční objem i začátek cyklu). Sousedí
                            // s Oplachem a Louhem, které tank nemažou — bez potvrzení
                            // stačilo jedno chybné klepnutí a data byla nenávratně pryč.
                            const varovani = t.current_beer_name
                              ? `\n\nPOZOR: tank ${t.label} se tím vyprázdní — zmizí přiřazené pivo (${t.current_beer_name}), počáteční objem i začátek cyklu. Nejde to vrátit zpět.`
                              : `\n\nTank ${t.label} se tím označí jako prázdný.`;
                            if (!(await potvrd(`Zapsat sanitaci kyselinou dusičnou?${varovani}`))) return;
                            await recordSanitation('kyselina_dusicna', t, POSTUP_SANITACE.kyselina_dusicna, 2, 20);
                            const { error } = await supabase.from('cellar_tanks').update({
                              status: 'empty', current_beer_id: null, current_beer_name: null,
                              started_at: null, initial_volume_l: null, updated_at: new Date().toISOString(),
                            }).eq('id', t.id);
                            if (error) {
                              chyba(`Sanitace se zapsala, ale vyprázdnění tanku selhalo: ${error.message}`);
                              return;
                            }
                            load();
                            oznam(`Kyselina dusičná pro ${t.label} byla zapsána (Provedl: ${userName})`);
                          }}
                        >
                          <span className="text-base leading-none"><FlaskConical className="ikona-text" /></span>
                          <span>Kyselina</span>
                          <span className="text-udaj font-semibold leading-tight">2 % + 3× voda</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="mt-1.5 w-full min-h-[44px] text-xs px-3 py-2 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-bold border border-neutral-200 flex items-center justify-center gap-1.5"
                        onClick={() => {
                          setSanitationMethod('louh');
                          setSanitationTime(getCurrentTimeStr());
                          setSanitationDuration(20);
                          setSanitationNote('');
                          setSanitationConcentration('');
                          setSanitationModalTank(t);
                        }}
                        title="Zvolit metodu, čas, dobu trvání a poznámku ručně"
                      >
                        <NotebookPen className="ikona-text" /> Podrobný zápis sanitace (čas, doba, chemie)
                      </button>
                    </div>

                    {/* Vedlejší akce */}
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className="min-h-[44px] text-xs px-3 py-2 rounded bg-neutral-200/80 text-neutral-800 hover:bg-neutral-300 font-medium"
                        aria-expanded={detailTanky.has(t.id)}
                        onClick={() => setDetailTanky((d) => { const n = new Set(d); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; })}
                      >
                        {detailTanky.has(t.id) ? 'Skrýt detail' : 'Detail'}
                      </button>
                      <button className="min-h-[44px] text-xs px-3 py-2 rounded bg-neutral-200/80 text-neutral-800 hover:bg-neutral-300 font-medium" onClick={() => setEditTank(t)}>Upravit</button>
                      {t.label.toLowerCase().includes('spilka') && (t.status === 'active' || t.status === 'filling' || Number(t.current_volume_l) > 0) && (
                        <button
                          className="min-h-[44px] text-xs px-3 py-2 rounded bg-sky-700 text-white font-black hover:bg-sky-800 shadow-xs flex items-center gap-1"
                          onClick={() => {
                            setTransferFromId(t.id);
                            if (t.current_beer_id) setTransferBeerId(t.current_beer_id);
                            if (t.current_volume_l) setTransferVolume(String(t.current_volume_l));
                            setShowTransfer(true);
                          }}
                        >
                          <span><ArrowLeftRight className="ikona-text" /> Přefouknout do ležáku</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

        </>
      )}

      {showTransfer && (
        <TransferForm
          tanks={tanks}
          beers={beers}
          initialFromId={transferFromId}
          initialBeerId={transferBeerId}
          initialVolume={transferVolume}
          onClose={() => {
            setShowTransfer(false);
            setTransferFromId('');
            setTransferBeerId('');
            setTransferVolume('');
          }}
          onSaved={() => {
            setShowTransfer(false);
            setTransferFromId('');
            setTransferBeerId('');
            setTransferVolume('');
            load();
          }}
        />
      )}
      {showStart && <StartTankForm tank={showStart} beers={beers} onClose={() => setShowStart(null)} onSaved={() => { setShowStart(null); load(); }} />}
      {editTank && <TankForm tank={editTank} beers={beers} onClose={() => setEditTank(null)} onSaved={() => { setEditTank(null); load(); }} />}
      {opravaTank && (
        <OpravaObjemuTanku
          tank={opravaTank}
          kapacitaL={kapacitaTanku(opravaTank.label)}
          opravyVCyklu={opravyCyklu(opravy, opravaTank.id, opravaTank.started_at)}
          onClose={() => setOpravaTank(null)}
          onUlozeno={(zprava) => { setOpravaTank(null); oznam(zprava); load(true); }}
        />
      )}
      {sanitationModalTank && (
        <Modal open onClose={() => setSanitationModalTank(null)} title={`Zapsat sanitaci — ${sanitationModalTank.label}`}>
          <div className="space-y-4">
            <Field label="Metoda sanitace / Chemie">
              <select className="input w-full font-bold" value={sanitationMethod} onChange={(e: any) => setSanitationMethod(e.target.value)}>
                <option value="louh">Louh (NaOH)</option>
                <option value="kyselina_dusicna">Kyselina dusičná</option>
                <option value="oplach_vodou">Oplach vodou</option>
                <option value="persteril">Persteril</option>
                <option value="kombinovana">Kombinovaná sanitace</option>
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Čas sanitace">
                <input type="time" className="input w-full font-bold" value={sanitationTime} onChange={(e) => setSanitationTime(e.target.value)} />
              </Field>
              <Field label="Doba trvání (minut)">
                <input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} min={1} max={600} className="input w-full font-bold" value={sanitationDuration} onChange={(e) => setSanitationDuration(e.target.value === '' ? '' : Number(e.target.value))} />
              </Field>
            </div>

            <Field label="Koncentrace chemie (%) — nepovinné, jinak výchozí dle metody">
              <input
                type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" min={0} max={100}
                className="input w-full font-bold"
                placeholder={DEFAULT_CONCENTRATION[sanitationMethod] != null ? `výchozí ${DEFAULT_CONCENTRATION[sanitationMethod]} %` : 'bez chemie'}
                value={sanitationConcentration}
                onChange={(e) => setSanitationConcentration(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </Field>

            <Field label="Poznámka / Detaily (nepovinné)">
              <input type="text" className="input w-full" placeholder={POSTUP_SANITACE[sanitationMethod] ?? 'např. Oplach na pH 7.0 chráněn'} value={sanitationNote} onChange={(e) => setSanitationNote(e.target.value)} />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost !rounded" onClick={() => setSanitationModalTank(null)}>Zrušit</button>
              <button
                className="btn-primary !rounded font-black"
                disabled={sanitationBusy}
                onClick={async () => {
                  setSanitationBusy(true);
                  await recordSanitation(sanitationMethod, sanitationModalTank, sanitationNote, sanitationConcentration);
                  setSanitationBusy(false);
                  setSanitationModalTank(null);
                  setSanitationNote('');
                  setSanitationConcentration('');
                  oznam(`Sanitace (${sanitationModalTank.label}) byla zapsána do Sanitačního deníku!`);
                }}
              >
                {sanitationBusy ? 'Ukládám…' : 'Uložit do Sanitačního deníku'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function StartTankForm({ tank, beers, onClose, onSaved }: { tank: CellarTank; beers: Beer[]; onClose: () => void; onSaved: () => void }) {
  const [beerId, setBeerId] = useState('');
  const [volume, setVolume] = useState(String(tank.capacity_l || DEFAULT_INITIAL_VOLUME));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setErr(null);
    if (!beerId) { setErr('Vyber pivo.'); return; }
    const v = Number(volume);
    if (!v || v <= 0) { setErr('Zadej počáteční objem v litrech.'); return; }
    setBusy(true);
    const beer = beers.find((b) => b.id === beerId);
    const now = new Date();
    await supabase.from('cellar_tanks').update({
      current_beer_id: beerId,
      current_beer_name: beer?.name ?? null,
      current_volume_l: v,
      initial_volume_l: v,
      started_at: now.toISOString(),
      status: 'active',
      kegging_date: now.toISOString().slice(0, 10),
      updated_at: now.toISOString(),
    }).eq('id', tank.id);
    await supabase.from('cellar_transfers').insert({
      transfer_date: now.toISOString().slice(0, 10),
      to_tank_id: tank.id,
      beer_id: beerId,
      beer_name: beer?.name ?? null,
      volume_l: v,
      loss_l: 0,
      note: note || 'Spuštění tanku',
    });
    setBusy(false);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={`Spustit ${tank.label}`}>
      <div className="space-y-4">
        <Field label="Pivo">
          <select className="input" value={beerId} onChange={(e) => setBeerId(e.target.value)}>
            <option value="">— vyber —</option>
            {beers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.degree ? ` (${b.degree})` : ''}</option>)}
          </select>
        </Field>
        <Field label="Počáteční objem (l)" hint="Výchozí 7500 l, lze upravit.">
          <input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={volume} onChange={(e) => setVolume(e.target.value)} />
        </Field>
        <Field label="Poznámka"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="poznámka" /></Field>
        {err && <div className="text-sm text-rose-700 bg-rose-500/10 rounded px-3 py-2">{err}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-ghost !rounded" onClick={onClose}>Zrušit</button>
          <button className="btn-primary !rounded" disabled={busy} onClick={save}>{busy ? 'Ukládám…' : 'Spustit'}</button>
        </div>
      </div>
    </Modal>
  );
}

function TransferForm({ tanks, beers, initialFromId, initialBeerId, initialVolume, onClose, onSaved }: { tanks: CellarTank[]; beers: Beer[]; initialFromId?: string; initialBeerId?: string; initialVolume?: string; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(businessDateISO());
  const [fromId, setFromId] = useState(initialFromId || '');
  const [toId, setToId] = useState('');
  const [beerId, setBeerId] = useState(initialBeerId || '');
  const [volume, setVolume] = useState(initialVolume || '');
  const [loss, setLoss] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const fromTank = tanks.find((t) => t.id === fromId);

  async function save() {
    setErr(null);
    if (!fromId) { setErr('Vyber zdrojový tank.'); return; }
    const v = Number(volume);
    if (!v || v <= 0) { setErr('Zadej objem v litrech.'); return; }
    if (fromTank && v > Number(fromTank.current_volume_l)) { setErr(`Tank ${fromTank.label} má jen ${fromTank.current_volume_l} l.`); return; }
    const lossV = Number(loss) || 0;
    if (lossV < 0 || lossV > v) { setErr(`Ztráta musí být mezi 0 a ${v} l (přelévaný objem).`); return; }
    if (toId) {
      const toTank = tanks.find((t) => t.id === toId);
      const toNewVolCheck = Number(toTank?.current_volume_l ?? 0) + (v - lossV);
      if (toTank?.capacity_l && toNewVolCheck > toTank.capacity_l) {
        setErr(`Tank ${toTank.label} má kapacitu jen ${toTank.capacity_l} l (po přelití by měl ${toNewVolCheck} l).`);
        return;
      }
    }
    setBusy(true);
    const beer = beers.find((b) => b.id === beerId);
    await supabase.from('cellar_transfers').insert({
      transfer_date: date,
      from_tank_id: fromId,
      to_tank_id: toId || null,
      beer_id: beerId || null,
      beer_name: beer?.name ?? fromTank?.current_beer_name ?? null,
      volume_l: v,
      loss_l: lossV,
      note: note || null,
    });
    const fromNewVol = Math.max(Number(fromTank!.current_volume_l) - v, 0);
    const fromStatus = fromNewVol <= 0 ? 'empty' : 'emptying';
    await supabase.from('cellar_tanks').update({
      current_volume_l: fromNewVol,
      status: fromStatus,
      ...(fromNewVol <= 0 ? { current_beer_id: null, current_beer_name: null, started_at: null, initial_volume_l: null } : {}),
      updated_at: new Date().toISOString(),
    }).eq('id', fromId);
    if (toId) {
      const toTank = tanks.find((t) => t.id === toId);
      const cyklus = toTank
        ? cilPoPrecerpani(toTank, v - lossV, new Date().toISOString())
        : { initial_volume_l: v - lossV, started_at: new Date().toISOString() };
      // Prázdný/vymytý tank začíná nový cyklus s tím, co přiteklo — jeho
      // zbytek z minula se nepočítá (lib/tankCyklus.ts).
      const novyCyklus = !toTank || cyklus.started_at !== toTank.started_at;
      const toNewVol = (novyCyklus ? 0 : Number(toTank?.current_volume_l ?? 0)) + (v - lossV);
      await supabase.from('cellar_tanks').update({
        current_volume_l: toNewVol,
        current_beer_id: beerId || (fromTank?.current_beer_id ?? null),
        current_beer_name: beer?.name ?? fromTank?.current_beer_name ?? null,
        status: novyCyklus ? 'filling' : (toTank?.status ?? 'filling'),
        started_at: cyklus.started_at,
        initial_volume_l: cyklus.initial_volume_l,
        updated_at: new Date().toISOString(),
      }).eq('id', toId);
    }
    setBusy(false);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title="Přetáčení mezi tanky">
      <div className="space-y-4">
        <Field label="Datum"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Z tanku (zdroj)">
            <select className="input" value={fromId} onChange={(e) => setFromId(e.target.value)}>
              <option value="">— vyber —</option>
              {tanks.filter((t) => Number(t.current_volume_l) > 0).map((t) => <option key={t.id} value={t.id}>{t.label} ({Number(t.current_volume_l).toLocaleString('cs-CZ')} l)</option>)}
            </select>
          </Field>
          <Field label="Do tanku">
            <select className="input" value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">— vyber cílový tank —</option>
              {tanks.filter((t) => t.id !== fromId).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Pivo (volitelné, jinak se použije pivo ze zdrojového tanku)">
          <select className="input" value={beerId} onChange={(e) => setBeerId(e.target.value)}>
            <option value="">— auto —</option>
            {beers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.degree ? ` (${b.degree})` : ''}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Objem (l)"><input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={volume} onChange={(e) => setVolume(e.target.value)} placeholder="např. 500" /></Field>
          <Field label="Ztráta (l)"><input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={loss} onChange={(e) => setLoss(e.target.value)} placeholder="např. 2" /></Field>
        </div>
        <Field label="Poznámka"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="poznámka" /></Field>
        {err && <div className="text-sm text-rose-700 bg-rose-500/10 rounded px-3 py-2">{err}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-ghost !rounded" onClick={onClose}>Zrušit</button>
          <button className="btn-primary !rounded" disabled={busy} onClick={save}>{busy ? 'Ukládám…' : 'Uložit'}</button>
        </div>
      </div>
    </Modal>
  );
}

function TankForm({ tank, beers, onClose, onSaved }: { tank: CellarTank; beers: Beer[]; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(tank.label);
  const [capacity, setCapacity] = useState(String(tank.capacity_l));
  const [volume, setVolume] = useState(String(tank.current_volume_l));
  const [initialVolume, setInitialVolume] = useState(String(tank.initial_volume_l ?? tank.capacity_l));
  const [beerId, setBeerId] = useState(tank.current_beer_id ?? '');
  const [beerType, setBeerType] = useState(tank.beer_type ?? '');
  const [keggingDate, setKeggingDate] = useState(tank.kegging_date ?? '');
  const [status, setStatus] = useState<CellarTank['status']>(tank.status);
  const [note, setNote] = useState(tank.note ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const beer = beers.find((b) => b.id === beerId);
    await supabase.from('cellar_tanks').update({
      label,
      capacity_l: Number(capacity) || 0,
      current_volume_l: Number(volume) || 0,
      initial_volume_l: Number(initialVolume) || null,
      current_beer_id: beerId || null,
      current_beer_name: beer?.name ?? null,
      beer_type: beerType || null,
      kegging_date: keggingDate || null,
      status,
      note: note || null,
      updated_at: new Date().toISOString(),
    }).eq('id', tank.id);
    setBusy(false);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={`Upravit ${tank.label}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Označení"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
          <Field label="Kapacita (l)"><input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Aktuální objem (l)" hint="Přepíše číslo bez stopy. Skutečný zbytek s výtratou zapíše tlačítko „Opravit objem“ na kartě tanku."><input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={volume} onChange={(e) => setVolume(e.target.value)} /></Field>
          <Field label="Počáteční objem cyklu (l)"><input type="number" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} step="0.1" className="input" value={initialVolume} onChange={(e) => setInitialVolume(e.target.value)} /></Field>
        </div>
        <Field label="Stav">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as CellarTank['status'])}>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pivo">
            <select className="input" value={beerId} onChange={(e) => setBeerId(e.target.value)}>
              <option value="">— žádné —</option>
              {beers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.degree ? ` (${b.degree})` : ''}</option>)}
            </select>
          </Field>
          <Field label="Typ piva">
            <select className="input" value={beerType} onChange={(e) => setBeerType(e.target.value)}>
              <option value="">—</option>
              <option value="Světlé">Světlé</option>
              <option value="Tmavé">Tmavé</option>
              <option value="Řezané">Řezané</option>
              <option value="Polotmavé">Polotmavé</option>
              <option value="Speciál">Speciál</option>
              <option value="Pšenice">Pšenice</option>
              <option value="APA">APA</option>
              <option value="IPA">IPA</option>
            </select>
          </Field>
        </div>
        <Field label="Datum sudování"><input type="date" className="input" value={keggingDate} onChange={(e) => setKeggingDate(e.target.value)} /></Field>
        <Field label="Poznámka"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-ghost !rounded" onClick={onClose}>Zrušit</button>
          <button className="btn-primary !rounded" disabled={busy} onClick={save}>{busy ? 'Ukládám…' : 'Uložit'}</button>
        </div>
      </div>
    </Modal>
  );
}
