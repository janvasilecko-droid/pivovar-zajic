// 🐛 Regrese k výpadku z 21.–22. 9. 2026 (už podruhé): proces mostu žil, tep
// se zapisoval každou minutu, ale spojení s WhatsAppem bylo 9 hodin mrtvé —
// protože znovupřipojení po chybě nikdo nezopakoval a nic proces neukončilo,
// takže ho Render neměl důvod restartovat.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rozhodniOObnove,
  odstupMs,
  MRTVO_MINUT,
  HLUCHO_MINUT,
  MAX_POKUSU,
  poZavreni,
  KOD_ODHLASENO,
  KOD_KONFLIKT,
  KOD_ODMITNUTA_VERZE,
  ODSTUP_ODMITNUTO_MS,
} from '../lib/oziveni.js';

const TED = new Date('2026-09-22T12:00:00.000Z');
const predMinutami = (m) => new Date(TED.getTime() - m * 60_000).toISOString();

test('připojený most s čerstvým provozem se nechává být', () => {
  const r = rozhodniOObnove({
    pripojeno: true,
    odpojenoOd: null,
    posledniUdalost: predMinutami(2),
    ted: TED,
  });
  assert.equal(r.akce, 'nic');
});

test('čerstvě spárovaný most (nikdy nic nepřišlo) se nerestartuje', () => {
  // Bez jediné události se hluchost posoudit nedá — jinak by se most
  // restartoval hned po spárování, než přijde první objednávka.
  const r = rozhodniOObnove({
    pripojeno: true,
    odpojenoOd: null,
    posledniUdalost: null,
    ted: TED,
  });
  assert.equal(r.akce, 'nic');
});

test('krátký výpadek spojení se ještě neřeší (most se připojuje sám)', () => {
  const r = rozhodniOObnove({
    pripojeno: false,
    odpojenoOd: predMinutami(MRTVO_MINUT - 1),
    posledniUdalost: predMinutami(30),
    ted: TED,
  });
  assert.equal(r.akce, 'nic');
});

test('odpojeno přes práh → obnova (přesně ten stav, co 9 h nikdo neřešil)', () => {
  const r = rozhodniOObnove({
    pripojeno: false,
    odpojenoOd: predMinutami(9 * 60),
    posledniUdalost: predMinutami(9 * 60),
    pokusu: 0,
    ted: TED,
  });
  assert.equal(r.akce, 'obnovit');
  assert.match(r.duvod, /odpojeno/);
});

test('když obnova opakovaně selhává, proces se radši ukončí (Render nahodí čistý)', () => {
  const r = rozhodniOObnove({
    pripojeno: false,
    odpojenoOd: predMinutami(60),
    posledniUdalost: predMinutami(60),
    pokusu: MAX_POKUSU,
    ted: TED,
  });
  assert.equal(r.akce, 'restart');
});

test('„přihlášená, ale hluchá" session se taky řeší, ne jen popisuje', () => {
  // Tohle most uměl POZNAT už od 31. 8. 2026, ale jen si to psal do poznámky
  // v tepu — spojení zůstalo hluché, dokud si toho nevšiml člověk.
  const r = rozhodniOObnove({
    pripojeno: true,
    odpojenoOd: null,
    posledniUdalost: predMinutami(HLUCHO_MINUT + 1),
    pokusu: 0,
    ted: TED,
  });
  assert.equal(r.akce, 'obnovit');
  assert.match(r.duvod, /hluch/);
});

test('hluchá session po marných pokusech taky vede na restart', () => {
  const r = rozhodniOObnove({
    pripojeno: true,
    odpojenoOd: null,
    posledniUdalost: predMinutami(HLUCHO_MINUT + 1),
    pokusu: MAX_POKUSU,
    ted: TED,
  });
  assert.equal(r.akce, 'restart');
});

test('nesmyslný čas v tepu nesmí spustit restart', () => {
  const r = rozhodniOObnove({
    pripojeno: false,
    odpojenoOd: 'nedatum',
    posledniUdalost: null,
    ted: TED,
  });
  assert.equal(r.akce, 'nic');
});

