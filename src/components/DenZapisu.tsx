// 📅 Den zápisu — pole s datem, den slovy a výrazné „zpětně".
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „Když dávám fasování, dej tam možnost rovnou změnit
// datum, například ať můžu fasování napsat zpětně." Tenhle řádek je proto
// i v okně, kde se píšou kusy (KrokoveZadavani, `zmenaDne`), nejen ve
// formuláři — obě pole drží stejný den.
//
// Je to obyčejné systémové pole s datem: na telefonu otevře kalendář
// telefonu a funguje i na starém Androidu (žádné showPicker, to umí až
// Chrome 99 — viz docs/starsi-telefony.md).
//
// Jiný den než dnešek je vidět NAHLAS (žlutě „Zapisuješ zpětně", červeně den,
// který teprve bude) a vedle je „Dnes". Den totiž po uložení ve formuláři
// zůstává, a nenápadné staré datum by další zápis poslalo na špatný den.
import { CalendarDays } from 'lucide-react';
import { popisDne } from '../lib/denZapisu';
import { platnyDen } from '../lib/zapisPoDnech';

type Props = {
  /** id pole — formulář i okno jsou na stránce zároveň, každé musí mít své. */
  id: string;
  /** Den zápisu (YYYY-MM-DD). */
  den: string;
  /** Dnešek podle pivovaru (businessDateISO). */
  dnes: string;
  zmen: (den: string) => void;
  /** Měsíc toho dne je už napočítaný — appka se před uložením zeptá. */
  uzamceno?: boolean;
  /**
   * Řádek v okně s kusy. Okno je uvnitř formuláře, takže Enter v poli s datem
   * by formulář odeslal — a výdej by se uložil dřív, než je dopsaný.
   */
  vOkne?: boolean;
  /** Věta pod polem, dokud je vybraný dnešek (ve formuláři: čeho se den týká). */
  napoveda?: string;
};

// Jen odstíny, které mají v tmavém režimu vlastní hodnotu (proměnné v index.css)
// — tmavý režim se pak přebarví sám, bez tříd `dark:`.
const BARVY = {
  dnes: 'border-neutral-200 bg-neutral-50',
  zpetne: 'border-amber-300 bg-amber-50',
  dopredu: 'border-rose-300 bg-rose-50',
} as const;

export function DenZapisu({ id, den, dnes, zmen, uzamceno = false, vOkne = false, napoveda }: Props) {
  const popis = popisDne(den, dnes);
  const vztah = popis?.vztah ?? 'dopredu';
  return (
    <div className={`rounded border p-2 ${BARVY[vztah]}`} data-testid="den-zapisu" data-vztah={popis ? popis.vztah : 'neplatny'}>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="label !mb-0 shrink-0 inline-flex items-center gap-1">
          <CalendarDays size={16} aria-hidden="true" /> Datum
        </label>
        <input
          id={id}
          type="date"
          className="input min-w-0 flex-1"
          value={den}
          // Prázdné pole (smazané datum) se nepřebírá — výdej bez dne uložit nejde
          // a den by se pak musel hádat. Pole se vrátí na poslední platný den.
          onChange={(e) => { const novy = platnyDen(e.target.value); if (novy) zmen(novy); }}
          onKeyDown={vOkne ? (e) => { if (e.key === 'Enter') e.preventDefault(); } : undefined}
        />
        {popis?.vztah !== 'dnes' && (
          <button type="button" className="btn-secondary !flex-none !px-3" onClick={() => zmen(dnes)} title="Vrátit datum na dnešek">
            Dnes
          </button>
        )}
      </div>
      {/* V okně s kusy se dnešek dál nepopisuje — je to běžný stav a každý řádek
          navíc posouvá pole s počtem níž pod klávesnici. Jiný den se píše vždy. */}
      {!(vOkne && popis?.vztah === 'dnes') && (
        <p className="mt-1 text-xs font-bold" role="status">
          {!popis && <span className="text-rose-800">Zadej platné datum.</span>}
          {popis?.vztah === 'dnes' && (
            <span className="text-neutral-600">{popis.text} · dnes{napoveda ? ` — ${napoveda}` : ''}</span>
          )}
          {popis?.vztah === 'zpetne' && (
            <span className="text-amber-950">Zapisuješ zpětně: <span className="font-black">{popis.text}</span> ({popis.kdy}).</span>
          )}
          {popis?.vztah === 'dopredu' && (
            <span className="text-rose-800">Pozor, tenhle den teprve bude: <span className="font-black">{popis.text}</span> ({popis.kdy}).</span>
          )}
        </p>
      )}
      {uzamceno && popis && (
        <p className="mt-1 text-xs font-bold text-amber-950">
          Měsíc {Number(den.slice(5, 7))}/{den.slice(0, 4)} je už napočítaný — před uložením se appka zeptá.
        </p>
      )}
    </div>
  );
}
