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
Otevřené issue má znamenat „teď je něco špatně": hlášení o nasazení a o AI službách se po nápravě
zavírají sama. (Do 7. 12. 2026 se hlášení „Nasazení selhalo" nezavírala — viselo jich 81 od září
a skutečný poplach by mezi nimi zapadl.)

| Co | Kdy | Kde | Co dělat, když spadne |
|---|---|---|---|
| Záloha databáze (šifrovaně do `zalohy/`) | denně | `.github/workflows/zaloha.yml` | Viz issue; nejčastěji chybějící secret |
| „Je v záloze každá tabulka?" | při každé záloze | `scripts/zaloha-objednavek.mjs`, `scripts/tabulky-mimo-zalohu.mjs` | Tabulku přidat do `scripts/lib/zalohaTabulky.mjs` (`TABULKY`, nebo `NEZALOHOVAT` s důvodem) |
| Zkouška obnovy zálohy | 1. den v měsíci | `.github/workflows/zkouska-obnovy.yml` | Viz `zalohy/OBNOVA.md` |
| Bez přihlášení není v databázi vidět nic | denně | `.github/workflows/opravneni.yml`, `scripts/zkontroluj-bez-prihlaseni.mjs` | Opravit pravidla (RLS) migrací — politiky jen pro přihlášené |
| Přehled zastaralých a zranitelných knihoven | 1. 1., 1. 4., 1. 7., 1. 10. | `.github/workflows/udrzba.yml`, `scripts/prehled-udrzby.mjs` | Udělat údržbu podle postupu v issue |
| Testy, velikost startu, starý Android, e2e | každé nasazení | `.github/workflows/deploy.yml` | Viz issue „Nasazení selhalo". Po dalším nasazení, které projde celé, se issue zavře samo (job `uklid-hlaseni`) |
| Co je ve startu appky (okna otevíraná klepnutím, přihlášení, grafy, Excel, PDF tam být nesmí) | každé nasazení | `scripts/zkontroluj-velikost.mjs`, `scripts/lib/startAppky.mjs` | Okno načítat přes `lazyStranka` + `OknoAzPriOtevreni`, ne přímým importem |
| Klíče AI služeb platí a modely, které appka volá, služby ještě nabízejí | každé pondělí | `.github/workflows/ai-sluzby.yml`, `scripts/zkontroluj-ai-sluzby.mjs` | Podle issue: vyměnit klíč (odkaz je v issue), nebo nahradit model v kódu. Po nápravě se issue zavře samo |
| Seznam modelů (`scripts/lib/aiSluzby.mjs`) odpovídá kódu | každé nasazení | `src/lib/aiSluzby.test.ts` | Model ve funkci dopsat do seznamu (nebo ze seznamu vyřadit ten, který v kódu už není) |
| WhatsApp most žije | průběžně | dlaždice „WhatsApp nechodí !" na Ploše, tabulka `whatsapp_most_stav` | `whatsapp-bridge/README.md` → „Když WhatsApp nechodí"; do opravy Objednávky → WhatsApp → „Vložit ručně" |
| Chyby v appce | průběžně | tabulka `app_errors`, Audit v appce | Podle zprávy; viz `CLAUDE.md` |

**Plánované běhy GitHub nepouští přesně.** Změřeno 20. 11.–6. 12. 2026: záloha plánovaná na
2:30 UTC běží většinou mezi 10. a 12. hodinou UTC, 1. 12. běžela až v 19:36 a běh z 2. 12. se
spustil až 3. 12. v 0:44 — ten den tedy záloha nevznikla. Měsíční zkouška obnovy 1. 12. běžela
ve 23:26. Když ráno plánovaný běh „chybí", není to chyba, přijde později; poplach je až issue.
Záloha je pokaždé celý snímek, takže zpožděný běh nic neztrácí — jen je poslední záloha starší.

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
- **Kredit u AI služeb** (Gemini, Anthropic, OpenAI, Groq, Mistral, OpenRouter, Google Vision).
  Platnost klíčů a vypnuté modely hlídá týdenní kontrola (výš); ta ale žádnou AI nevolá, takže
  vyčerpaný kredit nepozná — ukáže se až hláškou při čtení v appce. A pozná model, až když ho
  služba vypne, ne předem: oznámení poskytovatelů o konci modelu (chodí e-mailem) nezahazovat.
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
   `docs/`, `CLAUDE.md`, `zalohy/` nebo `archiv/` appku nenasazuje (`paths-ignore` v `deploy.yml`).
5. **Nová tabulka = záznam v záloze** (jinak spadne test a později i záloha) a pravidla (RLS)
   jen pro přihlášené (jinak spadne denní kontrola oprávnění).
6. **Knihovny:** bezpečnostní opravy hned, vývojové nástroje při čtvrtletní údržbě, knihovny, které
   jdou do telefonů, jen s důvodem a s měřením startu; velké skoky (React, Vite, TypeScript…) po
   jednom a s celými testy. Co se drží a proč: níž „Knihovny: co se drží a proč".
7. **Repozitář je veřejný.** Do kódu, testů, dokumentace ani `CLAUDE.md` nepatří jména lidí,
   obsah zpráv, tabulek ani knih — testy jen na vymyšlených datech.
8. **Nový model nebo nová AI služba ve funkci = řádek v `scripts/lib/aiSluzby.mjs`** (jinak spadne
   test). Seznam říká, který model kde běží, k čemu je a co se stane, když ho služba vypne — a čte
   ho týdenní kontrola. Jméno modelu zůstává napsané v kódu funkce; do seznamu se opisuje.
