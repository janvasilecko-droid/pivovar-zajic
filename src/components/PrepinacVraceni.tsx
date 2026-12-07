// ↩️ Přepínač „vrátit na sklad" u jednoho řádku výdeje (Fasování, Prodejna, Personál, Odpis).
// Majitel 7. 12. 2026: v jednom uložení fasovat i vracet — každý řádek má vlastní přepínač
// (lib/vraceniRadku.ts). Vrácený řádek je modrý a značí se jako „Vrací se"; fasovaný zůstává
// jako dřív. Nápis nese vždy text (ne jen ikonu) a stav říká i `aria-pressed`.
type Props = {
  /** Vrací se řádek na sklad? */
  vraci: boolean;
  onPrepni: () => void;
};

export function PrepinacVraceni({ vraci, onPrepni }: Props) {
  return (
    <button
      type="button"
      aria-pressed={vraci}
      onClick={onPrepni}
      className="btn-ghost !px-3 !text-xs !rounded shrink-0 aria-pressed:bg-sky-700 aria-pressed:text-white aria-pressed:border-sky-700 aria-pressed:hover:bg-sky-600"
    >
      ↩ {vraci ? 'Vrací se' : 'Vrátit'}
    </button>
  );
}

/**
 * Věta pod zaškrtávátkem „Odfasovat vše": co se při uložení stane se skladem, když se vrací všechno
 * nebo jen část řádků. U samého fasování nic (výchozí stav nepotřebuje vysvětlení).
 */
export function HintSmeru({ smer }: { smer: 'vydej' | 'vraceni' | 'smes' }) {
  if (smer === 'vydej') return null;
  return (
    <div className="mt-2">
      <span className="inline-block text-[11px] font-bold text-sky-900 bg-sky-50 border border-sky-300 rounded px-2 py-1">
        {smer === 'vraceni'
          ? 'Zapíše se záporný řádek — kusy se vrátí na sklad.'
          : 'Vrací se jen řádky označené „Vrací se“ (modře) — ostatní se fasují. Před uložením se zeptám.'}
      </span>
    </div>
  );
}
