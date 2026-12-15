// ☑️ Výběr víc odběratelů klepnutím — pro Statistika → Odběratelé → Podíl z celku.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů na statistiku lahví atd." a po zkoušce na telefonu (dvakrát, se
// snímkem): „ten sroller se blbě na telefonu posouvá, ať se dostanu ke všem odběratelům, vymysli to nějak líp na telefon".
// První verze měla chipy v okně s vlastním posuvníkem (max-h + overflow-y) — prst se v něm zasekával: stránka se nehýbala
// a seznam taky.
//
// Teď žádný vnitřní posuvník není a nic nad seznamem se při klepnutí nehýbe:
//  • nad seznamem je jen hledání (bez háčků), „Největších 5 / Zrušit výběr" a řádek „Vybráno N z M" s přepínačem
//    „Ukázat všechny" — všechno, co se při klepnutí na odběratele nemění (a přepínač je pořád na stejném místě, takže po
//    „Ukázat méně" stránka neuskočí jinam);
//  • seznam jsou chipy od největšího odběru: hned je vidět dvanáct největších, ostatní za přepínačem — seznam se rozbalí do
//    stránky a posouvá se s ní jako všechno ostatní; při hledání se ukážou všichni nalezení;
//  • vybraný odběratel je v seznamu zvýrazněný na svém místě. Jen kdo vybraný je a seznam ho právě neukazuje (sbalený seznam,
//    hledání), je v řádku „Vybraní mimo zobrazený seznam" POD seznamem — kdyby byli nahoře, každý nový řádek chipů by seznam posunul o půl
//    centimetru pod prstem a další klepnutí by trefilo jiného odběratele (změřeno při revizi: čtvrté klepnutí vypnulo jiný chip).
// Pořadí chipů se při klepnutí nemění a vybraný chip je stejně velký jako nevybraný (rámeček u obou, vybraný průhledný) —
// jinak by se řádek za ním po klepnutí o dva pixely přeskládal a rychlé další klepnutí by mohlo trefit sousedního odběratele. Lupa je vedle pole, ne přes ně: pole v hustém zobrazení (Nastavení → Vzhled → S / XS)
// mívalo vodorovné odsazení vynucené stylem a lupa by se kreslila přes text.
import { useEffect, useMemo, useRef, useState } from 'react';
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
  // Vybraní, které seznam právě neukazuje (sbalený seznam, hledání, odběratel, který už v seznamu není).
  const dalsiVybrani = useMemo(() => {
    const viditelni = new Set(ukazani.map((o) => o.nazev));
    return vybrani.filter((n) => !viditelni.has(n));
  }, [ukazani, vybrani]);

  // Odebraný chip i „Zrušit výběr“ zmizí / vypnou se — fokus z klávesnice nebo čtečky by spadl na začátek stránky. Po odebrání
  // přejde na dalšího vybraného v řádku, nezbyde-li nikdo, na „Největších 5“ (tlačítko, které tu je vždycky a nepřitahuje klávesnici).
  const mimoRef = useRef<HTMLDivElement>(null);
  const nejvetsiRef = useRef<HTMLButtonElement>(null);
  const [fokusPoOdebrani, setFokusPoOdebrani] = useState<number | null>(null);
  useEffect(() => {
    if (fokusPoOdebrani === null) return;
    const tlacitka = mimoRef.current?.querySelectorAll('button');
    if (tlacitka && tlacitka.length > 0) tlacitka[Math.min(fokusPoOdebrani, tlacitka.length - 1)].focus({ preventScroll: true });
    else nejvetsiRef.current?.focus({ preventScroll: true });
    setFokusPoOdebrani(null);
  }, [fokusPoOdebrani, dalsiVybrani]);

  const prepni = (nazev: string) => {
    onZmena(vybraniSada.has(nazev) ? vybrani.filter((n) => n !== nazev) : [...vybrani, nazev]);
  };
  const odeberDole = (nazev: string, index: number) => {
    prepni(nazev);
    setFokusPoOdebrani(index);
  };
  const zrusVyber = () => {
    onZmena([]);
    setFokusPoOdebrani(0);
  };
  const nejvetsi = () => onZmena(seznam.filter((o) => o.litry > 0).slice(0, POCET_NEJVETSICH).map((o) => o.nazev));
  const litryPodle = useMemo(() => new Map(seznam.map((o) => [o.nazev, o.litry])), [seznam]);
  const popisek = (nazev: string, litry: number) => {
    const zahrnuje = sloucena?.get(nazev);
    return `${litry > 0 ? `${hlText(litry)} za 12 měsíců` : 'za 12 měsíců nic'}${zahrnuje?.length ? ` · včetně: ${zahrnuje.join(', ')}` : ''}`;
  };

  return (
    <div className="space-y-3" data-testid="podil-vyber">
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

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" ref={nejvetsiRef} className="btn-ghost btn-sm tap" onClick={nejvetsi} data-testid="podil-nejvetsi">
          Největších {POCET_NEJVETSICH}
        </button>
        <button type="button" className="btn-ghost btn-sm tap" onClick={zrusVyber} disabled={vybrani.length === 0} data-testid="podil-zrusit">
          Zrušit výběr
        </button>
      </div>

      {/* Výšku řádku držíme i při hledání (přepínač zmizí), ať se seznam pod ním při psaní nehýbe. */}
      <div className={`flex items-center justify-between gap-2 ${seznam.length > POCET_HNED ? 'min-h-[44px]' : ''}`}>
        <span className="text-udaj font-bold text-neutral-500" role="status" data-testid="podil-pocet">
          Vybráno {vybrani.length} z {seznam.length}
        </span>
        {lzeRozbalit && (
          <button type="button" className="btn-ghost btn-sm tap" aria-expanded={vsichni} onClick={() => setVsichni((v) => !v)} data-testid="podil-vsichni">
            {vsichni ? 'Ukázat méně' : `Ukázat všechny (${seznam.length})`}
          </button>
        )}
      </div>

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
              className={`${aktivni ? 'btn-amber border border-transparent' : 'btn-ghost'} !rounded-full !px-3 !py-1 text-xs`}
            >
              {o.nazev}
            </button>
          );
        })}
        {nalezeni.length === 0 && <p className="text-xs font-semibold text-neutral-600 px-1">Nikoho takového nenacházím.</p>}
      </div>

      {dalsiVybrani.length > 0 && (
        <div data-testid="podil-vybrani">
          <div className="text-udaj font-black uppercase tracking-wider text-neutral-500 mb-1">Vybraní mimo zobrazený seznam</div>
          <div ref={mimoRef} className="flex flex-wrap items-center gap-2" role="group" aria-label="Vybraní odběratelé mimo zobrazený seznam">
            {dalsiVybrani.map((nazev, i) => (
              <button
                key={nazev}
                type="button"
                onClick={() => odeberDole(nazev, i)}
                title={popisek(nazev, litryPodle.get(nazev) ?? 0)}
                className="btn-amber !rounded-full !pl-3 !pr-2 !py-1 text-xs !gap-1"
              >
                <span className="sr-only">Odebrat </span>{nazev}
                <X size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
