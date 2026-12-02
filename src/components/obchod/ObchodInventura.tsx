// 📋 Obchod → Inventura: napočítaný stav zboží (na konci měsíce i na začátku).
// ---------------------------------------------------------------------------
// Z provozu 10. 10. 2026: „inventura na konci měsíce". Napočítaný stav je
// stav KE KONCI zvoleného dne — od něj se sklad obchodu počítá (fasování
// a příjmy přičíst, prodej z uzávěrek odečíst). První inventura je počáteční
// stav obchodu. Rozdíl proti očekávanému stavu se ukáže hned a zůstane
// v historii.
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { beerBg, beerInk } from '../../lib/supabase';
import { stavPolicka, tridyPolicka } from '../../lib/polickoInventury';
import { businessDateISO } from '../../lib/businessDate';
import { chyba as toastChyba, potvrd, uspech } from '../../lib/toast';
import { sledujeSklad, stavySkladu } from '../../lib/obchodSklad';
import { rozdilyInventury } from '../../lib/obchodInventura';
import { zapisInventuru, type DataObchodu } from '../../lib/obchodData';
import { uzaverkyPresInventuru } from '../../lib/obchodSklad';
import { vysvetleniPresInventuru } from './ObchodMezery';
import PoleSVypoctem from '../PoleSVypoctem';

