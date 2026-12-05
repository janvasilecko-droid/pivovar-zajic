#!/usr/bin/env node
// 🔒 Bez přihlášení nesmí být v databázi vidět nic.
// ---------------------------------------------------------------------------
// Prověrka 4. 12. 2026: podle migrací mají data vidět jen přihlášení a tajné klíče jen
// server — ale naostro to nic nezkoušelo. Jedna migrace s politikou „pro všechny" nebo
// tabulka založená bez zapnutých pravidel by data otevřela každému, kdo zná adresu
// projektu a veřejný klíč (oba jsou v appce, tedy veřejné). Tohle to zkouší tak, jak by
// to zkusil cizí člověk: veřejným klíčem, bez přihlášení, JEN ČTENÍM.
//
//   • každá známá tabulka a pohled (seznamy zálohy — ty hlídají, že jsou úplné):
//     dotaz na jeden řádek musí vrátit prázdno nebo odmítnutí,
//   • úložiště fotek a souborů: výpis obsahu musí být prázdný nebo odmítnutý.
//
// Zápisy se NEZKOUŠEJÍ (zkouška by musela zapisovat do ostré databáze).
// Skript nikdy nevypisuje obsah řádků — jen jméno tabulky, která je vidět.
//
// Pojistka proti planému výsledku: dotaz ÚPLNĚ BEZ KLÍČE musí server odmítnout. Když
// odpoví daty, stojí mezi skriptem a databází brána, která přidává vlastní přístup
// (stalo se 4. 12. v relaci Claude) — výsledek by pak nic neznamenal a skript to řekne.
//
// Spuštění: .github/workflows/opravneni.yml (denně a ručně). Lokálně:
//   VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… node scripts/zkontroluj-bez-prihlaseni.mjs
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEZALOHOVAT, POHLEDY, TABULKY } from './lib/zalohaTabulky.mjs';

/** Úložiště souborů v hlavním projektu (supabase/migrations: storage.buckets). */
export const ULOZISTE = ['whatsapp-media', 'zaznam-fotky', 'knihovna'];

/**
 * Tabulky, které smí vidět i nepřihlášený — ZÁMĚRNĚ. Každá s důvodem.
 * (Zatím žádná: appka se bez přihlášení nikam do databáze neptá.)
 */
export const VEREJNE_TABULKY = [];

/** Všechny známé tabulky a pohledy hlavního projektu. */
export function znameTabulky() {
  return [...new Set([...TABULKY.map(([t]) => t), ...NEZALOHOVAT, ...POHLEDY])].sort();
}

