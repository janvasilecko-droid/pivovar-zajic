// ✉️ E-mail s přílohou ve tvaru, jaký pošta čeká (MIME, RFC 5322 / 2045 / 2047 / 2231).
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026 k Exportu do Excelu: „udělej tam tlačítko rovnou odeslat
// email, ať to nemusím ukládat, ale rovnou poslat na mail účetní a sobě".
// Prohlížeč na telefonu přílohu e-mailem poslat neumí (mailto: přílohu
// nenese, sdílení sešit .xlsx nepovolí), takže zprávu skládá a posílá server
// (edge funkce posli-export přes SMTP, viz smtp.ts).
//
// Čistá vrstva bez sítě a bez Dena — testuje se pod vitestem stejně jako
// ostatní _shared. Všechno, co jde do zprávy, je 7bitové ASCII: české znaky
// v předmětu a názvu souboru se kódují (RFC 2047 / 2231), text a příloha
// jdou v base64 po 76 znacích. Řádky končí CRLF.

export type Priloha = {
  /** Název souboru, jak ho uvidí příjemce (smí mít háčky). */
  nazev: string;
  /** Typ obsahu, např. application/vnd.openxmlformats-officedocument.spreadsheetml.sheet. */
  typ: string;
  /** Obsah v base64 (bez zalomení — zalomí se tady). */
  base64: string;
};

export type Zprava = {
  od: string;
  /** Jméno odesílatele vedle adresy („Pivovar Zajíc"). */
  odJmeno?: string;
  komu: string[];
  kopie?: string[];
  predmet: string;
  text: string;
  prilohy?: Priloha[];
  /** Čas odeslání (kvůli testům); jinak teď. */
  datum?: Date;
  /** Hranice mezi částmi a id zprávy (kvůli testům); jinak náhodné. */
  hranice?: string;
  idZpravy?: string;
};

export const TYP_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const CRLF = '\r\n';

/**
 * Adresa, kterou smíme dát do hlavičky a do SMTP příkazu. Přísněji než RFC:
 * žádné mezery, uvozovky, čárky, středníky, závorky ani konce řádků — nic,
 * čím by se dala do zprávy podstrčit další hlavička nebo příjemce.
 */
export function jePlatnaAdresa(adresa: string): boolean {
  if (adresa.length > 254) return false;
  return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(adresa);
}

/** Bajty textu v UTF-8 → base64 (bez závislostí; btoa je v Denu i v Node). */
export function base64Utf8(text: string): string {
  const bajty = new TextEncoder().encode(text);
  let binarni = '';
  const KUS = 8192;
  for (let i = 0; i < bajty.length; i += KUS) binarni += String.fromCharCode(...bajty.subarray(i, i + KUS));
  return btoa(binarni);
}

/** Base64 po řádcích 76 znaků (RFC 2045). Mezery a konce řádků ze vstupu pryč. */
export function zalomBase64(base64: string): string {
  const cisty = base64.replace(/\s+/g, '');
  const radky: string[] = [];
  for (let i = 0; i < cisty.length; i += 76) radky.push(cisty.slice(i, i + 76));
  return radky.join(CRLF);
}

const jeAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

/**
 * Text do hlavičky: čisté ASCII jak je, jinak „encoded-words" RFC 2047
 * (=?UTF-8?B?…?=), každé nejvýš 75 znaků a nikdy nerozpůlí znak UTF-8.
 * Slova se spojují mezerou a zalomením (CRLF + mezera = pokračování hlavičky).
 */
export function hlavickaText(text: string): string {
  const bezKoncu = text.replace(/[\r\n]+/g, ' ');
  if (jeAscii(bezKoncu)) return bezKoncu;
  const slova: string[] = [];
  let kus = '';
  const zakoduj = (s: string) => `=?UTF-8?B?${base64Utf8(s)}?=`;
  for (const znak of Array.from(bezKoncu)) {
    if (zakoduj(kus + znak).length > 75) { slova.push(zakoduj(kus)); kus = ''; }
    kus += znak;
  }
  if (kus) slova.push(zakoduj(kus));
  return slova.join(`${CRLF} `);
}

