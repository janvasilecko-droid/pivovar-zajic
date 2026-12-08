// 🔎 Chipy filtru: pivo, obal, (odběratel) — vidět hned, jedno klepnutí = filtr.
// ---------------------------------------------------------------------------
// Majitel 8. 12. 2026: „já si musím jednoduše filtrovat jednotlivý pivo, odběratele — kliknu na 12sv
// 30 a uvidím všechny objednávky, kde jsou 12sv 30 l … to samý v objednávkách, jednotlivý obaly nebo
// piva." Sdílí Rozvoz i Objednávky; pravidla (co se v nabídce ukáže a co se čím zúží) jsou v
// lib/polozkovyFiltr.ts.
//
// Nabídka je jen to, co v právě viditelných objednávkách opravdu je, s počtem kusů. Skupina, ve které
// není z čeho vybírat (jedno pivo, jeden obal), se neukazuje — jen by zabírala místo. Klepnutí na
// vybraný chip filtr zruší. Barva piva je jen tečka vedle jména, nikdy jediný nositel informace.
//
// Role .btn-amber / .btn-ghost (docs/jednotny-styl.md, hlídá scripts/zkontroluj-tlacitka.mjs).
import type { ReactNode } from 'react';
import { beerBg } from '../lib/supabase';
import { maFiltr, BEZ_FILTRU, type ChipFiltru, type ChipyFiltru, type FiltrPolozek } from '../lib/polozkovyFiltr';

function Chip({ aktivni, onClick, children, title }: { aktivni: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktivni}
      title={title}
      // `relative`: skrytý text „ks" (sr-only je position:absolute) se musí držet uvnitř tlačítka — jinak ho posuvná řada
      // neořízne a stránka na telefonu přeteče do šířky.
      className={`${aktivni ? 'btn-amber' : 'btn-ghost'} relative !rounded-full !px-3 !py-1 text-xs shrink-0 !gap-1.5`}
    >
      {children}
    </button>
  );
}

/** Podrobnost k chipu (podržení / myš); přístupné jméno tlačítka zůstává viditelný text. */
function popisChipu(c: ChipFiltru): string {
  return `${c.kusu} ks v objednávkách: ${c.objednavek}`;
}

/** Je v řadě z čeho vybírat? Jedno pivo či jeden obal se neukazuje (vybraný chip řadu drží, ať jde zrušit). */
const maSmysl = (chipy: ChipFiltru[], vybrany: string | null): boolean => chipy.length >= 2 || !!vybrany;

function Rada({ popis, vsechny, chipy, vybrany, onVybrat, sBarvou = false }: {
  popis: string;
  vsechny: string;
  chipy: ChipFiltru[];
  vybrany: string | null;
  onVybrat: (klic: string | null) => void;
  sBarvou?: boolean;
}) {
  if (!maSmysl(chipy, vybrany)) return null;
  return (
    <div
      className="flex items-center gap-1.5 w-full flex-nowrap overflow-x-auto scrollbar-thin pb-1 sm:flex-wrap sm:overflow-visible"
      role="group"
      aria-label={popis}
    >
      <Chip aktivni={!vybrany} onClick={() => onVybrat(null)}>{vsechny}</Chip>
      {chipy.map((c) => (
        <Chip key={c.klic} aktivni={vybrany === c.klic} onClick={() => onVybrat(vybrany === c.klic ? null : c.klic)} title={popisChipu(c)}>
          {sBarvou && (
            <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: beerBg({ beer_color: c.barva }) }} aria-hidden />
          )}
          <span>{c.nazev}</span>
          {' '}
          <span className="font-mono font-black opacity-80">{c.kusu}</span>
          <span className="sr-only"> ks</span>
        </Chip>
      ))}
    </div>
  );
}

export function FiltrPolozekChipy({ chipy, filtr, onZmena, ukazOdberatele = false, souhrn }: {
  chipy: ChipyFiltru;
  filtr: FiltrPolozek;
  onZmena: (f: FiltrPolozek) => void;
  /** Řada odběratelů (Rozvoz) — v Objednávkách je na to hledání a dny. */
  ukazOdberatele?: boolean;
  /** Věta nad seznamem, když je něco vybráno: „12° Světlá · 30l — 3 objednávky, 8 ks". */
  souhrn?: string;
}) {
  const zapnuto = maFiltr(filtr);
  const zadnaRada = !maSmysl(chipy.piva, filtr.pivo) && !maSmysl(chipy.obaly, filtr.obal) && !(ukazOdberatele && maSmysl(chipy.odberatele, filtr.odberatel));
  // Není z čeho vybírat a nic není vybráno → nic se nevykreslí (ani prázdný obal, který by zabral místo).
  if (zadnaRada && !zapnuto) return null;
  return (
    <div className="space-y-1.5" data-testid="filtr-polozek">
      <Rada popis="Filtr podle piva" vsechny="Všechna piva" chipy={chipy.piva} vybrany={filtr.pivo} sBarvou
        onVybrat={(k) => onZmena({ ...filtr, pivo: k })} />
      <Rada popis="Filtr podle obalu" vsechny="Všechny obaly" chipy={chipy.obaly} vybrany={filtr.obal}
        onVybrat={(k) => onZmena({ ...filtr, obal: k })} />
      {ukazOdberatele && (
        <Rada popis="Filtr podle odběratele" vsechny="Všichni odběratelé" chipy={chipy.odberatele} vybrany={filtr.odberatel}
          onVybrat={(k) => onZmena({ ...filtr, odberatel: k })} />
      )}
      {zapnuto && (
        <div className="flex items-center justify-between gap-2 rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5" data-testid="filtr-polozek-souhrn">
          <span className="text-xs font-black text-amber-950 min-w-0 break-words">{souhrn ?? 'Filtr je zapnutý'}</span>
          <button type="button" className="btn-ghost !rounded !py-1 !px-2.5 text-xs font-black shrink-0" onClick={() => onZmena(BEZ_FILTRU)}>
            Zrušit filtr
          </button>
        </div>
      )}
    </div>
  );
}
