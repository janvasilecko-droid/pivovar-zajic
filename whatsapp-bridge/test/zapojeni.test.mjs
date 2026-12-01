// 🔌 Zapojení v index.js. Hlavní soubor mostu se nedá spustit v testu (hned se
// připojuje k WhatsAppu a k databázi), takže se tu hlídá jeho TEXT: že pravidla
// z lib/ opravdu používá. Každá kontrola stojí za jednou konkrétní chybou
// z 1. 12. 2026 — bez ní by oprava v lib/ zůstala nezapojená a testy by dál
// procházely.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DisconnectReason, DEFAULT_CONNECTION_CONFIG } from '@whiskeysockets/baileys';
import { KOD_ODHLASENO, KOD_KONFLIKT, KOD_ODMITNUTA_VERZE } from '../lib/oziveni.js';
import { OVERENA_VERZE, porovnejVerze, jeVerze } from '../lib/verzeWa.js';

const zdroj = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
/** Kód bez komentářů — komentáře smějí staré chování popisovat. */
const kod = zdroj.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
/** Tělo volání makeWASocket({...}). */
const nastaveni = /makeWASocket\(\{([\s\S]*?)\n  \}\);/.exec(kod)?.[1] ?? '';

test('spojení dostává verzi klienta zjištěnou při připojení', () => {
  assert.match(kod, /zjistiVerziWa\(\{ knihovni: DEFAULT_CONNECTION_CONFIG\?\.version \}\)/);
  assert.match(nastaveni, /\.\.\.\(verze\.version \? \{ version: verze\.version \} : \{\}\)/);
});

test('verze se zjišťuje uvnitř start() — tedy před každým připojením, ne jednou při startu procesu', () => {
  const start = /async function start\(\) \{([\s\S]*?)\n\}\n/.exec(kod)?.[1] ?? '';
  assert.match(start, /zjistiVerziWa\(/);
});

test('zpožděné zprávy se nezahazují: typ dávky rozhoduje lib/prijem.js', () => {
  assert.match(kod, /if \(!zpracovatDavku\(type\)\) return;/);
  assert.doesNotMatch(kod, /type !== 'notify'/);
});

test('vlastní odeslané zprávy knihovna neohlašuje (jinak by se shrnutí objednávky vracelo do appky)', () => {
  assert.match(nastaveni, /emitOwnEvents: false/);
});

test('důvod zavření jde do databáze hned a rozhoduje o něm lib/oziveni.js', () => {
  const zavreni = /if \(connection === 'close'\) \{([\s\S]*?)\n    \}\n  \}\);/.exec(kod)?.[1] ?? '';
  assert.match(zavreni, /const plan = poZavreni\(code, \{ verze: qrState\.verzeWa \|\| '' \}\);/);
  assert.match(zavreni, /qrState\.poznamka = plan\.poznamka;/);
  assert.match(zavreni, /zapisTepHned\(\);/);
  // Odstup i důvod bere z plánu na obou místech (odhlášení i ostatní) — žádné číslo napevno.
  assert.equal((zavreni.match(/naplanujObnovu\(plan\.zaMs, plan\.duvod\);/g) || []).length, 2);
  assert.equal((zavreni.match(/naplanujObnovu\(/g) || []).length, 2);
  // Končící instance (SIGTERM) nesmí přepsat stav té nové: zápis je až za kontrolou `koncim`.
  assert.ok(zavreni.indexOf('if (koncim)') >= 0);
  assert.ok(zavreni.indexOf('if (koncim)') < zavreni.indexOf('zapisTepHned();'));
});

test('po připojení jde stav do databáze hned', () => {
  const otevreni = /if \(connection === 'open'\) \{([\s\S]*?)\n    \}\n/.exec(kod)?.[1] ?? '';
  assert.match(otevreni, /qrState\.poznamka = 'spojení navázáno';/);
  assert.match(otevreni, /zapisTepHned\(\);/);
});

test('proces se ukončuje jen přes zápis tepu (žádná slepá pauza)', () => {
  assert.doesNotMatch(kod, /setTimeout\(\(\) => process\.exit\(1\)/);
  assert.equal((kod.match(/ukonciPoTepu\(\);/g) || []).length, 2);
  assert.match(kod, /Promise\.race\(\[zapisTepHned\(\), limit\]\)\.finally\(\(\) => process\.exit\(1\)\);/);
});

test('poznámka při restartu nese důvod posledního zavření (obnova i hlídač)', () => {
  assert.match(kod, /const naposledy = qrState\.posledniZavreni \|\| duvod;/);
  assert.match(kod, /qrState\.poznamka = `\$\{MAX_POKUSU\}× se nepodařilo připojit — most se restartuje\. Naposledy: \$\{naposledy\}\.`;/);
  assert.match(kod, /const naposledy = qrState\.posledniZavreni \? ` Naposledy: \$\{qrState\.posledniZavreni\}\.` : '';/);
  assert.match(kod, /qrState\.poznamka = `\$\{duvod\} — most se restartuje\.\$\{naposledy\}`;/);
  // Důvod se pamatuje při zavření a maže po připojení.
  assert.match(kod, /qrState\.posledniZavreni = plan\.duvod;/);
  assert.match(kod, /qrState\.posledniZavreni = null;/);
});

test('poznámka v tepu není při startu prázdná (s prázdnou appka radí QR)', () => {
  assert.match(kod, /poznamka: 'most startuje — připojuje se k WhatsAppu',/);
});

test('tep se ukládá do proměnné, přes kterou se zapisuje hned', () => {
  assert.match(kod, /\ntep = spustTep\(/);
  assert.match(kod, /return tep \? tep\.zapis\(\) : Promise\.resolve\(\);/);
});

test('zpráva, kterou webhook nevzal, se odkládá — a veřejný stav ukáže, kolik jich čeká jen v paměti', () => {
  assert.match(kod, /const vysledek = await forwardToWebhook\(payload, logger\);/);
  assert.match(kod, /if \(!vysledek\?\.ok\) \{\s+await odloZpravu\(supabase, payload, /);
  assert.match(kod, /cekaVPameti: pocetVPameti\(\),/);
  // Doposílání běží po připojení i pravidelně.
  assert.equal((kod.match(/posliOdlozene\(supabase, logger\);/g) || []).length, 2);
});

test('kódy zavření v lib/oziveni.js sedí s knihovnou', () => {
  assert.equal(KOD_ODHLASENO, DisconnectReason.loggedOut);
  assert.equal(KOD_KONFLIKT, DisconnectReason.connectionReplaced);
  // Pro odmítnutou verzi knihovna jméno nemá — nesmí se krýt s žádným jiným důvodem.
  assert.equal(Object.values(DisconnectReason).includes(KOD_ODMITNUTA_VERZE), false);
});

test('knihovna nabízí zabudovanou verzi a ověřená verze v kódu je novější než ta odmítaná', () => {
  // Po aktualizaci knihovny může být zabudovaná verze novější než ta v kódu —
  // to nevadí, zjistiVerziWa bere novější z obou. Tady se hlídá, že knihovna
  // verzi vůbec nabízí (jinak by půlka zálohy tiše zmizela) a že v kódu
  // nezůstala verze, kterou WhatsApp 1. 12. 2026 odmítal.
  assert.equal(jeVerze(DEFAULT_CONNECTION_CONFIG.version), true);
  assert.equal(jeVerze([...OVERENA_VERZE]), true);
  assert.ok(porovnejVerze([...OVERENA_VERZE], [2, 3000, 1043857760]) > 0);
});
