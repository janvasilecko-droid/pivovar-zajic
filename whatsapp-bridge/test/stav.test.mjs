// 🐛 Regrese k 1. 12. 2026: důvod, proč WhatsApp zavírá spojení, se psal jen
// do minutového tepu. Proces se po pěti marných pokusech ukončil dřív, než
// minuta uběhla → v databázi celou noc jen „nepřipojeno" bez důvodu a appka
// radila naskenovat QR, což by nepomohlo. Tep proto umí zapsat stav HNED.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spustTep } from '../lib/stav.js';

/** Napodobenina klienta Supabase: pamatuje si zápisy, umí je zdržet nebo nechat selhat. */
function napodobenina({ zdrzeni = false, odpoved = () => ({ error: null }) } = {}) {
  const zapisy = [];
  const cekajici = [];
  return {
    zapisy,
    /** Pustí nejstarší zdržený zápis. */
    pust: () => cekajici.shift()?.(),
    cekaJich: () => cekajici.length,
    from(tabulka) {
      return {
        upsert(radek) {
          zapisy.push({ tabulka, ...radek });
          if (!zdrzeni) return Promise.resolve().then(() => odpoved(radek));
          return new Promise((resolve, reject) => {
            cekajici.push(() => {
              try { resolve(odpoved(radek)); } catch (e) { reject(e); }
            });
          });
        },
      };
    },
  };
}

const tik = () => new Promise((r) => setImmediate(r));

/**
 * Spustí tep a zaručí, že se po testu zastaví — i když test spadne uprostřed.
 * Bez toho běžící minutový interval drží proces naživu a celý běh testů se
 * místo hlášení chyby zasekne.
 */
function tepProTest(t, ...args) {
  const tep = spustTep(...args);
  t.after(() => tep.zastav());
  return tep;
}

test('tep se zapíše hned při startu, se stavem a verzí', async (t) => {
  const db = napodobenina();
  const tep = tepProTest(t, db, () => ({ pripojeno: false, poznamka: 'most startuje' }), null, 'abc1234');
  await tik();
  tep.zastav();
  assert.equal(db.zapisy.length, 1);
  const z = db.zapisy[0];
  assert.equal(z.tabulka, 'whatsapp_most_stav');
  assert.equal(z.id, 'most');
  assert.equal(z.pripojeno, false);
  assert.equal(z.poznamka, 'most startuje');
  assert.equal(z.verze, 'abc1234');
  assert.ok(!Number.isNaN(Date.parse(z.naposledy)));
});

test('zapis() zapíše aktuální stav hned, bez čekání na minutový interval', async (t) => {
  const db = napodobenina();
  const stav = { pripojeno: false, poznamka: 'most startuje' };
  const tep = tepProTest(t, db, () => stav, null);
  await tik();
  stav.poznamka = 'WhatsApp odmítá verzi mostu (kód 405)';
  await tep.zapis();
  tep.zastav();
  assert.equal(db.zapisy.length, 2);
  assert.equal(db.zapisy[1].poznamka, 'WhatsApp odmítá verzi mostu (kód 405)');
  assert.equal(db.zapisy[1].pripojeno, false);
});

test('prázdná poznámka a prázdná verze jdou do databáze jako null', async (t) => {
  const db = napodobenina();
  const tep = tepProTest(t, db, () => ({ pripojeno: true, poznamka: '' }), null, '');
  await tik();
  tep.zastav();
  assert.equal(db.zapisy[0].poznamka, null);
  assert.equal(db.zapisy[0].verze, null);
  assert.equal(db.zapisy[0].pripojeno, true);
});

test('když se sejde víc zápisů najednou, poslední v databázi je nejčerstvější stav', async (t) => {
  const db = napodobenina({ zdrzeni: true });
  const stav = { pripojeno: false, poznamka: 'A' };
  const tep = tepProTest(t, db, () => stav, null);
  // První zápis (stav A) visí na síti.
  assert.equal(db.zapisy.length, 1);
  assert.equal(db.cekaJich(), 1);

  // Mezitím se stav dvakrát změní a pokaždé se žádá o zápis.
  stav.poznamka = 'B';
  const p1 = tep.zapis();
  stav.poznamka = 'C';
  stav.pripojeno = true;
  const p2 = tep.zapis();
  // Dokud první zápis běží, další se neposílá souběžně (starší by mohl dorazit později a přepsat novější).
  assert.equal(db.zapisy.length, 1);

  let hotovo = false;
  p2.then(() => { hotovo = true; });
  db.pust();
  await tik();
  // Po doběhnutí prvního se zapíše JEDNOU, a to nejčerstvější stav (C), ne mezistav B.
  assert.equal(db.zapisy.length, 2);
  assert.equal(db.zapisy[1].poznamka, 'C');
  assert.equal(db.zapisy[1].pripojeno, true);
  // Žádost o zápis je hotová až ve chvíli, kdy je nejčerstvější stav opravdu v databázi.
  assert.equal(hotovo, false);
  db.pust();
  await Promise.all([p1, p2]);
  assert.equal(hotovo, true);
  tep.zastav();
  assert.equal(db.zapisy.length, 2);
});

test('po doběhnutí řady zápisů jde další zápis normálně', async (t) => {
  const db = napodobenina({ zdrzeni: true });
  const stav = { pripojeno: false, poznamka: 'A' };
  const tep = tepProTest(t, db, () => stav, null);
  db.pust();
  await tik();
  stav.poznamka = 'D';
  const p = tep.zapis();
  assert.equal(db.zapisy.length, 2);
  db.pust();
  await p;
  tep.zastav();
  assert.equal(db.zapisy[1].poznamka, 'D');
});

test('chyba zápisu (vrácená klientem) most neshodí a je vidět v logu', async (t) => {
  const varovani = [];
  const logger = { warn: (...a) => varovani.push(a) };
  const db = napodobenina({ odpoved: () => ({ error: { message: 'relation does not exist' } }) });
  const tep = tepProTest(t, db, () => ({ pripojeno: false }), logger);
  await assert.doesNotReject(tep.zapis());
  tep.zastav();
  assert.ok(varovani.length >= 1);
  assert.match(String(varovani[0][1]), /\[tep\] zápis selhal/);
});

test('chyba zápisu (vyhozená) ani chyba při čtení stavu most neshodí; další zápis projde', async (t) => {
  let spadni = true;
  const db = napodobenina({ odpoved: () => { if (spadni) throw new Error('síť'); return { error: null }; } });
  let cteniSpadne = false;
  const tep = tepProTest(t, db, () => { if (cteniSpadne) throw new Error('stav'); return { pripojeno: true }; }, null);
  await assert.doesNotReject(tep.zapis());
  cteniSpadne = true;
  await assert.doesNotReject(tep.zapis());
  cteniSpadne = false;
  spadni = false;
  const pred = db.zapisy.length;
  await tep.zapis();
  tep.zastav();
  assert.equal(db.zapisy.length, pred + 1);
  assert.equal(db.zapisy.at(-1).pripojeno, true);
});

test('pravidelný tep běží po minutě a zastav() ho ukončí', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const db = napodobenina();
  const tep = tepProTest(t, db, () => ({ pripojeno: true }), null);
  await tik();
  assert.equal(db.zapisy.length, 1);
  t.mock.timers.tick(59_000);
  await tik();
  assert.equal(db.zapisy.length, 1);
  t.mock.timers.tick(1_000);
  await tik();
  assert.equal(db.zapisy.length, 2);
  tep.zastav();
  t.mock.timers.tick(180_000);
  await tik();
  assert.equal(db.zapisy.length, 2);
});
