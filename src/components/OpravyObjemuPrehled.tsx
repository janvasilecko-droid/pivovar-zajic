// 🛢️ Sklep → Ztráty: výtraty z ručních oprav objemu (lib/opravaObjemu.ts).
//
// Majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit objem. Ty pak
// z toho můžeš počítat výtraty." Tady jsou ty výtraty pohromadě — součet,
// po pivech nebo po tancích (stejný přepínač jako ztráty z cyklů) a seznam
// oprav: kdy, tank, pivo, appka → skutečně, kdo a proč.
import { useState } from 'react';
import { EmptyState } from './ui';
import { kdyCesky, litryCesky, opravyPodle, souhrnOprav, vytrataOpravy, type OpravaObjemu } from '../lib/opravaObjemu';

/** Kolik oprav je vidět, než se rozbalí všechny. */
export const OPRAV_NA_ZACATKU = 10;

const hl = (l: number) => `${(l / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} hl`;

export function OpravyObjemuPrehled({ opravy, podle }: { opravy: OpravaObjemu[]; podle: 'pivo' | 'tank' }) {
  const [vse, setVse] = useState(false);
  const souhrn = souhrnOprav(opravy);
  const skupiny = opravyPodle(opravy, podle);
  const videt = vse ? opravy : opravy.slice(0, OPRAV_NA_ZACATKU);

  return (
    <div className="card p-4 space-y-3" data-testid="opravy-objemu">
      <div>
        <h3 className="font-display font-bold text-neutral-900">Výtraty z ručních oprav objemu</h3>
        <p className="text-sm text-neutral-700 mt-1">
          Rozdíl mezi tím, co appka podle zápisů ukazovala, a tím, co bylo v tanku skutečně (tlačítko „Opravit objem“ na kartě tanku).
        </p>
      </div>

      {opravy.length === 0 ? (
        <EmptyState text="Zatím žádná ruční oprava objemu." />
      ) : (
        <>
          <p className="text-sm font-bold text-neutral-900" data-testid="opravy-souhrn">
            {souhrn.cistaL >= 0 ? `Celkem výtrata ${hl(souhrn.cistaL)}` : `Celkem navíc ${hl(-souhrn.cistaL)}`}
            {' · '}{souhrn.pocet} {souhrn.pocet === 1 ? 'oprava' : souhrn.pocet < 5 ? 'opravy' : 'oprav'}
          </p>

          <div className="overflow-x-auto roluje-vodorovne">
            <table className="w-full text-sm" data-testid="opravy-skupiny">
              <thead>
                <tr className="text-left text-xs uppercase text-neutral-600">
                  <th scope="col" className="py-2 pr-3">{podle === 'pivo' ? 'Pivo' : 'Tank'}</th>
                  <th scope="col" className="py-2 px-2 text-right">Oprav</th>
                  <th scope="col" className="py-2 pl-2 text-right">Výtrata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {skupiny.map((s) => (
                  <tr key={s.klic}>
                    <td className="py-2 pr-3 font-bold text-neutral-900">{s.nazev}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{s.pocet}</td>
                    <td className={`py-2 pl-2 text-right tabular-nums font-black ${s.cistaL > 0 ? 'text-rose-700' : 'text-sky-800'}`}>
                      {s.cistaL >= 0 ? litryCesky(s.cistaL) : `navíc ${litryCesky(-s.cistaL)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {souhrn.navicL > 0 && (
            <p className="text-xs text-neutral-600">
              Výtrata = co v tanku chybělo, mínus opravy nahoru (v tanku bylo víc, než ukazovaly zápisy: {hl(souhrn.navicL)}).
            </p>
          )}

          <ul className="divide-y divide-neutral-200" data-testid="opravy-seznam">
            {videt.map((o) => {
              const v = vytrataOpravy(o);
              return (
                <li key={o.id} className="py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 text-neutral-900">
                      <span className="font-bold">{o.tank_label ?? '—'}</span>
                      {o.beer_name ? <span className="text-neutral-700"> · {o.beer_name}</span> : null}
                    </span>
                    <span className={`shrink-0 tabular-nums font-black ${v > 0 ? 'text-rose-700' : 'text-sky-800'}`}>
                      {v > 0 ? `−${litryCesky(v)}` : `+${litryCesky(-v)}`}
                    </span>
                  </div>
                  <div className="text-xs text-neutral-600 tabular-nums">
                    {kdyCesky(o.created_at)} · {litryCesky(Number(o.objem_pred_l))} → {litryCesky(Number(o.objem_po_l))}
                    {o.provedl_jmeno ? ` · ${o.provedl_jmeno}` : ''}
                    {o.poznamka ? ` · ${o.poznamka}` : ''}
                  </div>
                </li>
              );
            })}
          </ul>
          {opravy.length > OPRAV_NA_ZACATKU && (
            <button type="button" className="btn-ghost btn-sm" aria-expanded={vse} onClick={() => setVse((x) => !x)}>
              {vse ? 'Jen posledních 10' : `Všechny opravy (${opravy.length})`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