9. **Nepoužívané části appky jdou do úschovy `archiv/`, ne do „skrytých" příznaků** (úklid 15. 12. 2026: Obchod,
   Pivovarská bible, Exkurze, Kniha jízd, Sanitační deníky + HACCP, Sklo/Etikety/Podtácky, Kalendář, Zpětná vazba).
   Zdrojáky se přesunou `git mv` s původními cestami, zapojení se z appky odstraní (stránka, dlaždice, práva, Návod,
   testy) a databáze zůstane beze změny. Návod, seznam toho, co tam je, a postup návratu: `archiv/README.md`;
   přehled stále skrytých věcí: `docs/skryte-moduly.md`. Archiv nekontrolují typy, testy ani lint a nenasazuje se
   (`paths-ignore`), takže kód v něm časem zastará — po návratu ho vždy prověř. Start appky po tomhle úklidu: 237,3 kB.

## Knihovny: co se drží a proč (stav 5. 12. 2026)

Čtvrtletní issue vypíše, co je zastaralé. Tady je, co se s tím (ne)má dělat naslepo:

| Knihovna | Stav | Proč |
|---|---|---|
| `@capacitor/android`, `core`, `cli`, `app` | 5. 12. zvednuto na 8.6.3 | `@capacitor/android` 8.4.2 mělo kritickou chybu (cizí obsah šel načíst na adrese aplikace). npm ho vede jako vývojovou závislost, ale jeho kód jde do APK — přehled ho proto počítá zvlášť. Čtyři balíčky držet na stejné verzi. Nové APK se do telefonu nedostane samo: stáhnout z https://zajic-pivovar.pages.dev/apk |
| `@supabase/supabase-js` | drží se 2.110.7 | 2.120.0 zvětší start o 4,6 kB a nic bezpečnostního neopravuje. Aktualizovat, až bude důvod (oprava, kterou appka potřebuje) — s měřením startu a zkouškou bez signálu v prohlížeči |
| `lucide-react` (ikony) | drží se 1.25.0 | 1.88.0 zvětší start o 1,4 kB; ikony se mezi verzemi překreslují, změna by byla vidět |
| `recharts` (grafy) | drží se 3.10.1 | bez důvodu; grafy Statistiky jsou vyladěné na tuhle verzi |
| `wrangler` (nasazení na Cloudflare) | drží se 4.118.0 | novější si přes nepovinnou závislost přitáhne druhou kopii vitest 5 + vite 8 (o 117 balíčků víc). Zvednout zároveň s vitestem 5 |
| `vitest`, `vite`, `esbuild` | velké skoky, čekají | hlášené chyby se týkají vývojového serveru a rozhraní testů, do telefonů nejdou. Vitest 5 a Vite 8 každý zvlášť, s celými testy |
| React 19, TypeScript 7, Tailwind 4 | velké skoky, čekají | Tailwind 4 nejde kvůli Chrome 66 (`starsi-telefony.md`) |

Jak aktualizovat jen vybrané (holé `npm update` zvedne všechno v rozsahu `package.json`):
`npm update <jména…>` a `npm audit fix`; co se zvednout nemá, na tu chvíli připnout v `package.json`
na přesnou verzi a po `npm audit fix` vrátit rozsah zpět (`npm install` pak zámek nechá být).
Po aktualizaci nástrojů (postcss, autoprefixer) porovnat snímky obrazovek před a po — 5. 12. byly
na pixel stejné.

## Vnější služby (na čem appka stojí)

| Služba | K čemu | Když nejde |
|---|---|---|
| Supabase (hlavní projekt) | databáze, přihlášení, serverové funkce | https://supabase.com/dashboard/project/sasqexjadvlqyticxwja |
| Supabase (projekt bible) | knihovna a AI sládek | https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx |
| Cloudflare Pages | web appky | https://zajic-pivovar.pages.dev |
| GitHub Actions | testy, nasazení, zálohy, kontroly | https://github.com/janvasilecko-droid/pivovar-zajic/actions |
| Render (zdarma) | WhatsApp most | https://dashboard.render.com |
| Gemini, Anthropic, OpenAI, Groq, Mistral, OpenRouter, Google Vision | čtení objednávek, AI sládek, diktování | klíče v tabulce `app_secrets` (https://supabase.com/dashboard/project/sasqexjadvlqyticxwja/editor); který model kde běží: `scripts/lib/aiSluzby.mjs`; stav hlídá workflow „Kontrola AI služeb" |

## Co prověrka změřila a zatím se nedělalo

- Funkce `analyze-reviews` (rozbor recenzí) nemá v appce žádné volání a počítání lahví z fotky
  (`count-bottles`) nemá od zavedení omezovače volání (migrace z 22. 8. 2026) v tabulce
  `edge_rate_limits` jediné volání. Obě 5. 12. 2026 přešly
  na nový model Claude spolu se čtením uzávěrky (dosavadní Anthropic 30. 11. vypnul), ale naostro to
  ověřené není — z vývoje se klíč majitele nepoužívá. Jestli je majitel nechce, patří smazat.

- `src/lib/database.types.ts` je z 12. 10. 2026 a novější tabulky v něm nejsou (přegenerování
  chce `SUPABASE_ACCESS_TOKEN`: `npm run typy-db`). Záloha na něm už nestojí; kód k novým
  tabulkám přistupuje bez typové kontroly.
- Rychlý import v okně „Čtení objednávek z WhatsAppu" (tlačítko u přečtené zprávy) se po přečtení
  hned zase skryje — seznam se načte znovu a přečtené výsledky zahodí. Zprávy se schvalují
  v kontrolním okně, takže to nikomu nechybí; kód tam ale leží nepoužitý.
- V kódu je 728 míst s typem `any` (bez testů) a 13 souborů přes 1 500 řádků — viz pravidlo 3.
