#!/usr/bin/env node
// 🤖 Týdenní kontrola AI služeb: platí klíče a nabízejí služby ještě modely, které appka volá?
// ---------------------------------------------------------------------------
// Prověrka 4.–5. 12. 2026: appka stojí na sedmi AI službách (seznam a modely:
// scripts/lib/aiSluzby.mjs). Poskytovatelé modely vypínají a klíče přestávají platit — a pozná
// se to až ve chvíli, kdy někdo něco čte. Tahle kontrola se každé služby zeptá předem.
//
// Co dělá:
//  1. z tabulky `app_secrets` hlavního projektu přečte JEN řádky AI klíčů,
//  2. každé služby se zeptá na seznam modelů (u Google Vision pošle prázdný dotaz) —
//     odpověď říká, jestli klíč platí a co služba nabízí,
//  3. porovná nabídku se seznamem modelů z kódu (a s modely v nastavení bible).
//
// Co NEDĚLÁ — a nesmí:
//  • NEVOLÁ žádnou AI (žádné čtení, žádný přepis) — seznam modelů je zdarma, kontrola nic nestojí.
//    Proto také nepozná vyčerpaný kredit: ten se ukáže až při skutečném volání (hláška v appce).
//  • NIKDY nevypisuje klíč, jeho část ani odpověď služby (OpenAI v chybě vrací kus klíče —
//    změřeno 5. 12. 2026). Do výstupu jde jen stav HTTP, kód důvodu a jména modelů. Klíč se posílá
//    jen v hlavičce a jen na adresu služby, které patří.
//  • Do databáze nic nezapisuje.
//
// Spuštění: .github/workflows/ai-sluzby.yml (každé pondělí a ručně). Mimo GitHub Actions se
// spouští jen s přepínačem --mimo-actions — kontrola pracuje s klíči majitele, omylem se pouštět nemá.
//
// Návratový kód: 0 = v pořádku · 1 = nález (klíč nebo model nefunguje) · 2 = jen „nešlo ověřit".
import { createHash } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KDE_JSOU_KLICE, MODELY, NASTAVENI_BIBLE_S_MODELEM, SLUZBY, sluzbaModelu } from './lib/aiSluzby.mjs';

const CAS_DOTAZU_MS = 20_000;
/** Pauzy mezi pokusy, když služba zrovna neodpovídá (síť, 429, 5xx). */
const PAUZY_MS = [2_000, 8_000];
const cekej = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));

/**
 * Jeden dotaz na službu. Vrací jen stav a rozebraný JSON — text odpovědi se nikam dál nedostane.
 * Síť, 429 a 5xx se zkusí znovu; když to nepomůže, je výsledek „nešlo ověřit".
 */
export function vyrobDotaz(fetchFn, pauza = cekej) {
  return async function dotaz(url, init = {}) {
    let posledni = { status: 0, telo: null, chyba: 'bez odpovědi' };
    for (let pokus = 0; pokus <= PAUZY_MS.length; pokus++) {
      if (pokus > 0) await pauza(PAUZY_MS[pokus - 1]);
      try {
        const r = await fetchFn(url, { ...init, signal: AbortSignal.timeout(CAS_DOTAZU_MS) });
        let telo = null;
        try { telo = await r.json(); } catch { /* prázdná nebo nečitelná odpověď */ }
        posledni = { status: r.status, telo, chyba: null };
        if (r.status !== 429 && r.status < 500) return posledni;
      } catch (e) {
        // Jen druh chyby (TimeoutError, TypeError…) — ne zpráva, ta by mohla nést adresu.
        posledni = { status: 0, telo: null, chyba: e instanceof Error ? e.name : 'chyba sítě' };
      }
    }
    return posledni;
  };
}

const proc = (r) => (r.status === 0 ? `síť: ${r.chyba}` : `HTTP ${r.status}`);
const neovereno = (r, co = 'služba neodpověděla, jak má') => ({ klic: 'neovereno', duvod: `${co} (${proc(r)})` });
const odmitnut = (duvod) => ({ klic: 'odmitnut', duvod });