const cs = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const dat = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}`;

/** Poslední den předchozího měsíce — pro inventuru, která se dělá až v prvních dnech dalšího. */
function konecMinulehoMesice(dnes: string): string {
  const [r, m] = dnes.split('-').map(Number);
  return new Date(Date.UTC(r, m - 1, 0)).toISOString().slice(0, 10);
}

export function ObchodInventura({ data, zapsal }: { data: DataObchodu; zapsal: string | null }) {
  const dnes = businessDateISO();
  const [datum, setDatum] = useState(dnes);
  const [hodnoty, setHodnoty] = useState<Record<string, string>>({});
  const [uklada, setUklada] = useState(false);
  const [otevrenaHistorie, setOtevrenaHistorie] = useState<string | null>(null);

  const stavy = useMemo(() => stavySkladu(data.vstup, datum), [data.vstup, datum]);
  // Uzávěrky, které by tahle inventura přetnula — jejich prodej před ní by se odečetl podruhé.
  const presDatum = useMemo(() => uzaverkyPresInventuru(data.uzaverky, [{ kod: '*', datum }]), [data.uzaverky, datum]);
  // Inventura je jen u piv a pálenky; u ostatního zboží se sleduje jen prodej (Sklad → Prodáno).
  const zboziPodleKodu = useMemo(() => new Map(data.zbozi.map((z) => [z.kod, z])), [data.zbozi]);
  const sledovane = useMemo(() => stavy.filter((s) => { const z = zboziPodleKodu.get(s.kod); return z && sledujeSklad(z); }), [stavy, zboziPodleKodu]);
  const obalyPodleId = useMemo(() => new Map(data.obaly.map((o) => [o.id, o])), [data.obaly]);
  const poradiPiva = useMemo(() => new Map(data.piva.map((b) => [b.id, b.sort_order ?? 999])), [data.piva]);
  // Stejné pořadí jako všude v aplikaci: pivo podle sort_order, uvnitř obaly podle sort_order.
  const piva = useMemo(() => sledovane
    .filter((s) => zboziPodleKodu.get(s.kod)?.beer_id)
    .sort((a, b) => {
      const za = zboziPodleKodu.get(a.kod)!; const zb = zboziPodleKodu.get(b.kod)!;
      return (poradiPiva.get(za.beer_id!) ?? 999) - (poradiPiva.get(zb.beer_id!) ?? 999)
        || (obalyPodleId.get(za.package_id ?? '')?.sort_order ?? 999) - (obalyPodleId.get(zb.package_id ?? '')?.sort_order ?? 999);
    }), [sledovane, zboziPodleKodu, poradiPiva, obalyPodleId]);
  const palenka = sledovane.filter((s) => !zboziPodleKodu.get(s.kod)?.beer_id);

  const cislo = (kod: string): number | null => {
    const t = (hodnoty[kod] ?? '').trim();
    if (t === '') return null;
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : Number.NaN;
  };
  const zadane = sledovane.filter((s) => cislo(s.kod) != null);
  const spatne = zadane.filter((s) => Number.isNaN(cislo(s.kod)));
  const radky = zadane
    .filter((s) => !Number.isNaN(cislo(s.kod)))
    .map((s) => ({ kod: s.kod, nazev: s.nazev, napocitano: cislo(s.kod) as number, ocekavano: s.stav }));

  function vseSedi() {
    setHodnoty((h) => {
      const dalsi = { ...h };
      for (const s of sledovane) if (s.stav != null && (dalsi[s.kod] ?? '').trim() === '') dalsi[s.kod] = String(Math.max(0, s.stav));
      return dalsi;
    });
  }

  async function uloz() {
    if (radky.length === 0 || spatne.length > 0) return;
    const rozdily = rozdilyInventury(radky);
    const text = rozdily.length
      ? `Uložit inventuru ke dni ${dat(datum)}?\n\nRozdíly proti očekávanému stavu:\n` +
        rozdily.map((r) => `• ${r.nazev}: ${r.rozdil == null ? `počáteční stav ${cs(r.napocitano)}` : `${r.rozdil > 0 ? '+' : ''}${cs(r.rozdil)} (očekáváno ${cs(r.ocekavano ?? 0)}, napočítáno ${cs(r.napocitano)})`}`).join('\n')
      : `Uložit inventuru ke dni ${dat(datum)}? Všechno sedí.`;
    if (!(await potvrd(text, { titulek: 'Inventura obchodu', potvrdit: 'Uložit inventuru' }))) return;
    setUklada(true);
    try {
      const e = await zapisInventuru(datum, radky.map((r) => ({ kod: r.kod, napocitano: r.napocitano, ocekavano: r.ocekavano })), zapsal);
      if (e) { toastChyba(e); return; }
      uspech(`Inventura uložena (${radky.length} položek).`);
      setHodnoty({});
      data.znovu();
    } finally {
      setUklada(false);
    }
  }

  // Historie po dnech.
  const { inventury } = data;
  const historie = useMemo(() => {
    const m = new Map<string, typeof inventury>();
    for (const i of inventury) (m.get(i.datum) ?? m.set(i.datum, []).get(i.datum)!).push(i);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [inventury]);

  if (data.zbozi.length === 0) {
    return <div className="text-sm font-semibold text-neutral-600">Obchod zatím nemá žádné zboží. Nejdřív zadej uzávěrku (zboží z ní vznikne) nebo přidej zboží ve Skladu.</div>;
  }

  const posun = (s: (typeof stavy)[number], o: number) => setHodnoty((h) => {
    const n = cislo(s.kod);
    const zaklad = n != null && !Number.isNaN(n) ? n : Math.max(0, s.stav ?? 0);
    return { ...h, [s.kod]: String(Math.max(0, zaklad + o)) };
  });

  // Řádek stejně jako v Inventuře pivovaru: barva piva, pruh vlevo zelený/červený podle shody, − / + u políčka.
  const radek = (s: (typeof stavy)[number]) => {
    const z = zboziPodleKodu.get(s.kod);
    const pivo = z?.beer_id ? data.piva.find((b) => b.id === z.beer_id) : undefined;
    const obal = z?.package_id ? obalyPodleId.get(z.package_id) : undefined;
    const n = cislo(s.kod);
    const stavPole = stavPolicka(hodnoty[s.kod], s.stav ?? 0);
    const rozdil = n != null && !Number.isNaN(n) && s.stav != null ? Math.round((n - s.stav) * 100) / 100 : null;
    const nazev = pivo ? `${pivo.name} · ${obal?.label ?? s.nazev}` : s.nazev;
    return (
      <li
        key={s.kod}
        className={`plocha-z-dat plocha-z-dat-tlumena rounded border overflow-hidden ${stavPole === 'sedi' ? 'border-emerald-600 border-l-8' : stavPole === 'nesedi' ? 'border-rose-600 border-l-8' : 'border-neutral-200'}`}
        style={pivo ? { backgroundColor: beerBg(pivo), ['--ink-plochy' as any]: beerInk(pivo) } : undefined}
      >
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={`font-black text-sm ${pivo && beerInk(pivo) === '#ffffff' ? 'text-white' : 'text-neutral-950'}`}>{nazev}</div>
            <span className={`shrink-0 px-2 py-1 rounded text-xs font-black ${s.stav != null && s.stav < 0 ? 'bg-rose-600 text-white' : 'bg-emerald-300/80 text-emerald-950'}`}>
              {s.stav == null ? 'bez počátečního stavu' : `Sklad ${cs(s.stav)} ks`}
            </span>
          </div>
          {rozdil != null && rozdil !== 0 && (
            <div className="text-xs font-black">Rozdíl proti skladu {rozdil > 0 ? '+' : ''}{cs(rozdil)}</div>
          )}
          <label className="block">
            <span className="text-udaj font-black uppercase text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-md inline-block mb-1">Inventura</span>
            <div className="flex items-stretch gap-1">
              <button type="button" onClick={() => posun(s, -1)} className="btn-pocet shrink-0 !min-h-[44px]" title="O jeden kus míň" aria-label={`O jeden kus míň — ${s.nazev}`}>−</button>
              {/* 🧮 Jde i počítat: „58+17×12+2" (2. 12. 2026, components/PoleSVypoctem.tsx). */}
              <PoleSVypoctem
                ariaLabel={`Napočítáno — ${s.nazev}`}
                className={`input !py-2 text-center font-mono font-black text-base w-full min-w-0 rounded shadow-inner focus:ring-2 focus:ring-amber-500 ${tridyPolicka(stavPole)}`}
                obalClassName="relative flex-1 min-w-0"
                value={hodnoty[s.kod] ?? ''}
                vybratPriKlepnuti
                onZmena={(v) => setHodnoty((h) => ({ ...h, [s.kod]: v }))}
              />
              <button type="button" onClick={() => posun(s, 1)} className="btn-pocet shrink-0 !min-h-[44px]" title="O jeden kus víc" aria-label={`O jeden kus víc — ${s.nazev}`}>+</button>
            </div>
          </label>
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-amber-100 p-4 space-y-2">
        <div className="font-display font-black text-neutral-900 text-lg">Inventura obchodu</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] font-black uppercase text-neutral-500">
            Stav ke konci dne
            <input type="date" max={dnes} className="input font-bold block mt-0.5" value={datum} onChange={(e) => e.target.value && setDatum(e.target.value)} />
          </label>
          <button type="button" className={`btn-zalozka px-3 ${datum === dnes ? 'btn-zalozka-aktivni' : ''}`} onClick={() => setDatum(dnes)}>Dnes</button>
          <button type="button" className={`btn-zalozka px-3 ${datum === konecMinulehoMesice(dnes) ? 'btn-zalozka-aktivni' : ''}`} onClick={() => setDatum(konecMinulehoMesice(dnes))}>
            Konec minulého měsíce
          </button>
        </div>
        {presDatum.length > 0 && (
          <div role="alert" className="rounded-lg border-2 border-rose-400 bg-rose-50 p-2 text-xs font-bold text-rose-950 space-y-1">
            {presDatum.map((u) => <div key={u.id}>{u.cislo ? `Č. ${u.cislo}: ` : ''}{vysvetleniPresInventuru(u)}</div>)}
            <div className="font-semibold">Zvol datum inventury jako poslední den té uzávěrky ({presDatum[0].datum_do}), nebo uzávěrku nahraď denními.</div>
          </div>
        )}
        <div className="text-[11px] font-semibold text-neutral-600">
          Spočítej, co je opravdu na regálu. Co se ten den zapsalo (fasování, uzávěrka), už v čísle je. První inventura je počáteční stav obchodu.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost !rounded text-sm font-bold" onClick={vseSedi}>Vše sedí (doplnit očekávané)</button>
        <button type="button" className="btn-primary !rounded min-h-[48px] flex-1 sm:flex-none" disabled={uklada || radky.length === 0 || spatne.length > 0} onClick={() => void uloz()}>
          {uklada ? 'Ukládám…' : `Uložit inventuru (${radky.length})`}
        </button>
      </div>
      {spatne.length > 0 && <div role="alert" className="text-xs font-bold text-rose-800">Počet musí být číslo od nuly: {spatne.map((s) => s.nazev).join(', ')}.</div>}

      {piva.length > 0 && (
        <section aria-label="Piva" className="space-y-1.5">
          <h3 className="text-xs font-black uppercase tracking-wide text-neutral-600">Piva ({piva.length})</h3>
          <ul className="space-y-1.5">{piva.map(radek)}</ul>
        </section>
      )}
      {palenka.length > 0 && (
        <section aria-label="Pálenka" className="space-y-1.5">
          <h3 className="text-xs font-black uppercase tracking-wide text-neutral-600">Pálenka ({palenka.length})</h3>
          <ul className="space-y-1.5">{palenka.map(radek)}</ul>
        </section>
      )}
      <div className="text-[11px] font-semibold text-neutral-600">Ostatní zboží se nepočítá — jen se sčítá prodej z uzávěrek (Sklad → Prodáno, Statistika).</div>

      {historie.length > 0 && (
        <section aria-label="Historie inventur" className="space-y-1.5">
          <h3 className="text-xs font-black uppercase tracking-wide text-neutral-600">Dřívější inventury</h3>
          <ul className="space-y-1.5">
            {historie.map(([d, radkyDne]) => {
              const nazvy = new Map(data.zbozi.map((z) => [z.kod, z.nazev]));
              const rozdily = rozdilyInventury(radkyDne.map((r) => ({ kod: r.kod, nazev: nazvy.get(r.kod) ?? r.kod, ocekavano: r.ocekavano == null ? null : Number(r.ocekavano), napocitano: Number(r.napocitano) })));
              const otevreno = otevrenaHistorie === d;
              return (
                <li key={d} className="rounded-xl bg-sky-100">
                  <button type="button" className="w-full flex items-center gap-3 p-3 text-left" onClick={() => setOtevrenaHistorie(otevreno ? null : d)} aria-expanded={otevreno}>
                    <div className="flex-1 text-sm font-black text-neutral-950">{dat(d)}</div>
                    <div className="text-xs font-semibold text-neutral-600">{radkyDne.length} položek · {rozdily.length === 0 ? 'bez rozdílů' : `${rozdily.length} rozdílů`}</div>
                    {otevreno ? <ChevronUp size={16} className="text-neutral-500" /> : <ChevronDown size={16} className="text-neutral-500" />}
                  </button>
                  {otevreno && (
                    <ul className="border-t border-neutral-200 p-3 space-y-0.5">
                      {rozdily.length === 0 && <li className="text-xs text-neutral-600">Všechno sedělo.</li>}
                      {rozdily.map((r) => (
                        <li key={r.kod} className="flex justify-between gap-2 text-xs font-semibold text-neutral-800">
                          <span className="truncate">{r.nazev}</span>
                          <span className="font-black tabular-nums shrink-0">
                            {r.rozdil == null ? `počáteční stav ${cs(r.napocitano)}` : `${r.rozdil > 0 ? '+' : ''}${cs(r.rozdil)} (${cs(r.ocekavano ?? 0)} → ${cs(r.napocitano)})`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
