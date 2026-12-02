// 📧 Nastavení „Odeslat e-mailem" u Exportu do Excelu a hlášky pro člověka.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „udělej tam tlačítko rovnou odeslat email, ať to
// nemusím ukládat, ale rovnou poslat na mail účetní a sobě".
//
// Sešit se posílá ze schránky majitele přes její poštovní server (SMTP,
// port 465 — Supabase nepouští 25 ani 587). Přihlašuje se „heslem pro
// aplikace", ne heslem ke schránce: u Gmailu ho jde kdykoli zrušit a nic
// jiného než poštu neodemkne. Nastavení i heslo leží v app_secrets (z
// prohlížeče nečitelné) — heslo se nikdy nevrací zpátky do appky.
//
// Čistá vrstva bez sítě (testy pod vitestem); posílá index.ts funkce
// posli-export.
import { jePlatnaAdresa } from './email-zprava.ts';
import type { SmtpChyba } from './smtp.ts';

export type NastaveniExportu = {
  /** Schránka, ze které se posílá (a kterou se přihlašuje). */
  odesilatel: string;
  /** Poštovní server (smtp.gmail.com, smtp.seznam.cz…). */
  server: string;
  port: number;
  /** Komu (účetní). */
  komu: string[];
  /** Kopie (majitel). */
  kopie: string[];
};

export const KLIC_NASTAVENI = 'EXPORT_EMAIL_NASTAVENI';
export const KLIC_HESLA = 'EXPORT_EMAIL_HESLO';
/** Jediný port, který Supabase na odchozí poštu pustí a kde je TLS od začátku. */
export const PORT_SMTP = 465;

/** Nejvíc adres v jednom poli — ochrana před rozesíláním na půl světa. */
export const MAX_ADRES = 5;

