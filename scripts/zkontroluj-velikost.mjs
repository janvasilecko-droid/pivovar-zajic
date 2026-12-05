#!/usr/bin/env node
/**
 * 📦 Hlídač velikosti toho, co se stahuje při STARTU aplikace.
 *
 * Proč zrovna start: 5. 9. 2026 se ukázalo, že `manualChunks` v
 * `vite.config.ts` nerozdělil React tak, jak měl — skončil uvnitř kusu
 * s grafy, a protože se bez Reactu appka nespustí, dal jí vite do
 * `index.html` `modulepreload` na celých 537 kB recharts. Každý ho tedy
 * stahoval při startu, i když Statistiku nikdy neotevřel. Nikdo si toho
 * půl roku nevšiml, protože build projde a appka funguje — jen se déle
 * načítá.
 *
 * Skript proto neměří celé `dist/`, ale to, co si prohlížeč vyžádá, než
 * ukáže první obrazovku: vstupní `<script type="module">` a všechny
 * `<link rel="modulepreload">` z `dist/index.html`. Měří se v gzipu,
 * protože tak to jde po drátě.
 *
 * Použití:
 *   node scripts/zkontroluj-velikost.mjs           kontrola (CI)
 *   node scripts/zkontroluj-velikost.mjs --vypis   vypíše rozpad po kusech
 *
 * Když limit padne kvůli skutečné nové funkci, zvedne se ROZMYSLNĚ tady
 * v konstantě — ne tichým zvýšením v CI.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { coNepatriDoStartu } from './lib/startAppky.mjs';

const KOREN = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(KOREN, 'dist');

/**
 * Strop pro start aplikace v kB gzip.
 *
 * Naměřeno 5. 9. 2026 po opravě `manualChunks`: 226 kB
 * (index 104 + vendor-react 47 + vendor-supabase 57 + vendor-icons 19).
 * Před opravou to bylo 341 kB. Strop je 260 kB, tedy ~15 % rezerva na
 * běžný růst; kdo ho překročí, má se nejdřív podívat, jestli mu do startu
 * nespadlo něco, co tam nepatří (grafy, xlsx, celá obrazovka).
 *
 * 18. 11. 2026: naměřeno 259,8 kB, tedy těsně pod stropem, a to po samých
 * skutečných funkcích plochy (fáze tanků, rychlé odpočty v liště, stahování
 * poznámek z jiného zařízení) a po tom, co se okno úprav odpočtů vyndalo do
 * samostatného kusu. Žádná knihovna ani celá obrazovka do startu nespadla,
 * proto se strop zvedá rozmyšleně na 265 kB — ať se při příští drobné změně
 * neřeší desetiny kilobajtu.
 *
 * 27. 11. 2026: práce bez signálu (docs/offline.md). Před ní 262,0 kB, s ní
 * napoprvé 270,5 kB. Co ke startu nepatří, šlo ven do samostatných kusů —
 * stahování kopie tabulek a vyhodnocení dotazů (lib/offlineUdrzba.ts,
 * lib/offlineDotaz.ts; −4,6 kB) — a hlídá to test v supabase.kopie.test.ts.
 * Zbylých ~4 kB být ve startu musí: rozhodují už o PRVNÍM dotazu (jistič
 * spojení, přihlášení bez signálu, čtení kopie z telefonu). Naměřeno 265,9 kB,
 * strop se proto zvedá na 270 kB.
 *
 * 5. 12. 2026: úklid startu (prověrka údržby, docs/udrzba.md). Naměřeno 268,0 kB — a v tom okna,
 * která se otevírají klepnutím (poznámky, hledání), přihlašovací obrazovka, okno měsíčního úklidu
 * a dvě okna v horní liště, která už nešla otevřít. Po vyndání 246,3 kB. STROP SE NEZVEDÁ a nově
 * se hlídá i to, CO ve startu je: scripts/lib/startAppky.mjs (okna zpátky ve startu = chyba).
 * Když start přeroste příště, nejdřív se ptej, co z něj jde ven — ne o kolik zvednout strop.
 */
const STROP_KB = 270;

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('Chybí dist/index.html — nejdřív `npm run build`.');
  process.exit(2);
}

const html = readFileSync(join(DIST, 'index.html'), 'utf8');

/** Soubory, které si prohlížeč vyžádá hned: vstupní skript + modulepreload. */
const cesty = [
  ...[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map((m) => m[1]),
];

const kusy = cesty.map((cesta) => {
  const soubor = join(DIST, cesta.replace(/^\//, ''));
  const obsah = readFileSync(soubor);
  return { cesta, kb: gzipSync(obsah).length / 1024, obsah: obsah.toString('utf8') };
});

const celkem = kusy.reduce((a, k) => a + k.kb, 0);

if (process.argv.includes('--vypis')) {
  for (const k of kusy.sort((a, b) => b.kb - a.kb)) {
    console.log(`${k.kb.toFixed(1).padStart(7)} kB gzip  ${k.cesta}`);
  }
  console.log(`${celkem.toFixed(1).padStart(7)} kB gzip  CELKEM (strop ${STROP_KB} kB)`);
}

if (celkem > STROP_KB) {
  console.error(
    `Start aplikace váží ${celkem.toFixed(1)} kB gzip, strop je ${STROP_KB} kB.\n` +
    'Podívej se, co přibylo:  node scripts/zkontroluj-velikost.mjs --vypis\n' +
    'Nejčastější příčina je knihovna, která se omylem dostala do hlavního kusu\n' +
    '(grafy, xlsx, celá obrazovka) — viz manualChunks ve vite.config.ts.',
  );
  process.exit(1);
}

// Co ve startu být nemá (okna otevíraná klepnutím, přihlášení, grafy…) — viz scripts/lib/startAppky.mjs.
const veStartu = new Set(cesty.map((c) => c.replace(/^\//, '')));
const ostatni = readdirSync(join(DIST, 'assets'))
  .filter((j) => /\.m?js$/.test(j) && !veStartu.has(`assets/${j}`))
  .map((j) => ({ cesta: `/assets/${j}`, obsah: readFileSync(join(DIST, 'assets', j), 'utf8') }));
const nalezy = coNepatriDoStartu(kusy, ostatni);
if (nalezy.length) {
  for (const n of nalezy) console.error(n);
  process.exit(1);
}

console.log(`Velikost startu: ${celkem.toFixed(1)} kB gzip (strop ${STROP_KB} kB); okna otevíraná klepnutím ve startu nejsou.`);
