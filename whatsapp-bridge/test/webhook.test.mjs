// 📮 Předávání zpráv z mostu do aplikace — a co se stane, když to nejde.
//
// Majitel 1. 12. 2026: „oprav to ať funguje furt bez chyb". Při procházení
// mostu se našla dvě místa, kde se zpráva mohla zaseknout nebo ztratit:
//   • jedna zpráva, kterou webhook odmítá natrvalo (příliš velká, chybí pole),
//     zastavila celou frontu neodeslaných — smyčka u ní skončila;
//   • když nešel webhook ani databáze zároveň (výpadek Supabase), zpráva
//     skončila jen v logu na Renderu.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.WEBHOOK_URL = 'https://webhook.test/whatsapp-webhook';
process.env.WEBHOOK_SECRET = 'tajne';

const {
  forwardToWebhook,
  odloZpravu,
  posliOdlozene,
  jeTrvaleOdmitnuta,
  pocetVPameti,
  vycistiPametProTesty,
  MAX_ODMITNUTI,
  V_PAMETI_MAX,
  PAMET_ZNOVU_MS,
} = await import('../lib/webhook.js');

const BEZ_CEKANI = async () => {};
/** Tichý logger. */
const TICHO = { info() {}, warn() {}, error() {} };
const zprava = (id, text = 'objednávka') => ({ webhookId: `wa-${id}`, sender: 'Objednávky pivovar', message: text });

/**
 * Napodobený webhook. `odpoved(payload, pořadí volání)` vrací číslo (HTTP stav),
 * nebo vyhodí chybu (síť). Pamatuje si, co kdy dostal.
 */
function webhook(odpoved) {
  const volani = [];
  const fetchImpl = async (adresa, opts) => {
    const payload = JSON.parse(opts.body);
    volani.push({ adresa, id: payload.webhookId, hlavicky: opts.headers });
    const stav = await odpoved(payload, volani.length);
    return { ok: stav >= 200 && stav < 300, status: stav, text: async () => (stav === 200 ? '{"success":true}' : `chyba ${stav}`) };
  };
  return { volani, moznosti: { fetchImpl, cekej: BEZ_CEKANI }, idcka: () => volani.map((v) => v.id) };
}

