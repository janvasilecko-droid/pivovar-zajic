// 🛢️ Statistika → Malé sudy: kolik malých sudů (20 / 15 / 10 l) šlo, s jakým
// pivem a pro koho. Výpočet: lib/statistikaMalychSudu.ts.
//
// 2. 12. 2026 (majitel): „ať jde vidět, kolik malých sudů bylo skutečně
// objednáno, stočeno a odesláno a kolik jich mohlo být objednaných, kdybychom
// měli malých obalů víc" — a červeně vyškrtnuté (nebyl prázdný sud, tlačítko
// v Objednávkách) a zrušené. Výpočet: lib/poptavkaMalychSudu.ts.
import { useMemo, useState } from 'react';
import { EmptyState } from './ui';
import { Nadpis, Prepinac } from './StatistikaVystav';
import { SipkyObdobi } from './SipkyObdobi';
import { denObdobi, popisRozsahu, rozsahObdobi, type Obdobi } from '../lib/statistika';
import { statistikaMalychSudu, type ObjednavkaStat, type PivoStat, type PolozkaStat } from '../lib/statistikaMalychSudu';
import type { ObalProSudy } from '../lib/maleSudy';
import { poptavkaMalychSudu, type StoceniStat, type VyskrtnutyZaznam } from '../lib/poptavkaMalychSudu';

type Props = {
  orders: ObjednavkaStat[];
  orderItems: PolozkaStat[];
  obaly: (ObalProSudy & { id: string })[];
  piva: PivoStat[];
  dnes: string;
  /** Zápisy stáčení KEG (všechny — malé sudy si vybere výpočet). */
  stoceni?: StoceniStat[];
  /** Záznamy tlačítka „Vyškrtnout"; null = tabulka ještě není (migrace neběžela). */
  vyskrtnute?: VyskrtnutyZaznam[] | null;
};

const kratkyDen = (d: string) => `${Number(d.slice(8, 10))}. ${Number(d.slice(5, 7))}.`;

const cz = (n: number) => n.toLocaleString('cs-CZ');

/** „je označený 1 sud" / „jsou označené 3 sudy" / „je označených 7 sudů" / „není označený žádný". */
function oznacenoVeta(n: number): string {
  if (n <= 0) return 'zatím není označený žádný';
  if (n === 1) return 'je označený 1 sud';
  if (n < 5) return `jsou označené ${cz(n)} sudy`;
  return `je označených ${cz(n)} sudů`;
}

