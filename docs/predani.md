# Předání projektu — jak to spustit, kde co je, kdo má jaké přístupy

Jedna stránka pro programátora (nebo AI), který projekt přebírá. Sepsáno 4. 12. 2026 na žádost majitele
(dokument „stav projektu a rizika“, doporučení 3). **Žádné tajné hodnoty sem nepatří** — jen názvy a místa,
kde se spravují. Repozitář je veřejný.

## Co to je

Provozní aplikace minipivovaru: objednávky (i automaticky z WhatsAppu a fotek), sklad, stáčení, fasování,
rozvoz, sklep a tanky, statistiky. Od 15. 12. 2026 jsou nepoužívané části (obchod, kniha jízd, sanitační deníky,
exkurze, odborná knihovna s AI sládkem „bible“…) v úschově ve složce `archiv/` (`archiv/README.md`); serverová část
bible běží dál. Používá ji asi šest lidí naživo, hlavně z telefonu. Majitel: Jan Vasilečko (Vasil).

## Pravidla provozu (nejdřív přečíst)

Pokyny pro práci na projektu jsou v [`CLAUDE.md`](../CLAUDE.md). Nejdůležitější:

- **Uzavřené měsíce se nemění** (říjen 2026 je uzavřený) a **data se neopravují** bez výslovné žádosti majitele —
  chyby se jen oznámí, opraví je majitel v appce.
- **Migrace databáze se nespouští samy.** Pouští je majitel v appce: Audit → Databázové migrace.
- Každý `UPDATE`/`DELETE` v migraci musí mít `WHERE` (Supabase má `pg_safeupdate`).
- S majitelem česky, stručně a vždy s přesným odkazem, kde má co udělat. Nikdy po něm nechtít klíč do chatu.

## Z čeho je postavená

| Část | Technologie | Kde v repozitáři |
| --- | --- | --- |
| Obrazovky | React 18 + TypeScript, Vite, Tailwind 3 | `src/screens`, `src/components` |
| Výpočty a pravidla | TypeScript, každý soubor s testem vedle | `src/lib` |
| Databáze | PostgreSQL v Supabase (RLS, triggery, RPC) | `supabase/migrations` |
| Serverové funkce | Supabase Edge Functions (Deno) | `supabase/functions` |
| Aplikace pro Android | Capacitor 8 (APK obaluje web) | `android`, `capacitor.config.json` |
| WhatsApp most | Node.js na Renderu | `whatsapp-bridge` |
| Bible (zpracování knih a AI na serveru; rozhraní je od 15. 12. 2026 v úschově) | samostatný projekt Supabase | `bible` |
| Testy | Vitest + Testing Library | `*.test.ts(x)` vedle souborů |

Knihovny aplikace: 11 (React, Supabase, Capacitor, ikony lucide, grafy recharts, PDF.js — jen pro archivovanou bibli, Excel, dvě písma).

## Služby a kde se spravují

| Služba | K čemu | Správa |
| --- | --- | --- |
| Supabase — hlavní | data, přihlášení, serverové funkce | https://supabase.com/dashboard/project/sasqexjadvlqyticxwja |
| Supabase — bible | knihy, AI sládek | https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx |
| Cloudflare Pages | hostuje web https://zajic-pivovar.pages.dev | účet majitele na Cloudflare |
| GitHub | kód, nasazení (Actions), noční zálohy, APK (Releases) | https://github.com/janvasilecko-droid/pivovar-zajic |
| Render | WhatsApp most (`whatsapp-bridge`) | https://dashboard.render.com (služba `whatsapp-bridge`) |
| Google Gemini | čtení zpráv a fotek objednávek | klíč v `app_secrets` |
| Anthropic Claude | AI sládek a zpracování knih v bibli, počítání z fotky | `ANTHROPIC_API_KEY` v `app_secrets` |
| OpenAI | diktování, hledání v knihách podle významu (embeddingy) | `OPENAI_API_KEY` v `app_secrets` |
| Groq, Mistral, OpenRouter, Google Vision | zálohy čtení objednávek, přepis fotek | klíče v `app_secrets` |
| WhatsApp | objednávky od odběratelů (neoficiální napojení přes most) | spárovaný telefon majitele |

## Přístupy a tajné klíče (jen názvy)

