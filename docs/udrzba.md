# Provoz a dlouhodobá údržba

Vzniklo z prověrky 4. 12. 2026 („projdi aplikaci a zjisti, jak ji udržet dlouhodobě stabilní
a udržitelnou"). Appka byla v provozu stabilní (od října 14 záznamů chyb, 58 z 60 nasazení bez
chyby), slabá místa byla **kolem ní**: záloha, vnější služby a to, že se na některé věci nikdo
nedíval. Tenhle soubor říká, co se teď hlídá samo, co zůstává na člověku a jaká pravidla platí
pro změny. Z čeho je projekt postavený, kde se spravují služby a přístupy a jak ho spustit, je
v [`predani.md`](predani.md).

## Co se hlídá samo

Když něco z toho selže, založí se **issue na GitHubu**
(https://github.com/janvasilecko-droid/pivovar-zajic/issues) — tam se dívej jako první.

| Co | Kdy | Kde | Co dělat, když spadne |
|---|---|---|---|
| Záloha databáze (šifrovaně do `zalohy/`) | denně | `.github/workflows/zaloha.yml` | Viz issue; nejčastěji chybějící secret |
| „Je v záloze každá tabulka?" | při každé záloze | `scripts/zaloha-objednavek.mjs`, `scripts/tabulky-mimo-zalohu.mjs` | Tabulku přidat do `scripts/lib/zalohaTabulky.mjs` (`TABULKY`, nebo `NEZALOHOVAT` s důvodem) |
| Zkouška obnovy zálohy | 1. den v měsíci | `.github/workflows/zkouska-obnovy.yml` | Viz `zalohy/OBNOVA.md` |
| Bez přihlášení není v databázi vidět nic | denně | `.github/workflows/opravneni.yml`, `scripts/zkontroluj-bez-prihlaseni.mjs` | Opravit pravidla (RLS) migrací — politiky jen pro přihlášené |
| Přehled zastaralých a zranitelných knihoven | 1. 1., 1. 4., 1. 7., 1. 10. | `.github/workflows/udrzba.yml`, `scripts/prehled-udrzby.mjs` | Udělat údržbu podle postupu v issue |
| Testy, velikost startu, starý Android, e2e | každé nasazení | `.github/workflows/deploy.yml` | Viz issue „Nasazení selhalo" |
| Co je ve startu appky (okna otevíraná klepnutím, přihlášení, grafy, Excel, PDF tam být nesmí) | každé nasazení | `scripts/zkontroluj-velikost.mjs`, `scripts/lib/startAppky.mjs` | Okno načítat přes `lazyStranka` + `OknoAzPriOtevreni`, ne přímým importem |
| WhatsApp most žije | průběžně | dlaždice „WhatsApp nechodí !" na Ploše, tabulka `whatsapp_most_stav` | `whatsapp-bridge/README.md` → „Když WhatsApp nechodí"; do opravy Objednávky → WhatsApp → „Vložit ručně" |
| Chyby v appce | průběžně | tabulka `app_errors`, Audit v appce | Podle zprávy; viz `CLAUDE.md` |

Pojistky zálohy jsou tři a navzájem se kryjí: test čte `CREATE TABLE` z migrací, druhý test čte
`src/lib/database.types.ts` (starší tabulky bez migrace) a záloha se při běhu zeptá živé
databáze. Do 4. 12. 2026 existovala jen ta prostřední, soubor typů se neobnovoval a dvanáct
novějších tabulek se potichu nezálohovalo.

## Co zůstává na člověku

Tohle žádný skript neověří:

- **Heslo zálohy `ZALOHA_HESLO` musí být uložené i mimo GitHub.** Bez něj zálohu nikdo neobnoví.
- **Dvoufázové ověření a záložní kódy** u GitHubu, Supabase, Cloudflare, Renderu a Googlu.
  Ztracený účet = ztracené nasazování nebo data.
- **Tokeny s vypršením** (Supabase pro nasazování funkcí) — termín do kalendáře; když vyprší,
  nasazení funkcí zčervená a v souhrnu běhu jsou odkazy na výměnu.
- **Klíče AI služeb** (Gemini, Anthropic, OpenAI, Groq, Mistral, OpenRouter, Google Vision) —
  kredit a platnost. Poskytovatelé staré modely vypínají; appka má záložní řetěz, ale ne nekonečný.
- **Podpisový klíč APK** (secret `ANDROID_DEBUG_KEYSTORE`, postup v `predani.md`) — kopii mít i
  mimo GitHub. Když se ztratí, další APK chce na každém telefonu odinstalovat starou verzi.

## Pravidla pro změny

1. **WhatsApp most zůstává na Renderu zdarma** (majitel 4. 12. 2026). Vzhůru ho drží cron
   v databázi (`whatsapp-bridge-keepalive`); placený tarif se nenavrhuje. Knihovna mostu je
   neoficiální — WhatsApp ji může kdykoli rozbít (1. 12. 2026), proto existuje `npm run zkouska-verze`.
2. **Start appky má strop 270 kB** (`scripts/zkontroluj-velikost.mjs`). Strop se nezvedá —
   když nová funkce neprojde, patří její kód do samostatného kusu (načte se, až když je potřeba).
   Úklid 5. 12. 2026: 268,0 → 246,4 kB. Ve startu byla okna, která první obrazovka nepotřebuje —
   poznámky a hledání (otevírají se klepnutím), přihlašovací obrazovka (přihlášený ji neuvidí),
   okno měsíčního úklidu (ukazuje se týden v měsíci) a dvě okna v horní liště, která už nešla
   otevřít. Jak na to u dalšího okna:
   - okno otevírané klepnutím: `const Okno = lazyStranka(() => import('…'))` a zabalit do
     `<OknoAzPriOtevreni otevreno={…}>` (`src/components/OknoAzPriOtevreni.tsx`) — po prvním
     otevření zůstává připojené, takže se chová jako dřív; přidat do `OKNA_V_PREDSTIHU`
     (`src/lib/predstih.ts`) a do pojistky `scripts/lib/startAppky.mjs`,
   - okno, které se ukazuje samo jen někdy: malá brána ve startu se stejným pravidlem, jakým se
     okno řídí samo (vzor `src/components/MesicniUklidBrana.tsx` + `src/lib/mesicniUklidOkno.ts`),
   - co je na první obrazovce vidět hned (Co stočit, Nakládka, tanky), ve startu zůstává —
     odložené načtení by jen přidalo poskočení obsahu,
   - bez signálu to funguje: kusy má telefon uložené od instalace verze (`public/sw.js`).
   Rozbor, co ve startu je: `npx vite build --sourcemap --outDir <jinam>` a sečíst podle zdrojů.
3. **Velké soubory se dělí postupně.** Soubor přes 1 500 řádků se při větší úpravě nerozšiřuje:
   nová logika jde do vlastního modulu v `src/lib/` (čistá funkce + test), nová část obrazovky do
   vlastní komponenty. Přepis najednou ne — jen to, čeho se úprava týká.
4. **Nasazení sdružovat.** Každé sloučení do `main`, které se týká appky, zvedne verzi a nabídne
   všem telefonům aktualizaci. Drobnosti patří do jedné změny. Změna jen v `whatsapp-bridge/`,
   `docs/`, `CLAUDE.md` nebo `zalohy/` appku nenasazuje (`paths-ignore` v `deploy.yml`).
5. **Nová tabulka = záznam v záloze** (jinak spadne test a později i záloha) a pravidla (RLS)
   jen pro přihlášené (jinak spadne denní kontrola oprávnění).
6. **Knihovny:** drobné verze při čtvrtletní údržbě; velké skoky (React, Vite, TypeScript…)
   po jednom a s celými testy. Tailwind 4 nejde, dokud appka drží Chrome 66 (`starsi-telefony.md`).
7. **Repozitář je veřejný.** Do kódu, testů, dokumentace ani `CLAUDE.md` nepatří jména lidí,
   obsah zpráv, tabulek ani knih — testy jen na vymyšlených datech.

## Vnější služby (na čem appka stojí)

| Služba | K čemu | Když nejde |
|---|---|---|
| Supabase (hlavní projekt) | databáze, přihlášení, serverové funkce | https://supabase.com/dashboard/project/sasqexjadvlqyticxwja |
| Supabase (projekt bible) | knihovna a AI sládek | https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx |
| Cloudflare Pages | web appky | https://zajic-pivovar.pages.dev |
| GitHub Actions | testy, nasazení, zálohy, kontroly | https://github.com/janvasilecko-droid/pivovar-zajic/actions |
| Render (zdarma) | WhatsApp most | https://dashboard.render.com |
| Gemini, Anthropic, OpenAI, Groq, Mistral, OpenRouter, Google Vision | čtení objednávek, AI sládek | klíče v `app_secrets` (zapisuje správce v appce) |

## Co prověrka změřila a zatím se nedělalo

- `src/lib/database.types.ts` je z 12. 10. 2026 a novější tabulky v něm nejsou (přegenerování
  chce `SUPABASE_ACCESS_TOKEN`: `npm run typy-db`). Záloha na něm už nestojí; kód k novým
  tabulkám přistupuje bez typové kontroly.
- Rychlý import v okně „Čtení objednávek z WhatsAppu" (tlačítko u přečtené zprávy) se po přečtení
  hned zase skryje — seznam se načte znovu a přečtené výsledky zahodí. Zprávy se schvalují
  v kontrolním okně, takže to nikomu nechybí; kód tam ale leží nepoužitý.
- V kódu je 728 míst s typem `any` (bez testů) a 13 souborů přes 1 500 řádků — viz pravidlo 3.
