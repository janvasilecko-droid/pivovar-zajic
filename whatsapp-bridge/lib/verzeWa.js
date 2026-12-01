/**
 * 🔢 Verze klienta, kterou most hlásí WhatsAppu.
 *
 * Z provozu 1. 12. 2026: v appce dlaždice „WhatsApp nechodí !". Most se od
 * 1:14 ráno točil ve smyčce — každé připojení WhatsApp do pár vteřin zavřel,
 * po pěti pokusech se proces ukončil, Render ho nahodil a tak pořád dokola.
 * Do databáze se přitom nezapsal žádný důvod a appka radila „naskenuj QR",
 * což by nepomohlo.
 *
 * Zkouška nanečisto (čerstvé, nikdy nespárované údaje vytvořené v paměti —
 * žádná session majitele) ukázala proč: knihovna Baileys 6.7.24 hlásí verzi
 * WhatsApp Web 2.3000.1043857760 a WhatsApp ji odmítá kódem 405. S verzí,
 * kterou ten den rozdával web.whatsapp.com (2.3000.1056658690), spojení
 * prošlo a WhatsApp nabídl QR. Novější vydání knihovny by nepomohlo — i její
 * hlavní větev měla tentýž den stejnou, odmítanou verzi.
 *
 * Most si proto verzi zjišťuje při KAŽDÉM připojení tam, kde ji bere
 * skutečný WhatsApp Web: v souboru sw.js (pole "client_revision"). Když to
 * nejde (výpadek sítě, změna formátu), vezme novější z dvojice „naposledy
 * ověřená verze" (níž) a „verze zabudovaná v knihovně".
 *
 * Nehádá se: z webu se bere jen číslo, které tam opravdu je, a jen když není
 * starší než to, co už most zná — starší verzi WhatsApp tím spíš odmítne.
 */

/** Odkud verzi bere WhatsApp Web sám. */
export const ADRESA_SW = 'https://web.whatsapp.com/sw.js';

/**
 * Naposledy ověřená verze: 1. 12. 2026 ji WhatsApp přijal (zkouška nanečisto).
 * Záloha pro chvíli, kdy se verze z webu zjistit nedá. Až zestárne, most to
 * pozná podle kódu 405 a napíše to do tepu — pak sem patří novější číslo.
 */
export const OVERENA_VERZE = Object.freeze([2, 3000, 1056658690]);

/** Jak dlouho se čeká na odpověď webu. Připojení se kvůli tomu nesmí zaseknout. */
export const LIMIT_MS = 8000;

/** Je to verze ve tvaru [2, 3000, 1056658690]? */
export function jeVerze(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => Number.isSafeInteger(n) && n >= 0);
}

/** -1 když je `a` starší než `b`, 1 když novější, 0 když jsou stejné. */
export function porovnejVerze(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** „2.3000.1056658690" — do logu a do poznámky v tepu. */
export function verzeText(v) {
  return jeVerze(v) ? v.join('.') : '';
}

/**
 * Číslo sestavení ze souboru sw.js. V souboru je uvnitř řetězce, takže
 * uvozovky bývají se zpětným lomítkem: \"client_revision\":1056658690.
 * `null` = v textu není (jiná stránka, chybová odpověď, změna formátu).
 */
export function revizeZeSw(text) {
  const m = /\\?"client_revision\\?"\s*:\s*(\d{1,15})(?!\d)/.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

/**
 * Stáhne sw.js. Záměrně bez hlavičky prohlížeče: s ní WhatsApp chce i další
 * hlavičky skutečného prohlížeče a jinak vrací chybu 400 (změřeno 1. 12. 2026).
 */
export async function nactiSw({ fetchImpl = fetch, limitMs = LIMIT_MS } = {}) {
  const odpoved = await fetchImpl(ADRESA_SW, {
    signal: AbortSignal.timeout(limitMs),
    headers: { accept: '*/*' },
  });
  if (!odpoved.ok) throw new Error(`HTTP ${odpoved.status}`);
  return await odpoved.text();
}

/**
 * Kterou verzi má most WhatsAppu ohlásit.
 *
 * @param {object} [o]
 * @param {() => Promise<string>} [o.nacti]  vrátí text sw.js (v testech napodobenina)
 * @param {number[]} [o.knihovni]            verze zabudovaná v knihovně
 * @param {number[]} [o.overena]             naposledy ověřená verze
 * @returns {Promise<{version: number[]|null, zdroj: 'web'|'zaloha', proc: string}>}
 *   `version: null` jen když není známá žádná verze — pak rozhodne knihovna sama.
 *   Nikdy nevyhazuje chybu: připojení na zjištění verze nesmí spadnout.
 */
export async function zjistiVerziWa({ nacti = nactiSw, knihovni, overena = OVERENA_VERZE } = {}) {
  const zname = [overena, knihovni].filter(jeVerze);
  const zaloha = zname.length ? zname.reduce((a, b) => (porovnejVerze(a, b) >= 0 ? a : b)) : null;

  let proc;
  try {
    const revize = revizeZeSw(await nacti());
    if (revize === null) {
      proc = 've stránce WhatsApp Web není číslo verze';
    } else {
      // V sw.js je jen číslo sestavení; začátek „2.3000" má WhatsApp Web léta
      // stejný (stejně to skládá i knihovna ve fetchLatestWaWebVersion).
      const zWebu = [2, 3000, revize];
      if (zaloha && porovnejVerze(zWebu, zaloha) < 0) {
        proc = `web hlásí starší verzi (${verzeText(zWebu)}), než most zná`;
      } else {
        return { version: zWebu, zdroj: 'web', proc: '' };
      }
    }
  } catch (e) {
    proc = `verzi z webu se nepodařilo zjistit (${e?.name === 'TimeoutError' ? 'web neodpověděl včas' : e?.message || e})`;
  }
  // Kopie: `OVERENA_VERZE` je zmrazená a knihovna dostává pole, se kterým si smí dělat, co chce.
  return { version: zaloha ? [...zaloha] : null, zdroj: 'zaloha', proc };
}