- **GitHub → Settings → Secrets → Actions**
  (https://github.com/janvasilecko-droid/pivovar-zajic/settings/secrets/actions):
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN` (nasazení
  funkcí a databáze), `CF_API_TOKEN` (Cloudflare), `ZALOHA_HESLO` (šifrování záloh), `BIBLE_SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_BIBLE_ACCESS_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `SEND_TOKEN` (hlášení selhání do WhatsAppu, nepovinné),
  `ANDROID_DEBUG_KEYSTORE` (stálý podpis APK, viz níž).
- **Tabulka `app_secrets`** v hlavní databázi: klíče AI služeb, `WHATSAPP_CRON_SECRET`, nastavení e-mailu exportu.
  Čte ji jen server; do appky se hodnoty nevrací. Který model které AI služby kde běží, je v
  `scripts/lib/aiSluzby.mjs`; klíče a modely každé pondělí ověřuje workflow „Kontrola AI služeb"
  (nález založí issue).
- **Supabase klíče**: https://supabase.com/dashboard/project/sasqexjadvlqyticxwja/settings/api-keys,
  osobní tokeny: https://supabase.com/dashboard/account/tokens.

## Jak to spustit u sebe

```
npm ci
cp .env.example .env      # doplnit VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY
npm run dev               # appka na http://localhost:5173
npx vitest run            # všechny testy (~10 min)
npm run build             # sestavení do dist/
```

## Nasazení

Každý push do `main` spustí [GitHub Actions](https://github.com/janvasilecko-droid/pivovar-zajic/actions)
(`.github/workflows/deploy.yml`): testy a kontroly vzhledu → sestavení a nasazení webu na Cloudflare → APK do
Releases → nasazení serverových funkcí. Když cokoli spadne, nic se nevydá a vznikne issue (přijde e-mailem).
Výjimka: změna jen v `whatsapp-bridge/`, `docs/`, `CLAUDE.md` nebo `zalohy/` appku nenasazuje (`paths-ignore`) —
most si z `main` bere Render sám.
CI samo přidává commity „chore: bump version [skip ci]“ — před pushem `git pull --rebase origin main`.

Migrace se do appky dostanou s nasazením, ale **spouští je majitel** (Audit → Databázové migrace).

## Zálohy a obnova

- Každou noc (2:30 UTC, `.github/workflows/zaloha.yml`) se hlavní databáze zašifrovaně zazálohuje do `zalohy/`.
  Heslo je `ZALOHA_HESLO`.
- Obnova: `node scripts/obnov-ze-zalohy.mjs` (bez přepínače jen ukáže, co by se změnilo; zapisuje až s `--opravdu`).
  Zkouška obnovy běží 1. den v měsíci (`zkouska-obnovy.yml`).
- Záloha si při každém běhu ověří, že v ní je každá tabulka z databáze; nová tabulka patří do
  `scripts/lib/zalohaTabulky.mjs`. Co dalšího se hlídá samo a co je na člověku: [`udrzba.md`](udrzba.md).

## WhatsApp

- Most na Renderu přijímá zprávy a posílá je do `whatsapp_incoming`; server je přečte AI (`whatsapp-auto-parse`,
  každé 3 minuty) a člověk je zkontroluje v Objednávky → WhatsApp.
- Když most nejede: Objednávky → WhatsApp → **Vložit ručně** — zkopírovaná zpráva jde do stejné fronty
  (`src/lib/rucniZpravaWhatsApp.ts`). Diagnostika a postup: `whatsapp-bridge/README.md`.

## Aplikace pro Android (APK)

- Stahuje se z https://zajic-pivovar.pages.dev/apk (vždy nejnovější), instalační průvodce
  https://zajic-pivovar.pages.dev/instalace. Potřebuje Android 7+.
- **Stálý podpisový klíč:** bez secretu `ANDROID_DEBUG_KEYSTORE` podepíše CI každé APK novým klíčem a novou verzi
  nejde nainstalovat přes starší. Se secretem je klíč stejný. Secret = keystore v base64 se standardním heslem
  `android` a aliasem `androiddebugkey`:
  ```
  keytool -genkeypair -v -keystore debug.keystore -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
  base64 -w0 debug.keystore   # výstup vložit jako hodnotu secretu, soubor pak smazat
  ```
  První APK se stálým klíčem je potřeba nainstalovat po odinstalaci staré verze, další už jdou přes sebe.
  Když se secret ztratí, nový klíč znamená ještě jednu odinstalaci.

## Kde hledat další dokumentaci

- `docs/udrzba.md` — provoz a dlouhodobá údržba (co se hlídá samo, pravidla pro změny), `docs/README.md` — rozcestník,
  `docs/offline.md` — práce bez signálu, `docs/starsi-telefony.md` — podpora starších telefonů,
  `docs/pivovarska-bible/` — bible a AI sládek, `whatsapp-bridge/README.md` — most, `TESTING.md` — testy.
- Rozhodnutí majitele s datem jsou v `CLAUDE.md` u příslušného tématu.
