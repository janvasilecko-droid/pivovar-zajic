// 📈 Statistika → Žebříčky: pohyb odběratelů za 12 měsíců (noví, ztracení, klesající, rostoucí)
// a sezónnost výstavu s výhledem pro plánování várek. Zadání 14. 12. 2026 (návrhy 3 a 4).
// Výpočty v lib/statistikaVyvoj.ts. Jen ukazuje, nic neopravuje.
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MESICE_ZKR, Nadpis, barvyGrafu } from './StatistikaVystav';
import { pohybOdberatelu, sezonnostVystavu, type ZmenaOdberatele } from '../lib/statistikaVyvoj';
import { formatHl, hl, type Obal, type VyrobniRadek } from '../lib/statistika';

type Props = {
  orders: { id: string; place_name: string | null; delivery_date: string | null; order_date: string; status: string }[];
  orderItems: { order_id: string; package_id: string | null; quantity: number | null }[];
  /** Výstav (sudy), pokud možno i se starými tabulkami — sezónnost chce víc let. */
  sudy: VyrobniRadek[];
  obaly: Obal[];
  dnes: string;
};

const datum = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('cs-CZ');
const litry = (l: number) => `${Math.round(l).toLocaleString('cs-CZ')} l`;
const procenta = (z: number | null) => (z === null ? '' : `${z > 0 ? '+' : ''}${Math.round(z)} %`);
const mesicSlovy = (m: string) => `${MESICE_ZKR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

function Seznam({ nadpis, popis, radky, prazdno, barva, doplnek }: {
  nadpis: string; popis: string; radky: ZmenaOdberatele[]; prazdno: string; barva: string;
  doplnek: (r: ZmenaOdberatele) => string;
}) {
  return (
    <div data-testid={`pohyb-${nadpis}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="font-display font-black text-sm text-neutral-900">{nadpis} <span className="tabular-nums text-neutral-500">({radky.length})</span></h4>
      </div>
      <p className="text-udaj font-semibold text-neutral-500 mb-1">{popis}</p>
      {radky.length === 0 ? (
        <p className="text-sm font-semibold text-neutral-500">{prazdno}</p>
      ) : (
        <div className="divide-y divide-neutral-100">
          {radky.slice(0, 8).map((r) => (
            <div key={r.nazev} className="py-1.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-sm text-neutral-900 truncate">{r.nazev}</div>
                <div className="text-udaj font-semibold text-neutral-500">{doplnek(r)}</div>
              </div>
              <span className={`shrink-0 text-xs font-black px-2 py-1 rounded-lg tabular-nums ${barva}`}>{litry(r.litry)}</span>
            </div>
          ))}
          {radky.length > 8 && <div className="pt-1.5 text-udaj font-semibold text-neutral-500">… a dalších {radky.length - 8}</div>}
        </div>
      )}
    </div>
  );
}

