// 📅 Pruh ve Skladu: zápisy na den, který teprve bude.
// ---------------------------------------------------------------------------
// Sklad počítá jen do dneška, takže stáčení, fasování, odpis nebo přefuk s dnem po dnešku v číslech nejsou — a bez
// tohohle pruhu nebylo nikde vidět proč (majitel 14. 12. 2026: „zadal sem stáčení na minulý týden, ale furt mi Sklad
// ukazuje stejný data"; šest záznamů mělo středu tohoto týdne). Pruh řekne, co se nepočítá, ke kterému dni, a dá
// tlačítko na místo, kde se den opraví. Co a jak se počítá: lib/budouciZapisy.ts. Nic nemění — jen ukazuje.
import { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { budouciZapisy, mistaKOprave, POPISEK_DRUHU } from '../lib/budouciZapisy';
import type { Movement } from '../lib/stockLedger';

export type StrankaOpravy = 'kegging' | 'bottling' | 'prodejna';

export default function BudouciZapisyPruh({ pohyby, dnes, otevri }: {
  pohyby: Movement[];
  /** Dnešek podle pivovaru (businessDateISO). */
  dnes: string;
  /** Otevře místo, kde se den opraví (stránka a záložka). Bez něj se tlačítka nekreslí. */
  otevri?: (stranka: StrankaOpravy, zalozka?: string) => void;
}) {
  const dny = useMemo(() => budouciZapisy(pohyby, dnes), [pohyby, dnes]);
  if (dny.length === 0) return null;
  const mista = mistaKOprave(dny);
  return (
    <div
      role="status"
      data-testid="budouci-zapisy"
      className="rounded border-2 border-amber-300 bg-amber-50 text-amber-950 p-3 space-y-2"
    >
      <div className="flex items-start gap-2">
        <CalendarDays size={18} className="shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0">
          <div className="font-display font-black text-sm">Sklad zatím nepočítá zápisy na dny, které teprve budou</div>
          <div className="text-udaj font-bold mt-0.5">Započtou se až ten den. Je to přehmat v datu? Oprav den v záznamu.</div>
        </div>
      </div>
      <ul className="space-y-0.5 text-xs font-bold pl-6">
        {dny.map((d) => (
          <li key={d.den} data-testid={`budouci-den-${d.den}`}>
            <span className="font-black">{d.text}:</span>{' '}
            {d.polozky.map((p) => `${POPISEK_DRUHU[p.druh]} ${p.kusu} ks`).join(', ')}
          </li>
        ))}
      </ul>
      {otevri && mista.length > 0 && (
        <div className="flex flex-wrap gap-2 pl-6">
          {mista.map((m) => (
            <button
              key={`${m.stranka}|${m.zalozka ?? ''}`}
              type="button"
              onClick={() => otevri(m.stranka, m.zalozka)}
              className="btn-ghost btn-sm"
            >
              Opravit den: {m.popisek}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