test('odstup mezi pokusy roste, ale zastropuje se na minutě', () => {
  assert.equal(odstupMs(0), 3_000);
  assert.ok(odstupMs(1) > odstupMs(0));
  assert.equal(odstupMs(99), 60_000);
  // Záporný/nesmyslný pokus nesmí vrátit undefined a rozbít setTimeout.
  assert.equal(odstupMs(-5), 3_000);
});

// --- Co po zavření spojení (1. 12. 2026) -------------------------------------
// WhatsApp tu noc zavíral každé připojení kódem 405 (odmítnutá verze klienta).
// Most to zkoušel každé 3 vteřiny, po pěti pokusech se restartoval a tak
// dokola — a do databáze se nedostal žádný důvod.

test('odmítnutá verze (405): zkouší se jednou za 5 minut, ne po 3 vteřinách', () => {
  const p = poZavreni(KOD_ODMITNUTA_VERZE, { verze: '2.3000.1043857760' });
  assert.equal(p.druh, 'odmitnuta-verze');
  assert.equal(p.zaMs, ODSTUP_ODMITNUTO_MS);
  assert.equal(ODSTUP_ODMITNUTO_MS, 5 * 60_000);
});

test('odmítnutá verze (405): poznámka pro člověka říká verzi, kód a že QR nepomůže', () => {
  const p = poZavreni(405, { verze: '2.3000.1043857760' });
  assert.match(p.poznamka, /2\.3000\.1043857760/);
  assert.match(p.poznamka, /kód 405/);
  assert.match(p.poznamka, /QR nepomůže/);
  assert.match(p.duvod, /405/);
});

test('odmítnutá verze bez známé verze: poznámka je pořád celá věta', () => {
  const p = poZavreni(405);
  assert.equal(p.druh, 'odmitnuta-verze');
  assert.match(p.poznamka, /^WhatsApp odmítá verzi mostu \(kód 405\)\./);
});

test('odhlášení ve WhatsAppu (401): nové párování hned', () => {
  const p = poZavreni(KOD_ODHLASENO);
  assert.equal(p.druh, 'odhlaseno');
  assert.equal(p.zaMs, 1000);
  assert.equal(p.poznamka, 'odhlášeno ve WhatsAppu');
});

test('konflikt instancí (440): čeká se minutu, ať se přetahovaná nerozjede', () => {
  const p = poZavreni(KOD_KONFLIKT);
  assert.equal(p.druh, 'konflikt');
  assert.equal(p.zaMs, 60_000);
  assert.match(p.poznamka, /konflikt/);
  assert.equal(p.duvod, 'konflikt instancí');
});

test('běžné zavření (428, 503, 515…): znovu za 3 vteřiny, kód je v poznámce', () => {
  for (const kod of [428, 503, 515, 408, 500, 403]) {
    const p = poZavreni(kod);
    assert.equal(p.druh, 'jine', `kód ${kod}`);
    assert.equal(p.zaMs, 3000, `kód ${kod}`);
    assert.equal(p.poznamka, `spojení zavřeno (kód ${kod})`);
    assert.equal(p.duvod, `spojení zavřeno (kód ${kod})`);
  }
});

test('zavření bez kódu (most zavřel spojení sám) se popíše otazníkem', () => {
  assert.equal(poZavreni(undefined).poznamka, 'spojení zavřeno (kód ?)');
  assert.equal(poZavreni(null).poznamka, 'spojení zavřeno (kód ?)');
  assert.equal(poZavreni(undefined).zaMs, 3000);
});

test('kódy se nepletou mezi sebou', () => {
  assert.equal(KOD_ODHLASENO, 401);
  assert.equal(KOD_KONFLIKT, 440);
  assert.equal(KOD_ODMITNUTA_VERZE, 405);
  assert.equal(poZavreni(404).druh, 'jine');
  assert.equal(poZavreni(406).druh, 'jine');
  assert.equal(poZavreni('405').druh, 'jine');
});