/** Role uvnitř klíče (JWT) — `anon`, `service_role`…; u nového formátu klíče podle předpony. */
export function roleKlice(klic) {
  if (typeof klic !== 'string' || !klic) return null;
  if (klic.startsWith('sb_publishable_')) return 'anon';
  if (klic.startsWith('sb_secret_')) return 'service_role';
  const cast = klic.split('.')[1];
  if (!cast) return null;
  try {
    return JSON.parse(Buffer.from(cast.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

async function dotaz(fetchFn, url, init, pokusu = 2) {
  let posledni = null;
  for (let i = 0; i < pokusu; i++) {
    try {
      const r = await fetchFn(url, { ...init, signal: AbortSignal.timeout(20_000) });
      // 5xx = server zrovna nemůže — zkusit ještě jednou, pak „nešlo ověřit".
      if (r.status >= 500) { posledni = { status: r.status, telo: null }; continue; }
      let telo = null;
      try { telo = await r.json(); } catch { /* prázdná nebo nečitelná odpověď */ }
      return { status: r.status, telo };
    } catch (e) {
      posledni = { status: 0, telo: null, chyba: e instanceof Error ? e.message : String(e) };
    }
  }
  return posledni;
}

/**
 * @returns {Promise<{ nelzeOverit: string | null, nalezy: string[], neovereno: string[], tabulek: number, ulozist: number }>}
 */
export async function zkontrolujBezPrihlaseni({ fetch: fetchFn, url, klic, tabulky = znameTabulky(), uloziste = ULOZISTE, verejne = VEREJNE_TABULKY }) {
  const vysledek = { nelzeOverit: null, nalezy: [], neovereno: [], tabulek: 0, ulozist: 0 };
  const role = roleKlice(klic);
  if (role !== 'anon') {
    vysledek.nelzeOverit = role === 'service_role'
      ? 'dostal jsem SERVISNÍ klíč — ten vidí všechno. Zkouška potřebuje veřejný klíč (VITE_SUPABASE_ANON_KEY).'
      : 'klíč není veřejný klíč projektu (VITE_SUPABASE_ANON_KEY).';
    return vysledek;
  }
  const zaklad = String(url).replace(/\/+$/, '');

  // Pojistka: bez klíče musí server odmítnout. Jinak cestou někdo přidává vlastní přístup.
  const bezKlice = await dotaz(fetchFn, `${zaklad}/rest/v1/${tabulky[0]}?select=*&limit=1`, { headers: {} });
  if (!bezKlice || bezKlice.status === 0 || bezKlice.status >= 500) {
    vysledek.nelzeOverit = `databáze neodpovídá (${bezKlice?.chyba ?? `HTTP ${bezKlice?.status}`}).`;
    return vysledek;
  }
  if (bezKlice.status === 200) {
    vysledek.nelzeOverit = 'dotaz úplně bez klíče prošel — mezi zkouškou a databází je brána, která přidává vlastní přístup. Odsud výsledek nic neznamená; pusť zkoušku v GitHub Actions.';
    return vysledek;
  }

  const hlavicky = { apikey: klic, Authorization: `Bearer ${klic}` };
  for (const tabulka of tabulky) {
    const r = await dotaz(fetchFn, `${zaklad}/rest/v1/${tabulka}?select=*&limit=1`, { headers: hlavicky });
    if (!r || r.status === 0 || r.status >= 500) { vysledek.neovereno.push(`tabulka ${tabulka}`); continue; }
    vysledek.tabulek++;
    // Pole s řádkem (200 i 206) = nepřihlášený vidí data. Prázdné pole, 401, 403, 404 = v pořádku.
    if (Array.isArray(r.telo) && r.telo.length > 0 && !verejne.includes(tabulka)) {
      vysledek.nalezy.push(`tabulka ${tabulka}`);
    }
  }
  for (const kos of uloziste) {
    const r = await dotaz(fetchFn, `${zaklad}/storage/v1/object/list/${kos}`, {
      method: 'POST',
      headers: { ...hlavicky, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: '', limit: 1, offset: 0 }),
    });
    if (!r || r.status === 0 || r.status >= 500) { vysledek.neovereno.push(`úložiště ${kos}`); continue; }
    vysledek.ulozist++;
    if (Array.isArray(r.telo) && r.telo.length > 0) vysledek.nalezy.push(`úložiště ${kos} (jde vypsat obsah)`);
  }
  return vysledek;
}

/** Řádky do souhrnu a návratový kód. */
export function souhrn(v) {
  if (v.nelzeOverit) return { kod: 1, radky: [`⚠️ Zkoušku „bez přihlášení" nešlo provést: ${v.nelzeOverit}`] };
  const radky = [];
  if (v.nalezy.length) {
    radky.push(`🚨 **BEZ PŘIHLÁŠENÍ JE VIDĚT (${v.nalezy.length}):** ${v.nalezy.join(', ')}`);
    radky.push('Kdokoli s adresou appky si tahle data přečte. Oprav pravidla (RLS) migrací — tabulka má mít politiky jen pro `authenticated`.');
  }
  if (v.neovereno.length) radky.push(`⚠️ Nešlo ověřit (${v.neovereno.length}): ${v.neovereno.join(', ')} — zkusí se znovu při příštím běhu.`);
  if (!v.nalezy.length && !v.neovereno.length) {
    radky.push(`✅ Bez přihlášení není vidět nic: ověřeno ${v.tabulek} tabulek a ${v.ulozist} úložišť.`);
  }
  return { kod: v.nalezy.length || v.neovereno.length ? 1 : 0, radky };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const klic = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  let vysledek;
  if (!url || !klic) {
    vysledek = { kod: 1, radky: ['⚠️ Zkoušku „bez přihlášení" nešlo provést: chybí VITE_SUPABASE_URL nebo VITE_SUPABASE_ANON_KEY.'] };
  } else {
    vysledek = souhrn(await zkontrolujBezPrihlaseni({ fetch, url, klic }));
  }
  for (const r of vysledek.radky) console.log(r);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### Bez přihlášení', ...vysledek.radky].join('\n') + '\n');
  process.exitCode = vysledek.kod;
}
