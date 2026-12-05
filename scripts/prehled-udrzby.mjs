#!/usr/bin/env node
// 🧰 Čtvrtletní přehled údržby knihoven (.github/workflows/udrzba.yml).
// ---------------------------------------------------------------------------
// Prověrka 4. 12. 2026: knihovny appky byly o jednu až tři hlavní verze pozadu a v mostu
// i ve vývojových nástrojích ležely hlášené zranitelnosti — nikdo to nevěděl, protože se
// na to nikdo nedíval. Tenhle skript jednou za čtvrt roku sepíše, co je zastaralé a co
// má hlášenou zranitelnost (appka, vývojové nástroje, WhatsApp most), a workflow z toho
// založí issue. Nic neaktualizuje — jen říká, co je potřeba udělat.
//
// Lokálně: node scripts/prehled-udrzby.mjs   (vypíše přehled; potřebuje npm a síť)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hlavni = (v) => Number(String(v ?? '0').split('.')[0]) || 0;

/** `npm outdated --json` → [{ jmeno, mam, nova, skok }] seřazené: velké skoky první. */
export function zastarale(outdated) {
  return Object.entries(outdated ?? {})
    .map(([jmeno, v]) => ({ jmeno, mam: v?.current ?? '?', nova: v?.latest ?? '?', skok: hlavni(v?.latest) > hlavni(v?.current) }))
    .filter((b) => b.mam !== b.nova)
    .sort((a, b) => Number(b.skok) - Number(a.skok) || a.jmeno.localeCompare(b.jmeno));
}

/** `npm audit --json` → počty podle závažnosti (vážné = high + critical). */
export function zranitelnosti(audit) {
  const p = audit?.metadata?.vulnerabilities ?? {};
  const cislo = (k) => Number(p[k]) || 0;
  return { celkem: cislo('total'), vazne: cislo('high') + cislo('critical'), kriticke: cislo('critical') };
}

const veta = (z) => (z.celkem === 0 ? 'žádná hlášená zranitelnost' : `${z.celkem} hlášených zranitelností (z toho vážných ${z.vazne})`);

/**
 * Balíčky, které npm vede jako vývojové, ale jejich kód jde do APK — zranitelnost v nich je
 * zranitelnost v provozu. 5. 12. 2026 takhle mezi „vývojovými nástroji" ležela kritická chyba
 * `@capacitor/android` (cizí obsah šel načíst na adrese aplikace) a nikdo o ní nevěděl.
 */
export const DO_APK = ['@capacitor/android'];

/** Zranitelnosti vyjmenovaných balíčků z `npm audit --json` (stejný tvar jako `zranitelnosti`). */
export function zranitelnostiBalicku(audit, jmena) {
  const nalezene = Object.values(audit?.vulnerabilities ?? {}).filter((v) => jmena.includes(v?.name));
  const vazne = nalezene.filter((v) => v.severity === 'high' || v.severity === 'critical').length;
  return { celkem: nalezene.length, vazne, kriticke: nalezene.filter((v) => v.severity === 'critical').length };
}

/**
 * Text issue. `vstupy` = { appka: { outdated, audit, auditProvoz }, most: { outdated, audit } }
 * — auditProvoz je audit jen knihoven, které jdou do telefonů (bez vývojových nástrojů).
 */
