// 🐛 Regrese k 1. 12. 2026: zprávy poslané, když most nebyl připojený, doručí
// WhatsApp po připojení jako dávku typu 'append'. Most bral jen 'notify' —
// převzal je (WhatsApp je podruhé nepošle) a zahodil.
//
// Spuštění: npm test   (v whatsapp-bridge/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { zpracovatDavku, ZPRACOVAVANE_TYPY } from '../lib/prijem.js';

test('živá zpráva se zpracuje', () => {
  assert.equal(zpracovatDavku('notify'), true);
});

test('zpráva doručená se zpožděním po výpadku se zpracuje taky', () => {
  assert.equal(zpracovatDavku('append'), true);
});

test('jiný nebo chybějící typ dávky se nezpracovává', () => {
  assert.equal(zpracovatDavku('prepend'), false);
  assert.equal(zpracovatDavku(''), false);
  assert.equal(zpracovatDavku(undefined), false);
  assert.equal(zpracovatDavku(null), false);
  assert.equal(zpracovatDavku('NOTIFY'), false);
});

test('seznam zpracovávaných typů je přesně tenhle', () => {
  assert.deepEqual([...ZPRACOVAVANE_TYPY], ['notify', 'append']);
});