/** Důvod odmítnutí od Googlu (kód z odpovědi, nikdy text) — nebo null, když klíč prošel. */
function googleOdmitl(r) {
  const duvody = (Array.isArray(r.telo?.error?.details) ? r.telo.error.details : [])
    .map((d) => d?.reason).filter((d) => typeof d === 'string' && /^[A-Z_]{3,60}$/.test(d));
  if (duvody.includes('API_KEY_INVALID')) return 'klíč je neplatný';
  if (r.status === 401) return 'klíč služba nepřijala (HTTP 401)';
  if (r.status === 403) return `služba je pro tenhle klíč vypnutá nebo zakázaná (HTTP 403${duvody[0] ? `, ${duvody[0]}` : ''})`;
  return null;
}

/**
 * Kontroly jednotlivých služeb. Každá vrací:
 *   klic: 'plati' | 'odmitnut' | 'neovereno', duvod?: text,
 *   nabidka?: jména modelů, která služba klíči nabízí (null = služba seznam nemá),
 *   potvrd?: dotaz na jeden model, když v seznamu není (služba může znát i zkrácené jméno).
 */
export const KONTROLY = {
  async gemini({ dotaz, klic }) {
    const nabidka = [];
    let dalsi = '';
    for (let strana = 0; strana < 20; strana++) {
      const r = await dotaz(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${dalsi ? `&pageToken=${encodeURIComponent(dalsi)}` : ''}`, { headers: { 'x-goog-api-key': klic } });
      const duvod = googleOdmitl(r) ?? (r.status === 400 ? 'klíč služba nepřijala (HTTP 400)' : null);
      if (duvod) return odmitnut(duvod);
      if (r.status !== 200 || !Array.isArray(r.telo?.models)) return neovereno(r);
      for (const m of r.telo.models) {
        const jmeno = String(m?.name ?? '').replace(/^models\//, '');
        if (jmeno) nabidka.push(jmeno);
      }
      dalsi = typeof r.telo.nextPageToken === 'string' ? r.telo.nextPageToken : '';
      if (!dalsi) break;
    }
    return { klic: 'plati', nabidka };
  },

  async anthropic({ dotaz, klic }) {
    const hlavicky = { 'x-api-key': klic, 'anthropic-version': '2023-06-01' };
    const nabidka = [];
    let za = '';
    for (let strana = 0; strana < 20; strana++) {
      const r = await dotaz(`https://api.anthropic.com/v1/models?limit=1000${za ? `&after_id=${encodeURIComponent(za)}` : ''}`, { headers: hlavicky });
      if (r.status === 401 || r.status === 403) return odmitnut(`klíč služba nepřijala (HTTP ${r.status})`);
      if (r.status === 402) return odmitnut('služba hlásí problém s platbou (HTTP 402)');
      if (r.status !== 200 || !Array.isArray(r.telo?.data)) return neovereno(r);
      for (const m of r.telo.data) if (typeof m?.id === 'string') nabidka.push(m.id);
      if (r.telo.has_more !== true || typeof r.telo.last_id !== 'string') break;
      za = r.telo.last_id;
    }
    return {
      klic: 'plati', nabidka,
      potvrd: async (model) => {
        const r = await dotaz(`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`, { headers: hlavicky });
        return r.status === 200 ? 'je' : r.status === 404 ? 'neni' : 'nevim';
      },
    };
  },

  async openai({ dotaz, klic }) {
    const hlavicky = { Authorization: `Bearer ${klic}` };
    const r = await dotaz('https://api.openai.com/v1/models', { headers: hlavicky });
    if (r.status === 401) return odmitnut('klíč služba nepřijala (HTTP 401)');
    // 403 = klíč platí, ale nemá právo číst seznam modelů (omezený klíč) — modely pak ověřit nejde.
    if (r.status === 403) return neovereno(r, 'klíč nemá právo číst seznam modelů');
    if (r.status !== 200 || !Array.isArray(r.telo?.data)) return neovereno(r);
    return {
      klic: 'plati',
      nabidka: r.telo.data.map((m) => m?.id).filter((id) => typeof id === 'string'),
      potvrd: async (model) => {
        const jeden = await dotaz(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, { headers: hlavicky });
        return jeden.status === 200 ? 'je' : jeden.status === 404 ? 'neni' : 'nevim';
      },
    };
  },

  async groq({ dotaz, klic }) {
    const r = await dotaz('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${klic}` } });
    if (r.status === 401 || r.status === 403) return odmitnut(`klíč služba nepřijala (HTTP ${r.status})`);
    if (r.status !== 200 || !Array.isArray(r.telo?.data)) return neovereno(r);
    // Stejně jako funkce: vyřazené modely (active: false) se nepočítají.
    return { klic: 'plati', nabidka: r.telo.data.filter((m) => m?.active !== false).map((m) => m?.id).filter((id) => typeof id === 'string') };
  },

  async mistral({ dotaz, klic }) {
    const r = await dotaz('https://api.mistral.ai/v1/models', { headers: { Authorization: `Bearer ${klic}` } });
    if (r.status === 401 || r.status === 403) return odmitnut(`klíč služba nepřijala (HTTP ${r.status})`);
    if (r.status !== 200 || !Array.isArray(r.telo?.data)) return neovereno(r);
    // „…-latest" bývá přezdívka (aliases) skutečného modelu — počítá se obojí.
    const nabidka = [];
    for (const m of r.telo.data) {
      if (typeof m?.id === 'string') nabidka.push(m.id);
      for (const a of Array.isArray(m?.aliases) ? m.aliases : []) if (typeof a === 'string') nabidka.push(a);
    }
    return { klic: 'plati', nabidka };
  },

  async openrouter({ dotaz, klic }) {
    const k = await dotaz('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${klic}` } });
    if (k.status === 401 || k.status === 403) return odmitnut(`klíč služba nepřijala (HTTP ${k.status})`);
    if (k.status !== 200) return neovereno(k);
    // Seznam modelů je veřejný (funkce ho čte taky bez klíče); používají se jen bezplatné („:free").
    const r = await dotaz('https://openrouter.ai/api/v1/models');
    if (r.status !== 200 || !Array.isArray(r.telo?.data)) return neovereno(r, 'klíč platí, ale seznam modelů se nenačetl');
    return { klic: 'plati', nabidka: r.telo.data.map((m) => m?.id).filter((id) => typeof id === 'string' && id.endsWith(':free')) };
  },

  async vision({ dotaz, klic }) {
    // Prázdný dotaz: nic nepřepisuje a nic nestojí. Neplatný klíč Google odmítne dřív, než se na dotaz podívá.
    const r = await dotaz('https://vision.googleapis.com/v1/images:annotate', {
      method: 'POST',
      headers: { 'x-goog-api-key': klic, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [] }),
    });
    const duvod = googleOdmitl(r);
    if (duvod) return odmitnut(duvod);
    // Platný klíč: 200, nebo 400 „špatný dotaz" (prázdný seznam fotek). Cokoli jiného = nešlo ověřit.
    if (r.status !== 200 && r.status !== 400) return neovereno(r);
    return { klic: 'plati', nabidka: null };
  },
};

/** Služby, u kterých si funkce vybírá z nabídky — prázdná nabídka znamená, že záloha nemá z čeho brát. */
const BERE_Z_NABIDKY = { groq: 'žádný model', openrouter: 'žádný bezplatný model' };

/**
 * Klíče AI služeb z app_secrets (jen řádky ze SLUZBY). Vrací { klice: Map, duvod: null } nebo { klice: null, duvod }.
 */
export async function nactiKlice({ dotaz, url, servisniKlic, sluzby = SLUZBY }) {
  const jmena = Object.values(sluzby).map((s) => s.klic);
  const zaklad = String(url).replace(/\/+$/, '');
  const r = await dotaz(`${zaklad}/rest/v1/app_secrets?select=key,value&key=in.(${jmena.join(',')})`, {
    headers: { apikey: servisniKlic, Authorization: `Bearer ${servisniKlic}` },
  });
  if (r.status !== 200 || !Array.isArray(r.telo)) return { klice: null, duvod: `tabulku app_secrets se nepodařilo přečíst (${proc(r)})` };
  const klice = new Map();
  for (const radek of r.telo) {
    if (typeof radek?.key === 'string' && typeof radek?.value === 'string' && radek.value.trim()) klice.set(radek.key, radek.value.trim());
  }
  return { klice, duvod: null };
}

/**
 * Modely uložené v nastavení bible („výměna modelu bez nasazení") — jako další pevné modely.
 * Vrací { modely, duvod }; duvod = proč se nastavení nepřečetlo (pak platí jen výchozí modely z kódu).
 */
export async function modelyZNastaveniBible({ dotaz, url, servisniKlic }) {
  const zaklad = String(url).replace(/\/+$/, '');
  const r = await dotaz(`${zaklad}/rest/v1/bible_nastaveni?select=klic,hodnota&klic=in.(${NASTAVENI_BIBLE_S_MODELEM.join(',')})`, {
    headers: { apikey: servisniKlic, Authorization: `Bearer ${servisniKlic}` },
  });
  if (r.status !== 200 || !Array.isArray(r.telo)) return { modely: [], duvod: `nastavení bible se nepodařilo přečíst (${proc(r)})` };
  const modely = [];
  for (const radek of r.telo) {
    const model = typeof radek?.hodnota === 'string' ? radek.hodnota.trim() : '';
    // Jméno modelu smí mít jen znaky jména — nic jiného se do výstupu nedostane.
    if (!model || !/^[A-Za-z0-9._:/-]{3,80}$/.test(model)) continue;
    const sluzba = sluzbaModelu(model);
    if (!sluzba) continue;
    modely.push({
      sluzba, model, druh: 'pevny', soubory: [], nastaveni: String(radek.klic),
      kcemu: `bible — nastavení \`${radek.klic}\``,
      kdyzZmizi: 'příslušná část bible (chat, překlad, přepis nebo přehledy) přestane fungovat, dokud se v nastavení bible nenastaví jiný model',
    });
  }
  return { modely, duvod: null };
}

const kde = (m) => (m.nastaveni ? `nastavení bible \`${m.nastaveni}\`` : m.soubory.map((s) => `\`${s}\``).join(', '));

/**
 * Jedna služba: klíč + modely. Vrací { id, stav: 'ok' | 'chyba' | 'neovereno', radky: [{ uroven, text }] }.
 */
export async function zkontrolujSluzbu({ id, sluzba, klic, modely, dotaz }) {
  const radky = [];
  const hotovo = () => ({
    id,
    stav: radky.some((r) => r.uroven === 'chyba') ? 'chyba' : radky.some((r) => r.uroven === 'neovereno') ? 'neovereno' : 'ok',
    radky,
  });
  const vymena = `Nový klíč: ${sluzba.sprava} → uložit do tabulky \`app_secrets\`, řádek \`${sluzba.klic}\`: ${KDE_JSOU_KLICE}`;

  if (!klic) {
    radky.push({ uroven: 'chyba', text: `🚨 **${sluzba.nazev}** — v tabulce \`app_secrets\` chybí řádek \`${sluzba.klic}\` (nebo je prázdný). Nefunguje: ${sluzba.kcemu}. ${vymena}` });
    return hotovo();
  }
  const v = await KONTROLY[id]({ dotaz, klic });
  if (v.klic === 'odmitnut') {
    radky.push({ uroven: 'chyba', text: `🚨 **${sluzba.nazev}** — ${v.duvod}. Nefunguje: ${sluzba.kcemu}. ${vymena}` });
    return hotovo();
  }
  if (v.klic === 'neovereno') {
    radky.push({ uroven: 'neovereno', text: `⚠️ **${sluzba.nazev}** — nešlo ověřit: ${v.duvod}. Zkusí se znovu při příštím běhu.` });
    return hotovo();
  }

  const nabidka = new Set(v.nabidka ?? []);
  const vPoradku = [];
  // Stejný model může být v seznamu z kódu i z nastavení bible — ověřuje se jednou, ale hlásí se všechna místa.
  const pevne = new Map();
  for (const m of modely.filter((x) => x.druh === 'pevny')) pevne.set(m.model, [...(pevne.get(m.model) ?? []), m]);
  for (const [model, mista] of pevne) {
    let je = nabidka.has(model) ? 'je' : 'neni';
    if (je === 'neni' && v.potvrd) je = await v.potvrd(model);
    if (je === 'je') { vPoradku.push(model); continue; }
    if (je === 'nevim') {
      radky.push({ uroven: 'neovereno', text: `⚠️ **${sluzba.nazev}** — model \`${model}\` nešlo ověřit (služba na dotaz neodpověděla). Zkusí se znovu při příštím běhu.` });
      continue;
    }
    radky.push({
      uroven: 'chyba',
      text: `🚨 **${sluzba.nazev}** — model \`${model}\` služba už nenabízí. K čemu je: ${mista.map((m) => m.kcemu).join('; ')}. Co se děje: ${mista.map((m) => m.kdyzZmizi).join('; ')}. Kde je: ${mista.map(kde).join('; ')} — vyměnit za nástupce (seznam modelů: \`scripts/lib/aiSluzby.mjs\`).`,
    });
  }

  const skupiny = new Map();
  for (const m of modely.filter((x) => x.druh === 'skupina')) skupiny.set(m.skupina, [...(skupiny.get(m.skupina) ?? []), m]);
  for (const [jmeno, cleny] of skupiny) {
    const funkcni = cleny.filter((m) => nabidka.has(m.model)).map((m) => m.model);
    if (funkcni.length > 0) { vPoradku.push(...funkcni); continue; }
    radky.push({
      uroven: 'chyba',
      text: `🚨 **${sluzba.nazev}** — služba nenabízí žádný z modelů pro „${jmeno}" (${cleny.map((m) => `\`${m.model}\``).join(', ')}). Co se děje: ${cleny[0].kdyzZmizi}. Kde je: ${kde(cleny[0])} — doplnit jména, která služba nabízí (seznam modelů: \`scripts/lib/aiSluzby.mjs\`).`,
    });
  }

  if (BERE_Z_NABIDKY[id] && nabidka.size === 0) {
    radky.push({ uroven: 'chyba', text: `🚨 **${sluzba.nazev}** — klíč platí, ale služba mu nenabízí ${BERE_Z_NABIDKY[id]}. Nefunguje: ${sluzba.kcemu}.` });
  }

  const preferovane = modely.filter((x) => x.druh === 'preferovany');
  const chybi = preferovane.filter((m) => !nabidka.has(m.model)).map((m) => m.model);
  if (!radky.some((r) => r.uroven === 'chyba' || r.uroven === 'neovereno')) {
    const co = v.nabidka === null
      ? 'klíč platí'
      : `klíč platí${vPoradku.length ? `, modely k dispozici (${[...new Set(vPoradku)].map((m) => `\`${m}\``).join(', ')})` : ''}${BERE_Z_NABIDKY[id] ? `, v nabídce ${nabidka.size} modelů` : ''}`;
    radky.push({ uroven: 'ok', text: `✅ **${sluzba.nazev}** — ${co}.` });
  }
  if (chybi.length > 0) {
    radky.push({ uroven: 'info', text: `ℹ️ ${sluzba.nazev} — v nabídce už nejsou: ${chybi.map((m) => `\`${m}\``).join(', ')}. Nic se neděje (funkce bere jiné z nabídky); při příští úpravě je ze seznamu v kódu vyřadit.` });
  }
  return hotovo();
}

/**
 * Celá kontrola. `klice` = Map z nactiKlice; `modelyBible` = modely z nastavení bible (smí být prázdné).
 */
export async function zkontrolujAiSluzby({ dotaz, klice, sluzby = SLUZBY, modely = MODELY, modelyBible = [] }) {
  const vsechnyModely = [...modely, ...modelyBible];
  const vysledky = [];
  for (const [id, sluzba] of Object.entries(sluzby)) {
    vysledky.push(await zkontrolujSluzbu({ id, sluzba, klic: klice.get(sluzba.klic) ?? null, modely: vsechnyModely.filter((m) => m.sluzba === id), dotaz }));
  }
  return vysledky;
}

/** Poslední pojistka: kdyby se do textu přece jen dostal klíč, nahradí se hvězdičkami. */
export function bezKlicu(text, tajne) {
  let cisty = String(text);
  for (const t of tajne) if (typeof t === 'string' && t.length >= 6) cisty = cisty.split(t).join('***');
  return cisty;
}

/**
 * Řádky do souhrnu, návratový kód a otisk nálezů (podle něj workflow pozná, jestli se od minula něco změnilo).
 * @param {{ nelzeProvest?: string | null, vysledky?: Awaited<ReturnType<typeof zkontrolujAiSluzby>>, poznamky?: string[], tajne?: string[] }} v
 */
export function souhrn({ nelzeProvest = null, vysledky = [], poznamky = [], tajne = [] }) {
  const cisti = (radky) => radky.map((r) => bezKlicu(r, tajne));
  const otiskZ = (radky) => createHash('sha256').update([...radky].sort().join('\n')).digest('hex').slice(0, 12);
  if (nelzeProvest) {
    const radky = cisti([`⚠️ Kontrolu AI služeb nešlo provést: ${nelzeProvest}`]);
    return { kod: 2, radky, otisk: otiskZ(radky) };
  }
  const vse = vysledky.flatMap((s) => s.radky);
  const poradi = { chyba: 0, neovereno: 1, ok: 2, info: 3 };
  const radky = cisti([...vse].sort((a, b) => poradi[a.uroven] - poradi[b.uroven]).map((r) => r.text));
  const nalezy = cisti(vse.filter((r) => r.uroven === 'chyba' || r.uroven === 'neovereno').map((r) => r.text));
  const kod = vse.some((r) => r.uroven === 'chyba') ? 1 : vse.some((r) => r.uroven === 'neovereno') ? 2 : 0;
  if (kod === 0) radky.unshift(`✅ **AI služby v pořádku:** ověřeno ${vysledky.length} služeb — klíče platí a modely, které appka volá, služby nabízejí.`);
  return { kod, radky: [...radky, ...cisti(poznamky)], otisk: otiskZ(nalezy) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const vActions = process.env.GITHUB_ACTIONS === 'true';
  let vysledek;
  if (!vActions && !process.argv.includes('--mimo-actions')) {
    console.error('Kontrola AI služeb pracuje s klíči z databáze. Běží v GitHub Actions (Actions → Kontrola AI služeb → Run workflow);');
    console.error('mimo ně jen s přepínačem --mimo-actions.');
    process.exit(2);
  }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const servisniKlic = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !servisniKlic) {
    vysledek = souhrn({ nelzeProvest: 'chybí VITE_SUPABASE_URL nebo SUPABASE_SERVICE_ROLE_KEY.' });
  } else {
    const dotaz = vyrobDotaz(fetch);
    const { klice, duvod } = await nactiKlice({ dotaz, url, servisniKlic });
    if (!klice) {
      vysledek = souhrn({ nelzeProvest: `${duvod}.`, tajne: [servisniKlic] });
    } else {
      // GitHub od teď hodnoty v logu nahradí hvězdičkami (řádek příkazu se nezobrazuje) — stejně jako
      // u zpracování knih (scripts/bible/zpracuj.py). Mimo Actions se klíč nikdy nevypisuje.
      if (vActions) for (const hodnota of klice.values()) if (/^[\x21-\x7e]{8,}$/.test(hodnota)) console.log(`::add-mask::${hodnota}`);
      const poznamky = [];
      let modelyBible = [];
      const bibleKlic = process.env.BIBLE_SUPABASE_SERVICE_ROLE_KEY;
      const bibleUrl = process.env.BIBLE_SUPABASE_URL;
      if (bibleKlic && bibleUrl) {
        const b = await modelyZNastaveniBible({ dotaz, url: bibleUrl, servisniKlic: bibleKlic });
        modelyBible = b.modely;
        poznamky.push(b.duvod
          ? `ℹ️ Bible: ${b.duvod} — ověřily se jen výchozí modely z kódu.`
          : `ℹ️ Bible: ověřeny i modely z nastavení (${[...new Set(b.modely.map((m) => m.model))].map((m) => `\`${m}\``).join(', ') || 'žádný není nastaven'}).`);
      } else {
        poznamky.push('ℹ️ Bible: modely z nastavení se nekontrolovaly (chybí přístup k projektu bible) — ověřily se jen výchozí modely z kódu.');
      }
      const vysledky = await zkontrolujAiSluzby({ dotaz, klice, modelyBible });
      vysledek = souhrn({ vysledky, poznamky, tajne: [servisniKlic, bibleKlic, ...klice.values()] });
    }
  }
  for (const r of vysledek.radky) console.log(r);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### Kontrola AI služeb', '', ...vysledek.radky.map((r) => `- ${r}`)].join('\n') + '\n');
  if (process.env.VYSLEDEK_SOUBOR) writeFileSync(process.env.VYSLEDEK_SOUBOR, JSON.stringify(vysledek));
  process.exitCode = vysledek.kod;
}
