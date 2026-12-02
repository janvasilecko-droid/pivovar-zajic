// 🧮 Číselné pole, ve kterém jde i počítat: „58+17×12+2" → 264.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026 k inventuře: „ať nemusím zvlášť na kalkulačku, ale můžu
// to zadat do inventury a rovnou se to spočítá… primárně ať můžu zadávat
// číslo, ale pokud bude pivo na 2 místech, zmáčknu plus a přičte se to
// k prvnímu číslu… i násobení nebo dělení, 12x7, 100/3".
//
// Píše se jako dřív — obyčejné číslo se chová stejně. Číselná klávesnice
// telefonu ale znaménka nemá, proto se při psaní NAD polem ukáže lišta
// + − × ÷ = (nad, protože pod polem bývá klávesnice). Znaménko jde vždy na
// konec čísla, i když je pole celé označené. Výsledek se ukazuje hned
// („= 264") a do inventury jde rovnou výsledek; po opuštění pole zůstane
// v poli číslo a pod ním malým písmem výpočet, ze kterého vzniklo.
// Co spočítat nejde, se neuloží: pole se vrátí na poslední platné číslo
// a řekne proč. Výpočet sám: lib/vypocetPole.ts (žádné eval).
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { normalizujCislo } from '../lib/cisloVstup';
import { cisloDoPole, cisloKUkazani, jeVypocet, pridejZnamenko, spocitejPole, type VysledekVypoctu } from '../lib/vypocetPole';

type Props = {
  /** Uložené číslo (řetězec jako dřív: „58", „2.5", ""). */
  value: string;
  /** Dostane vždy jen číslo (nebo "") — nikdy rozepsaný výpočet. */
  onZmena: (hodnota: string) => void;
  /** Třídy vlastního pole (šířka, písmo…). */
  className?: string;
  /** Třídy obalu (u pole přes celou šířku třeba „block w-full min-w-0"). */
  obalClassName?: string;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  title?: string;
  inputRef?: RefObject<HTMLInputElement>;
  /** Enter — nejdřív se výpočet dopočítá, pak tohle (např. „Potvrdit a další"). */
  onEnter?: () => void;
  /** Klepnutím do pole se označí celé číslo (přepíše se psaním). */
  vybratPriKlepnuti?: boolean;
};

type Znamenko = '+' | '−' | '×' | '÷';
/** Kolik místa nahoře zabere lepivá horní lišta appky (px) — lišta výpočtu pod ni nesmí. */
const HORNI_LISTA_APPKY = 64;
const ZNAMENKA: { z: Znamenko; nazev: string }[] = [
  { z: '+', nazev: 'Přičíst' },
  { z: '−', nazev: 'Odečíst' },
  { z: '×', nazev: 'Krát' },
  { z: '÷', nazev: 'Děleno' },
];

/**
 * Kam se lišta smí kreslit: obrazovka zúžená o předky, kteří obsah ořezávají
 * (karta měsíční inventury má overflow-hidden — lišta u kraje by se usekla).
 */
function oblastBezOrezu(el: HTMLElement): { left: number; right: number; top: number; bottom: number } {
  const oblast = { left: 0, right: window.innerWidth, top: 0, bottom: window.visualViewport ? window.visualViewport.height : window.innerHeight };
  let rodic = el.parentElement;
  while (rodic && rodic !== document.body) {
    const styl = window.getComputedStyle(rodic);
    if (/(hidden|auto|scroll|clip)/.test(`${styl.overflow}${styl.overflowX}${styl.overflowY}`)) {
      const r = rodic.getBoundingClientRect();
      oblast.left = Math.max(oblast.left, r.left);
      oblast.right = Math.min(oblast.right, r.right);
      oblast.top = Math.max(oblast.top, r.top);
      oblast.bottom = Math.min(oblast.bottom, r.bottom);
    }
    rodic = rodic.parentElement;
  }
  return oblast;
}

