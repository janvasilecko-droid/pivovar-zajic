// 📊 Statistika → Odběratelé → Podíl z celku: kolik z výstavu a z odběru měli vybraní odběratelé.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „udělej mi statistiku … ať si můžu vyjet Radka nebo ostatní odběratele, ať vidím kolik výstavu,
// lahví, sudů atd. měli. Oproti ostatním nebo z celkového výstavu, například loni se stočilo 100 l do lahví, Radek z toho
// 10 l, i jednotlivý obaly i sudy" a „ať si mohu naklikat víc odběratelů". Výpočet je v lib/podilOdberatele.ts (tam je
// i popis, co je „celek"); tady je výběr odběratelů, období a tabulka.
import { useMemo, useState } from 'react';
import { EmptyState } from './ui';
import { Nadpis, Prepinac, barvyGrafu } from './StatistikaVystav';
import VyberOdberatelu from './VyberOdberatelu';
import GrafyPodilu from './GrafyPodilu';
import PodilLetosLoni from './PodilLetosLoni';
import {
  formatLitru, formatPodilu, moznostiObdobi, najdiObdobi, podilOdberatelu, popisDatumu, popisRozsahuDat, prvniDenDat,
  type DimenzePodilu, type RadekPodilu, type SrovnaniPodilu,
} from '../lib/podilOdberatele';
import type { OdberatelVeVyberu, ObjednavkaOdberatele, PolozkaOdberatele } from '../lib/statistikaOdberatele';
import type { Obal, VyrobniRadek } from '../lib/statistika';
import { nactiJson, ulozJson } from '../lib/uloziste';

/** Co je „celek": všechny objednávky (i jména ze starých tabulek, která ještě nejsou přiřazená) a zápisy stáčení. */
export type CelekPodilu = {
  objednavky: ObjednavkaOdberatele[];
  polozky: PolozkaOdberatele[];
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
  /** Kolik jmen ze starých tabulek ještě není přiřazeno k odběrateli (jsou jen v celku). */
  neprirazenych?: number;
};

type Props = {
  /** Odběratelé k výběru od největšího odběru za 12 měsíců. */
  seznam: OdberatelVeVyberu[];
  /** Objednávky přiřazených odběratelů (skupiny závozu už sloučené). */
  orders: ObjednavkaOdberatele[];
  orderItems: PolozkaOdberatele[];
  celek: CelekPodilu;
  obaly: Obal[];
  piva: { id: string; name: string }[];
  dnes: string;
  /** Odběratel z detailu — z něj se začíná, dokud si člověk nic nevybral. */
  vychozi?: string | null;
  /** Odběratel → jména sloučená pod něj (skupiny závozu). */
  sloucena?: Map<string, string[]>;
};

const LS_VYBER = 'statistika_podil_vyber';
const LS_OBDOBI = 'statistika_podil_obdobi';
const LS_SROVNANI = 'statistika_podil_srovnani';
const LS_DIMENZE = 'statistika_podil_dimenze';

const ks = (n: number) => `${n.toLocaleString('cs-CZ')}\u00a0ks`;
/** „1 další", „3 další", „5 dalších". */
const dalsich = (n: number) => `${n} ${n >= 1 && n <= 4 ? 'další' : 'dalších'}`;

function popisVybranych(vybrani: string[]): string {
  if (vybrani.length === 0) return 'nikdo nevybrán';
  if (vybrani.length <= 3) return vybrani.join(', ');
  return `${vybrani.slice(0, 2).join(', ')} a ${dalsich(vybrani.length - 2)}`;
}

