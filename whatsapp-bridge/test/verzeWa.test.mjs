// 🐛 Regrese k výpadku 1. 12. 2026: WhatsApp přestal přijímat verzi klienta
// zabudovanou v knihovně (2.3000.1043857760, kód 405) a most se celou noc
// točil ve smyčce restartů. Most si proto verzi zjišťuje z webu WhatsAppu
// a má zálohu pro chvíli, kdy to nejde.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADRESA_SW,
  OVERENA_VERZE,
  LIMIT_MS,
  jeVerze,
  porovnejVerze,
  verzeText,
  revizeZeSw,
  nactiSw,
  zjistiVerziWa,
} from '../lib/verzeWa.js';

/** Verze, kterou hlásí knihovna Baileys 6.7.24 a kterou WhatsApp 1. 12. 2026 odmítal. */
const ODMITANA = [2, 3000, 1043857760];

/** Výřez ze skutečného sw.js (1. 12. 2026): číslo je uvnitř řetězce, uvozovky se zpětným lomítkem. */
const VYREZ_SW =
  'x\\"},\\"SiteData\\":{\\"server_revision\\":1056658999,\\"client_revision\\":1056658690,\\"push_phase\\":\\"C3\\",\\"pk';

test('číslo verze se najde ve skutečném tvaru souboru sw.js', () => {
  assert.equal(revizeZeSw(VYREZ_SW), 1056658690);
});

test('bere se client_revision, ne sousední server_revision', () => {
  // Ve výřezu jsou schválně dvě různá čísla — klient hlásí verzi KLIENTA.
  assert.notEqual(revizeZeSw(VYREZ_SW), 1056658999);
});

test('číslo verze se najde i s obyčejnými uvozovkami a mezerami', () => {
  assert.equal(revizeZeSw('{"client_revision": 1056658690}'), 1056658690);
  assert.equal(revizeZeSw('"client_revision" : 77'), 77);
});

test('stránka bez čísla verze (chybová odpověď, jiný formát) nedá nic — nehádá se', () => {
  assert.equal(revizeZeSw('<!DOCTYPE html><title>Error</title>'), null);
  assert.equal(revizeZeSw(''), null);
  assert.equal(revizeZeSw(null), null);
  assert.equal(revizeZeSw(undefined), null);
  assert.equal(revizeZeSw('"client_revision":"abc"'), null);
  assert.equal(revizeZeSw('"client_revision":0'), null);
  // Nesmyslně dlouhé číslo se nebere ani zčásti.
  assert.equal(revizeZeSw('"client_revision":12345678901234567890'), null);
});

test('tvar verze: tři nezáporná celá čísla', () => {
  assert.equal(jeVerze([2, 3000, 1056658690]), true);
  assert.equal(jeVerze([2, 3000]), false);
  assert.equal(jeVerze([2, 3000, 1, 4]), false);
  assert.equal(jeVerze([2, 3000, -1]), false);
  assert.equal(jeVerze([2, 3000, 1.5]), false);
  assert.equal(jeVerze([2, 3000, '1056658690']), false);
  assert.equal(jeVerze('2.3000.1'), false);
  assert.equal(jeVerze(null), false);
  assert.equal(jeVerze(undefined), false);
});

test('porovnání verzí jde po číslech zleva', () => {
  assert.equal(porovnejVerze([2, 3000, 5], [2, 3000, 5]), 0);
  assert.equal(porovnejVerze([2, 3000, 4], [2, 3000, 5]), -1);
  assert.equal(porovnejVerze([2, 3000, 6], [2, 3000, 5]), 1);
  // Dřívější číslo rozhoduje, i když pozdější říká opak.
  assert.equal(porovnejVerze([2, 3001, 1], [2, 3000, 999]), 1);
  assert.equal(porovnejVerze([1, 9999, 999], [2, 0, 0]), -1);
});

test('verze jako text do logu a do poznámky', () => {
  assert.equal(verzeText([2, 3000, 1056658690]), '2.3000.1056658690');
  assert.equal(verzeText(null), '');
  assert.equal(verzeText([2, 3000]), '');
});

test('ověřená verze v kódu je novější než ta, kterou WhatsApp odmítal', () => {
  // Kdyby sem někdo vrátil starou verzi, záloha by vedla rovnou do kódu 405.
  assert.equal(jeVerze(OVERENA_VERZE), true);
  assert.equal(porovnejVerze(OVERENA_VERZE, ODMITANA), 1);
});

test('verze z webu má přednost před zálohou', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => '\\"client_revision\\":1060000000,',
    knihovni: ODMITANA,
    overena: [2, 3000, 1056658690],
  });
  assert.deepEqual(v, { version: [2, 3000, 1060000000], zdroj: 'web', proc: '' });
});

test('1. 12. 2026: web hlásí verzi, kterou WhatsApp přijímá → most ohlásí ji, ne tu z knihovny', async () => {
  const v = await zjistiVerziWa({ nacti: async () => VYREZ_SW, knihovni: ODMITANA });
  assert.deepEqual(v.version, [2, 3000, 1056658690]);
  assert.equal(v.zdroj, 'web');
});