/** „a@b.cz, c@d.cz; e@f.cz" → seznam adres (malými písmeny, bez opakování). */
export function rozdelAdresy(text: string | string[] | null | undefined): string[] {
  const kusy = Array.isArray(text) ? text : String(text ?? '').split(/[,;\s]+/);
  const out: string[] = [];
  for (const k of kusy) {
    const a = String(k).trim().toLowerCase();
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

// Jen servery, u kterých je jisté, že na portu 465 přijímají přihlášení heslem
// pro aplikace. Jinde se nabídne „smtp.<doména>" a majitel ho může přepsat.
const ZNAME_SERVERY: Record<string, string> = {
  'gmail.com': 'smtp.gmail.com',
  'googlemail.com': 'smtp.gmail.com',
  'seznam.cz': 'smtp.seznam.cz',
  'email.cz': 'smtp.seznam.cz',
  'post.cz': 'smtp.seznam.cz',
  'spoluzaci.cz': 'smtp.seznam.cz',
};

/** Domény, které posílají jen přes port 587 — odsud tedy vůbec. */
const JEN_587 = ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.cz', 'icloud.com', 'me.com'];

/** Poštovní server podle domény schránky; neznámá doména → „smtp.<doména>" k přepsání. */
export function serverPodleAdresy(adresa: string): string {
  const domena = adresa.trim().toLowerCase().split('@')[1] ?? '';
  if (!domena) return '';
  return ZNAME_SERVERY[domena] ?? `smtp.${domena}`;
}

/** Schránka, ze které odsud poslat nejde (umí jen port 587). */
export function jenPort587(adresa: string): boolean {
  const domena = adresa.trim().toLowerCase().split('@')[1] ?? '';
  return JEN_587.includes(domena);
}

const jePlatnyServer = (s: string) => /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s);

/** Zkontroluje a srovná nastavení z formuláře. Vrací buď nastavení, nebo větu, co je špatně. */
export function zkontrolujNastaveni(vstup: {
  odesilatel?: unknown; server?: unknown; komu?: unknown; kopie?: unknown;
}): { ok: true; nastaveni: NastaveniExportu } | { ok: false; chyba: string } {
  const odesilatel = String(vstup.odesilatel ?? '').trim().toLowerCase();
  if (!jePlatnaAdresa(odesilatel)) return { ok: false, chyba: 'Vyplň svou e-mailovou schránku, ze které se bude posílat (např. jmeno@gmail.com).' };
  if (jenPort587(odesilatel)) {
    return { ok: false, chyba: 'Ze schránek Outlook / Hotmail / iCloud se odsud poslat nedá (jejich server umí jen port 587, který je zavřený). Použij Gmail nebo Seznam.' };
  }
  const server = String(vstup.server ?? '').trim().toLowerCase() || serverPodleAdresy(odesilatel);
  if (!jePlatnyServer(server)) return { ok: false, chyba: `Poštovní server „${server}" nevypadá jako adresa serveru (např. smtp.gmail.com).` };
  const komu = rozdelAdresy(vstup.komu as string | string[]);
  const kopie = rozdelAdresy(vstup.kopie as string | string[]).filter((a) => !komu.includes(a));
  if (komu.length === 0) return { ok: false, chyba: 'Vyplň aspoň jednu adresu do „Komu" (účetní).' };
  const spatna = [...komu, ...kopie].find((a) => !jePlatnaAdresa(a));
  if (spatna) return { ok: false, chyba: `„${spatna}" není platná e-mailová adresa.` };
  if (komu.length > MAX_ADRES || kopie.length > MAX_ADRES) return { ok: false, chyba: `Nejvýš ${MAX_ADRES} adres v jednom poli.` };
  return { ok: true, nastaveni: { odesilatel, server, port: PORT_SMTP, komu, kopie } };
}

/** Nastavení uložené v app_secrets (JSON) → kontrolované nastavení, nebo null. */
export function nactiNastaveni(ulozene: string | null | undefined): NastaveniExportu | null {
  if (!ulozene) return null;
  try {
    const j = JSON.parse(ulozene);
    const r = zkontrolujNastaveni(j ?? {});
    return r.ok ? r.nastaveni : null;
  } catch {
    return null;
  }
}

/** Heslo pro aplikace: Google ho ukazuje po čtveřicích s mezerami — mezery pryč. */
export function srovnejHeslo(heslo: unknown): string {
  return String(heslo ?? '').replace(/\s+/g, '');
}

/** Předmět e-mailu podle období: „Zápisy pivovaru – listopad 2026" nebo „… 1. 11. – 15. 11. 2026". */
export function predmetExportu(od: string, doKdy: string): string {
  const MESICE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const den = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.`;
  const posledniDen = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).getUTCDate();
  const celyMesic = od.slice(0, 7) === doKdy.slice(0, 7) && od.slice(8) === '01' && Number(doKdy.slice(8, 10)) >= posledniDen(doKdy);
  if (celyMesic) return `Zápisy pivovaru – ${MESICE[Number(od.slice(5, 7)) - 1]} ${od.slice(0, 4)}`;
  return `Zápisy pivovaru ${den(od)}${od.slice(0, 4) !== doKdy.slice(0, 4) ? ` ${od.slice(0, 4)}` : ''} – ${den(doKdy)} ${doKdy.slice(0, 4)}`;
}

/** Text e-mailu: co v příloze je. */
export function textExportu(predmet: string, listy: string[], radku: number, kdo?: string): string {
  const obsah = listy.length > 0 ? `Listy: ${listy.join(', ')} (${radku} řádků).` : '';
  return [
    'Dobrý den,',
    '',
    `v příloze je sešit Excel: ${predmet.replace(/^Zápisy pivovaru\s*–?\s*/, 'zápisy pivovaru za ')}.`,
    obsah,
    '',
    `Odesláno z aplikace Pivovar Zajíc${kdo ? ` (${kdo})` : ''}.`,
  ].filter((r, i, pole) => !(r === '' && pole[i - 1] === '')).join('\n');
}

/**
 * Selhání odeslání → věta pro člověka. Nikdy nehádá: říká krok, kód a co
 * odpověděl server, a k přihlášení přidá, co zkontrolovat.
 */
export function hlaskaChybySmtp(ch: Pick<SmtpChyba, 'krok' | 'kod' | 'odpoved' | 'adresa'>, server: string): string {
  const serverovi = ch.kod ? ` Server odpověděl: ${ch.kod} ${ch.odpoved}`.trimEnd() : ch.odpoved ? ` (${ch.odpoved})` : '';
  switch (ch.krok) {
    case 'pozdrav':
    case 'ehlo':
      return `Poštovní server ${server} se nechová, jak má.${serverovi}`;
    case 'prihlaseni':
      return `Server ${server} odmítl přihlášení.${serverovi} Zkontroluj adresu schránky a heslo pro aplikace — u Gmailu musí být zapnuté dvoufázové ověření a heslo vytvořené na https://myaccount.google.com/apppasswords (běžné heslo ke schránce nefunguje).`;
    case 'odesilatel':
      return `Server nepřijal odesílatele.${serverovi}`;
    case 'prijemce':
      return `Server odmítl adresu ${ch.adresa ?? 'příjemce'}.${serverovi} Zkontroluj ji v nastavení e-mailu.`;
    case 'data':
    case 'zprava':
      return `Server zprávu nepřijal.${serverovi}`;
    default:
      return `Odeslání se nepovedlo.${serverovi}`;
  }
}
