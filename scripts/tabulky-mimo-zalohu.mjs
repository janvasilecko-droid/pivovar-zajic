#!/usr/bin/env node
// 🔎 Poslední krok denní zálohy (.github/workflows/zaloha.yml): je v záloze každá tabulka,
// která v databázi je? Záloha si to při běhu zjistí u živé databáze a zapíše do manifestu
// (scripts/zaloha-objednavek.mjs); tenhle krok jen přečte výsledek a při nálezu skončí
// chybou — záloha je v tu chvíli už uložená a selhání založí issue.
//
// Prověrka 4. 12. 2026: dvanáct novějších tabulek se nezálohovalo a nikdo o tom nevěděl,
// protože jediná pojistka četla soubor database.types.ts, který se neobnovoval.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Text pro souhrn běhu a návratový kód podle manifestu zálohy. */
export function vyhodnot(manifest) {
  const mimo = Array.isArray(manifest?.nejsouVZaloze) ? manifest.nejsouVZaloze : null;
  const radky = [];
  if (manifest?.kontrolaTabulek) radky.push(`⚠️ Kontrola tabulek ${manifest.kontrolaTabulek} — zkusí se znovu při příští záloze.`);
  if (mimo?.length) {
    radky.push(`🚨 V databázi jsou tabulky, které se NEZÁLOHUJÍ: ${mimo.join(', ')}`);
    radky.push('Přidej je do scripts/lib/zalohaTabulky.mjs — do TABULKY (v pořadí obnovy), nebo do NEZALOHOVAT s důvodem.');
    return { kod: 1, radky };
  }
  if (mimo) radky.push('✅ V záloze je každá tabulka z databáze (nebo je vědomě vynechaná).');
  else if (!manifest?.kontrolaTabulek) radky.push('⚠️ Manifest zálohy výsledek kontroly tabulek neobsahuje.');
  return { kod: 0, radky };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cesta = resolve(KOREN, 'zalohy/manifest.json');
  if (!existsSync(cesta)) {
    console.error('Chybí zalohy/manifest.json — záloha neproběhla.');
    process.exit(1);
  }
  const { kod, radky } = vyhodnot(JSON.parse(readFileSync(cesta, 'utf8')));
  for (const r of radky) console.log(r);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, radky.join('\n') + '\n');
  process.exitCode = kod;
}