function PodilSPruhem({ podil, barva }: { podil: number | null; barva: string }) {
  return (
    <>
      <div className="font-black text-neutral-900">{formatPodilu(podil)}</div>
      <span className="block h-1.5 mt-1 rounded-full bg-neutral-100 overflow-hidden" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${podil === null ? 0 : Math.min(100, podil * 100)}%`, backgroundColor: barva }} />
      </span>
    </>
  );
}

/** Malý popisek pod názvem skupiny — v úzkém sloupci se nevejde do názvu (z výstavu: sudy jsou výstav, lahve jeho část). */
function podpisRadku(r: RadekPodilu, vystav: boolean, obaly: boolean): string | null {
  if (!vystav || !obaly || !r.soucet) return null;
  if (r.klic === 'sudy') return 'výstav';
  if (r.klic === 'lahve') return 'část výstavu';
  return null;
}

function TabulkaPodilu({ radky, vystav, jedenOdberatel, dimenze, barva }: {
  radky: RadekPodilu[]; vystav: boolean; jedenOdberatel: boolean; dimenze: DimenzePodilu; barva: string;
}) {
  const obaly = dimenze === 'obaly';
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <table className="w-full text-sm" data-testid="podil-tabulka">
        <thead>
          <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
            <th scope="col" className="text-left py-2">{obaly ? 'Obal' : 'Pivo'}</th>
            <th scope="col" className="text-right py-2 pl-2 whitespace-nowrap">{jedenOdberatel ? 'Odběratel' : 'Vybraní'}</th>
            <th scope="col" className="text-right py-2 pl-2 whitespace-nowrap">{vystav ? 'Stočeno' : 'Všichni'}</th>
            <th scope="col" className="text-right py-2 pl-2 w-[3.75rem]">Podíl</th>
          </tr>
        </thead>
        <tbody>
          {radky.map((r) => (
            <tr key={`${r.skupina ?? ''}|${r.klic}`} className={`border-b border-neutral-100 last:border-0 ${r.soucet ? 'bg-neutral-50' : ''}`} data-testid={`podil-radek-${r.klic}`}>
              <th scope="row" className={`text-left py-2 pr-1 ${r.soucet ? 'font-black text-neutral-900' : 'font-bold text-neutral-700 pl-3'}`}>
                {r.nazev}
                {podpisRadku(r, vystav, obaly) && <span className="block text-udaj font-semibold text-neutral-500">{podpisRadku(r, vystav, obaly)}</span>}
              </th>
              <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2">
                <div className="font-black text-neutral-900">{formatLitru(r.odberatelL)}</div>
                {r.odberatelKs !== null && <div className="text-udaj font-semibold text-neutral-500">{ks(r.odberatelKs)}</div>}
              </td>
              <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2">
                <div className="font-bold text-neutral-700">{formatLitru(r.celekL)}</div>
                {r.celekKs !== null && <div className="text-udaj font-semibold text-neutral-500">{ks(r.celekKs)}</div>}
              </td>
              <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2"><PodilSPruhem podil={r.podil} barva={barva} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PodilOdberatelu({ seznam, orders, orderItems, celek, obaly, piva, dnes, vychozi, sloucena }: Props) {
  const barvy = barvyGrafu();
  const nazvyVSeznamu = useMemo(() => new Set(seznam.map((o) => o.nazev)), [seznam]);

  // Výběr: co si člověk naklikal (pamatuje se); dokud nic, začíná se odběratelem z detailu.
  const [vybraniRucne, setVybraniRucne] = useState<string[] | null>(() => {
    const v = nactiJson<unknown>(LS_VYBER, null);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  });
  const vybrani = useMemo(
    () => (vybraniRucne ?? (vychozi ? [vychozi] : [])).filter((n) => nazvyVSeznamu.has(n)),
    [vybraniRucne, vychozi, nazvyVSeznamu],
  );
  const zmenVyber = (v: string[]) => { setVybraniRucne(v); ulozJson(LS_VYBER, v); };

  const maVystav = celek.sudy.length + celek.lahve.length > 0;
  const [srovnaniUlozene, setSrovnaniUlozene] = useState<SrovnaniPodilu>(() => (nactiJson<string>(LS_SROVNANI, 'vystav') === 'odberatele' ? 'odberatele' : 'vystav'));
  const srovnani: SrovnaniPodilu = maVystav ? srovnaniUlozene : 'odberatele';
  const [dimenze, setDimenze] = useState<DimenzePodilu>(() => (nactiJson<string>(LS_DIMENZE, 'obaly') === 'piva' ? 'piva' : 'obaly'));
  const [obdobiId, setObdobiId] = useState<string | null>(() => nactiJson<string | null>(LS_OBDOBI, null));

  const obalyMapa = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const pivaMapa = useMemo(() => new Map(piva.map((b) => [b.id, b.name])), [piva]);
  const prvni = useMemo(() => prvniDenDat(celek.objednavky, celek.sudy, celek.lahve), [celek]);
  const moznosti = useMemo(() => moznostiObdobi(dnes, prvni), [dnes, prvni]);
  const obdobi = najdiObdobi(obdobiId, moznosti, dnes);

  const v = useMemo(
    () => podilOdberatelu({
      nazvy: vybrani, srovnani, od: obdobi.od, do: obdobi.do, obaly: obalyMapa, piva: pivaMapa,
      objednavky: orders, polozky: orderItems,
      vsechnyObjednavky: celek.objednavky, vsechnyPolozky: celek.polozky, sudy: celek.sudy, lahve: celek.lahve,
    }),
    [vybrani, srovnani, obdobi.od, obdobi.do, obalyMapa, pivaMapa, orders, orderItems, celek],
  );

  // Grafy podílu odběratelů (14. 12. 2026): stejné objednávky a stejné období jako tabulka.
  const vstupGrafu = useMemo(() => ({
    objednavky: orders, polozky: orderItems, vsechnyObjednavky: celek.objednavky, vsechnyPolozky: celek.polozky,
    obaly: obalyMapa, od: obdobi.od, do: obdobi.do, vybrani,
  }), [orders, orderItems, celek, obalyMapa, obdobi.od, obdobi.do, vybrani]);

  const vstupLetosLoni = useMemo(
    () => ({
      nazvy: vybrani, srovnani, dnes, obaly: obalyMapa, piva: pivaMapa,
      objednavky: orders, polozky: orderItems,
      vsechnyObjednavky: celek.objednavky, vsechnyPolozky: celek.polozky, sudy: celek.sudy, lahve: celek.lahve,
    }),
    [vybrani, srovnani, dnes, obalyMapa, pivaMapa, orders, orderItems, celek],
  );
  const vystav = srovnani === 'vystav';
  const radky = dimenze === 'obaly' ? v.obaly : v.piva;
  const jeden = vybrani.length === 1;
  const nadSto = vystav && [...v.obaly, ...v.piva].some((r) => r.podil !== null && r.podil > 1);
  const zahrnuje = vybrani.filter((n) => sloucena?.get(n)?.length).map((n) => `${n} zahrnuje i: ${sloucena!.get(n)!.join(', ')}`);
  const zacatekDat = prvni && obdobi.od < prvni ? prvni : null;

  return (
    <div className="space-y-4" data-testid="podil-odberatelu">
      <section className="card p-3.5 sm:p-5">
        <Nadpis text="Odběratelé" popis="Klepnutím přidáš nebo odebereš odběratele — počítá se jejich součet." />
        <VyberOdberatelu seznam={seznam} vybrani={vybrani} onZmena={zmenVyber} sloucena={sloucena} />
      </section>

      <section className="card p-3.5 sm:p-5" data-testid="podil-karta">
        <Nadpis text="Podíl z celku" popis={`${popisVybranych(vybrani)} · ${obdobi.popis.toLowerCase()} (${popisRozsahuDat(obdobi.od, obdobi.do)})`} />

        <div className="grid gap-2 sm:grid-cols-2 sm:items-center mb-3">
          <select
            className="input"
            aria-label="Období"
            value={obdobi.id}
            onChange={(e) => { setObdobiId(e.target.value); ulozJson(LS_OBDOBI, e.target.value); }}
            data-testid="podil-obdobi"
          >
            {moznosti.map((m) => <option key={m.id} value={m.id}>{m.popis}</option>)}
          </select>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {maVystav && (
              <div className="flex items-center gap-2" data-testid="podil-srovnani">
                <span className="text-udaj font-black uppercase tracking-wider text-neutral-500">Podíl z</span>
                <Prepinac
                  volby={[['vystav', 'Výstavu'], ['odberatele', 'Odběratelů']] as const}
                  vybrano={srovnani}
                  onZmena={(s) => { setSrovnaniUlozene(s); ulozJson(LS_SROVNANI, s); }}
                />
              </div>
            )}
            <div className="flex items-center gap-2" data-testid="podil-dimenze">
              <span className="text-udaj font-black uppercase tracking-wider text-neutral-500">Rozpis</span>
              <Prepinac
                volby={[['obaly', 'Obaly'], ['piva', 'Piva']] as const}
                vybrano={dimenze}
                onZmena={(d) => { setDimenze(d); ulozJson(LS_DIMENZE, d); }}
              />
            </div>
          </div>
        </div>

        {vybrani.length === 0 ? (
          <EmptyState text="Vyber aspoň jednoho odběratele." />
        ) : !v.maOdber ? (
          <p className="text-sm font-semibold text-neutral-600 py-3" data-testid="podil-nic">
            {jeden ? `${vybrani[0]} v tomhle období nic neodebral.` : 'Nikdo z vybraných v tomhle období nic neodebral.'}
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 mb-3" data-testid="podil-souhrn">
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Odebrali celkem</dt>
                <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">{formatLitru(v.odberatelL)}</dd>
              </div>
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">{vystav ? 'Z celého výstavu' : 'Ze všech odběratelů'}</dt>
                <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">{formatPodilu(v.podil)}</dd>
                <dd className="text-udaj font-bold text-neutral-500 tabular-nums">{v.maCelek ? `z ${formatLitru(v.celekL)}` : 'není z čeho počítat'}</dd>
              </div>
            </dl>

            <TabulkaPodilu radky={radky} vystav={vystav} jedenOdberatel={jeden} dimenze={dimenze} barva={barvy.HLAVNI} />

            {vybrani.length >= 2 && (
              <div className="mt-4" data-testid="podil-po-odberatelich">
                <h4 className="text-xs font-black uppercase tracking-wider text-neutral-500">Každý zvlášť</h4>
                <ul className="mt-1 divide-y divide-neutral-100">
                  {v.poOdberatelich.map((o) => (
                    <li key={o.nazev} className="flex items-center gap-3 py-1.5 text-sm">
                      <span className="flex-1 min-w-0 font-bold text-neutral-900 truncate">{o.nazev}</span>
                      <span className="tabular-nums font-bold text-neutral-700 shrink-0">{formatLitru(o.litry)}</span>
                      <span className="tabular-nums font-black text-neutral-900 shrink-0 w-14 text-right">{formatPodilu(o.podil)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        <div className="mt-3 space-y-1 text-udaj font-semibold text-neutral-500" data-testid="podil-poznamky">
          {vystav ? (
            <p>
              Výstav jsou stočené sudy (Stáčení KEG + Řezání). Lahve se plní z už stočených sudů, proto jsou jeho součástí
              — Celkem = výstav, lahve nejsou k sudům navíc. Odběr je z objednávek (den závozu, bez zrušených).
            </p>
          ) : (
            <p>
              Odběr všech odběratelů je ze všech objednávek za stejné období (den závozu, bez zrušených). Sudy a lahve se tu sčítají.
              {(celek.neprirazenych ?? 0) > 0 && ` Jsou v něm i objednávky ze starých tabulek, jejichž jméno ještě není přiřazené (${celek.neprirazenych}).`}
            </p>
          )}
          {nadSto && <p data-testid="podil-nad-sto">Přes 100 % to vyjde, když se rozváželo pivo stočené dřív (zásoby), nebo když se stáčelo jinde, než je zapsáno.</p>}
          {zacatekDat && <p data-testid="podil-zacatek">Data jsou od {popisDatumu(zacatekDat)} — dřívější část tohoto období v číslech chybí.</p>}
          {zahrnuje.map((t) => <p key={t} data-testid="podil-zahrnuje">{t} (skupina závozu).</p>)}
        </div>
      </section>

      {vybrani.length > 0 && <PodilLetosLoni vstup={vstupLetosLoni} vystav={vystav} />}

      <GrafyPodilu vstup={vstupGrafu} dnes={dnes} grafLetosLoniZVystavu={vystav} />
    </div>
  );
}
