// 📅 Statistika → Po pivech: piva po letech.
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026: „Po pivech, ať si můžu porovnávat jednotlivý piva
// v letech, jak letos oproti loňsku atd."
//  • PivoPoLetech — vybrané pivo: každý rok jedna čára po měsících a tabulka
//    po letech (celkem, do dnešního dne, proti loňsku).
//  • VsechnaPivaPoLetech — všechna piva vedle sebe po letech; poslední sloupec
//    je letošek proti stejnému období loni.
// Pokrytí (odkdy jsou zápisy) se bere z CELÉHO zdroje, ne z piva: pivo, které
// se začalo vařit v květnu 2025, má v lednu 2025 opravdu nulu.
import { useMemo, useState } from 'react';
import PorovnaniLet from './PorovnaniLet';
import { Nadpis, Prepinac, Trend } from './StatistikaVystav';
import { litryPoDnech, popisDatumu, popisDneVRoce, porovnaniLet, prvniDen } from '../lib/porovnaniLet';
import { formatHl, type Obal, type Pivo, type VyrobniRadek } from '../lib/statistika';

type Co = 'sudy' | 'lahve';
const VOLBY = [['sudy', 'Sudy'], ['lahve', 'Lahve']] as const;
/** Kolik posledních let se vejde vedle sebe do tabulky na telefonu. */
const LET_V_TABULCE = 3;

export function PivoPoLetech({ sudy, lahve, obaly, pivo, dnes, sArchivem = false }: {
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
  obaly: Obal[];
  pivo: Pivo | undefined;
  dnes: string;
  sArchivem?: boolean;
}) {
  const [co, setCo] = useState<Co>('sudy');
  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const radky = co === 'sudy' ? sudy : lahve;
  const pokryti = useMemo(() => prvniDen(radky), [radky]);
  const pivoId = pivo?.id ?? '';
  const poDnech = useMemo(() => litryPoDnech(radky, mapaObalu, (r) => r.beer_id === pivoId), [radky, mapaObalu, pivoId]);
  return (
    <PorovnaniLet
      nadpis={`${pivo?.name ?? 'Pivo'} po letech`}
      popis={`Hektolitry ${co === 'sudy' ? 'stočené do sudů' : 'stočené do lahví a PET'} po měsících — každý rok jedna čára.`}
      poDnech={poDnech}
      pokrytiOd={pokryti}
      dnes={dnes}
      testId="pivo-po-letech"
      poznamka={sArchivem ? 'Do 30. 6. 2026 ze starých tabulek z Disku, od 1. 7. 2026 z appky.' : undefined}
    >
      <Prepinac volby={VOLBY} vybrano={co} onZmena={setCo} />
    </PorovnaniLet>
  );
}

export function VsechnaPivaPoLetech({ sudy, lahve, obaly, piva, dnes, vybrane, onVyber }: {
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
  obaly: Obal[];
  piva: Pivo[];
  dnes: string;
  vybrane: string;
  onVyber: (id: string) => void;
}) {
  const [co, setCo] = useState<Co>('sudy');
  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const radky = co === 'sudy' ? sudy : lahve;
  const pokryti = useMemo(() => prvniDen(radky), [radky]);
  const den = popisDneVRoce(dnes);

  const tabulka = useMemo(() => {
    const roky = porovnaniLet(new Map(), pokryti, dnes).map((r) => r.rok).slice(-LET_V_TABULCE);
    const radkyPiv = piva
      .map((p) => {
        const r = porovnaniLet(litryPoDnech(radky, mapaObalu, (x) => x.beer_id === p.id), pokryti, dnes);
        const podle = new Map(r.map((x) => [x.rok, x]));
        return { pivo: p, roky: roky.map((rok) => podle.get(rok) ?? null), letos: r[r.length - 1] ?? null };
      })
      .filter((x) => x.roky.some((r) => r && r.celkem !== 0))
      .sort((a, b) => (b.letos?.doDne ?? 0) - (a.letos?.doDne ?? 0)
        || (b.roky[b.roky.length - 2]?.celkem ?? 0) - (a.roky[a.roky.length - 2]?.celkem ?? 0)
        || a.pivo.name.localeCompare(b.pivo.name, 'cs'));
    return { roky, radky: radkyPiv };
  }, [piva, radky, mapaObalu, pokryti, dnes]);

  const prvniRok = tabulka.roky[0];
  const castecny = pokryti && prvniRok !== undefined && pokryti > `${prvniRok}-01-01` ? prvniRok : null;
  const letos = Number(dnes.slice(0, 4));

  return (
    <section className="card p-3.5 sm:p-5" data-testid="piva-po-letech">
      <Nadpis
        text="Všechna piva po letech"
        popis={`Hektolitry ${co === 'sudy' ? 'v sudech' : 'v lahvích a PET'} za každý rok. „Proti loňsku" = od 1. 1. do ${den} letos proti stejnému období loni. Klepnutím na pivo ho zobrazíš nahoře.`}
      />
      <div className="mb-3"><Prepinac volby={VOLBY} vybrano={co} onZmena={setCo} /></div>
      {tabulka.radky.length === 0 ? (
        <p className="text-sm font-semibold text-neutral-500">Zatím tu nejsou žádné zápisy.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-udaj font-black uppercase tracking-wider text-neutral-500">
                <th scope="col" className="text-left py-1.5">Pivo</th>
                {tabulka.roky.map((rok) => (
                  <th key={rok} scope="col" className="text-right py-1.5 pl-2 whitespace-nowrap">
                    {rok}{rok === castecny ? '*' : ''}{rok === letos ? <span className="block normal-case tracking-normal font-semibold">zatím</span> : null}
                  </th>
                ))}
                <th scope="col" className="text-right py-1.5 pl-2 whitespace-nowrap">Proti loňsku</th>
              </tr>
            </thead>
            <tbody>
              {tabulka.radky.map((r) => (
                <tr key={r.pivo.id} className={`border-b border-neutral-100 last:border-0 ${r.pivo.id === vybrane ? 'bg-amber-50' : ''}`}>
                  <th scope="row" className="py-1 text-left">
                    <button type="button" onClick={() => onVyber(r.pivo.id)} className="btn-ghost !rounded-lg !py-1 !px-1.5 text-sm font-bold text-neutral-900 text-left">
                      {r.pivo.name}
                    </button>
                  </th>
                  {r.roky.map((x, i) => (
                    <td key={tabulka.roky[i]} className="py-1 pl-2 text-right tabular-nums font-semibold text-neutral-800 whitespace-nowrap">
                      {x && x.celkem !== 0 ? formatHl(x.celkem) : <span className="text-neutral-300">–</span>}
                    </td>
                  ))}
                  <td className="py-1 pl-2 text-right whitespace-nowrap">
                    {r.letos?.zmena !== null && r.letos?.zmena !== undefined ? <Trend zmena={r.letos.zmena} /> : <span className="text-neutral-400">–</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {castecny !== null && pokryti && (
        <p className="text-udaj font-semibold text-neutral-500 mt-2">* {castecny} jen od {popisDatumu(pokryti)} — dřívější zápisy nejsou.</p>
      )}
    </section>
  );
}