export function prehledUdrzby(vstupy, datum) {
  const appka = zastarale(vstupy.appka?.outdated);
  const most = zastarale(vstupy.most?.outdated);
  const zProvoz = zranitelnosti(vstupy.appka?.auditProvoz);
  const zVse = zranitelnosti(vstupy.appka?.audit);
  const zMost = zranitelnosti(vstupy.most?.audit);
  const zApk = zranitelnostiBalicku(vstupy.appka?.audit, DO_APK);
  const seznam = (polozky) => (polozky.length
    ? polozky.map((b) => `- ${b.skok ? '**velký skok** ' : ''}\`${b.jmeno}\` ${b.mam} → ${b.nova}`)
    : ['- všechno aktuální']);
  const naleha = zProvoz.celkem > 0 || zMost.celkem > 0 || zApk.celkem > 0;
  return [
    `Přehled k ${datum}. ${naleha ? '🚨 **Je tu zranitelnost v tom, co běží v provozu — udělat hned.**' : 'V provozu nic nehoří; stačí běžná údržba.'}`,
    '',
    '## Zranitelnosti',
    `- Appka (co jde do telefonů): ${veta(zProvoz)}`,
    `- Android aplikace (APK — \`${DO_APK.join('`, `')}\`): ${veta(zApk)}`,
    `- Vývojové nástroje appky (do telefonů nejdou, běží při sestavení a testech): ${veta({ celkem: Math.max(0, zVse.celkem - zProvoz.celkem - zApk.celkem), vazne: Math.max(0, zVse.vazne - zProvoz.vazne - zApk.vazne) })}`,
    `- WhatsApp most (běží na Renderu): ${veta(zMost)}`,
    '',
    `## Zastaralé knihovny appky (${appka.length}, velkých skoků ${appka.filter((b) => b.skok).length})`,
    ...seznam(appka),
    '',
    `## Zastaralé knihovny mostu (${most.length})`,
    ...seznam(most),
    '',
    '## Postup',
    '0. Nejdřív `docs/udrzba.md` → „Knihovny: co se drží a proč" — některé se neaktualizují naslepo.',
    '1. Bezpečnostní opravy a vývojové nástroje: `npm update <jména>` a `npm audit fix` (appka), `cd whatsapp-bridge && npm audit fix --omit=dev --ignore-scripts --package-lock-only` (most). Ne holé `npm update` — zvedne i knihovny, které jdou do telefonů.',
    '2. Appka: `npx tsc --noEmit -p .`, `npx vitest run`, `npm run build`, `npm run zkontroluj-css-podlaha`, `npm run zkontroluj-velikost`, `node scripts/e2e.mjs`. Knihovnu, která jde do telefonů (Supabase klient, ikony, grafy), jen s důvodem, s měřením startu a se zkouškou v prohlížeči.',
    '3. Most: `npm ci --omit=dev --ignore-scripts && npm run check && npm test && npm run zkouska-verze`; po sloučení ověřit `whatsapp_most_stav.verze`.',
    '4. Velké skoky (**velký skok**) po jednom, každý zvlášť a s celými testy — ne v jedné změně s ostatním.',
    '5. Tailwind 4 nejde, dokud appka drží starý Android (Chrome 66) — viz `docs/starsi-telefony.md`.',
    '',
    '_Založil workflow „Čtvrtletní údržba knihoven" (`scripts/prehled-udrzby.mjs`). Po údržbě issue zavři._',
  ].join('\n');
}

/** Spustí npm a vrátí JSON z výstupu (npm outdated/audit končí nenulou, i když jen něco našly). */
function npmJson(argumenty, slozka) {
  try {
    return JSON.parse(execFileSync('npm', argumenty, { cwd: slozka, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }) || '{}');
  } catch (e) {
    try { return JSON.parse(e?.stdout || '{}'); } catch { return {}; }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const most = resolve(KOREN, 'whatsapp-bridge');
  const text = prehledUdrzby({
    appka: {
      outdated: npmJson(['outdated', '--json'], KOREN),
      audit: npmJson(['audit', '--json'], KOREN),
      auditProvoz: npmJson(['audit', '--omit=dev', '--json'], KOREN),
    },
    most: {
      outdated: npmJson(['outdated', '--json'], most),
      audit: npmJson(['audit', '--omit=dev', '--json'], most),
    },
  }, new Date().toISOString().slice(0, 10));
  console.log(text);
  if (process.env.PREHLED_SOUBOR) writeFileSync(process.env.PREHLED_SOUBOR, text + '\n', 'utf8');
}
