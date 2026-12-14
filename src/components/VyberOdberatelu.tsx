// ☑️ Výběr víc odběratelů klepnutím — pro Statistika → Odběratelé → Podíl z celku.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů na statistiku lahví atd." Každý odběratel je chip: klepnutí
// ho přidá do součtu, další klepnutí odebere (stejný vzhled jako chipy filtru v Rozvozu a Objednávkách). Nad chipy je
// hledání bez háčků; vybraní zůstávají v nabídce, i když je hledání nezahrnuje. Pořadí chipů se při klepnutí nemění —
// co člověk právě stiskl, neuteče z prstu.
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { hledejOdberatele, type OdberatelVeVyberu } from '../lib/statistikaOdberatele';

/** Kolik největších odběratelů vybere tlačítko „Největších 5". */
export const POCET_NEJVETSICH = 5;

const hlText = (litry: number) => `${(litry / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} hl`;

export default function VyberOdberatelu({ seznam, vybrani, onZmena, sloucena }: {
  /** Odběratelé od největšího odběru za 12 měsíců (odberateleKVyberu). */
  seznam: OdberatelVeVyberu[];
  vybrani: string[];
  onZmena: (vybrani: string[]) => void;
  /** Odběratel → jména sloučená pod něj (skupiny závozu) — ukáže se v popisku chipu. */
  sloucena?: Map<string, string[]>;
}) {
  const [dotaz, setDotaz] = useState('');
  const vybraniSada = useMemo(() => new Set(vybrani), [vybrani]);
  const nabidka = useMemo(() => {
    const nalezeni = new Set(hledejOdberatele(seznam, dotaz).map((o) => o.nazev));
    return seznam.filter((o) => nalezeni.has(o.nazev) || vybraniSada.has(o.nazev));
  }, [seznam, dotaz, vybraniSada]);

  const prepni = (nazev: string) => {
    onZmena(vybraniSada.has(nazev) ? vybrani.filter((n) => n !== nazev) : [...vybrani, nazev]);
  };
  const nejvetsi = () => onZmena(seznam.filter((o) => o.litry > 0).slice(0, POCET_NEJVETSICH).map((o) => o.nazev));

  return (
    <div className="space-y-2" data-testid="podil-vyber">
      <label className="relative block">
        <span className="sr-only">Hledat odběratele</span>
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
        <input
          type="search"
          className="input !pl-9"
          placeholder="Hledat odběratele (např. lokalka)"
          value={dotaz}
          onChange={(e) => setDotaz(e.target.value)}
          data-testid="podil-hledat"
        />
      </label>

      <div
        className="flex flex-wrap items-center gap-1.5 max-h-44 overflow-y-auto scrollbar-thin py-0.5"
        role="group"
        aria-label="Odběratelé k výběru"
        data-testid="podil-chipy"
      >
        {nabidka.map((o) => {
          const zahrnuje = sloucena?.get(o.nazev);
          const aktivni = vybraniSada.has(o.nazev);
          return (
            <button
              key={o.nazev}
              type="button"
              onClick={() => prepni(o.nazev)}
              aria-pressed={aktivni}
              title={`${o.litry > 0 ? `${hlText(o.litry)} za 12 měsíců` : 'za 12 měsíců nic'}${zahrnuje?.length ? ` · včetně: ${zahrnuje.join(', ')}` : ''}`}
              className={`${aktivni ? 'btn-amber' : 'btn-ghost'} !rounded-full !px-3 !py-1 text-xs shrink-0`}
            >
              {o.nazev}
            </button>
          );
        })}
        {nabidka.length === 0 && <p className="text-xs font-semibold text-neutral-600 px-1">Nikoho takového nenacházím.</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost btn-sm tap" onClick={nejvetsi} data-testid="podil-nejvetsi">
          Největších {POCET_NEJVETSICH}
        </button>
        <button type="button" className="btn-ghost btn-sm tap" onClick={() => onZmena([])} disabled={vybrani.length === 0} data-testid="podil-zrusit">
          Zrušit výběr
        </button>
        <span className="text-udaj font-bold text-neutral-500" data-testid="podil-pocet">
          Vybráno {vybrani.length} z {seznam.length}
        </span>
      </div>
    </div>
  );
}