/** Číselná hodnota toho, co je v poli (výpočet i rozepsaný výpočet), jinak null. */
function hodnotaTextu(r: VysledekVypoctu): number | null {
  return r.stav === 'cislo' || r.stav === 'vypocet' || r.stav === 'nedopsane' ? r.hodnota : null;
}

export default function PoleSVypoctem({
  value, onZmena, className = 'input', obalClassName = 'relative inline-block', placeholder, id, ariaLabel, title,
  inputRef, onEnter, vybratPriKlepnuti,
}: Props) {
  const vlastniRef = useRef<HTMLInputElement>(null);
  const pole = inputRef ?? vlastniRef;
  const obal = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(value ?? '');
  const [zamereno, setZamereno] = useState(false);
  /** Výpočet, ze kterého vzniklo číslo v poli (ukáže se pod polem). */
  const [vzorec, setVzorec] = useState<string | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [levo, setLevo] = useState<number | null>(null);
  /** Lišta pod polem — když nad ním není místo (pole u horního okraje obrazovky). */
  const [dole, setDole] = useState(false);

  // Číslo změněné zvenku (±1, načtení z databáze, sčítadlo…) přepíše pole —
  // ale ne, když jen potvrzuje to, co v poli je (výsledek rozepsaného výpočtu
  // nebo „1," proti uloženému „1.").
  useEffect(() => {
    const zvenku = value ?? '';
    const ted = hodnotaTextu(spocitejPole(text));
    const nova = zvenku.trim() === '' ? null : Number(zvenku);
    const stejne = (ted === null && nova === null && text.trim() === '') || (ted !== null && nova !== null && ted === nova);
    if (!stejne) {
      setText(zvenku);
      setVzorec(null);
      setChyba(null);
    }
    // Schválně jen na změnu hodnoty zvenku — psaní do pole ji nevolá.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function zapis(novy: string) {
    setText(novy);
    setChyba(null);
    setVzorec(null);
    const r = spocitejPole(novy);
    if (r.stav === 'prazdne') onZmena('');
    else if (r.stav === 'cislo') onZmena(normalizujCislo(novy, true));
    else if (r.stav === 'vypocet' || r.stav === 'nedopsane') onZmena(cisloDoPole(r.hodnota));
    // Chyba: neposílá se nic — v inventuře zůstává poslední platné číslo.
  }

  /** Dopočítá výpočet do čísla (Enter, „=", opuštění pole). False = nešlo spočítat. */
  function dopocitej(): boolean {
    const r = spocitejPole(text);
    if (r.stav === 'vypocet' || r.stav === 'nedopsane') {
      const cislo = cisloDoPole(r.hodnota);
      setVzorec(text.trim());
      setText(cislo);
      onZmena(cislo);
    } else if (r.stav === 'chyba') {
      const zustava = value && value.trim() !== '' ? value : 'prázdné';
      setChyba(`„${text.trim()}" — ${r.duvod} Zůstává ${zustava}.`);
      setText(value ?? '');
      return false;
    }
    return true;
  }

  function naKonec() {
    const el = pole.current;
    if (!el) return;
    el.focus();
    const delka = el.value.length;
    try { el.setSelectionRange(delka, delka); } catch { /* starší prohlížeč */ }
  }

  function znamenko(z: Znamenko) {
    zapis(pridejZnamenko(text, z));
    // Kurzor za znaménko — po překreslení, ať je vidět, kam se píše dál.
    requestAnimationFrame(naKonec);
  }

  // Lišta se drží uvnitř obrazovky: do stran (pole u okraje by ji uřízlo)
  // a nahoru — nad polem, dokud je tam místo (pod polem bývá klávesnice);
  // u pole těsně pod horní lištou appky jde pod pole.
  useLayoutEffect(() => {
    if (!zamereno || !obal.current || !lista.current || !pole.current) return;
    const o = obal.current.getBoundingClientRect();
    const p = pole.current.getBoundingClientRect();
    const sirka = lista.current.offsetWidth;
    const vyska = lista.current.offsetHeight;
    const oblast = oblastBezOrezu(obal.current);
    const okraj = 6;
    const idealne = p.left + p.width / 2 - sirka / 2;
    const vlevo = Math.max(oblast.left + okraj, Math.min(idealne, oblast.right - okraj - sirka));
    setLevo(vlevo - o.left);
    const nahore = p.top - Math.max(oblast.top, HORNI_LISTA_APPKY);
    const dolu = oblast.bottom - p.bottom;
    setDole(nahore < vyska + 8 && dolu > nahore);
  }, [zamereno, text, pole]);

  const r = spocitejPole(text);
  const pocita = jeVypocet(text);
  // Celý výpočet i s výsledkem — úzké pole (měsíční inventura) ukáže jen konec textu.
  const vysledek = !pocita
    ? null
    : r.stav === 'vypocet' ? `= ${cisloKUkazani(r.hodnota)}`
      : r.stav === 'nedopsane' ? `= ${cisloKUkazani(r.hodnota)} …`
        : r.stav === 'chyba' ? r.duvod : null;

  return (
    <div ref={obal} className={obalClassName}>
      {zamereno && (
        <div
          ref={lista}
          role="group"
          aria-label="Počítání v poli"
          data-testid="lista-vypoctu"
          data-poloha={dole ? 'pod' : 'nad'}
          className={`absolute ${dole ? 'top-full mt-1.5' : 'bottom-full mb-1.5'} z-40 rounded-xl bg-white shadow-lg ring-1 ring-neutral-300 p-1 text-left`}
          style={{ left: levo ?? 0, visibility: levo === null ? 'hidden' : 'visible' }}
        >
          {vysledek && (
            <p className="px-1.5 pb-1 text-sm tabular-nums break-words leading-snug">
              <span className="font-semibold text-neutral-600">{text.trim()}</span>{' '}
              <span data-testid="nahled-vypoctu" className={`font-black ${r.stav === 'chyba' ? 'text-rose-700' : 'text-neutral-900'}`}>{vysledek}</span>
            </p>
          )}
          <div className="flex gap-1">
            {ZNAMENKA.map(({ z, nazev }) => (
              <button
                key={z}
                type="button"
                tabIndex={-1}
                title={nazev}
                className="btn-pocet !min-h-[44px]"
                // Pole nesmí ztratit kurzor (klávesnice by zmizela a výpočet by se uzavřel).
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => znamenko(z)}
              >
                {z}
              </button>
            ))}
            <button
              type="button"
              tabIndex={-1}
              title="Spočítat"
              className="btn-pocet !min-h-[44px]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { dopocitej(); requestAnimationFrame(naKonec); }}
            >
              =
            </button>
          </div>
        </div>
      )}
      <input
        ref={pole}
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        title={title ?? 'Číslo, nebo výpočet: 58+17×12+2, 12x7, 100/3'}
        value={text}
        placeholder={placeholder}
        className={`${className}${chyba ? ' !border-rose-500' : ''}`}
        onChange={(e) => zapis(e.target.value)}
        onFocus={(e) => {
          setZamereno(true);
          setLevo(null);
          if (vybratPriKlepnuti) e.currentTarget.select();
        }}
        onBlur={(e) => {
          // Klepnutí na tlačítko lišty pole neopouští (viz onMouseDown výš);
          // kdyby přece, výpočet se nesmí uzavřít uprostřed psaní.
          if (lista.current && e.relatedTarget instanceof Node && lista.current.contains(e.relatedTarget)) return;
          setZamereno(false);
          dopocitej();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Výpočet, který nejde spočítat, se nepotvrdí (a neskočí se na další položku).
            if (dopocitej()) onEnter?.();
          }
        }}
      />
      {(vzorec || chyba) && (
        <p
          data-testid={chyba ? 'chyba-vypoctu' : 'vzorec-vypoctu'}
          className={`mt-0.5 text-udaj font-bold leading-tight break-words ${chyba ? 'text-rose-700' : 'text-neutral-500'}`}
        >
          {chyba ?? `z ${vzorec}`}
        </p>
      )}
    </div>
  );
}