/** Napodobená tabulka whatsapp_neodeslane. `nejde = true` → každý dotaz selže. */
function databaze(radky = []) {
  const db = {
    radky: radky.map((r, i) => ({ id: `r${i + 1}`, pokusu: 1, odeslano_at: null, created_at: `2026-12-01T08:00:0${i}Z`, ...r })),
    nejde: false,
    from(tabulka) {
      assert.equal(tabulka, 'whatsapp_neodeslane');
      const chyba = () => (db.nejde ? { message: 'databáze nejde' } : null);
      return {
        select(sloupce) {
          const filtry = [];
          const dotaz = {
            eq(sl, h) { filtry.push((r) => r[sl] === h); return dotaz; },
            is(sl, h) { filtry.push((r) => r[sl] === h); return dotaz; },
            lt(sl, h) { filtry.push((r) => r[sl] < h); return dotaz; },
            order() { return dotaz; },
            limit(n) {
              if (db.nejde) return Promise.resolve({ data: null, error: chyba() });
              const vyber = db.radky.filter((r) => filtry.every((f) => f(r))).slice(0, n);
              return Promise.resolve({ data: vyber.map((r) => ({ ...r })), error: null });
            },
            maybeSingle() {
              if (db.nejde) return Promise.resolve({ data: null, error: chyba() });
              const r = db.radky.find((x) => filtry.every((f) => f(x)));
              return Promise.resolve({ data: r ? { ...r } : null, error: null });
            },
          };
          void sloupce;
          return dotaz;
        },
        upsert(radek) {
          if (db.nejde) return Promise.resolve({ error: chyba() });
          const stary = db.radky.find((r) => r.webhook_id === radek.webhook_id);
          if (stary) Object.assign(stary, radek);
          else db.radky.push({ id: `r${db.radky.length + 1}`, odeslano_at: null, created_at: new Date().toISOString(), ...radek });
          return Promise.resolve({ error: null });
        },
        update(zmena) {
          return {
            eq(sl, h) {
              if (db.nejde) return Promise.resolve({ error: chyba() });
              for (const r of db.radky) if (r[sl] === h) Object.assign(r, zmena);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
  return db;
}

/** Řádek fronty pro zprávu `id`. */
const veFronte = (id, navic = {}) => ({ webhook_id: `wa-${id}`, payload: zprava(id), ...navic });

test.beforeEach(() => vycistiPametProTesty());
test.after(() => vycistiPametProTesty());

// --- předání na webhook ------------------------------------------------------

test('zpráva jde na webhook s tajemstvím a celým obsahem', async () => {
  const w = webhook(() => 200);
  const r = await forwardToWebhook(zprava('A'), TICHO, w.moznosti);
  assert.equal(r.ok, true);
  assert.equal(w.volani.length, 1);
  assert.equal(w.volani[0].adresa, 'https://webhook.test/whatsapp-webhook');
  assert.equal(w.volani[0].hlavicky['x-webhook-token'], 'tajne');
  assert.equal(w.volani[0].id, 'wa-A');
});

test('chyba serveru se zkouší čtyřikrát, pak se vrátí neúspěch', async () => {
  const w = webhook(() => 503);
  const r = await forwardToWebhook(zprava('A'), TICHO, w.moznosti);
  assert.equal(r.ok, false);
  assert.equal(w.volani.length, 4);
  assert.equal(r.status, undefined);
});

test('odmítnutí (4xx) se neopakuje a vrátí kód', async () => {
  const w = webhook(() => 413);
  const r = await forwardToWebhook(zprava('A'), TICHO, w.moznosti);
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  assert.equal(w.volani.length, 1);
});

test('výpadek sítě a pak úspěch: zpráva projde na další pokus', async () => {
  const w = webhook((_p, kolikate) => { if (kolikate === 1) throw new Error('ECONNRESET'); return 200; });
  const r = await forwardToWebhook(zprava('A'), TICHO, w.moznosti);
  assert.equal(r.ok, true);
  assert.equal(w.volani.length, 2);
});

// --- které odmítnutí je vina zprávy -----------------------------------------

test('trvalé odmítnutí je jen to, za které může zpráva sama', () => {
  for (const kod of [400, 404, 413, 415, 422]) assert.equal(jeTrvaleOdmitnuta({ ok: false, status: kod }), true, `kód ${kod}`);
  // Špatné tajemství, přetížení a vypršení postihnou všechny zprávy stejně.
  for (const kod of [401, 403, 407, 408, 425, 429]) assert.equal(jeTrvaleOdmitnuta({ ok: false, status: kod }), false, `kód ${kod}`);
  for (const kod of [500, 502, 503, 399, 200]) assert.equal(jeTrvaleOdmitnuta({ ok: false, status: kod }), false, `kód ${kod}`);
  assert.equal(jeTrvaleOdmitnuta({ ok: false, error: 'síť' }), false);
  assert.equal(jeTrvaleOdmitnuta({ ok: false, status: '413' }), false);
  assert.equal(jeTrvaleOdmitnuta(undefined), false);
});

// --- odložení ----------------------------------------------------------------

test('zpráva, kterou webhook nevzal, se odloží do fronty v databázi', async () => {
  const db = databaze();
  const ulozeno = await odloZpravu(db, zprava('A', 'x'.repeat(300)), 'HTTP 503', TICHO);
  assert.equal(ulozeno, true);
  assert.equal(pocetVPameti(), 0);
  assert.equal(db.radky.length, 1);
  const r = db.radky[0];
  assert.equal(r.webhook_id, 'wa-A');
  assert.equal(r.pokusu, 1);
  assert.equal(r.chyba, 'HTTP 503');
  assert.equal(r.sender_name, 'Objednávky pivovar');
  assert.equal(r.message_preview.length, 200);
  assert.deepEqual(r.payload, zprava('A', 'x'.repeat(300)));
});

test('opakované odložení téže zprávy nepřidá řádek, jen pokus', async () => {
  const db = databaze();
  await odloZpravu(db, zprava('A'), 'poprvé', TICHO);
  await odloZpravu(db, zprava('A'), 'podruhé', TICHO);
  assert.equal(db.radky.length, 1);
  assert.equal(db.radky[0].pokusu, 2);
  assert.equal(db.radky[0].chyba, 'podruhé');
});

test('když nejde ani databáze, zpráva se neztratí — zůstane v paměti mostu', async () => {
  const db = databaze();
  db.nejde = true;
  const ulozeno = await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  assert.equal(ulozeno, false);
  assert.equal(pocetVPameti(), 1);
  // Táž zpráva podruhé paměť nezdvojí.
  await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  assert.equal(pocetVPameti(), 1);
  await odloZpravu(db, zprava('B'), 'HTTP 503', TICHO);
  assert.equal(pocetVPameti(), 2);
});

test('odložení nikdy nevyhodí chybu (nesmí shodit zpracování zpráv)', async () => {
  const rozbita = { from() { throw new Error('klient je rozbitý'); } };
  await assert.doesNotReject(odloZpravu(rozbita, zprava('A'), 'x', TICHO));
  assert.equal(pocetVPameti(), 1);
});

test('paměť má strop; co se nevejde, je aspoň v logu', async () => {
  const db = databaze();
  db.nejde = true;
  const chyby = [];
  const logger = { ...TICHO, error: (...a) => chyby.push(a.map(String).join(' ')) };
  for (let i = 0; i < V_PAMETI_MAX; i++) await odloZpravu(db, zprava(`m${i}`), 'x', TICHO);
  assert.equal(pocetVPameti(), V_PAMETI_MAX);
  const ulozeno = await odloZpravu(db, zprava('navic', 'ztracený text'), 'x', logger);
  assert.equal(ulozeno, false);
  assert.equal(pocetVPameti(), V_PAMETI_MAX);
  assert.ok(chyby.some((c) => c.includes('paměť je plná') && c.includes('ztracený text')));
  // Zpráva, která v paměti už je, se při plné paměti nezahodí ani nezdvojí —
  // a nehlásí se jako ztracená (ztracená není).
  chyby.length = 0;
  await odloZpravu(db, zprava('m0'), 'x', logger);
  assert.equal(pocetVPameti(), V_PAMETI_MAX);
  assert.equal(chyby.some((c) => c.includes('paměť je plná')), false);
  assert.ok(chyby.some((c) => c.includes('držím v paměti')));
  // Strop je schválně pevné číslo: dost na dlouhý výpadek, málo na zahlcení paměti.
  assert.equal(V_PAMETI_MAX, 500);
});

// --- doposílání --------------------------------------------------------------

test('zpráva z paměti jde ven, jakmile webhook zase funguje', async () => {
  const db = databaze();
  db.nejde = true;
  await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  db.nejde = false;
  const w = webhook(() => 200);
  const hotovo = await posliOdlozene(db, TICHO, w.moznosti);
  assert.equal(hotovo, 1);
  assert.equal(pocetVPameti(), 0);
  assert.deepEqual(w.idcka(), ['wa-A']);
  // Do fronty v databázi se nezapisuje nic — zpráva už je doručená.
  assert.equal(db.radky.length, 0);
});

test('zpráva z paměti se přesune do fronty v databázi, když jde databáze, ale webhook ne', async () => {
  const db = databaze();
  db.nejde = true;
  await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  db.nejde = false;
  const w = webhook(() => 503);
  const hotovo = await posliOdlozene(db, TICHO, w.moznosti);
  assert.equal(hotovo, 0);
  assert.equal(pocetVPameti(), 0);
  assert.equal(db.radky.length, 1);
  assert.equal(db.radky[0].webhook_id, 'wa-A');
  assert.equal(db.radky[0].odeslano_at, null);
});

test('když pořád nejde webhook ani databáze, zpráva v paměti zůstává a nic nespadne', async () => {
  const db = databaze();
  db.nejde = true;
  await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  await odloZpravu(db, zprava('B'), 'HTTP 503', TICHO);
  const w = webhook(() => 503);
  await assert.doesNotReject(posliOdlozene(db, TICHO, w.moznosti));
  assert.equal(pocetVPameti(), 2);
  // U první zprávy se skončí — druhá se zbytečně nezkouší.
  assert.deepEqual([...new Set(w.idcka())], ['wa-A']);
});

test('fronta se doposílá od nejstarší a doručené se označí', async () => {
  const db = databaze([veFronte('A'), veFronte('B')]);
  const w = webhook(() => 200);
  const hotovo = await posliOdlozene(db, TICHO, w.moznosti);
  assert.equal(hotovo, 2);
  assert.deepEqual(w.idcka(), ['wa-A', 'wa-B']);
  assert.ok(db.radky.every((r) => r.odeslano_at !== null));
});

test('už doručené zprávy se neposílají znovu', async () => {
  const db = databaze([veFronte('A', { odeslano_at: '2026-12-01T08:00:00Z' }), veFronte('B')]);
  const w = webhook(() => 200);
  await posliOdlozene(db, TICHO, w.moznosti);
  assert.deepEqual(w.idcka(), ['wa-B']);
});

test('zpráva, kterou webhook odmítá natrvalo, nezablokuje ty za ní', async () => {
  const db = databaze([veFronte('velka'), veFronte('B'), veFronte('C')]);
  const w = webhook((p) => (p.webhookId === 'wa-velka' ? 413 : 200));
  const hotovo = await posliOdlozene(db, TICHO, w.moznosti);
  assert.equal(hotovo, 2);
  assert.deepEqual(w.idcka(), ['wa-velka', 'wa-B', 'wa-C']);
  const [velka, b, c] = db.radky;
  assert.equal(velka.odeslano_at, null);
  assert.equal(velka.pokusu, 2);
  assert.match(velka.chyba, /HTTP 413/);
  assert.ok(!Number.isNaN(Date.parse(velka.posledni_pokus)));
  assert.notEqual(b.odeslano_at, null);
  assert.notEqual(c.odeslano_at, null);
});

test('výpadek webhooku (5xx) frontu zastaví — další zprávy se zbytečně nezkoušejí a nic se neoznačí', async () => {
  const db = databaze([veFronte('A'), veFronte('B')]);
  const w = webhook(() => 503);
  const hotovo = await posliOdlozene(db, TICHO, w.moznosti);
  assert.equal(hotovo, 0);
  assert.deepEqual([...new Set(w.idcka())], ['wa-A']);
  assert.ok(db.radky.every((r) => r.odeslano_at === null && r.pokusu === 1));
});

test('špatné tajemství (401) není vina zprávy: fronta se zastaví a pokusy se nepočítají', async () => {
  const db = databaze([veFronte('A'), veFronte('B')]);
  const w = webhook(() => 401);
  await posliOdlozene(db, TICHO, w.moznosti);
  assert.deepEqual(w.idcka(), ['wa-A']);
  assert.ok(db.radky.every((r) => r.pokusu === 1 && r.odeslano_at === null));
});

test('natrvalo odmítaná zpráva se po stanoveném počtu pokusů přestane zkoušet, ale ve frontě zůstane', async () => {
  const db = databaze([veFronte('velka'), veFronte('B')]);
  let kolikratVelka = 0;
  const w = webhook((p) => { if (p.webhookId === 'wa-velka') { kolikratVelka += 1; return 413; } return 200; });
  for (let i = 0; i < MAX_ODMITNUTI + 5; i++) await posliOdlozene(db, TICHO, w.moznosti);
  // Začíná na 1 pokusu, každé odmítnutí přidá jeden, u stropu se přestane.
  // 12 pokusů po 10 minutách = dvě hodiny; pak už to opakování nespraví.
  assert.equal(MAX_ODMITNUTI, 12);
  assert.equal(db.radky[0].pokusu, MAX_ODMITNUTI);
  assert.equal(kolikratVelka, MAX_ODMITNUTI - 1);
  assert.equal(db.radky[0].odeslano_at, null);
  // Zpráva za ní odešla hned napoprvé a jen jednou.
  assert.equal(w.idcka().filter((id) => id === 'wa-B').length, 1);
});

test('dvě doposílání naráz neposílají tytéž zprávy dvakrát', async () => {
  const db = databaze([veFronte('A'), veFronte('B')]);
  const w = webhook(() => 200);
  const [x, y] = await Promise.all([posliOdlozene(db, TICHO, w.moznosti), posliOdlozene(db, TICHO, w.moznosti)]);
  assert.equal(x, 2);
  assert.equal(y, 2);
  assert.deepEqual(w.idcka(), ['wa-A', 'wa-B']);
  // Po doběhnutí jde další kolo normálně (zámek se uvolnil).
  db.radky.push({ id: 'r3', pokusu: 1, odeslano_at: null, created_at: '2026-12-01T09:00:00Z', ...veFronte('C') });
  assert.equal(await posliOdlozene(db, TICHO, w.moznosti), 1);
});

test('chyba databáze při čtení fronty doposílání neshodí', async () => {
  const db = databaze([veFronte('A')]);
  db.nejde = true;
  const w = webhook(() => 200);
  await assert.doesNotReject(posliOdlozene(db, TICHO, w.moznosti));
  assert.equal(w.volani.length, 0);
});

test('zpráva v paměti se sama zkusí znovu za minutu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const puvodniFetch = globalThis.fetch;
  const w = webhook(() => 200);
  globalThis.fetch = w.moznosti.fetchImpl;
  t.after(() => { globalThis.fetch = puvodniFetch; });

  const db = databaze();
  db.nejde = true;
  await odloZpravu(db, zprava('A'), 'HTTP 503', TICHO);
  assert.equal(pocetVPameti(), 1);
  db.nejde = false;

  t.mock.timers.tick(PAMET_ZNOVU_MS - 1);
  await new Promise((r) => setImmediate(r));
  assert.equal(w.volani.length, 0);
  t.mock.timers.tick(1);
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.deepEqual(w.idcka(), ['wa-A']);
  assert.equal(pocetVPameti(), 0);
  assert.equal(PAMET_ZNOVU_MS, 60_000);
});
