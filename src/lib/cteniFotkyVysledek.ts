// 📷 Co appka udělá s odpovědí čtení fotky objednávky (funkce parse-order-image).
// ---------------------------------------------------------------------------
// 30. 11. 2026, majitel poslal snímek „Načíst objednávku z fotky": „Čtení z fotky
// selhalo: HTTP 502: Gemini nepřečetl fotku (ani po opakování)". Z té věty nešlo
// poznat, co se stalo, podrobnosti ze serveru appka zahodila a nikam se
// nezapsaly — příčinu nešlo dohledat ani zpětně. A když fotku přečetla jen
// záloha, okno to neřeklo vůbec (upozornění mělo jen čtení z WhatsAppu).
//
// Tady jsou čisté funkce, které z odpovědi serveru udělají:
//   • větu pro uživatele a krátké podrobnosti (kdo co vrátil, jak dlouho to trvalo),
//   • text do hlášení chyb appky (tabulka app_errors) — bez obsahu fotky i objednávky,
//   • upozornění, že fotku četla záloha a řádky se mají zkontrolovat.

export type SelhaniCteni = {
  /** Věta pro uživatele: co se stalo a co s tím. */
  zprava: string;
  /** Kdo co vrátil a jak dlouho to trvalo — malým písmem pod chybou; `null`, když server nic neřekl. */
  podrobnosti: string | null;
  /** Text do hlášení chyb appky. */
  hlaseni: string;
};

export type ZalozniCteni = {
  /** Upozornění pro uživatele nad položkami. */
  upozorneni: string;
  /** Text do hlášení chyb appky (ať je vidět, jak často důkladné čtení nevyjde a proč). */
  hlaseni: string;
};

/**
 * Tělo odpovědi serveru. Může to být i něco jiného než objekt (číslo, text, pole) —
 * čte se proto jen přes `?.` a každá hodnota se před použitím ověřuje
 * (`neprazdny`, `sekundy`, `=== true`), takže z cizího tvaru nevznikne nic.
 */
type Telo = Record<string, unknown> | null | undefined;

function rozloz(text: string): Telo {
  try {
    return JSON.parse(text) as Telo;
  } catch {
    return null;
  }
}

const neprazdny = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** „58 s" z milisekund; `null`, když server čas neposlal. */
function sekundy(ms: unknown): string | null {
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? `${Math.round(ms / 1000)} s` : null;
}

function podrobnostiZ(telo: Telo): string | null {
  const casti = [neprazdny(telo?._souhrn), sekundy(telo?._trvalo_ms)].filter((x): x is string => x !== null);
  return casti.length > 0 ? casti.join(' · ') : null;
}

/** Server volání ukončil dřív, než čtení doběhlo (limit času nebo paměti funkce). */
const KOD_UKONCENO = 546;

/** Odpověď funkce se stavem jiným než 200 → věta, podrobnosti a text do hlášení. */
export function selhaniCteniFotky(status: number, respText: string): SelhaniCteni {
  const telo = rozloz(respText);
  const zeServeru = neprazdny(telo?.error);
  const surovy = respText.trim().slice(0, 200);
  const zprava = zeServeru
    ?? (status === KOD_UKONCENO
      ? 'Server čtení ukončil dřív, než doběhlo. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.'
      : `Server vrátil chybu ${status}${surovy ? `: ${surovy}` : ''}.`);
  const podrobnosti = podrobnostiZ(telo);
  return {
    zprava,
    podrobnosti,
    hlaseni: `Čtení fotky objednávky: HTTP ${status} — ${zprava}${podrobnosti ? ` | ${podrobnosti}` : ''}`,
  };
}

const ZKONTROLUJ = 'Zkontroluj každý řádek proti fotce; když toho nesedí víc, dej u fotky „Oříznout“ jen na řádky objednávky — přečte se znovu.';

const UPOZORNENI: Record<string, string> = {
  rychle: `Fotku četlo jen rychlé čtení — důkladné to do minuty nestihlo. ${ZKONTROLUJ}`,
  prepis: `Fotku se nepodařilo přečíst přímo — položky jsou z jejího strojového přepisu. ${ZKONTROLUJ}`,
};
const UPOZORNENI_OBECNE = `Fotku četla záložní AI — důkladné čtení nevyšlo. ${ZKONTROLUJ}`;

/**
 * Přečtená fotka: `null`, když ji četlo důkladné čtení; jinak upozornění pro
 * uživatele a text do hlášení (který model četl, jak, a proč důkladné nevyšlo).
 */
export function zalozniCteniFotky(data: unknown): ZalozniCteni | null {
  const telo = data as Telo;
  if (telo?._zalozni !== true) return null;
  const cetl = telo._cetl as Telo;
  const zpusob = neprazdny(cetl?.zpusob);
  const model = neprazdny(cetl?.model);
  const kdo = [zpusob, model].filter((x): x is string => x !== null).join(', ');
  const podrobnosti = podrobnostiZ(telo);
  return {
    upozorneni: (zpusob && Object.prototype.hasOwnProperty.call(UPOZORNENI, zpusob) ? UPOZORNENI[zpusob] : null) ?? UPOZORNENI_OBECNE,
    hlaseni: `Čtení fotky objednávky: četla záloha${kdo ? ` (${kdo})` : ''}${podrobnosti ? ` | ${podrobnosti}` : ''}`,
  };
}

/**
 * Typ obrázku z data-URL („data:image/png;base64,…" → „image/png"). Fotka po
 * oříznutí je vždy JPEG, ať byl původní soubor cokoliv — serveru se má říct,
 * co se mu opravdu posílá, ne typ původního souboru.
 */
export function typObrazkuZDataUrl(dataUrl: string, vychozi = 'image/jpeg'): string {
  const m = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)[;,]/i.exec(dataUrl);
  return m ? m[1].toLowerCase() : vychozi;
}