export default function StatistikaPohyb({ orders, orderItems, sudy, obaly, dnes }: Props) {
  const barvy = barvyGrafu();
  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const pohyb = useMemo(() => pohybOdberatelu(orders, orderItems, mapaObalu, dnes), [orders, orderItems, mapaObalu, dnes]);
  const sezona = useMemo(() => sezonnostVystavu(sudy, mapaObalu, dnes), [sudy, mapaObalu, dnes]);
  const graf = sezona?.mesice.map((m) => ({
    popis: MESICE_ZKR[m.mesic - 1],
    prumer: hl(m.prumer),
    letos: m.letos === null ? null : hl(m.letos),
    index: Math.round(m.index),
  }));

  return (
    <div className="space-y-4">
      <section className="card p-3.5 sm:p-5" data-testid="pohyb-odberatelu">
        <Nadpis
          text="Pohyb odběratelů za 12 měsíců"
          popis={`${datum(pohyb.okno.od)} – ${datum(pohyb.okno.do)} proti předchozím 12 měsícům (podle dne závozu, bez storna)`}
        />
        {!pohyb.pokryto ? (
          <p className="text-sm font-semibold text-neutral-500">
            Srovnání zatím nejde: objednávky v appce začínají {pohyb.prvniObjednavka ? datum(pohyb.prvniObjednavka) : 'až později'},
            a předchozích 12 měsíců by byly neúplné. Ukáže se, až budou objednávky pokrývat celé dva roky.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Seznam
              nadpis="Noví" barva="bg-emerald-50 text-emerald-700"
              popis="První závoz za celou dobu byl v posledních 12 měsících."
              radky={pohyb.novi} prazdno="Žádný nový odběratel."
              doplnek={(r) => `naposled ${datum(r.posledni)}`}
            />
            <Seznam
              nadpis="Ztracení" barva="bg-rose-50 text-rose-700"
              popis="Předtím brali, za posledních 12 měsíců nic a nemají naplánovaný závoz. Litry = co brali předtím."
              radky={pohyb.ztraceni.map((r) => ({ ...r, litry: r.litryPred }))} prazdno="Nikdo."
              doplnek={(r) => `naposled ${datum(r.posledni)}`}
            />
            <Seznam
              nadpis="Klesající" barva="bg-amber-50 text-amber-800"
              popis="Odběr klesl aspoň o třetinu (a dřív brali aspoň 100 l)."
              radky={pohyb.klesaji} prazdno="Nikdo."
              doplnek={(r) => `${procenta(r.zmena)} · předtím ${litry(r.litryPred)}`}
            />
            <Seznam
              nadpis="Rostoucí" barva="bg-sky-50 text-sky-700"
              popis="Odběr vzrostl aspoň o třetinu (a dřív brali aspoň 100 l)."
              radky={pohyb.rostou} prazdno="Nikdo."
              doplnek={(r) => `${procenta(r.zmena)} · předtím ${litry(r.litryPred)}`}
            />
          </div>
        )}
        <p className="mt-3 text-udaj text-neutral-400 font-semibold">
          Jména jsou tak, jak jsou v objednávkách (skupiny závozu se tu neslučují). Odběratel „Neuvedený" se nepočítá.
          Je to jen přehled — nikoho nic nepřepisuje.
        </p>
      </section>

      <section className="card p-3.5 sm:p-5" data-testid="sezonnost">
        <Nadpis
          text="Sezónnost výstavu"
          popis="Průměr stočených sudů po měsících z úplných let a letošek vedle (hl). K plánování várek dopředu."
        />
        {!sezona || !graf ? (
          <p className="text-sm font-semibold text-neutral-500">
            Zatím není žádný úplný rok zápisů stáčení (od 1. ledna do konce roku), z kterého by se dalo spočítat, jaké měsíce bývají silné.
          </p>
        ) : (
          <>
            <div className="h-[220px] sm:h-[260px] -ml-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={graf} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                  <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tick={{ fontSize: 10, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={34} />
                  <Tooltip {...barvy.stylTooltipu} formatter={(v: any, n: any) => [`${formatHl(Number(v) * 100)} hl`, n]} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="prumer" name={`Průměr (${sezona.roky.join(', ')})`} fill={barvy.BARVA_LONI} radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="letos" name="Letos" fill={barvy.HLAVNI} radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3">
              <h4 className="font-display font-black text-sm text-neutral-900">Výhled na další měsíce</h4>
              <div className="divide-y divide-neutral-100">
                {sezona.vyhled.map((v) => (
                  <div key={v.mesic} className="py-1.5 flex items-center justify-between gap-3">
                    <span className="font-bold text-sm text-neutral-900">{mesicSlovy(v.mesic)}</span>
                    <span className="text-sm font-semibold text-neutral-700 tabular-nums text-right">
                      obvykle {formatHl(v.prumer)} hl
                      {v.stTempem !== null && <span className="text-neutral-500"> · s letošním tempem {formatHl(v.stTempem)} hl</span>}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-udaj text-neutral-400 font-semibold">
                „Obvykle" = průměr stejného měsíce z let {sezona.roky.join(', ')}.
                {sezona.tempo !== null
                  ? ` Letošní tempo: dosud ${Math.round(sezona.tempo * 100)} % obvyklého výstavu za skončené měsíce.`
                  : ' Letošní tempo se ukáže, až letos skončí aspoň 3 měsíce zápisů.'}
                {' '}Není to předpověď — jen opora, kolik se v tom měsíci dřív stáčelo.
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