/** Jméno a adresa do From/To: „Pivovar Zajíc <a@b.cz>" (jméno zakódované, když je potřeba). */
export function adresaSeJmenem(adresa: string, jmeno?: string): string {
  if (!jmeno) return adresa;
  const bezpecne = jmeno.replace(/[\r\n"\\<>]/g, ' ').trim();
  if (!bezpecne) return adresa;
  return jeAscii(bezpecne) ? `"${bezpecne}" <${adresa}>` : `${hlavickaText(bezpecne)} <${adresa}>`;
}

/**
 * Název přílohy v hlavičkách. Čisté ASCII jde jak je. S háčky stejně jako
 * ověřené poštovní knihovny (Nodemailer, Python email): v Content-Type
 * `name="=?UTF-8?B?…?="` (RFC 2047 — tak to čte Outlook) a v Content-
 * Disposition jen `filename*=UTF-8''…` (RFC 2231 — Gmail, Seznam, Thunderbird).
 * Žádná ASCII náhrada vedle: některé pošty by pak ukázaly ji (2. 12. 2026
 * zkouška: Python vzal „Odber_personal" místo „Odběr_personál").
 */
export function parametrNazvuTypu(nazev: string): string {
  const bezKoncu = nazev.replace(/[\r\n]+/g, ' ').replace(/["\\]/g, '_');
  return jeAscii(bezKoncu) ? `name="${bezKoncu}"` : `name="${hlavickaText(bezKoncu).replace(/\r\n /g, ' ')}"`;
}

export function parametrNazvuSouboru(nazev: string): string {
  const bezKoncu = nazev.replace(/[\r\n]+/g, ' ');
  if (jeAscii(bezKoncu) && !/["\\]/.test(bezKoncu)) return `filename="${bezKoncu}"`;
  const procenta = Array.from(new TextEncoder().encode(bezKoncu))
    .map((b) => (/[A-Za-z0-9!#$&+\-.^_`|~]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, '0')}`))
    .join('');
  return `filename*=UTF-8''${procenta}`;
}

const MESICE_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DNY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dve = (n: number) => String(n).padStart(2, '0');

/** Datum podle RFC 5322 v UTC: „Wed, 02 Dec 2026 11:48:52 +0000". */
export function datumHlavicky(d: Date): string {
  return `${DNY_EN[d.getUTCDay()]}, ${dve(d.getUTCDate())} ${MESICE_EN[d.getUTCMonth()]} ${d.getUTCFullYear()} ${dve(d.getUTCHours())}:${dve(d.getUTCMinutes())}:${dve(d.getUTCSeconds())} +0000`;
}

function nahodne(): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Celá zpráva (hlavičky + tělo) s konci řádků CRLF, připravená pro DATA. */
export function slozZpravu(z: Zprava): string {
  const vsichni = [z.od, ...z.komu, ...(z.kopie ?? [])];
  const spatna = vsichni.find((a) => !jePlatnaAdresa(a));
  if (spatna !== undefined) throw new Error(`Neplatná e-mailová adresa: ${spatna}`);
  if (z.komu.length === 0) throw new Error('Zpráva nemá žádného příjemce.');

  const hranice = z.hranice ?? `=_pivovar_${nahodne()}`;
  const domena = z.od.split('@')[1];
  const hlavicky = [
    `From: ${adresaSeJmenem(z.od, z.odJmeno)}`,
    `To: ${z.komu.join(', ')}`,
    ...(z.kopie && z.kopie.length > 0 ? [`Cc: ${z.kopie.join(', ')}`] : []),
    `Subject: ${hlavickaText(z.predmet)}`,
    `Date: ${datumHlavicky(z.datum ?? new Date())}`,
    `Message-ID: <${z.idZpravy ?? nahodne()}@${domena}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${hranice}"`,
  ];
  const casti = [
    [
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      zalomBase64(base64Utf8(z.text.replace(/\r?\n/g, CRLF))),
    ].join(CRLF),
    ...(z.prilohy ?? []).map((p) => [
      `Content-Type: ${p.typ}; ${parametrNazvuTypu(p.nazev)}`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; ${parametrNazvuSouboru(p.nazev)}`,
      '',
      zalomBase64(p.base64),
    ].join(CRLF)),
  ];
  return [
    ...hlavicky,
    '',
    'Zprava je ve formatu MIME.',
    ...casti.map((c) => `--${hranice}${CRLF}${c}`),
    `--${hranice}--`,
    '',
  ].join(CRLF);
}
