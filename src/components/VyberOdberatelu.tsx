// ☑️ Výběr víc odběratelů klepnutím — pro Statistika → Odběratelé → Podíl z celku.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů na statistiku lahví atd." a po zkoušce na telefonu: „ať to
// můžu líp naklikávat, ten scroller se blbě na telefonu posouvá". První verze měla chipy v okně s vlastním posuvníkem
// (max-h + overflow-y) — na telefonu se prst v něm zasekával: stránka se nehýbala a seznam taky ne.
//
// Teď žádný vnitřní posuvník není:
//  • nahoře jsou VYBRANÍ (vždycky vidět, klepnutím se odeberou) — kdo je vybraný, se nehledá v dlouhém seznamu;
//  • pod tím hledání (bez háčků) a odběratelé jako chipy od největšího odběru; hned je vidět dvanáct největších, ostatní
//    za tlačítkem „Ukázat všechny" — seznam se rozbalí do stránky a posouvá se s ní jako všechno ostatní;
//  • při hledání se ukážou všechny nalezené (není co skrývat).
// Pořadí chipů se při klepnutí nemění — co člověk právě stiskl, neuteče z prstu. Lupa je vedle pole, ne přes ně: pole
// v hustém zobrazení (Nastavení → Vzhled → S / XS) má vodorovné odsazení vynucené stylem a lupa by se kreslila přes text.
import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { hledejOdberatele, type OdberatelVeVyberu } from '../lib/statistikaOdberatele';

/** Kolik největších odběratelů vybere tlačítko „Největších 5". */
export const POCET_NEJVETSICH = 5;
/** Kolik odběratelů je vidět hned (od největšího odběru); ostatní za „Ukázat všechny". */
export const POCET_HNED = 12;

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
  const [vsichni, setVsichni] = useState(false);
  const vybraniSada = useMemo(() => new Set(vybrani), [vybrani]);
  const nalezeni = useMemo(() => hledejOdberatele(seznam, dotaz), [seznam, dotaz]);
  const hledam = dotaz.trim().length > 0;
  const ukazani = hledam || vsichni ? nalezeni : nalezeni.slice(0, POCET_HNED);
  const lzeRozbalit = !hledam && nalezeni.length > POCET_HNED;

  const prepni = (nazev: string) => {
    onZmena(vybraniSada.has(nazev) ? vybrani.filter((n) => n !== nazev) : [...vybrani, nazev]);
  };
  const nejvetsi = () => onZmena(seznam.filter((o) => o.litry > 0).slice(0, POCET_NEJVETSICH).map((o) => o.nazev));
  const popisek = (nazev: string, litry: number) => {
    const zahrnuje = sloucena?.get(nazev);
    return `${litry > 0 ? `${hlText(litry)} za 12 měsíců` : 'za 12 měsíců nic'}${zahrnuje?.length ? ` · včetně: ${zahrnuje.join(', ')}` : ''}`;
  };
  const litryPodle = useMemo(() => new Map(seznam.map((o) => [o.nazev, o.litry])), [seznam]);

  return (
    <div className="space-y-3" data-testid="podil-vyber">
      <div data-testid="podil-vybrani">
        <div className="text-udaj font-black uppercase tracking-wider text-neutral-500 mb-1">Vybraní</div>
        {vybrani.length === 0 ? (
          <p className="text-xs font-semibold text-neutral-600" data-testid="podil-nikdo">Zatím nikdo — klepni na odběratele níž.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Vybraní odběratelé">
            {vybrani.map((nazev) => (
              <button
                key={nazev}
                type="button"
                onClick={() => prepni(nazev)}
                aria-label={`Odebrat ${nazev}`}
                title={popisek(nazev, litryPodle.get(nazev) ?? 0)}
                className="btn-amber !rounded-full !pl-3 !pr-2 !py-1 text-xs !gap-1"
              >
                {nazev}
                <X size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      <label className="flex items-center gap-2">
        <span className="sr-only">Hledat odběratele</span>
        <Search size={18} className="shrink-0 text-neutral-400" aria-hidden="true" />
        <input
          type="search"
          className="input flex-1 min-w-0"
          placeholder="Hledat odběratele (např. lokalka)"
          value={dotaz}
          onChange={(e) => setDotaz(e.target.value)}
          data-testid="podil-hledat"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Odběratelé k výběru" data-testid="podil-chipy">
        {ukazani.map((o) => {
          const aktivni = vybraniSada.has(o.nazev);
          return (
            <button
              key={o.nazev}
              type="button"
              onClick={() => prepni(o.nazev)}
              aria-pressed={aktivni}
              title={popisek(o.nazev, o.litry)}
              className={`${aktivni ? 'btn-amber' : 'btn-ghost'} !rounded-full !px-3 !py-1 text-xs`}
            >
              {o.nazev}
            </button>
          );
        })}
        {nalezeni.length === 0 && <p className="text-xs font-semibold text-neutral-600 px-1">Nikoho takového nenacházím.</p>}
      </div>

      {lzeRozbalit && (
        <button type="button" className="btn-ghost btn-sm tap" aria-expanded={vsichni} onClick={() => setVsichni((v) => !v)} data-testid="podil-vsichni">
          {vsichni ? 'Ukázat méně' : `Ukázat všechny (${seznam.length})`}
        </button>
      )}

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
