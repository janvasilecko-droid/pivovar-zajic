// 🔎 Okno nahrání tabulky: řádky po 30. 6. 2026 proti zápisům v appce.
// Majitel 3. 12. 2026: „Jsou ve fasování obchodu v Excelu lahve červenec a srpen
// shodné s aplikací?" — a vybral porovnání přímo v okně nahrání. Výpočet:
// lib/archivProtiAppce.ts, data z appky: lib/archivProtiAppceData.ts. Nic se
// neukládá ani neopravuje; rozdíly si majitel dohledá v appce nebo v tabulce.
import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { datumCesky, type RadekArchivu, type ZdrojArchivu } from '../lib/archivTabulek';
import { obdobiPorovnani, porovnejSAppkou, type RadekAppky } from '../lib/archivProtiAppce';
import { nactiAppkuProPorovnani } from '../lib/archivProtiAppceData';

const MESICE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const mesicCesky = (m: string) => `${MESICE[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
// Na setiny: lahve 0,33 l dávají součty jako 1,98 l a zaokrouhlení by schovalo malý rozdíl.
const l = (n: number) => `${n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} l`;
const ks = (n: number) => `${n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} ks`;
const kratkyDen = (d: string) => `${Number(d.slice(8, 10))}. ${Number(d.slice(5, 7))}.`;
const pocetDnu = (n: number) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dnů'}`;
const pocetPolozek = (n: number) => `${n} ${n === 1 ? 'položka' : n >= 2 && n <= 4 ? 'položky' : 'položek'}`;

function Rozdil({ excel, appka }: { excel: number; appka: number }) {
  const r = Math.round((excel - appka) * 100) / 100;
  if (Math.abs(r) < 0.005) return <span className="text-emerald-700 font-black">sedí</span>;
  return <span className="text-rose-700 font-black tabular-nums">{r > 0 ? '+' : '−'}{l(Math.abs(r))}</span>;
}

export default function ArchivProtiAppce({ zdroj, radky, nacti = nactiAppkuProPorovnani }: {
  zdroj: ZdrojArchivu;
  /** Řádky tabulky po 30. 6. 2026 (VysledekTabulky.poMeziRadky). */
  radky: RadekArchivu[];
  /** Jen pro testy a náhled — jinak data z appky. */
  nacti?: typeof nactiAppkuProPorovnani;
}) {
  const obdobi = useMemo(() => obdobiPorovnani(radky), [radky]);
  const [stav, setStav] = useState<{ radky: RadekAppky[] } | { chyba: string } | null>(null);
  useEffect(() => {
    if (!obdobi) return undefined;
    let zruseno = false;
    setStav(null);
    void nacti(zdroj, obdobi.od, obdobi.do).then((r) => { if (!zruseno) setStav(r); });
    return () => { zruseno = true; };
  }, [zdroj, obdobi?.od, obdobi?.do, nacti]); // eslint-disable-line react-hooks/exhaustive-deps
  const vysledek = useMemo(() => (stav && 'radky' in stav ? porovnejSAppkou(radky, stav.radky) : null), [stav, radky]);
  if (!obdobi) return null;

  const liseSe = vysledek ? vysledek.mesice.filter((m) => m.dnyRozdil.length > 0 || m.polozky.length > 0).length : 0;
  return (
    <details className="rounded-lg border border-sky-200 bg-sky-50/50" data-testid="archiv-proti-appce">
      <summary className="cursor-pointer select-none px-2.5 py-2 text-sm font-black text-sky-900">
        Po 30. 6. 2026: tabulka × appka
        {vysledek && (
          <span className="font-semibold" data-testid="archiv-proti-appce-souhrn">
            {' '}— {liseSe === 0 ? 'všechno sedí' : `liší se ${liseSe} z ${vysledek.mesice.length} ${vysledek.mesice.length === 1 ? 'měsíce' : 'měsíců'}`}
          </span>
        )}
      </summary>
      <div className="px-2.5 pb-2 space-y-2">
        <p className="text-udaj font-semibold text-neutral-600">
          Tabulka má zápisy po 30. 6. do {datumCesky(obdobi.do)}. Porovnávají se se zápisy v appce od {datumCesky(obdobi.od)} do {datumCesky(obdobi.do)}
          {' '}— litry po měsících, dny a položky (pivo × obal), kde se liší. Rozdíl = tabulka − appka (plus = v tabulce víc).
          {' '}Nic se neukládá ani neopravuje.
        </p>
        {!stav && (
          <p className="text-sm text-neutral-600 flex items-center gap-2" role="status">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Načítám zápisy z appky…
          </p>
        )}
        {stav && 'chyba' in stav && <p className="text-sm font-bold text-rose-700" data-testid="archiv-proti-appce-chyba">{stav.chyba}</p>}
        {vysledek && (
          <div className="space-y-1.5">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                  <th scope="col" className="text-left py-1">Měsíc</th>
                  <th scope="col" className="text-right py-1 px-1.5">Tabulka</th>
                  <th scope="col" className="text-right py-1 px-1.5">Appka</th>
                  <th scope="col" className="text-right py-1">Rozdíl</th>
                </tr>
              </thead>
              <tbody>
                {vysledek.mesice.map((m) => (
                  <tr key={m.mesic} className="border-b border-neutral-100" data-testid="archiv-proti-appce-mesic">
                    <td className="py-1 font-bold text-neutral-900 whitespace-nowrap">{mesicCesky(m.mesic)}</td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">{l(m.excelL)}</td>
                    <td className="py-1 px-1.5 text-right tabular-nums whitespace-nowrap">{l(m.appkaL)}</td>
                    <td className="py-1 text-right whitespace-nowrap"><Rozdil excel={m.excelL} appka={m.appkaL} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vysledek.mesice.filter((m) => m.dnyRozdil.length > 0 || m.polozky.length > 0).map((m) => (
              <details key={m.mesic} className="rounded-lg border border-neutral-200 bg-white" data-testid="archiv-proti-appce-detail">
                <summary className="cursor-pointer select-none px-2.5 py-1.5 text-sm font-black text-neutral-800">
                  {mesicCesky(m.mesic)}: kde se liší
                </summary>
                <div className="px-2.5 pb-2 space-y-2 text-sm">
                  {m.dnyRozdil.length > 0 && (
                    <div>
                      <p className="text-udaj font-black uppercase tracking-wider text-neutral-500">Dny (tabulka · appka)</p>
                      <ul className="space-y-0.5 mt-0.5">
                        {m.dnyRozdil.map((d) => (
                          <li key={d.den} className="flex justify-between gap-2 tabular-nums">
                            <span className="font-bold text-neutral-800">{kratkyDen(d.den)}</span>{' '}
                            <span className="text-neutral-700">{d.excelL ? l(d.excelL) : '—'} · {d.appkaL ? l(d.appkaL) : '—'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {m.polozky.length > 0 && (
                    <div>
                      <p className="text-udaj font-black uppercase tracking-wider text-neutral-500">Položky (tabulka · appka)</p>
                      <ul className="space-y-0.5 mt-0.5">
                        {m.polozky.map((p) => (
                          <li key={`${p.pivo}|${p.obal}`} className="flex justify-between gap-2">
                            <span className="text-neutral-800 min-w-0">{p.pivo} · {p.obal}</span>{' '}
                            <span className="tabular-nums text-neutral-700 whitespace-nowrap">{ks(p.excelKs)} · {ks(p.appkaKs)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-udaj font-semibold text-neutral-500">
                    Sedí {pocetDnu(m.dnySedi)} a {pocetPolozek(m.polozekSedi)}.
                  </p>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