export default function StatistikaMalychSudu({ orders, orderItems, obaly, piva, dnes, stoceni, vyskrtnute }: Props) {
  const [obdobi, setObdobi] = useState<Obdobi>('mesic');
  const [posun, setPosun] = useState(0);
  const den = denObdobi(obdobi, dnes, posun);
  const rozsah = rozsahObdobi(obdobi, den);
  const s = useMemo(
    () => statistikaMalychSudu({ orders, items: orderItems, obaly, piva, od: rozsah.od, do: rozsah.do }),
    [orders, orderItems, obaly, piva, rozsah.od, rozsah.do],
  );
  const p = useMemo(
    () => poptavkaMalychSudu({ orders, items: orderItems, obaly, piva, stoceni: stoceni ?? [], vyskrtnute: vyskrtnute ?? null, od: rozsah.od, do: rozsah.do }),
    [orders, orderItems, obaly, piva, stoceni, vyskrtnute, rozsah.od, rozsah.do],
  );
  const mohlo = s.kusu + p.vyskrtnuto + p.zruseno;
  // Velikosti z obou výpočtů: objednáno/odesláno (s) a stočeno/vyškrtnuto/zrušeno (p).
  const velikosti = [...new Set([...s.poObalech.map((o) => o.obalL), ...p.poObalech.map((o) => o.obalL)])].sort((a, b) => b - a);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Prepinac
          volby={[['tyden', 'Týden'], ['mesic', 'Měsíc'], ['rok', 'Rok'], ['vse', 'Vše']] as const}
          vybrano={obdobi}
          onZmena={(o) => { setObdobi(o); setPosun(0); }}
        />
        {obdobi !== 'vse' && (
          <SipkyObdobi popis={popisRozsahu(obdobi, den)} posun={posun} onPosun={setPosun} nazev="období" />
        )}
      </div>

      {s.kusu === 0 && s.litru === 0 && p.stoceno === 0 && p.vyskrtnuto === 0 && p.zruseno === 0 ? (
        <EmptyState text="V tomhle období nejsou v objednávkách žádné malé sudy (20, 15, 10 l)." />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5" data-testid="male-sudy-souhrn">
            <div className="card p-3.5">
              <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Objednáno</div>
              <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{cz(s.kusu)}</div>
              <div className="text-udaj font-bold text-neutral-500 tabular-nums">{cz(s.litru)} l</div>
            </div>
            <div className="card p-3.5">
              <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Stočeno</div>
              <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{cz(p.stoceno)}</div>
            </div>
            <div className="card p-3.5">
              <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Odesláno</div>
              <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{cz(s.zavezeno)}</div>
            </div>
          </div>

          {/* 🛢️ Sudy odběratelů s vlastními sudy — majitel 3. 12. 2026: „Jaktože je stočeno víc než objednáno
              o tolik". Do Objednáno nejdou (nejsou to obaly pivovaru, 27. 11.), do Stočeno ano, dokud řádek
              stáčení nemá značku „do sudů odběratele" (lib/sudyOdberatele.ts) — starší řádky ji nemají. */}
          {(s.vlastniSudy.kusu > 0 || p.doSuduOdberatele > 0) && (
            <div className="card p-3.5" data-testid="male-sudy-odberatele">
              <div className="flex items-baseline justify-between gap-3">
                <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Do sudů odběratelů</div>
                <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{cz(s.vlastniSudy.kusu)}</div>
              </div>
              <div className="text-udaj font-bold text-neutral-500">
                objednali odběratelé s vlastními sudy
                {s.vlastniSudy.poOdberatelich.length > 0 && `: ${s.vlastniSudy.poOdberatelich.map((o) => `${o.odberatel} ${cz(o.kusu)}`).join(', ')}`}
                {s.vlastniSudy.poObalech.length > 0 && ` · ${s.vlastniSudy.poObalech.map((o) => `${o.obalL} l: ${cz(o.kusu)}`).join(', ')}`}
              </div>
              <p className="text-udaj font-semibold text-neutral-600 mt-1.5" data-testid="male-sudy-odberatele-veta">
                Do „Objednáno" jejich sudy nejdou, do „Stočeno" ano — dokud řádek stáčení nemá značku „do sudů odběratele".
                V tomhle období {oznacenoVeta(p.doSuduOdberatele)} (ve stočeném nejsou). Označíš je ve Stáčení KEG → Přehled → pivo → tužka → „Stočeno do sudů odběratele".
              </p>
            </div>
          )}

          {/* Červeně to, co se neprodalo kvůli obalům nebo zrušení — a kolik se mohlo objednat. */}
          <div className="grid grid-cols-3 gap-2.5" data-testid="male-sudy-chybelo">
            <div className="card p-3.5 border-rose-300 bg-rose-50">
              <div className="text-udaj font-black uppercase tracking-wider text-rose-800">Vyškrtnuto</div>
              <div className="font-display font-extrabold text-2xl text-rose-800 tabular-nums">{cz(p.vyskrtnuto)}</div>
              <div className="text-udaj font-bold text-rose-800">nebyl sud</div>
            </div>
            <div className="card p-3.5 border-rose-300 bg-rose-50">
              <div className="text-udaj font-black uppercase tracking-wider text-rose-800">Zrušeno</div>
              <div className="font-display font-extrabold text-2xl text-rose-800 tabular-nums">{cz(p.zruseno)}</div>
              <div className="text-udaj font-bold text-rose-800">storno</div>
            </div>
            <div className="card p-3.5">
              <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Mohlo být</div>
              <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{cz(mohlo)}</div>
              <div className="text-udaj font-bold text-neutral-500">objednáno</div>
            </div>
          </div>
          <p className="text-udaj font-semibold text-neutral-600 px-1">
            Mohlo být objednáno = objednáno + vyškrtnuto + zrušeno. Vyškrtnuté se zapisují od 2. 12. 2026 tlačítkem „Vyškrtnout"
            v Objednávkách (u malých sudů nad počet); starší v datech nejsou.
            {vyskrtnute === null && ' Vyškrtnuté se začnou počítat, až správce spustí migraci: Audit → Databázové migrace → male_sudy_vyskrtnute.'}
          </p>

          <section className="card p-3.5 sm:p-5">
            <Nadpis text="Podle velikosti a obsahu" popis="Kolik sudů se objednalo, stočilo a odeslalo, červeně co chybělo (vyškrtnuté) a zrušené; pod tím jaké pivo v nich bylo" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="male-sudy-po-velikostech">
                  <thead>
                    <tr className="text-udaj font-black uppercase tracking-wide text-neutral-500 border-b border-neutral-200">
                      <th scope="col" className="text-left py-1.5 pr-1.5">Sud</th>
                      <th scope="col" className="text-right py-1.5 px-1.5">Obj.</th>
                      <th scope="col" className="text-right py-1.5 px-1.5">Stoč.</th>
                      <th scope="col" className="text-right py-1.5 px-1.5">Odesl.</th>
                      <th scope="col" className="text-right py-1.5 px-1.5 text-rose-800">Vyškrt.</th>
                      <th scope="col" className="text-right py-1.5 pl-1.5 text-rose-800">Zruš.</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {velikosti.map((l) => {
                      const o = s.poObalech.find((x) => x.obalL === l);
                      const q = p.poObalech.find((x) => x.obalL === l);
                      return (
                        <tr key={l} className="border-b border-neutral-100">
                          <th scope="row" className="text-left py-1.5 pr-1.5 font-black whitespace-nowrap">{l} l</th>
                          <td className="text-right py-1.5 px-1.5 font-bold">{cz(o?.kusu ?? 0)}</td>
                          <td className="text-right py-1.5 px-1.5">{cz(q?.stoceno ?? 0)}</td>
                          <td className="text-right py-1.5 px-1.5">{cz(o?.zavezeno ?? 0)}</td>
                          <td className="text-right py-1.5 px-1.5 font-black text-rose-800">{q?.vyskrtnuto ? cz(q.vyskrtnuto) : '–'}</td>
                          <td className="text-right py-1.5 pl-1.5 font-black text-rose-800">{q?.zruseno ? cz(q.zruseno) : '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-1 text-udaj font-semibold text-neutral-500">Obj. = objednáno, Stoč. = stočeno, Odesl. = odesláno (objednávka odjela), Vyškrt. = vyškrtnuto (nebyl prázdný sud), Zruš. = zrušené objednávky.</p>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-udaj font-black uppercase tracking-wide text-neutral-500 border-b border-neutral-200">
                    <th scope="col" className="text-left py-1.5 pr-2">Pivo</th>
                    <th scope="col" className="text-right py-1.5 px-2">Kusů</th>
                    <th scope="col" className="text-right py-1.5 pl-2">Litrů</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {s.poPivech.map((b) => (
                    <tr key={b.pivo} className="border-b border-neutral-100">
                      <th scope="row" className="text-left py-1.5 pr-2 font-black">{b.pivo}</th>
                      <td className="text-right py-1.5 px-2 font-bold">{cz(b.kusu)}</td>
                      <td className="text-right py-1.5 pl-2">{cz(b.litru)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

 {p.radky.length > 0 && (
            <section className="card p-3.5 sm:p-5 border-rose-200" data-testid="male-sudy-vyskrtnute-zrusene">
              <Nadpis text="Vyškrtnuté a zrušené" popis="Malé sudy, které se nedodaly — kvůli chybějícímu obalu nebo zrušené objednávce" />
              <ul className="space-y-1">
                {p.radky.map((r, i) => (
                  <li key={`${r.druh}-${r.den}-${r.odberatel}-${r.pivo}-${r.obalL}-${i}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="tabular-nums font-bold text-neutral-600 w-14 shrink-0">{kratkyDen(r.den)}</span>
                    <span className="font-black text-neutral-900 break-words min-w-0">{r.odberatel}</span>
                    <span className="text-neutral-800">{r.pivo} {r.obalL} l</span>
                    <span className="ml-auto tabular-nums font-black text-rose-800 shrink-0">
                      ×{cz(r.kusu)} · {r.druh === 'vyskrtnuto' ? 'vyškrtnuto (nebyl sud)' : 'zrušená objednávka'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card p-3.5 sm:p-5">
            <Nadpis text="Pro koho" popis="Odběratelé podle počtu malých sudů, pod nimi co přesně dostali" />
            <ul className="space-y-3">
              {s.poOdberatelich.map((o) => (
                <li key={o.odberatel} className="rounded-xl border border-neutral-200 p-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display font-black text-neutral-900 break-words">{o.odberatel}</span>
                    {/* Vlastní sudy odběratele nejsou naše obaly: počítá se jen objem (27. 11. 2026). */}
                    <span className="text-sm font-black tabular-nums text-amber-900 shrink-0" data-testid={o.vlastniObaly ? 'sudy-vlastni' : undefined}>
                      {o.vlastniObaly ? `vlastní sudy · ${cz(o.litru)} l` : `${cz(o.kusu)} ks · ${cz(o.litru)} l`}
                    </span>
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {o.radky.map((r) => (
                      <li key={`${r.pivo}|${r.obalL}`} className="flex items-baseline gap-2 text-xs text-neutral-800">
                        <span className="font-bold break-words min-w-0">{r.pivo}</span>
                        <span className="font-black shrink-0">{r.obal}</span>
                        <span className="ml-auto tabular-nums font-black shrink-0">×{cz(r.kusu)}{r.zavezeno < r.kusu ? ` (zavezeno ${cz(r.zavezeno)})` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            {s.poOdberatelich.some((o) => o.vlastniObaly) && (
              <p data-testid="sudy-vlastni-poznamka" className="mt-3 text-xs font-semibold text-neutral-700">
                Odběratelé s vlastními sudy (např. Duck and Dog) mají u jména jen „vlastní sudy · litry“: jejich pivo se počítá do
                litrů, ale jejich sudy ne — nejsou naše obaly, takže nejsou ani v počtech sudů výš.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
