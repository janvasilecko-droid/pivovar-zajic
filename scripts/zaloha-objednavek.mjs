// 💾 Denní ŠIFROVANÁ záloha databáze do git repozitáře.
// ---------------------------------------------------------------------------
// Repozitář je VEŘEJNÝ. Do 13. 9. 2026 se sem ukládaly objednávky a stáčení
// v čitelném JSONu — komukoli na internetu. Od té doby:
//   • každá tabulka je zašifrovaná (scripts/lib/sifraZalohy.mjs, AES-256-GCM),
//   • bez hesla ZALOHA_HESLO se nic nezapíše (ani nezašifrovaně),
//   • zálohuje se celá databáze kromě tajemství a provozních logů
//     (seznam a důvody: scripts/lib/zalohaTabulky.mjs).
//
// Proč pořád do gitu: je to zadarmo, mimo Supabase a VERZOVANÉ — každý den
// commit, dá se vrátit ke stavu k libovolnému dni. Šifrované soubory se ale
// nedají porovnávat po řádcích, proto se tabulka přepíše jen když se její
// obsah opravdu změnil (otisk v manifest.json) — jinak by repozitář rostl
// o celou zálohu každý den.
//
// Spouští .github/workflows/zaloha.yml; ručně „Run workflow" na kartě Actions.
//
// `--sada bible`: projekt bible (samostatný Supabase, R12) do zalohy/bible/ —
// BIBLE_SUPABASE_SERVICE_ROLE_KEY (adresa je pevná, jde přebít BIBLE_SUPABASE_URL).
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zasifruj, otisk } from './lib/sifraZalohy.mjs';
import { BIBLE_URL, bezVynechanych, mimoZalohu, sadaZalohy } from './lib/zalohaTabulky.mjs';
import { prectiArgumenty } from './lib/argumenty.mjs';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let SADA;
try {
  SADA = sadaZalohy(prectiArgumenty(process.argv.slice(2), { hodnoty: ['sada'] }).sada ?? 'hlavni');
} catch (e) {
  console.error(`Záloha se nespustila: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
const BIBLE = SADA.jmeno === 'bible';
const SLOZKA = resolve(KOREN, SADA.slozka);
const TABULKY = SADA.tabulky;
const URL_DB = BIBLE ? (process.env.BIBLE_SUPABASE_URL || BIBLE_URL) : (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
const KLIC = BIBLE ? process.env.BIBLE_SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
const HESLO = process.env.ZALOHA_HESLO;

const chybi = [
  !URL_DB && '  • SUPABASE_URL není nastavené',
  !KLIC && `  • ${BIBLE ? 'BIBLE_SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_SERVICE_ROLE_KEY'} není nastavený`,
  (!HESLO || HESLO.length < 12) && '  • ZALOHA_HESLO chybí nebo je kratší než 12 znaků',
].filter(Boolean);

if (chybi.length) {
  console.error(
    'Záloha se nespustila:\n' + chybi.join('\n') +
    '\n\nNa GitHubu se přidává v Settings → Secrets and variables → Actions.' +
    '\nBez hesla se záloha záměrně NEZAPÍŠE — repozitář je veřejný.',
  );
  process.exit(1);
}

/** Načte celou tabulku po stránkách. Tabulka, která v databázi (zatím) není, vrátí null. */
async function nactiVse(tabulka, poradi) {
  const STRANKA = 1000;
  const out = [];
  for (let od = 0; ; od += STRANKA) {
    const r = await fetch(`${URL_DB}/rest/v1/${tabulka}?select=*&order=${poradi}`, {
      headers: { apikey: KLIC, Authorization: `Bearer ${KLIC}`, Range: `${od}-${od + STRANKA - 1}` },
    });
    if (!r.ok) {
      const text = await r.text();
      // Tabulka z ještě nespuštěné migrace — záloha kvůli ní nesmí spadnout celá.
      if (r.status === 404 || /PGRST205|42P01|does not exist/.test(text)) return null;
      throw new Error(`${tabulka}: HTTP ${r.status} ${text.slice(0, 200)}`);
    }
    const davka = await r.json();
    out.push(...davka);
    if (davka.length < STRANKA) break;
    if (out.length > 500_000) break;
  }
  return out;
}

mkdirSync(SLOZKA, { recursive: true });
const cestaManifestu = resolve(SLOZKA, 'manifest.json');
const minule = existsSync(cestaManifestu) ? JSON.parse(readFileSync(cestaManifestu, 'utf8')) : { tabulky: {} };

const manifest = {
  format: 'pivovar-zaloha-manifest',
  v: 1,
  sada: SADA.jmeno,
  // Mění se při každém běhu → každý den commit → hlídač v appce pozná,
  // že záloha doběhla, i když se data nezměnila.
  datum: new Date().toISOString(),
  tabulky: {},
  nejsouVDatabazi: [],
};
let prepsano = 0;

for (const [tabulka, pk] of TABULKY) {
  const nactene = await nactiVse(tabulka, pk);
  if (nactene === null) { manifest.nejsouVDatabazi.push(tabulka); continue; }
  // Bez sloupců, které počítá databáze (VYNECHAT_SLOUPCE) — obnova by je zapsat nesměla.
  const radky = nactene.map((r) => bezVynechanych(tabulka, r));
  const text = JSON.stringify(radky, null, 1) + '\n';
  const sha256 = otisk(text);
  const soubor = resolve(SLOZKA, `${tabulka}.json.enc`);
  if (minule.tabulky?.[tabulka]?.sha256 !== sha256 || !existsSync(soubor)) {
    writeFileSync(soubor, zasifruj(text, HESLO), 'utf8');
    prepsano++;
  }
  manifest.tabulky[tabulka] = { radku: radky.length, sha256 };

  // Starý nešifrovaný soubor pryč (v historii gitu zůstává — viz OBNOVA.md).
  const stary = resolve(SLOZKA, `${tabulka}.json`);
  if (existsSync(stary)) unlinkSync(stary);
}

// 🔎 Pojistka proti zapomenuté tabulce (prověrka 4. 12. 2026): zeptat se ŽIVÉ databáze,
// co v ní je. Tabulka, která není v záloze ani mezi vědomě vynechanými, se zapíše do
// manifestu; workflow pak po uložení zálohy skončí chybou a založí issue. Záloha sama
// kvůli tomu nespadne (co zálohovat umí, uložit musí) a výpadek dotazu ji nezastaví.
if (!BIBLE) {
  try {
    const r = await fetch(`${URL_DB}/rest/v1/`, { headers: { apikey: KLIC, Authorization: `Bearer ${KLIC}` } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const popis = await r.json();
    const vDatabazi = Object.keys(popis?.definitions ?? {});
    if (!vDatabazi.length) throw new Error('databáze nevrátila seznam tabulek');
    manifest.nejsouVZaloze = mimoZalohu(vDatabazi);
  } catch (e) {
    manifest.kontrolaTabulek = `nešla ověřit (${e instanceof Error ? e.message : e})`;
  }
}

writeFileSync(cestaManifestu, JSON.stringify(manifest, null, 1) + '\n', 'utf8');

const dnes = manifest.datum.slice(0, 10);
writeFileSync(
  resolve(SLOZKA, 'README.md'),
  [
    BIBLE ? '# Zálohy projektu bible' : '# Zálohy',
    '',
    ...(BIBLE ? ['Katalog knihovny, nastavení, náklady na AI a ručně zadaná data bible (zkušenosti sládků, profil pivovaru, receptury a várky, webové zdroje, problémy) ze samostatného projektu Supabase (rozhodnutí R12). Obsah knih se nezálohuje.', ''] : []),
    `Poslední záloha: **${dnes}** · tabulek ${Object.keys(manifest.tabulky).length} · přepsáno ${prepsano}`,
    '',
    '🔐 **Soubory jsou zašifrované** (AES-256-GCM). Bez hesla `ZALOHA_HESLO` je',
    'nikdo nepřečte — a bez něj je nejde ani obnovit. Heslo musí být uložené i mimo GitHub.',
    '',
    BIBLE
      ? '**Obnova: [../OBNOVA.md](../OBNOVA.md)** — `node scripts/obnov-ze-zalohy.mjs --sada bible`'
      : '**Obnova: [OBNOVA.md](OBNOVA.md)** — `node scripts/obnov-ze-zalohy.mjs`',
    'nejdřív jen ukáže, co by se změnilo; zapisuje se až s `--opravdu`.',
    '',
    ...(manifest.nejsouVDatabazi.length
      ? [`⚠️ V databázi zatím nejsou (nespuštěná migrace?): ${manifest.nejsouVDatabazi.join(', ')}`, '']
      : []),
    ...(manifest.nejsouVZaloze?.length
      ? [`🚨 **V databázi jsou tabulky, které se NEZÁLOHUJÍ:** ${manifest.nejsouVZaloze.join(', ')} — přidej je do \`scripts/lib/zalohaTabulky.mjs\` (TABULKY, nebo NEZALOHOVAT s důvodem).`, '']
      : []),
    ...(manifest.kontrolaTabulek ? [`⚠️ Kontrola „je v záloze všechno?" ${manifest.kontrolaTabulek}.`, ''] : []),
    '_(Tenhle soubor přepisuje záloha při každém běhu — návod patří do OBNOVA.md.)_',
    '',
  ].join('\n'),
  'utf8',
);

console.log(`Záloha${BIBLE ? ' projektu bible' : ''} ${dnes}: ${Object.keys(manifest.tabulky).length} tabulek, přepsáno ${prepsano}` +
  (manifest.nejsouVDatabazi.length ? `, chybí v databázi: ${manifest.nejsouVDatabazi.join(', ')}` : '') +
  (manifest.nejsouVZaloze?.length ? `, NEZÁLOHUJÍ SE: ${manifest.nejsouVZaloze.join(', ')}` : '') +
  (manifest.kontrolaTabulek ? `, kontrola tabulek ${manifest.kontrolaTabulek}` : ''));
