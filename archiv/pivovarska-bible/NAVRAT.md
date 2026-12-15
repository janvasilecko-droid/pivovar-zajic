# Pivovarská bible a AI sládek — úschova (15. 12. 2026)

**Co to bylo:** odborná knihovna pivovarských knih (čtení, hledání podle slov i významu, kapitoly, překlady),
**AI sládek** (chat nad knihami a provozními daty, „Naučit AI sládka", výpočty, receptury, technologie, várky,
porovnání várek), samostatná instalovatelná aplikace **`/sladek/`** (vlastní manifest a ikona), obrazovka pro
schválení připojení Claude konektoru (`/claude-pripojeni`) a blok „Databáze bible" v Systému (migrace bible).
115 souborů: `src/screens/BibleScreen.tsx`, `SladekApp.tsx`, `src/components/bible/*`, `src/lib/bible*.ts`,
`MigraceBibleBlok.tsx`, `SladekAplikaceKarta.tsx`, `public/manifest-sladek.webmanifest`, ikony `icon-sladek-*`,
`public/migrace-bible*.json`, `scripts/vyrob-ikony-sladek.mjs` a jejich testy.

**Proč v úschově:** rozdělané a nepoužívané (majitel 15. 12. 2026). Pozor: AI sládek v appce je **jiná věc než role
`sladek`** (uživatelská role pivovaru) — ta zůstala a nesouvisí.

## Co zůstalo na serveru a běží dál (nezastavilo se)

Úschova se týká jen uživatelského rozhraní. Serverová část bible je na svém místě a **dál běží a stojí provoz**:

- `bible/` — edge funkce `bible-api`, `bible-chat`, `bible-mcp`, `bible-migrace`, migrace, testy; samostatný
  projekt Supabase bible (R12), databáze pro prohlížeč zavřená.
- `scripts/bible/` (zpracování knih), `scripts/bible-nasazeni.mjs`, workflow `.github/workflows/bible-zpracovani.yml`
  (cron každé 3 hodiny), kroky bible v `deploy.yml`, záloze, zkoušce obnovy a kontrole AI služeb.
- `docs/pivovarska-bible/` (návrh, rozhodnutí R1–R40) a `public/.well-known/oauth-authorization-server`
  (odkazuje na `/claude-pripojeni`, kde už obrazovka není — Claude konektor se nově připojit nedá).
- Hlavní projekt: ke knihám patřila jen práva modulu `bible` v tabulce práv; ta zůstala.

**Rozhodnutí majitele čeká:** jestli má do úschovy i serverová část (tím se zastaví zpracování knih, zálohy
a náklady na AI bible). Zatím nic z toho vypnuto není.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — lazy `BibleScreen`, `ClaudePripojeni`, přepínač profilu aplikace (`JE_SLADEK`), `/claude-pripojeni`.
- `src/main.tsx` — kořen aplikace podle profilu (hlavní aplikace × AI sládek).
- `src/lib/profilAplikace.ts` (+ test), `src/lib/vstupniStranka.ts` (+ test) — rozpoznání `/sladek/` a `/claude-pripojeni`.
- `src/components/Layout.tsx`, `src/lib/homeLayout.ts` (+ testy), `src/lib/vychoziPlocha.ts`, `src/lib/permissions.ts` —
  stránka, dlaždice, práva. Výchozí právo `bible` bylo **fail-closed** (`VYCHOZI_ULOZENA` s `bible: false`):
  bez výslovného povolení knihy nikdo nevidí (soukromé knihy chráněné autorským právem). Po návratu to zachovej.
- `src/screens/AppSettingsScreen.tsx` (karta instalace AI sládka), `AuditScreen.tsx` (blok migrací bible),
  `AuthScreen.tsx` (přihlášení v aplikaci AI sládek).
- `index.html` — manifest, název a ikona AI sládka na iPhonu; `public/_redirects` — nově přesměrování `/sladek`
  na hlavní aplikaci (po návratu odstranit).
- `vite.config.ts` — generování `public/migrace-bible*.json` při sestavení a plugin `pdfjsWasm` (čtení PDF v prohlížeči).
- `src/components/NavodPouziti.tsx` (+ test), `src/lib/pozvanka.ts` — oddíl Bible a AI sládek v Návodu.
- `src/lib/ikonyAplikace.test.ts`, `src/lib/swOffline.test.ts`, `bible/supabase/functions/_shared/chat.test.ts`,
  `bible/supabase/functions/_shared/vektory-napojeni.test.ts` — testy, které na bibli odkazovaly (v serverových
  testech bible odpadly jen aserce čtoucí archivované soubory klienta).

## Při návratu

- Závislost `pdfjs-dist` v `package.json` zůstala (kvůli čtení PDF), takže se nemusí znovu instalovat.
- Návrat samostatné aplikace: zruš přesměrování `/sladek` v `public/_redirects`; ikona nainstalovaná na ploše
  telefonu se po návratu zase otevře jako AI sládek.
- Pravidla bible (R12 samostatný projekt, migrace bible nikdy do `supabase/migrations`, obsah knih nikdy do gitu)
  platí dál — viz `CLAUDE.md`, sekce Pivovarská bible.

## Co serverová část (která běží dál) teď předpokládá — a co už neplatí

- **Odkazy `?page=bible&sub=…`** v odpovědích edge funkcí (`bible/supabase/functions/_shared/mcp.ts`, `nauceno.ts`,
  `nastroje.ts`, `odpoved-claude.ts`) vedou po úklidu na Domů — stránka `bible` v appce není. Po návratu zase fungují.
- **`bible-migrace`** stahuje SQL migrací ze souboru `/migrace-bible-sql.json`, který appka při sestavení generovala
  (blok v `vite.config.ts` je v patchi). Teď se nesestavuje, takže migrace bible z appky pustit nejde. Dokud se bible
  nevrátí, nové migrace do `bible/supabase/migrations` nepřidávat (viz `CLAUDE.md`).
- **Hlášky o chybějící migraci** v edge funkcích (`bible-chat`, `bible-api`, `_shared/vstupy.ts`, `_shared/nastroje.ts`)
  a v `docs/pivovarska-bible/` pořád radí „Systém → Databázové migrace → Databáze bible". Neměnily se (změna by
  vyžadovala nasazení funkcí bible); hlášky ve workflow `bible-zpracovani.yml` a ve `scripts/bible/*.py` už říkají, že
  blok je v úschově.