test('když web neodpoví, bere se ověřená verze z kódu — ne odmítaná z knihovny', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => { throw new Error('HTTP 503'); },
    knihovni: ODMITANA,
    overena: [2, 3000, 1056658690],
  });
  assert.deepEqual(v.version, [2, 3000, 1056658690]);
  assert.equal(v.zdroj, 'zaloha');
  assert.match(v.proc, /HTTP 503/);
});

test('když má knihovna novější verzi než kód (po její aktualizaci), záloha je ta z knihovny', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => { throw new Error('síť'); },
    knihovni: [2, 3000, 1070000000],
    overena: [2, 3000, 1056658690],
  });
  assert.deepEqual(v.version, [2, 3000, 1070000000]);
  assert.equal(v.zdroj, 'zaloha');
});

test('vypršení času se popíše srozumitelně a připojení nezastaví', async () => {
  const chyba = new Error('The operation was aborted due to timeout');
  chyba.name = 'TimeoutError';
  const v = await zjistiVerziWa({ nacti: async () => { throw chyba; }, knihovni: ODMITANA });
  assert.deepEqual(v.version, [...OVERENA_VERZE]);
  assert.match(v.proc, /web neodpověděl včas/);
});

test('stránka bez čísla verze → záloha a důvod', async () => {
  const v = await zjistiVerziWa({ nacti: async () => '<html>Error</html>', knihovni: ODMITANA });
  assert.deepEqual(v.version, [...OVERENA_VERZE]);
  assert.equal(v.zdroj, 'zaloha');
  assert.match(v.proc, /není číslo verze/);
});

test('web se starší verzí, než most zná, se nepoužije (starší WhatsApp tím spíš odmítne)', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => '"client_revision":1043857760',
    knihovni: ODMITANA,
    overena: [2, 3000, 1056658690],
  });
  assert.deepEqual(v.version, [2, 3000, 1056658690]);
  assert.equal(v.zdroj, 'zaloha');
  assert.match(v.proc, /starší verzi \(2\.3000\.1043857760\)/);
});

test('web se stejnou verzí, jakou most zná, se použije jako zjištěná z webu', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => '"client_revision":1056658690',
    knihovni: ODMITANA,
    overena: [2, 3000, 1056658690],
  });
  assert.deepEqual(v, { version: [2, 3000, 1056658690], zdroj: 'web', proc: '' });
});

test('bez jakékoli známé verze a bez webu se verze nevymýšlí — rozhodne knihovna', async () => {
  const v = await zjistiVerziWa({
    nacti: async () => { throw new Error('síť'); },
    knihovni: undefined,
    overena: null,
  });
  assert.equal(v.version, null);
  assert.equal(v.zdroj, 'zaloha');
});

test('bez známé verze se z webu vezme číslo s obvyklým začátkem 2.3000', async () => {
  const v = await zjistiVerziWa({ nacti: async () => '"client_revision":1056658690', knihovni: 'nesmysl', overena: null });
  assert.deepEqual(v.version, [2, 3000, 1056658690]);
  assert.equal(v.zdroj, 'web');
});

test('zjištění verze nikdy nevyhodí chybu (připojení na něm nesmí spadnout)', async () => {
  await assert.doesNotReject(zjistiVerziWa({ nacti: () => { throw new TypeError('synchronní chyba'); } }));
  await assert.doesNotReject(zjistiVerziWa({ nacti: async () => undefined }));
  await assert.doesNotReject(zjistiVerziWa({ nacti: async () => ({ neni: 'text' }) }));
});

test('stažení sw.js: správná adresa, žádná hlavička prohlížeče, časový limit', async () => {
  const volani = [];
  const text = await nactiSw({
    fetchImpl: async (adresa, opts) => {
      volani.push({ adresa, opts });
      return { ok: true, status: 200, text: async () => VYREZ_SW };
    },
  });
  assert.equal(text, VYREZ_SW);
  assert.equal(volani.length, 1);
  assert.equal(volani[0].adresa, ADRESA_SW);
  assert.equal(ADRESA_SW, 'https://web.whatsapp.com/sw.js');
  // S hlavičkou prohlížeče (User-Agent) vrací WhatsApp chybu 400 — nesmí se posílat.
  const hlavicky = Object.keys(volani[0].opts.headers).map((h) => h.toLowerCase());
  assert.equal(hlavicky.includes('user-agent'), false);
  // Bez limitu by zaseknutý web zasekl i připojení k WhatsAppu.
  assert.ok(volani[0].opts.signal instanceof AbortSignal);
  assert.ok(LIMIT_MS > 0 && LIMIT_MS <= 15000);
});

test('stažení sw.js: chybová odpověď je chyba, ne text k rozboru', async () => {
  await assert.rejects(
    nactiSw({ fetchImpl: async () => ({ ok: false, status: 400, text: async () => '"client_revision":1' }) }),
    /HTTP 400/,
  );
});

test('stažení sw.js: limit se opravdu předá (po vypršení je signál přerušený)', async () => {
  let signal;
  await nactiSw({
    limitMs: 1,
    fetchImpl: async (_adresa, opts) => {
      signal = opts.signal;
      return { ok: true, status: 200, text: async () => '' };
    },
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(signal.aborted, true);
});
