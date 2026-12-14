// ✂️ Záložka Řezání ve stáčení — pivo smíchané ze dvou tanků v poměru.
// Pravidla jsou v lib/rezani.ts, zápis přetočení v lib/jantarZapis.ts.
import { useMemo, useState } from 'react';
import { Minus, Plus, Scissors } from 'lucide-react';
import { supabase, beerBg, beerBorder, beerText, type Beer, type CellarTank, type Package } from '../lib/supabase';
import { businessDateISO } from '../lib/businessDate';
import { dotazZapisuDopredu } from '../lib/denZapisu';
import { litryRezu, popisRezu, vyslednePivoRezu, problemyRezu, rozdelPodilB, rozdelRez, tankyKRezu } from '../lib/rezani';
import { oznacDoSuduOdberatele } from '../lib/sudyOdberatele';
import { odectiSudyDoRezu } from '../lib/rezaniSudy';
import { odectiPodilRezu } from '../lib/jantarZapis';
import { chyba, oznam, potvrd, uspech } from '../lib/toast';

const PRESETY = [50, 60, 70, 80];

type Barevna = { id: string; nadpis: string; podnadpis?: string; pivo?: Beer };

/** Barevné dlaždice na výběr (tank nebo pivo) — barva je barva piva, stejně jako jinde v appce. */
function Dlazdice({ polozky, vybrany, zakazany, onVyber }: {
  polozky: Barevna[]; vybrany: string; zakazany?: string; onVyber: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {polozky.map((t) => {
        const vybran = t.id === vybrany;
        return (
          <button
            key={t.id}
            type="button"
            data-vyber-id={t.id}
            disabled={!!zakazany && t.id === zakazany}
            aria-pressed={vybran}
            onClick={() => onVyber(t.id)}
            className={`rounded border-2 px-3 py-2 text-left min-h-[44px] disabled:opacity-40 ${beerText(t.pivo)} ${vybran ? 'ring-2 ring-offset-1 ring-neutral-900' : ''}`}
            style={{ backgroundColor: beerBg(t.pivo), borderColor: vybran ? undefined : beerBorder(t.pivo) }}
          >
            <span className="block text-sm font-black">{t.nadpis}{vybran ? ' ✓' : ''}</span>
            {t.podnadpis && <span className="block text-xs font-bold">{t.podnadpis}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Tlačítko, které ukazuje výběr; po klepnutí se rozbalí dlaždice. */
function Spoustec({ popisek, hodnota, pivo, otevreno, onKlik, klic }: {
  popisek: string; hodnota: string; pivo?: Beer; otevreno: boolean; onKlik: () => void; klic: string;
}) {
  return (
    <button
      type="button"
      data-spoustec={klic}
      aria-expanded={otevreno}
      onClick={onKlik}
      className={`rounded border-2 px-3 py-2 text-left min-h-[56px] w-full ${pivo ? beerText(pivo) : 'text-neutral-900'} ${otevreno ? 'ring-2 ring-offset-1 ring-neutral-900' : ''}`}
      style={{ backgroundColor: pivo ? beerBg(pivo) : undefined, borderColor: pivo ? beerBorder(pivo) : 'rgb(var(--bd-neutral-200))' }}
    >
      <span className="block text-[11px] font-black uppercase tracking-wide opacity-80">{popisek}</span>
      <span className="block text-sm font-black truncate">{hodnota || 'vyber…'}</span>
    </button>
  );
}

export default function RezaniPiva({
  beers,
  kegPackages,
  cellarTanks,
  mesicUzamcen,
  skladKusu,
  onUlozeno,
}: {
  beers: Beer[];
  kegPackages: Package[];
  cellarTanks: CellarTank[];
  /** Zápis do už napočítaného měsíce se potvrzuje (lib/mesicUzamcen.ts). */
  mesicUzamcen: (datum: string) => boolean;
  /** Kolik sudů daného piva a obalu je podle skladové knihy na skladě (pro sudy ze skladu). */
  skladKusu?: (beerId: string, pkgId: string) => number;
  onUlozeno: () => void;
}) {
  const [datum, setDatum] = useState(businessDateISO());
  const [pivoId, setPivoId] = useState('');
  const [tankAId, setTankAId] = useState('');
  const [tankBId, setTankBId] = useState('');
  const [podilA, setPodilA] = useState(50);
  const [pocty, setPocty] = useState<Record<string, number>>({});
  // Sudy ze skladu jako (část) podílu B — viz lib/rezani.ts a lib/rezaniSudy.ts.
  const [sudyPivoId, setSudyPivoId] = useState('');
  const [sudyPocty, setSudyPocty] = useState<Record<string, number>>({});
  const [poznamka, setPoznamka] = useState('');
  const [uklada, setUklada] = useState(false);
  // 🧮 Jen odečíst (16. 10. 2026: „z řezání máš jen odečíst pivo z tanku" — sudy z řezu
  // už byly zapsané zvlášť, takže „+4" ze stočení by je do skladu přičetlo podruhé).
  const [jenOdecist, setJenOdecist] = useState(false);
  // 🛢️ Celý řez šel do sudů odběratele (Duck and Dog…): řádky dostanou značku a přehled stočení jejich
  // kusy nepočítá mezi sudy pivovaru, jen litry (majitel 27. a 29. 11. 2026, lib/sudyOdberatele.ts).
  const [doSuduOdberatele, setDoSuduOdberatele] = useState(false);
  // Který výběr je zrovna rozbalený (jen jeden naráz).
  const [otevreno, setOtevreno] = useState<'A' | 'B' | 'pivo' | 'sudy' | null>(null);
  const prepni = (k: 'A' | 'B' | 'pivo' | 'sudy') => setOtevreno((o) => (o === k ? null : k));

  const tanky = useMemo(() => tankyKRezu(cellarTanks), [cellarTanks]);
  const tankA = tanky.find((t) => t.id === tankAId);
  const tankB = tanky.find((t) => t.id === tankBId);
  const radky = kegPackages
    .map((p) => ({ obal: p, pocet: pocty[p.id] ?? 0 }))
    .filter((r) => r.pocet > 0);
  const litry = litryRezu(radky.map((r) => ({ pocet: r.pocet, objemL: Number(r.obal.volume_l) })));
  const { aL, bL } = rozdelRez(litry, podilA);
  const sudyRadky = kegPackages
    .map((p) => ({ obal: p, pocet: sudyPocty[p.id] ?? 0 }))
    .filter((r) => r.pocet > 0);
  const sudyL = litryRezu(sudyRadky.map((r) => ({ pocet: r.pocet, objemL: Number(r.obal.volume_l) })));
  const tankBL = rozdelPodilB(bL, sudyL).tankBL;
  const sudyPrebyva = sudyL > bL + 1;

  const pivoPodleId = (id: string | null | undefined) => beers.find((b) => b.id === id);
  const dlazdiceTanku: Barevna[] = tanky.map((t) => ({
    id: t.id,
    nadpis: t.label,
    podnadpis: `${t.current_beer_name ?? 'bez piva'} · ${Math.round(Number(t.current_volume_l ?? 0))} l`,
    pivo: pivoPodleId(t.current_beer_id),
  }));
  const dlazdicePiv: Barevna[] = beers.map((b) => ({ id: b.id, nadpis: b.name, pivo: b }));

  // Dva tanky s různým pivem dají smíchané pivo (12° + 10° = 11°) — předvyplní se, jde přepsat.
  // Pivo B je z tanku B, a když tank B není, tak ze sudů ze skladu (z nich se pak počítá).
  function predvyplnPivo(aId: string, bId: string, sudyPivo: string) {
    const a = tanky.find((x) => x.id === aId);
    const b = tanky.find((x) => x.id === bId);
    const beerB = b?.current_beer_id ?? (sudyPivo || null);
    const mix = vyslednePivoRezu(a?.current_beer_id, beerB, beers);
    if (mix) setPivoId(mix);
    else if (!pivoId && a?.current_beer_id) setPivoId(a.current_beer_id);
  }
  function vyberTankA(id: string) {
    setTankAId(id);
    predvyplnPivo(id, tankBId, sudyPivoId);
  }
  function vyberTankB(id: string) {
    setTankBId(id);
    predvyplnPivo(tankAId, id, sudyPivoId);
  }
  function vyberSudyPivo(id: string) {
    setSudyPivoId(id);
    predvyplnPivo(tankAId, tankBId, id);
  }

  function zmenPocet(pkgId: string, delta: number) {
    setPocty((p) => ({ ...p, [pkgId]: Math.max(0, (p[pkgId] ?? 0) + delta) }));
  }
  function zmenSudy(pkgId: string, delta: number) {
    setSudyPocty((p) => ({ ...p, [pkgId]: Math.max(0, (p[pkgId] ?? 0) + delta) }));
  }

  async function uloz() {
    const chyby = problemyRezu({
      pivoId,
      tankA,
      tankB,
      podilA,
      radky: radky.map((r) => ({ pocet: r.pocet, objemL: Number(r.obal.volume_l) })),
      sudy: sudyL > 0 ? { litry: sudyL, pivoId: sudyPivoId } : undefined,
    });
    if (chyby.length) { chyba(chyby.join(' ')); return; }
    // Sudy ze skladu: stejně jako u Přefuku se předem zeptáme, když sklad na tolik nestačí
    // (skladová kniha nic neořezává, viz stockLedger.ts — jen ať to není omyl v počtu).
    if (sudyL > 0 && skladKusu) {
      const nedostatek = sudyRadky
        .map((r) => ({ obal: r.obal, chce: r.pocet, je: skladKusu(sudyPivoId, r.obal.id) }))
        .filter((r) => r.chce > r.je);
      if (nedostatek.length) {
        const pivoSudu = beers.find((b) => b.id === sudyPivoId)?.name ?? 'to pivo';
        const ok = await potvrd(
          `Ve skladu podle skladové knihy není dost sudů (${pivoSudu}): ${nedostatek.map((r) => `${r.obal.label} je ${r.je}, chce se ${r.chce}`).join('; ')}.\n\nSklad by šel do mínusu — opravdu pokračovat?`,
          { titulek: 'Sklad na tohle nestačí', potvrdit: 'Ano, zapsat i tak' },
        );
        if (!ok) return;
      }
    }
    // 📅 Den, který teprve bude: řez se zapisuje, až když proběhl, a Sklad ho do toho dne nepočítá (14. 12. 2026).
    const dopredu = dotazZapisuDopredu([datum], businessDateISO(), 'staceni');
    if (dopredu && !(await potvrd(dopredu, { titulek: 'Datum je v budoucnu', potvrdit: 'Ano, zapsat dopředu', zrusit: 'Změnit den' }))) return;
    if (mesicUzamcen(datum)) {
      const ok = await potvrd(
        `Měsíc ${datum.slice(0, 7)} už má napočítanou inventuru. Zápis do něj změní číslo, které je už uzavřené.\n\nOpravdu zapsat do už napočítaného měsíce?`,
        { titulek: 'Měsíc je už napočítaný', potvrdit: 'Ano, zapsat' },
      );
      if (!ok) return;
    }
    const pivo = beers.find((b) => b.id === pivoId);
    const popis = popisRezu(tankA!.label, tankB?.label ?? null, podilA, sudyL, { rez: pivo?.name, sudy: beers.find((b) => b.id === sudyPivoId)?.name });
    setUklada(true);
    try {
      if (jenOdecist) {
        // Žádný řádek stáčení (sudy se do skladu nepřičtou, kegging.quantity musí být > 0):
        // jen přetočení „Do řezu" z tanků a přefuk „Do řezu" pro sudy ze skladu. Bez vazby
        // na řádek stáčení, takže se nic samo nevrací — smaže se ručně.
        const znacka = `bez-stoceni-${Date.now()}`;
        const popisOdectu = `${popis} (jen odečet, sudy zapsané jinde)`;
        const upozorneniOdecet: string[] = [];
        const litryA = Math.round(aL * 10) / 10;
        const eA = await odectiPodilRezu({ keggingId: znacka, tank: tankA!, litry: litryA, datum, popis: popisOdectu });
        if (eA) upozorneniOdecet.push(eA);
        else if (tankA!.status !== 'emptying') {
          await supabase.from('cellar_tanks').update({ status: 'emptying', updated_at: new Date().toISOString() }).eq('id', tankA!.id);
        }
        if (tankB && tankBL > 0) {
          const eB = await odectiPodilRezu({ keggingId: znacka, tank: tankB, litry: Math.round(tankBL * 10) / 10, datum, popis: popisOdectu });
          if (eB) upozorneniOdecet.push(eB);
        }
        if (sudyL > 0) {
          const pivoSudu = beers.find((b) => b.id === sudyPivoId);
          const e = await odectiSudyDoRezu({
            keggingId: znacka,
            beer: { id: sudyPivoId, name: pivoSudu?.name ?? '' },
            sudy: sudyRadky.map((r) => ({ pkgId: r.obal.id, label: r.obal.label, pocet: r.pocet })),
            datum,
            popis: popisOdectu,
          });
          if (e) upozorneniOdecet.push(e);
        }
        if (upozorneniOdecet.length) oznam(`Odečet uložen, ale: ${upozorneniOdecet.join('; ')}`);
        else {
          const zdroje = [`z ${tankA!.label} ${litryA} l`];
          if (tankB && tankBL > 0) zdroje.push(`z ${tankB.label} ${tankBL} l`);
          if (sudyL > 0) zdroje.push(`ze sudů ze skladu ${sudyL} l`);
          uspech(`Odečteno ${zdroje.join(', ')}. Sudy z řezu se do skladu nepřičetly.`);
        }
        setPocty({});
        setSudyPocty({});
        setPoznamka('');
        setJenOdecist(false);
        onUlozeno();
        return;
      }
      // Každý řádek se dělí zvlášť, ať úprava nebo smazání jednoho řádku
      // vrátí do tanků přesně to, co se za něj odečetlo.
      const poznamkaRezu = poznamka.trim() ? `${popis} · ${poznamka.trim()}` : popis;
      const payloads = radky.map((r) => {
        const { aL: radekA } = rozdelRez(r.pocet * Number(r.obal.volume_l), podilA);
        return {
          entry_date: datum,
          beer_id: pivoId,
          beer_name: pivo?.name ?? null,
          package_id: r.obal.id,
          package_label: r.obal.label,
          quantity: r.pocet,
          // Značka jde na KONEC — „Řez: …“ musí zůstat na začátku poznámky (podle něj se řez pozná).
          note: doSuduOdberatele ? oznacDoSuduOdberatele(poznamkaRezu) : poznamkaRezu,
          cellar_tank_id: tankA!.id,
          source_volume_l: radekA || null,
        };
      });
      const { data: vlozene, error } = await supabase
        .from('kegging')
        .insert(payloads)
        .select('id, quantity, package_id');
      if (error) { chyba(`Řez se neuložil: ${error.message}`); return; }

      const upozorneni: string[] = [];
      let odectenoA = 0;
      for (const v of ((vlozene as any[]) ?? [])) {
        const obal = kegPackages.find((p) => p.id === v.package_id);
        if (!obal) continue;
        const dil = rozdelRez(Number(v.quantity) * Number(obal.volume_l), podilA);
        odectenoA += dil.aL;
        // Z tanku B jen to, co nepokryly sudy ze skladu — poměrně k řádku.
        const zTankuB = tankB && bL > 0 ? Math.round(dil.bL * (tankBL / bL) * 10) / 10 : 0;
        if (tankB && zTankuB > 0) {
          const varovani = await odectiPodilRezu({
            keggingId: v.id,
            tank: tankB,
            litry: zTankuB,
            datum,
            popis: `${pivo?.name ?? 'pivo'} ${v.quantity}× ${obal.label}`,
          });
          if (varovani) upozorneni.push(varovani);
        }
      }
      // Sudy ze skladu se vážou na první řádek řezu (smaže-li se, vrátí se na sklad).
      if (sudyL > 0 && ((vlozene as any[]) ?? [])[0]) {
        const pivoSudu = beers.find((b) => b.id === sudyPivoId);
        const e = await odectiSudyDoRezu({
          keggingId: ((vlozene as any[])[0]).id,
          beer: { id: sudyPivoId, name: pivoSudu?.name ?? '' },
          sudy: sudyRadky.map((r) => ({ pkgId: r.obal.id, label: r.obal.label, pocet: r.pocet })),
          datum,
          popis,
        });
        if (e) upozorneni.push(e);
      }
      // Tank A: stejně jako běžné stáčení — relativně přes RPC.
      const { error: chybaA } = await supabase.rpc('adjust_tank_volume', { p_tank_id: tankA!.id, p_delta_l: -Math.round(odectenoA * 10) / 10 });
      if (chybaA) upozorneni.push(`Objem ${tankA!.label} se nepodařilo snížit (${chybaA.message})`);
      else if (tankA!.status !== 'emptying') {
        await supabase.from('cellar_tanks').update({ status: 'emptying', updated_at: new Date().toISOString() }).eq('id', tankA!.id);
      }

      if (upozorneni.length) oznam(`Řez uložen, ale: ${upozorneni.join('; ')}`);
      else {
        const zdroje = [`z ${tankA!.label} ${aL} l`];
        if (tankB && tankBL > 0) zdroje.push(`z ${tankB.label} ${tankBL} l`);
        if (sudyL > 0) zdroje.push(`ze sudů ze skladu ${sudyL} l`);
        uspech(`Řez uložen: ${zdroje.join(', ')}.`);
      }
      setPocty({});
      setSudyPocty({});
      setPoznamka('');
      setDoSuduOdberatele(false);
      onUlozeno();
    } finally {
      setUklada(false);
    }
  }

  return (
    <div className="card p-4 sm:p-5 space-y-4">
      <div>
        <div className="text-sm font-display font-black text-amber-950 mb-1"><Scissors className="ikona-text" /> Řezání piva ze dvou tanků</div>
        <p className="text-xs text-neutral-500">
          Stáčí se pivo smíchané ze dvou tanků. Sudy se přičtou do skladu jako vybrané pivo a z tanků se odečte každému jeho díl podle poměru.
        </p>
      </div>

      <div className="max-w-xs">
        <label className="label" htmlFor="rez-datum">Datum</label>
        <input id="rez-datum" type="date" className="input" value={datum} onChange={(e) => setDatum(e.target.value)} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Spoustec klic="A" popisek="Tank A" hodnota={tankA ? `${tankA.label} · ${tankA.current_beer_name ?? ''}` : ''} pivo={pivoPodleId(tankA?.current_beer_id)} otevreno={otevreno === 'A'} onKlik={() => prepni('A')} />
        <Spoustec klic="B" popisek={sudyL > 0 ? 'Tank B (nepovinný)' : 'Tank B'} hodnota={tankB ? `${tankB.label} · ${tankB.current_beer_name ?? ''}` : sudyL > 0 ? 'bez tanku (jen sudy)' : ''} pivo={pivoPodleId(tankB?.current_beer_id)} otevreno={otevreno === 'B'} onKlik={() => prepni('B')} />
        <Spoustec klic="pivo" popisek="Pivo do sudů" hodnota={beers.find((b) => b.id === pivoId)?.name ?? ''} pivo={pivoPodleId(pivoId)} otevreno={otevreno === 'pivo'} onKlik={() => prepni('pivo')} />
      </div>
      {otevreno === 'A' && (
        <Dlazdice polozky={dlazdiceTanku} vybrany={tankAId} zakazany={tankBId} onVyber={(id) => { vyberTankA(id); setOtevreno(null); }} />
      )}
      {otevreno === 'B' && (
        <Dlazdice
          polozky={[{ id: '', nadpis: 'Sud ze skladu (bez tanku)', podnadpis: 'podíl B jen z hotových sudů' }, ...dlazdiceTanku]}
          vybrany={tankBId}
          zakazany={tankAId}
          onVyber={(id) => { vyberTankB(id); setOtevreno(id === '' ? 'sudy' : null); }}
        />
      )}
      {otevreno === 'pivo' && (
        <Dlazdice polozky={dlazdicePiv} vybrany={pivoId} onVyber={(id) => { setPivoId(id); setOtevreno(null); }} />
      )}
      {tanky.length < 2 && (
        <p className="text-xs font-bold text-rose-700">Řezat jde jen ze dvou tanků v provozu, ve kterých je pivo. Teď jich tolik ve Sklepě není.</p>
      )}

      <div>
        <label className="label" htmlFor="rez-podil">Poměr — tank A %</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="rez-podil"
            type="number"
            onWheel={(e) => e.currentTarget.blur()}
            min={1}
            max={99}
            step={1}
            inputMode="numeric"
            className="input !w-24"
            value={podilA}
            onChange={(e) => setPodilA(Math.round(Number(e.target.value)))}
          />
          <span className="text-sm font-bold text-neutral-700">: {100 - podilA} % tank B</span>
          {PRESETY.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPodilA(p)}
              aria-pressed={podilA === p}
              className={`${podilA === p ? 'btn-primary' : 'btn-ghost'} !px-3 !py-2 text-xs min-h-[44px]`}
            >
              {p}/{100 - p}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="label">Stočené sudy</div>
        <label className="flex items-start gap-2 mb-2 text-sm font-bold text-neutral-800 cursor-pointer select-none">
          <input type="checkbox" className="w-4 h-4 mt-0.5 accent-primary-600" checked={jenOdecist} onChange={(e) => setJenOdecist(e.target.checked)} />
          <span>
            Sudy z řezu už mám zapsané jinde — jen odečíst pivo z tanků (a sudy ze skladu), do skladu nic nepřičítat
            <span className="block text-xs font-semibold text-neutral-600">Počty sudů níže slouží jen k výpočtu litrů.</span>
          </span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {kegPackages.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded border border-neutral-200 bg-white px-3 py-1.5">
              <span className="text-sm font-bold text-neutral-800">{p.label}</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label={`Méně ${p.label}`} onClick={() => zmenPocet(p.id, -1)} className="btn-pocet !min-h-[44px]"><Minus size={16} /></button>
                <input
                  type="number"
                  onWheel={(e) => e.currentTarget.blur()}
                  min={0}
                  step={1}
                  inputMode="numeric"
                  aria-label={`Počet ${p.label}`}
                  className="input !w-16 text-center"
                  value={pocty[p.id] ?? 0}
                  onChange={(e) => setPocty((x) => ({ ...x, [p.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))}
                />
                <button type="button" aria-label={`Více ${p.label}`} onClick={() => zmenPocet(p.id, 1)} className="btn-pocet !min-h-[44px]"><Plus size={16} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="label">Sudy ze skladu do podílu B (nepovinné)</div>
        <p className="text-xs text-neutral-500">
          Když část piva do řezu nešla z tanku, ale z hotových sudů na skladě (třeba 1× 30 l, 1× 20 l a 1× 15 l desítky). Odečtou se ze skladu a jejich litry se počítají do podílu B.
        </p>
        <div className="max-w-xs">
          <Spoustec klic="sudy" popisek="Pivo ze sudů ze skladu" hodnota={beers.find((b) => b.id === sudyPivoId)?.name ?? ''} pivo={pivoPodleId(sudyPivoId)} otevreno={otevreno === 'sudy'} onKlik={() => prepni('sudy')} />
        </div>
        {otevreno === 'sudy' && (
          <Dlazdice polozky={dlazdicePiv} vybrany={sudyPivoId} onVyber={(id) => { vyberSudyPivo(id); setOtevreno(null); }} />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {kegPackages.map((p) => {
            const naSklade = skladKusu && sudyPivoId ? skladKusu(sudyPivoId, p.id) : null;
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded border border-neutral-200 bg-white px-3 py-1.5">
                <span className="text-sm font-bold text-neutral-800">
                  {p.label}
                  {naSklade != null && <span className="block text-[11px] font-semibold text-neutral-500">na skladě {naSklade}</span>}
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label={`Méně ${p.label} ze skladu`} onClick={() => zmenSudy(p.id, -1)} className="btn-pocet !min-h-[44px]"><Minus size={16} /></button>
                  <input
                    type="number"
                    onWheel={(e) => e.currentTarget.blur()}
                    min={0}
                    step={1}
                    inputMode="numeric"
                    aria-label={`Počet ${p.label} ze skladu`}
                    className="input !w-16 text-center"
                    value={sudyPocty[p.id] ?? 0}
                    onChange={(e) => setSudyPocty((x) => ({ ...x, [p.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))}
                  />
                  <button type="button" aria-label={`Více ${p.label} ze skladu`} onClick={() => zmenSudy(p.id, 1)} className="btn-pocet !min-h-[44px]"><Plus size={16} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <label className="label" htmlFor="rez-poznamka">Poznámka (nepovinné)</label>
        <input id="rez-poznamka" type="text" className="input" value={poznamka} onChange={(e) => setPoznamka(e.target.value)} />
      </div>

      {/* Bez řádků stáčení (jen odečet) není co označit. */}
      {!jenOdecist && (
        <label className="flex items-start gap-2 text-sm font-bold text-neutral-800 cursor-pointer select-none min-h-[44px]">
          <input type="checkbox" className="w-4 h-4 mt-0.5 accent-primary-600" checked={doSuduOdberatele} onChange={(e) => setDoSuduOdberatele(e.target.checked)} />
          <span>
            Stočeno do sudů odběratele
            <span className="block text-xs font-semibold text-neutral-600">V přehledu stočení se počítají jen litry, ne kusy. Sklad a plán se nemění.</span>
          </span>
        </label>
      )}

      {litry > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          Celkem <b>{litry} l</b> → z {tankA?.label ?? 'tanku A'} <b>{aL} l</b>
          {sudyL > 0 ? (
            <>
              , podíl B <b>{bL} l</b>: sudy ze skladu <b>{sudyL} l</b>
              {tankBL > 0 && <> + z {tankB?.label ?? 'tanku B'} <b>{tankBL} l</b></>}
              {sudyPrebyva && <span className="block mt-1 font-bold text-rose-700">Sudy ze skladu jsou víc než podíl B — uprav poměr nebo počet sudů.</span>}
            </>
          ) : (
            <>, z {tankB?.label ?? 'tanku B'} <b>{bL} l</b></>
          )}
        </div>
      )}

      <button type="button" onClick={uloz} disabled={uklada} className="btn-primary w-full min-h-[44px]">
        {uklada ? 'Ukládám…' : 'Uložit řez'}
      </button>
    </div>
  );
}
