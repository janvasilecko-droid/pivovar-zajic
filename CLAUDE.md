# Pivovar Zajíc — pokyny pro Claude

## Komunikace s majitelem
- Odpovídej česky, stručně.
- **Vždycky posílej přesné odkazy** na místo, kde má něco udělat (Supabase,
  GitHub, stránka v appce). Majitel nechce nic hledat — „pošli mi odkazy,
  nechci nic hledat, pamatuj si to" (9. 10. 2026).
- Nikdy nežádej, ať do chatu vloží klíč, token nebo heslo.
- Data v databázi nemazat a nehádat; správnost má přednost před rychlostí
  („radši ať je to pomalé, ale správné").

## Odkazy, které se hodí
- Supabase projekt: https://supabase.com/dashboard/project/sasqexjadvlqyticxwja
- Supabase klíče projektu (Secret key `sb_secret_…` = dřívější service_role):
  https://supabase.com/dashboard/project/sasqexjadvlqyticxwja/settings/api-keys
- Supabase osobní tokeny (pro GitHub `SUPABASE_ACCESS_TOKEN`):
  https://supabase.com/dashboard/account/tokens
- GitHub secret pro nasazení:
  https://github.com/janvasilecko-droid/pivovar-zajic/settings/secrets/actions/SUPABASE_ACCESS_TOKEN
- GitHub Actions (běhy nasazení):
  https://github.com/janvasilecko-droid/pivovar-zajic/actions
- URL projektu: https://sasqexjadvlqyticxwja.supabase.co
- **Projekt bible** (samostatný Supabase, rozhodnutí R12 — knihy, zpracování,
  náklady na AI): https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx
  · klíče: https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx/settings/api-keys
  · URL: https://cegrelgvkygcatupqwrx.supabase.co
- GitHub secrets pro bibli: `SUPABASE_BIBLE_ACCESS_TOKEN` (nasazení funkcí bible)
  a `BIBLE_SUPABASE_SERVICE_ROLE_KEY` (worker a záloha):
  https://github.com/janvasilecko-droid/pivovar-zajic/settings/secrets/actions
- `SUPABASE_BIBLE_ACCESS_TOKEN` (uložen 31. 10. 2026): podle majitele **bez
  vypršení („never")** — tedy nejspíš starší typ tokenu s přístupem k celému
  účtu. Funguje; bezpečnější je omezený token
  (https://supabase.com/dashboard/account/tokens): preset No access, jen projekt
  `cegrelgvkygcatupqwrx`, práva Edge Functions + Edge Function Secrets (obě
  Read-write). Ten ale vyprší nejpozději za rok a práva nejdou měnit — pak krok
  „Edge funkce projektu bible" v Build & Deploy zčervená (web se nasadí dál)
  a v souhrnu běhu jsou odkazy na výměnu.

## Databáze
- **Uzavřené měsíce se nemění.** Říjen 2026 je uzavřený — majitel 18. 11. 2026:
  „Na data ze října nesahej, to je uzavřený". Objednávky, pohyby skladu ani jiné
  záznamy s datem v uzavřeném měsíci neopravuj, nepřepisuj a nedorovnávej — ani
  migrací, ani přímo v databázi, ani když v nich najdeš chybu. Chybu jen oznam
  majiteli a nech to na něm. Který další měsíc je uzavřený, řekne majitel. Databáze si zavřené měsíce eviduje v tabulce
  `closed_months` (k 15. 12. 2026: 2026-09, 2026-10, 2026-11) — to je nejspolehlivější seznam; září se tím počítá taky.
  **Listopad 2026 je taky uzavřený** — majitel 15. 12. 2026: „na listopadový nekoukej, to už je uzavřený": neměň ho
  a v dotazech do něj ani nekoukej (filtruj `entry_date` / `delivery_date` od 1. 12. 2026).
- **Data neopravuj.** Majitel 19. 11. 2026: „Neopravuj žádný data". Chyby
  v objednávkách, skladu, pohybech ani jinde (zdvojené zápisy, rozdíl proti
  fyzickému stavu …) neopravuj, nepřepisuj, nemaž ani nedorovnávej — ani
  migrací, ani přímo v databázi. Jen je oznam a pošli odkaz, kde je majitel
  vidí; opraví je sám v appce. Opravu dělej, až když o ni majitel výslovně
  požádá.
- Migrace se NEspouští samy (`AUTO_MIGRACE` není „ano"). Majitel je pouští
  v appce: Audit → Databázové migrace. Migrace projektu bible
  (`bible/supabase/migrations`, nikdy do `supabase/migrations`) se z appky od 15. 12. 2026 pouštět nedají — blok
  „Databáze bible" je v úschově (`archiv/pivovarska-bible/`); dokud se bible nevrátí, nové migrace nepřidávat.
- Supabase má pg_safeupdate: každý UPDATE/DELETE v migraci musí mít WHERE.
- Přístup Claude do databáze: proměnné prostředí `VITE_SUPABASE_URL`
  a `SUPABASE_SERVICE_ROLE_KEY` v nastavení prostředí (projeví se v nové relaci).

## Úschova nepoužívaných částí (archiv/, 15. 12. 2026)
- Majitel 15. 12. 2026: „z aplikace odstraň někam do úschovy přebytečné věci: obchod, pivovarská bible, exkurze, knihu jízd,
  sanitační deníky… funkce, který jsou rozdělaný a nepoužívají se, hlavně musí fungovat čtení z WhatsAppu, objednávky,
  fasování celkově, tanky, závoz… kalkulačky, rozbor, aplikace stále musí být funkční — jen ulož a odstraň z aplikace
  nepotřebné věci, případně rozdělané; teď se na nich dělat nebude, ať tam zbytečně nepřekážejí a zjednoduší to tu appku."
- Zdrojáky jsou ve složce `archiv/` (Obchod, Pivovarská bible + AI sládek, Exkurze, Kniha jízd, Sanitační deníky + HACCP,
  Sklo/Etikety/Podtácky, Kalendář, Zpětná vazba, okno check-listů na ploše) s původními cestami. **Co tam je, proč a jak
  to vrátit: `archiv/README.md`** a `NAVRAT.md` v každé složce. V appce po nich nezbyla dlaždice, stránka ani odkaz;
  starý odkaz vede na Domů (`ODSTRANENE_STRANKY` v `src/lib/skryteModuly.ts`, přehled `docs/skryte-moduly.md`).
- **Do `archiv/` nesahej a nic z něj nevracej, dokud o to majitel nepožádá.** Archiv se nekontroluje (tsc, vitest, eslint ho
  přeskakují, nasazení ho ignoruje) a nová funkce z něj nesmí nic importovat. Smazat složku z archivu smí jen se souhlasem majitele.
- **Databáze se nemění:** tabulky těch částí (`obchod_*`, `logbook_*`, `exkurze`, `sklo_promo_entries`, `calendar_events`,
  `feedback_notes`, …) zůstaly i s daty, dál se zálohují, žádná migrace se kvůli úklidu nespouštěla. Sdílené tabulky
  (`sanitation_logs`, `keg_/bottle_sanitation_logs`, `label_purchases`, `obal_nakupy`, `checklisty_hotovo`, `vehicles`)
  čte živá appka.
- **Serverová část bible běží dál** (edge funkce `bible-*`, zpracování knih v Actions každé 3 hodiny, zálohy, náklady na AI;
  `/claude-pripojeni` v appce už není, takže se Claude konektor nově připojit nedá). Jestli ji taky uložit do úschovy,
  rozhodne majitel — 15. 12. 2026 jsem mu to jen oznámil, rozhodnutí zatím není. Edge funkce `parse-uzaverka-image`
  a `analyze-reviews` nikdo nevolá.
- Zapletené do živých toků, proto jen vypnuté příznakem (ne v úschově): check-listy před/po stáčení, CO2, Měsíční úklid,
  sanitace tanků, Časovač, Výčepy, Auta (Vozový park + Historie tras), Akce, prodejní statistiky.
- Start appky po úklidu: 237,3 kB (předtím 246,6; strop 270 kB se nezvedá).

## Dlouhodobá údržba (prověrka 4. 12. 2026)
- Majitel 4. 12. 2026: „projdi aplikaci a zjisti jak ji udržet dlouhodobě stabilní a udržitelná", pak „ten whatsup zadarmo
  potřebuju, udělej zbytek". Co se hlídá samo, co je na člověku a pravidla pro změny: `docs/udrzba.md`.
- **WhatsApp most zůstává na Renderu zdarma** — placený tarif nenavrhovat.
- **Nová tabulka** patří do `scripts/lib/zalohaTabulky.mjs` (`TABULKY` v pořadí obnovy, nebo `NEZALOHOVAT` s důvodem) a má mít
  pravidla (RLS) jen pro přihlášené. Hlídá to test nad migracemi, záloha sama (zeptá se živé databáze) a denní kontrola
  „bez přihlášení není vidět nic" (`scripts/zkontroluj-bez-prihlaseni.mjs`, workflow `opravneni.yml`). Do 4. 12. se dvanáct
  novějších tabulek nezálohovalo — pojistka četla `database.types.ts`, který se neobnovoval.
- **Když založí workflow issue** (záloha, oprávnění, nasazení, AI služby, čtvrtletní údržba knihoven): je v něm, co selhalo
  a co s tím. Nehádat — přečíst souhrn běhu. Otevřené issue má znamenat „teď je něco špatně": hlášení „Nasazení selhalo" se po
  dalším nasazení, které projde celé, zavírají sama (job `uklid-hlaseni` v `deploy.yml`, 7. 12. 2026 — do té doby jich viselo 81).
- **Plánované běhy GitHub pouští se zpožděním** (změřeno 20. 11.–6. 12. 2026): záloha z 2:30 UTC běží kolem 10–12 h UTC,
  2. 12. až další den. Když ráno plánovaný běh chybí (záloha, oprávnění, pondělní kontrola AI služeb), není to chyba — nehlásit
  to majiteli jako výpadek; poplach je až issue.
- **Zkoušky proti databázi pouštěj přes Node, ne přes Python/curl:** síťová brána této relace přidává do dotazů (mimo Node)
  vlastní přístup k Supabase, takže „co vidí nepřihlášený" přes ni vyjde nesmyslně (4. 12. to vypadalo, že je vidět všechno).
  Pojistka: dotaz úplně bez klíče musí vrátit 401.
- **Strop startu appky (270 kB) se nezvedá**, soubory přes 1 500 řádků se při větší úpravě nerozšiřují (nová logika do
  vlastního modulu s testem) a **nasazení se sdružují** — změna jen v `whatsapp-bridge/`, `docs/`, `CLAUDE.md`,
  `zalohy/` nebo `archiv/` appku nenasazuje (`paths-ignore` v `deploy.yml`).
- **Start appky** (úklid 5. 12. 2026: 268,0 → 246,4 kB): okno otevírané klepnutím se načítá přes `lazyStranka` +
  `OknoAzPriOtevreni` (poznámky, hledání), přihlašovací obrazovku stahuje jen nepřihlášený a okno měsíčního úklidu má ve
  startu jen bránu (`MesicniUklidBrana.tsx`; pravidlo „kdy se ukáže" je v `lib/mesicniUklidOkno.ts` a ptá se ho brána
  i okno). Co je na ploše vidět hned (Co stočit, Nakládka, tanky), ve startu zůstává. `zkontroluj-velikost` hlídá i to,
  CO ve startu je (`scripts/lib/startAppky.mjs`) — okno zpátky ve startu je chyba sestavení. Postup: `docs/udrzba.md`.
- **Knihovny** (5. 12. 2026): holé `npm update` nedělat — zvedne i Supabase klienta (+4,6 kB startu) a ikony. Aktualizuje se
  cíleně: bezpečnostní opravy a vývojové nástroje (`npm update <jména>` + `npm audit fix`), knihovny do telefonů jen
  s důvodem. `@capacitor/android` je v npm „vývojový", ale jde do APK — 5. 12. v něm byla kritická chyba (opraveno 8.6.3).
  Co se drží a proč (`wrangler`, `vitest`, `supabase-js`, `lucide-react`, `recharts`): `docs/udrzba.md`.
- **AI služby** (5. 12. 2026): který model kde běží, je v `scripts/lib/aiSluzby.mjs` (jména zůstávají v kódu funkcí, seznam
  je opisuje a `src/lib/aiSluzby.test.ts` hlídá, že sedí — nový model ve funkci bez řádku v seznamu shodí testy). Každé pondělí
  se workflow „Kontrola AI služeb" (`scripts/zkontroluj-ai-sluzby.mjs`) zeptá každé služby na seznam modelů: pozná neplatný klíč
  a vypnutý model, založí issue a po nápravě ho samo zavře. Žádnou AI nevolá (nic nestojí) — vyčerpaný kredit proto nepozná.
  **Kontrolu nepouštěj u sebe** (pracuje s klíči majitele; mimo Actions se bez `--mimo-actions` ani nespustí) — pouští se
  v Actions: https://github.com/janvasilecko-droid/pivovar-zajic/actions/workflows/ai-sluzby.yml
- **Claude v hlavní appce** (počítání lahví z fotky, rozbor recenzí, druhá AI u čtení uzávěrky): jedno společné volání
  `supabase/functions/_shared/claude-zprava.ts`. Do 5. 12. 2026 ty tři funkce volaly model, který Anthropic 30. 11. vypnul
  (404) — nikdo si nevšiml: počítání z fotky ani rozbor recenzí nemají od zavedení omezovače volání (migrace z 22. 8. 2026)
  v `edge_rate_limits` jediné volání, čtení uzávěrky naposledy 16. 10. Nástupce
  `claude-sonnet-5-5` má jiný tvar dotazu (bez `temperature`, přemýšlení `between_tools`, `effort`, odpověď se čte podle typu
  bloku) — stejný, jaký už používá zpracování knih. **Naostro to ověřené není** (klíč majitele se z vývoje nepoužívá): když
  majitel hlásí chybu u „spočítat z fotky", hláška v appce nese stav a odpověď služby („Anthropic HTTP …" nebo „Claude dotaz
  odmítl / nevešla se do limitu") — začni jí, nehádat. `analyze-reviews` v appce nikdo nevolá (kandidát na smazání — rozhodne majitel).
- Repozitář je veřejný: jména lidí, obsah zpráv a tabulek sem nepsat (ani do testů a PR).

## Sudy odběratele (vlastní sudy: Duck and Dog, Michal Fojtovice, Martin u malých, Egon podle poznámky)
- **Majitel 8. 12. 2026 — zrušilo rozhodnutí z 20. 10. „DaD neřeš, normální zákazník s našimi sudy":** „Duck and Dog jde
  vždy do vlastních sudů, nepočítej ho do skladových zásob, jen odečet piva z tanku", „když budu mít ve skladě 2×50,
  stejně se musí stočit 3×50 11° DaD", „vedle sudů co je potřeba stočit ukaž kolik je potřeba stočit sudů DaD, ať vím,
  jestli mám dostatek našich sudů" a „seznam už máš — Martin, DaD, důchodci, Michal Fojtovice — nepočítej je do nebo
  ze skladových zásob, ale zvlášť". DaD je proto zpátky v `vlastniSudyOdberatele` (`src/lib/vlastniSudy.ts`, všechny
  sudy) a platí pro něj totéž co pro Michala Fojtovice: plán stáčení (`keggingPlan.ts`) jeho objednávku sklad nepokryje
  a jeho naplněné sudy nepočítá ostatním. Plocha → „Co stočit" ukazuje jeho kusy zvlášť (`vlastniSudyVPlanu` v
  `coStocit.ts`): pod nadpisem okna „z toho vlastní sudy odběratelů: N (jména)" a v rozbalení „Sudů celkem X: vlastní
  sudy odběratelů N, naše M". Stáčení se k jeho položce připojuje otázkou „Do jejich sudů?" při zápisu (jeden řádek
  na položku, `order_item_id`; už zapsané řádky nabídne tlačítko „Přiřadit do jejich sudů"). Od 20. 10. do 8. 12. byl
  DaD normální zákazník a jeho sudy nesla jen značka — ta zvláštní cesta („mimo naše obaly", `otevreneMimoNaseObaly`)
  se smazala, nahradila ji jediná.
- Egon (od důchodců) v seznamu podle jména **není**: jeho objednávky nesou poznámku „do vlastního sudu" a podle ní se
  berou stejně. Podle jména ho dávat jen se souhlasem majitele — starší objednávky (červenec–září) tu poznámku nemají
  a změnila by se jim statistika malých sudů.
- Skladová kniha: naplněné sudy odběratele jsou jako každé stáčení (+) a odvoz (−); mezi stočením a odvozem leží ve
  Skladu, ale plán je ostatním objednávkám nepočítá (majitel 7. 10. 2026: „stáčení brát na sklad, ale nebrat ze skladu
  piva na tyhle objednávky"). Z knihy se nevylučují — přepsalo by to uzavřené měsíce.
- Majitel 27. a 29. 11. 2026: sudy odběratele nejsou obaly pivovaru — do počtu sudů se nepočítají (Malé sudy, Statistika
  malých sudů, Stáčení KEG → Přehled), objem piva ano. Platí dál (`maVlastniObaly`).
- U stáčení to nese **značka na konci poznámky řádku** „do sudů odběratele (Jméno)“ (`src/lib/sudyOdberatele.ts`).
  Appka se na ni ptá při zápisu, u řezání a v úpravě záznamu je zaškrtávátko. Sklad, inventura, odečet manka ani
  plán se podle značky neřídí (plán řídí vazba řádku na položku objednávky); začátek poznámky („Řez: …“, „Doplněno z inventury …“) čtou jiná pravidla, proto
  je značka vždy na konci. Starší řádky se samy neoznačují — označí je majitel (pravidlo „Data neopravuj“).
- Statistika → Malé sudy: Objednáno je bez odběratelů s vlastními sudy (podle jména, `maVlastniObaly`), Stočeno bez řádků
  se značkou — neoznačené stáčení do jejich sudů je tedy ve stočeném. Majitel 3. 12. 2026: „Jaktože je stočeno víc než
  objednáno o tolik" — rozdíl byl skoro celý neoznačené stáčení do sudů odběratelů s vlastními sudy. Na jeho volbu
  („Ukázat zvlášť") je tam dlaždice „Do sudů odběratelů" (`vlastniSudy` v `statistikaMalychSudu.ts`, označené
  `doSuduOdberatele` v `poptavkaMalychSudu.ts`). Neodečítat od stočeného — majitel odhad nechtěl.

## Starší telefony (podlaha prohlížeče)
- Majitel 25. 11. 2026: šéfovi nejde aplikace na starším Androidu — „zkus to udělat dostupnější“. Podlaha je
  **Chrome / WebView 66**, doporučeno 90 (`src/lib/podlahaProhlizece.ts`); APK potřebuje Android 7. Změřené příčiny
  a co se opravilo: `docs/starsi-telefony.md`.
- **Nová funkce prohlížeče v kódu** (např. `.at()`, `replaceAll`, `structuredClone`, `findLast`, `dvh`) přes podlahu
  nesmí bez záplaty; hlídá to `src/lib/starsiProhlizece.test.ts`. Záplaty žijí v `index.html` (klasický skript ES5, ne
  modul — knihovny se vyhodnotí dřív).
- Když šéf hlásí „nejde mi to“, pošli mu **https://zajic-pivovar.pages.dev/diagnostika.html** (ukáže, co telefonu chybí,
  a dá zprávu ke zkopírování). Nikdy nehádej příčinu z řetězce prohlížeče; počkej na výsledek diagnostiky.
- Když šéf hlásí „z ikony na ploše se aplikace nespustí“ (z prohlížeče jde), pošli mu **https://zajic-pivovar.pages.dev/instalace**
  (pozná telefon; na Androidu 7+ nabídne stažení aplikace, krátký odkaz na APK je https://zajic-pivovar.pages.dev/apk)
  a zeptej se, co se po klepnutí na ikonu stane. Příčinu u něj zatím neznáme — nehádat. Audit → Verze aplikace ukazuje, jak kdo
  aplikaci otevírá (`src/lib/zarizeni.ts`); dosavadní zápis „Android (Capacitor)“ byl nespolehlivý, `window.Capacitor` existuje i v prohlížeči.
- CI po sestavení pouští `npm run zkontroluj-css-podlaha` (čte `dist/`, od 25. 11. i `_redirects` s `/apk`, `instalace.html` a `sw.js`).

## Práce bez signálu (offline)
- Majitel 27. 11. 2026: „furt to nefunguje offline, offline si to má držet aspoň objednávky na daný týden, závozy,
  stáčení, sklad aktuální“ a „napíše to, že to je offline, a neukážou se mi žádný data“. Jak to funguje, změřené
  příčiny, omezení a jak to zkoušet: `docs/offline.md`.
- Telefon drží **kopii celých provozních tabulek** (`TABULKY_KOPIE` v `src/lib/offlineKopie.ts`) a dotazy nad ní
  vyhodnocuje sám (`src/lib/offlineDotaz.ts`). Když obrazovka, která má jít bez signálu, začne číst novou tabulku,
  patří do `TABULKY_KOPIE`. Nikdy tam nedávat zprávy z WhatsAppu, záznamy chyb a přihlášení ani `app_secrets`.
- **Nehádat.** Dotaz, který `offlineDotaz.ts` neumí (nový operátor, vnoření, neznámý sloupec), vrací `null` a platí
  starý postup. Podporu rozšiřuj jen s testem; nikdy „přibližnou“ odpovědí.
- Slabý signál řeší jistič (`src/lib/jisticSpojeni.ts`): jen pro čtení a jen když telefon odpovědět umí. Na zápisy
  nesahá — ty zkoušejí server vždy a pak jdou do fronty.
- Kusy aplikace ukládá service worker při instalaci verze (`KUSY` v `public/sw.js`, seznam doplňuje build). Při
  zásahu do `sw.js` zvedni `SW_VERSION`.
- **Aktualizace nesmí rozbít práci bez signálu** (změřeno 28. 11. 2026, `docs/offline.md`): nová verze se zapne, až
  když je v telefonu celá (neúplná instalace selže a starší běží dál), a tlačítko „Aktualizovat" ji jen přepne
  (`aktualizuj` v `src/lib/versionCheck.ts`) — nic nemaže. Událost `activate` v `sw.js` nesmí čekat na síť. Rušit
  service worker a mazat jeho cache smí jen `forceRefresh`, která napřed ověřuje, že server odpovídá. Zkoušet se
  musí skutečné tlačítko při přechodu ze starší verze se serverem jako hosting, ne jen zpráva `SKIP_WAITING`.
- Po aktualizaci (a na novém telefonu) musí appka jednou naběhnout **se signálem** a chvíli zůstat otevřená, jinak
  nemá kopii. Když majitel hlásí „bez signálu nevidím data“, zeptej se, co píše pruh nahoře („Kopie dat v telefonu:
  …“ nebo „zatím není kopie dat“) a co ukazuje Nastavení → Ostatní → „Práce bez signálu“ (data, obrazovky) — nehádat.

## Čtení objednávky z fotky
- Majitel 30. 11. 2026 poslal snímek okna „Načíst objednávku z fotky“: „Čtení z fotky selhalo: HTTP 502: Gemini nepřečetl
  fotku“. Jedno volání má na čtení 58 s (`supabase/functions/_shared/cas-cteni.ts`); důkladné čtení (Gemini s přemýšlením)
  hustě popsanou ručně psanou fotku nestihne. V `parse-order-image` proto zálohy startují 26 s před koncem vždy
  (`rezervaVzdy`) a první je tentýž model bez přemýšlení. U WhatsAppu (`parse-order-text`) startují jen při potíži —
  zálohou jsou tam cizí služby a objednávka jim nemá chodit zbytečně. To nesjednocovat.
- **Když majitel hlásí, že se fotka nepřečetla nebo se přečetla špatně:** podívej se do tabulky `app_errors` — zpráva
  začíná „Čtení fotky objednávky:“ a je v ní souhrn ze serveru (který model co vrátil, jak dlouho to trvalo, nebo „četla
  záloha (rychle, model)“). Totéž má majitel malým písmem pod chybou, takže stačí jeho snímek obrazovky. Nehádat.
- Zopakovat čtení přes nasazenou funkci s interním klíčem z `app_secrets` relace 30. 11. nepovolila — neobcházet to.
  Příčina z 30. 11. proto není změřená, jen nejpravděpodobnější (PR #577). A jestli rychlé čtení (`thinkingBudget: 0`,
  změřeno 15. 10. 2026 u tabulky stáčení) na dnešním API opravdu běží bez přemýšlení, ukáže až první zápis v `app_errors`.

- **Fotka z WhatsAppu, kterou četla záloha** (v kontrole je nahoře „Fotku četla záložní AI…"): od 2. 12. 2026 po ní
  v `app_errors` zůstane řádek „Čtení fotky (WhatsApp): četla záloha (kdo) | co se stalo u Gemini" (`obrazovka` =
  `whatsapp-auto-parse`; po „Přečíst znovu" v appce začíná „Čtení fotky (WhatsApp, Přečíst znovu)"). 1. 12. 2026 četla
  záloha obě fotky (10:14 Maneo, 21:48 Lokálka), do té doby žádnou, a příčina se nezměřila — až se to stane znovu,
  začni tímhle řádkem. Záložní čtení vrací přepis po sloupcích (názvy zboží zvlášť, množství zvlášť).

## Kartony s mixem piv (čtení zpráv)
- Majitel 4. 12. 2026 ke zprávě „55 kartonů na 4x0,33l, do kartonu mix druhů po jednom: 12sv, 12tm, Cyklo Vosma, 12 winter
  Hazy": „Vždyť je tam napsáno 55 kartonů po 4 ks, to znamená každý pivo 55×1 0.33". AI vrátila „55 × 0,33 l" bez piva,
  piva bez počtu a otázku. Server (`parse-order-text`) to teď rozpočítá napevno (`supabase/functions/_shared/kartony-mix.ts`):
  jediný údaj „N kartonů na K×V l", „mix/míchané/od každého/druhů" + „po jednom/dvou/třech" a počet piv × po kolika = K.
  Každé pivo pak N × po kolika kusů, řádek kartonů bez piva zmizí a otázka o rozdělení taky. Jinak se nic nemění.
  Majitel týž den: „No, jsou kartony i po 3 nebo 2 lahvích… to tam máš vždy napsaný" — velikost kartonu se bere vždy
  ze zprávy (nikdy napevno 4); „mix" bez „po jednom" s tolika pivy, kolik lahví má karton = od každého jedna; karton bez
  mixu s jedním pivem („10 kartonů na 2x0,5l 12sv") = kartony × lahve. Jen u textu (u fotky může být údaj z kontextu
  jiné zprávy). 4. 12. přehráno na 536 uložených zprávách: změnila by se jen ta.

## Nadpis piva nad řádky bez piva (čtení zpráv)
- Majitel 8. 12. 2026 ke zprávě, kde stál nadpis piva („Winter") nad řádkem s počtem a obalem a níž další nadpis („Ležák 12°")
  se dvěma řádky: „přečetlo mi to špatně winter a přiřadilo místo něj 12sv ležák". Příčina (změřená na skutečném katalogu):
  řádek „3x 30l keg" pivo nejmenuje, AI k němu dala jen stupeň 12° (Winter má v katalogu taky 12°) a párování
  (`beer-match.ts`) z řádku + stupně vybralo výchozí světlou dvanáctku. Winter zůstal jen v poznámce objednávky (ta se
  skládá z řádků bez počtu).
- Teď to hlídá pravidlo z TEXTU zprávy (`supabase/functions/_shared/nadpisy-piv.ts`): **nadpis piva** = řádek, který je celý
  označením piva (jméno z katalogu, „Ležák 12°", „12 tm", „Tmavé"; každé další slovo — „Hospoda Jantar" — z něj nadpis
  dělá ne). Řádek položky **bez vlastního piva** (počet a obal, žádné jméno, stupeň ani barva) dostane pivo z nejbližšího
  nadpisu nad ním. Skupinu přeruší prázdný řádek, jiný text (i nadpis obalu „PET") nebo řádek, který pivo jmenuje sám.
  Nic dalšího se nedomýšlí; co do tvaru nepatří, čte se jako dosud. Pořadí: naučená oprava → nadpis → běžné párování.
  Jen u textu (u fotky ne). Stejné pravidlo má kontrola čtení (`src/lib/kontrolaCteniWhatsApp.ts`), ať nehlásí rozdíl.
  Prompt pro AI se nezměnil.
- Přehráno 8. 12. na 545 uložených zprávách (302 textových s položkami): nadpis našla jediná zpráva (tři řádky), změnil se
  jeden — ten z 8. 12. Samotnou objednávku z 8. 12. jsem nepřepisoval (pravidlo „Data neopravuj"): majitel pivo u řádku
  přepíše sám v Objednávkách. Pravidlo měň jen s přehráním na uložených zprávách.

## Den závozu a osobní odběr ze zprávy
- Majitel 4. 12. 2026 (zpráva ze 3. 12. „…fakturu poslat dnes mailem? … Vyzvedne pan … v příštím týdnu" dostala závoz
  „dnes"): „Ano, oprav i den". „Dnes / zítra / pozítří" z věty o faktuře, mailu, platbě nebo fakturačních údajích den
  závozu neurčuje (`relativniDen` v `supabase/functions/_shared/datum-ze-zpravy.ts`, sdílí server i appka); věta = úsek mezi
  koncem řádku a . , ; : ! ? ( ). „Vyzvedne / vyzvednou", „vyzvednu si", „přijede si (pro)", „osobní odběr" zaškrtnou
  v kontrole zprávy „Bez závozu" (`jeOsobniOdber` v `_shared/osobni-odber.ts`; schválení bez okna v `Orders.tsx` přes
  `jeBezZavozuZeZpravy` v `src/lib/bezZavozu.ts`) — ne rozkaz/neurčitek („vyzvedněte", „vyzvednout"), ne „osobně si myslím"
  ani „asi to vyzvednu" bez zvratného „si" (může psát řidič) a ne věta s prázdnými sudy, lahvemi či přepravkami (úkol pro
  řidiče, `src/lib/zavozUkoly.ts`). Bez dne pak platí dnešní den v týdnu, s „příští týden" o týden později. Přehráno 4. 12.
  na 537 zprávách: den se změnil jen u té jedné, osobní odběr poznal 8 zpráv (všechny skutečné).
  Pravidla měň jen s přehráním na uložených zprávách (`whatsapp_incoming`, starý × nový kód vedle sebe).

## Filtr pivo / obal / odběratel (Rozvoz, Objednávky)
- Majitel 8. 12. 2026 (u Rozvozu objednávek): „já si musím jednoduše filtrovat jednotlivý pivo, odběratele — kliknu na 12sv
  30 a uvidím všechny objednávky, kde jsou 12sv 30 l … to samý v objednávkách, jednotlivý obaly nebo piva." Rozvoz uměl jen
  hledání textem (a to nehledalo obal, i když pole to slibovalo); chipy v Objednávkách byly schované za „Filtry" a nabízely
  všechna piva z katalogu.
- Jedno pravidlo pro obě obrazovky: `src/lib/polozkovyFiltr.ts` (čisté funkce s testem), chipy
  `src/components/FiltrPolozekChipy.tsx`. **Pivo + obal se posuzují na jedné položce** („12° Světlá" + „30l" = 12° ve 30l
  na témže řádku, ne napříč řádky); odběratel je filtr celé objednávky; objednávka se ukáže, když vyhoví aspoň jedna
  položka, a na kartě zůstanou jen vyhovující řádky. Nabídka chipů = jen to, co je ve viditelných objednávkách (s kusy);
  každá řada se počítá s ostatními dvěma, ne sama se sebou (vybereš pivo → v obalech zbydou jen ty, ve kterých ho někdo
  objednal); řada, ve které není z čeho vybírat, se neukazuje. Identita piva a obalu je jako v nakládce (`klicNakladky`) —
  řádek „Co naložit" a chip znamenají totéž (hlídá test).
- Rozvoz: filtr platí pro trasy, Co naložit i Váhu nahoře a **nepamatuje se** (schovaný filtr by dělal, že objednávky „samy
  zmizely" — 1. 12. 2026 „Proč mi zmizelo co naložit?"); odběratelé jsou jen v Rozvozu (v Objednávkách je hledání a dny).
  Hledání textem v Rozvozu hledá i obal. **WhatsApp avízo zákazníkovi je vždy ze všech položek objednávky**, ne z těch, co
  ukazuje filtr (do 8. 12. se bralo to, co zrovna ukazoval přepínač Sudy / Lahve).
- Objednávky: stav zůstává v `itemFilterBeerId` / `itemFilterPackageId`, chipy ho jen čtou a zapisují; tlačítko „Filtry"
  počítá už jen stav, druh obalu a seskupení.
- Pohled očima (telefon 360 px, světlý i tmavý): `npx vite --config vite.nahled.config.ts` →
  `obrazovky.html?c=rozvoz` a `?c=objednavkySeznam` (vymyšlený týden objednávek, `nastavTydenObjednavek`). **Po úpravě
  `nahled/mock/*` náhledový server restartuj** — jinak ho Vite dá modulu dvě kopie a `npm run e2e` hlásí „0 zápisů"
  (8. 12. 2026 tak spadly dva kroky týdenní inventury, ačkoli appka byla v pořádku).

## Export do Excelu e-mailem
- Majitel 2. 12. 2026: „udělej tam tlačítko rovnou odeslat email, ať to nemusím ukládat, ale rovnou poslat na mail účetní
  a sobě". Export do Excelu → „Odeslat e-mailem" (`src/components/EmailExportu.tsx`) pošle tentýž sešit přes edge funkci
  `posli-export` a poštovní server majitelovy schránky (SMTP, **port 465** — Supabase nepouští 25 ani 587; Outlook,
  Hotmail a iCloud proto nejdou). Rozhovor se serverem `supabase/functions/_shared/smtp.ts`, zpráva `email-zprava.ts`,
  nastavení a hlášky `export-email.ts`.
- Nastavení je v `app_secrets` (`EXPORT_EMAIL_NASTAVENI` = schránka, server, Komu, Kopie; `EXPORT_EMAIL_HESLO` = heslo
  pro aplikace). Zapisuje ho jen správce v appce (Nastavit e-mail); heslo se do appky nikdy nevrací. **Heslo nikdy
  nečti, nevypisuj ani po majiteli nechtěj do chatu.** Gmail: https://myaccount.google.com/apppasswords (musí mít
  zapnuté dvoufázové ověření).
- **Když majitel hlásí, že e-mail neodešel:** podívej se do `app_errors` (`obrazovka` = `posli-export`, zpráva začíná
  „Export e-mailem") — je tam krok (připojení, přihlášení, příjemce…), kód a odpověď poštovního serveru. Totéž majitel
  vidí v hlášce. Nehádat; 535 při přihlášení = špatná schránka nebo heslo pro aplikace.
- Ostré odeslání přes Gmail se odsud ověřit nedá (bez přihlašovacích údajů); rozhovor je ověřený testy a 2. 12. naostro
  proti zkušebnímu SMTP serveru s TLS (příloha dorazila bajt po bajtu, název s háčky se přečetl správně).

## Vyškrtnuté malé sudy (nebyl prázdný obal)
- Majitel 2. 12. 2026 chtěl ve Statistice → Malé sudy vidět vyškrtnuté (nebyl prázdný sud, typicky Radek nebo Maneo)
  a červeně zrušené — „kolik jich mohlo být objednaných, kdybychom měli malých obalů víc". Do té doby se vyškrtnutí
  nikde neukládalo (prověřeno: audit_log prázdný, porovnání zpráva × objednávka mísí opravy čtení — nepočítat, hádání).
  Na otázku „jak" odpověděl: „Tlačítko Vyškrtnout od teď".
- Tlačítko je v Objednávkách v červeném rámečku malých sudů nad počet (`vyskrtniNadPocet` v `src/screens/Orders.tsx`,
  `src/lib/vyskrtnuteSudy.ts`): nejdřív záznam do `male_sudy_vyskrtnute` (migrace 20261231510000), pak snížení řádku
  stejnou cestou jako ruční úprava (UPDATE + `reconcile_zavoz_deduction_for_item`); když snížení selže, záznam se smaže.
  Statistika: `src/lib/poptavkaMalychSudu.ts` (stočeno bez sudů odběratele, vyškrtnuto, zrušeno = storno).

## Starší data z tabulek do statistik (archiv do 30. 6. 2026)
- Majitel 2. 12. 2026 poslal tabulky z Disku (Stáčení KEG, Řezání, Stáčení lahví, Fasování prodejna, Výdej objednávek):
  „ber tyhle data jen pro tvorbu statistik a grafů", „tyhle data vem do června a od července už máš v aplikaci",
  „nic neupravuj v datech", prázdné datum = platí datum nad ním. Ke sporným místům: „Ber, jak je; opravím v tabulce".
- Nahrává správce: Excel → Import → „Starší data do statistik" (`src/components/ArchivTabulekNahrani.tsx`). Čtení
  `src/lib/archivTabulek.ts`, ukládání `src/lib/archivNahrani.ts` přes RPC `archiv_tabulek_zacni` / `_pridej` /
  `_dokonci` (migrace 20261231530000): nové nahrání tabulky nahradí předchozí až po dokončení, do té doby platí staré.
  Statistika: `src/lib/archivStatistiky.ts` (Výstav, Po pivech, Prodejna).
- Pravidla jako v appce: výstav = Stáčení KEG + Řezání, lahve zvlášť (přestočené ze sudů), limonády nikdy do výstavu
  ani piv (Prodejna je ukáže zvlášť). Objednávky z tabulek jdou vždy do srovnání „stočeno × objednáno"; do žebříčku
  odběratelů a do Statistika → Odběratelé jen s přiřazeným jménem (viz „Odběratelé z tabulek" níž); rozpočet sudů jen z appky.
  Archiv má jen dny do 30. 6. 2026, appka od 1. 7.; nepřekrývají se, nic se neodečítá.
- **Obsah tabulek (čísla, jména, řádky) nesmí do gitu, testů, logů ani PR** — repo je veřejné; testy jen na vymyšlených
  tabulkách. Data v tabulkách ani v archivu se neopravují (pravidlo „Data neopravuj"): sporné místo ukáže okno s číslem
  řádku a majitel ho opraví v tabulce a nahraje znovu.
- Pravidla čtení (piva, data, sporná místa) měň jen s **přehráním na skutečných tabulkách** u sebe (starý × nový kód
  vedle sebe, nic neukládat ani necommitovat). 2. 12. sedělo s ručním rozborem roků i sporných míst.
- Odběratel: prázdná buňka patří k objednávce nad ním, i když je na řádku znovu napsané stejné datum (část tabulky
  objednávek má datum na každém řádku, odběratele jen u prvního). Opraveno 3. 12. 2026 — dřív se u 468 řádků (283 hl)
  jméno zahodilo; tabulku objednávek nahranou před opravou je potřeba nahrát znovu.
- **Odběratelé z tabulek → odběratelé v appce** (majitel 3. 12. 2026: „Tak to udělej" a „co ty neznámý nebo nejasný
  položky"): jméno z tabulky objednávek je psané rukou. Samo se přiřadí jen stejné jméno (bez háčků a velkých písmen) nebo
  naučená zkratka (`place_aliases`); všechno ostatní (překlep, stejné slovo, začátek, písmena…) je jen **návrh**, který
  potvrdí správce v okně „Odběratelé z tabulek" (Excel → Import i Statistika, `src/components/ArchivOdberateleOkno.tsx`).
  Víc odběratelů na řádku nebo víc možností = appka nic nevybere. Návrhy: `src/lib/archivOdberatele.ts` (čisté funkce),
  databáze `src/lib/archivOdberateleData.ts`, rozhodnutí v tabulce `archiv_odberatele` (migrace 20261231540000, zápis jen
  funkcí `archiv_odberatele_uloz` pro správce): odběratel z katalogu / vlastní jméno (bývalý odběratel) / bez odběratele.
  Do žebříčku odběratelů (Výstav) a do Statistika → Odběratelé jdou objednávky z tabulek jen přiřazené; nepřiřazené řekne
  poznámka s počtem jmen. Srovnání stočeno × objednáno je bere vždy. **Nehádat:** pravidla návrhů měň jen s přehráním na
  skutečných jménech u sebe (nic necommitovat); přiřazení dělá správce, ne Claude (pravidlo „Data neopravuj").
  **Když majitel hlásí špatného odběratele z tabulek:** podívej se do `archiv_odberatele` (rozhodnutí, `nastavil_jmeno`,
  `updated_at`) a do `place_aliases` (naučená zkratka, ta se přiřadí sama) — nehádat; opraví to majitel v okně
  („Přiřazeno" → Změnit / Zrušit), zkratku v Odběratelé, piva, obaly → Odběratelé → „Naučení odběratelé".
  **Přiřazení dělal Claude jen jednou, na výslovnou žádost (15. 12. 2026):** majitel „skontroluj to a když tak uprav, ať to
  ve statistice sedí" (Radek) a po otázce odsouhlasil přiřazení zápisů „radek …" pod Radka — pět pivních jmen (winter,
  II, radeke, hsd, vratka; 1 222,5 l). Tři limonádová („radek citron", „… limo", „radek visen") se nepřiřazují: limonády
  se do odběratelů nepočítají a okno je nenabízí (skrytý zápis by majitel nenašel). Zápisy mají `nastavil_jmeno` „Claude (na
  žádost majitele 15. 12. 2026)"; zrušení = Zrušit v okně. **Květen 2026 v tabulce objednávek chybí úplně** (řádky skočí
  z 28. 4. na 1. 6., červen má skoro dvojnásobek litrů) — přiřazením jmen se to nespraví, opravit musí majitel datum
  v Excelu a nahrát znovu. Dvě nejasná jména („Radek Patejdovka", „Radek + žižkov") a Žižkov zůstaly na majiteli.
- **Tabulka × appka po 30. 6.** (majitel 3. 12. 2026: „Sou ve fasování obchodu v Excelu lahve červenec a srpen shodné s
  aplikací?", vybral „Porovnání v okně nahrání"): řádky po 30. 6. čtení vrací zvlášť (`poMeziRadky`, bez sporných míst,
  neukládají se) a okno nahrání je porovná se zápisy appky (`src/components/ArchivProtiAppce.tsx`, výpočet
  `src/lib/archivProtiAppce.ts`, data `src/lib/archivProtiAppceData.ts`): Stáčení KEG × stáčení bez „Řez:", Řezání ×
  „Řez:", lahve × stáčení lahví, prodejna × `fasovani_private`, objednávky × objednávky bez storna podle dne závozu.
  Období od 1. dne měsíce prvního zápisu po 30. 6. do posledního zápisu tabulky; pivo bez háčků a velkých písmen, obal
  druh + objem. Jen ukazuje — rozdíly neopravovat (pravidlo „Data neopravuj"), ani v tabulce, ani v appce.
- **Když majitel hlásí, že čísla ze starších tabulek nesedí:** podívej se do `archiv_tabulek_nahrani` (zdroj, soubor,
  počet řádků, `souhrn` s litry, měsíci a počtem sporných míst, kdo a kdy nahrál) — nehádat. Sporná místa ukáže okno
  nahrání po vybrání téhož souboru.

## Porovnání let ve Statistice
- Majitel 3. 12. 2026: „Nevím výstav 2024 rok. Jen 25 26", „Po pivech, ať si můžu porovnávat jednotlivý piva v letech, jak
  letos oproti loňsku atd." a „U všeho udělej, ať si můžu porovnávat s loňskými roky." Výstav do té doby uměl jen letošek
  proti loňsku. Jedna karta pro všechny záložky: `src/components/PorovnaniLet.tsx` (graf po měsících, čára = rok, tabulka
  celkem / do dnešního dne / proti loňsku), výpočet `src/lib/porovnaniLet.ts`. Použití: Výstav (`VystavPoLetech.tsx`,
  vkládá ji History.tsx přes `poMesicich` — StatistikaVystav ji neimportuje, ať moduly nejdou dokola), Po pivech
  (`PivaPoLetech.tsx`), Odběratelé (místo tabulky „Po rocích") a Prodejna. Žebříčky → „Piva letos proti loňsku" dostávají
  sudy i z tabulek (`sudyRoky`), odpisy dál jen z appky.
- **Pravidla (nehádat):** měsíc před začátkem zápisů je bez dat (mezera), ne nula; začátek zápisů se bere z CELÉHO zdroje
  (u piva i odběratele), takže nové pivo má v dřívějších měsících opravdu nulu. Letošek se srovnává se stejným obdobím
  loni (1. 1. až dnešní den). Změna v % jen proti roku pokrytému od 1. ledna — tabulky z Disku začínají 4. 11. 2024, rok
  2024 je jen listopad a prosinec a v % se s ním nesrovnává. Malé sudy, Tanky a Tržby jsou jen z appky (od července
  2026); malé sudy z tabulek se nepočítají, protože v nich nejde poznat sudy odběratele (DaD).
- **Karty za období ve Výstavu proti loňsku** (majitel 3. 12. 2026: „I tyhle statistiky udělej tak, ať si můžu porovnávat
  s loňským rokem"): přepínač „Srovnat: S minulým … / S loňskem" u Týden a Měsíc (`statistika.vystav.srovnani` v paměti
  telefonu), rok se srovnává s loňskem vždy. Stejné období loni = `stejneObdobiLoni` v `src/lib/statistika.ts` (měsíc →
  týž měsíc, týden → o 364 dní, běžící jen do téhož dne). Srovnává se jen s obdobím, které zápisy pokrývají celé (začíná
  v den prvního zápisu nebo později) — platí i pro „minulé období" (prosinec 2024 × listopad 2024 ani rok 2025 × 2024 se
  nesrovnávají); lahve mají vlastní začátek. Největší odběratelé: u běžícího období letos jen závozy do dneška proti
  stejným dnům loni (objednávky na později v měsíci by srovnání zkreslily), pokrytí z prvního dne objednávek (bez storna,
  i nepřiřazená jména z tabulek); nepřiřazená jména v loňském období řekne poznámka.
- **Stočeno vs. objednáno** (Výstav): „6 měsíců / Rok / Vše" (`statistika.vystav.staceniRozsah`). Majitel 3. 12. 2026 viděl
  jen červenec–prosinec a myslel si, že se Excel s objednávkami nenačetl („poslední objednávky ve statistice jsou za
  červenec") — starší měsíce byly jen za šipkou. „Vše" = od prvního měsíce se stáčením nebo objednávkou (bez storna).
  Když se majitel ptá, proč nějaká statistika začíná červencem: Tržby, Malé sudy a Tanky jsou jen z appky (od 1. 7. 2026),
  odběratelé z tabulek jen s přiřazeným jménem — ověř v `archiv_tabulek_nahrani` / `archiv_odberatele`, nehádat.

## Statistika → Odběratelé: podíl z celku a skupiny závozu (14. 12. 2026)
- Majitel 14. 12. 2026: „udělej mi statistiku … ať si můžu vyjet Radka nebo ostatní odběratele, ať vidím kolik výstavu, lahví,
  sudů atd. měli. Oproti ostatním nebo z celkového výstavu, například loni se stočilo 100 l do lahví, Radek z toho 10 l, i
  jednotlivý obaly i sudy", „v té statistice odběratelů musíš přiřadit, jak jsou v objednávkách — pro Radka jde i Jona,
  Sklad…" a „ať si mohu naklikat víc odběratelů na statistiku lahví atd."
- Nahoře v záložce je přepínač **Jeden odběratel | Podíl z celku** (`StatistikaOdberatelu.tsx`, volba se pamatuje). Podíl z
  celku: `PodilOdberatelu.tsx` + `VyberOdberatelu.tsx` (odběratelé jako chipy — klepnutím se přidají do součtu, „Největších
  5", hledání bez háčků), výpočet `lib/podilOdberatele.ts`. Období: letos / loni / starší roky s daty / 12 měsíců / celé období.
  Rozpis po obalech (Sudy a Lahve se součty a každá velikost, kusy i litry) nebo po pivech; vybraní dohromady i každý zvlášť.
- **Dva „celky", které si majitel přepíná:** *z výstavu* — výstav jsou stočené SUDY (Stáčení KEG + Řezání), lahve jsou jeho
  část (lahvuje se z už stočených sudů, `podilSudyLahve`), takže Celkem = výstav a sudy s lahvemi se nesčítají; *ze všech
  odběratelů* — všechny objednávky za stejné období, i ze starých tabulek se jmény, která ještě nejsou přiřazená (ta jsou jen
  v celku, ne u žádného odběratele). Pravidla jako jinde: den závozu (bez závozu den objednávky), storno ne, limonády ne, letošek
  a „12 měsíců" jen do dneška (objednávky na později by se počítaly proti výstavu, který ještě nebyl). Podíl nad 100 % se neřeže
  (rozváželo se z dřívějších zásob) — poznámka pod tabulkou to řekne. Bez zápisů stáčení se nabízí jen „ze všech odběratelů".
  Jiný druh obalu než sud (PET) se počítá mezi lahve jako ve Výstavu.
- **Skupiny závozu** (`lib/skupinyOdberatelu.ts`, `places.delivery_group` = Katalogy → místo → „Skupina závozu"): ve statistice
  odběratelů patří místo se skupinou pod odběratele se jménem skupiny (Jona a Dadali → Radek; řetěz akce → Food truck → Maneo).
  Skupina bez odběratele stejného jména je jen štítek. Pod detailem odběratele je poznámka „Počítá se i: …". Slučuje se jen v
  záložce Odběratelé (`History.tsx`); Výstav → Největší odběratelé, Žebříčky a Malé sudy dál ukazují jména z objednávek —
  sjednotit jen na přání majitele. Naučené zkratky (`place_aliases`) se neslučují (jsou mezi nimi i sporné). „Sklad" a „Drobák"
  jsou místa závozu Radka a jejich objednávky už jsou pod Radkem (migrace 20261231480000), jako samostatné jméno v datech nejsou.
- Jména ze starých tabulek, která jsou jen varianta názvu odběratele (a nejsou přiřazená), přiřazuje správce tlačítkem
  „Přiřadit odběratele" nahoře ve Statistika → Odběratelé — Claude je nepřiřazuje (pravidlo „Data neopravuj").

## Statistika → Odběratelé: grafy podílu a výběr odběratelů na telefonu (14. 12. 2026)
- Majitel 14. 12. 2026: „udělej u odběratelů i grafy, ve kterých bude znázorněno, jaký odběratel má kolik % odběru celkem,
  atd." Pod kartou „Podíl z celku" jsou dvě karty (`GrafyPodilu.tsx`, data `lib/podilGrafy.ts`): **Kdo kolik odebírá**
  (žebříček: 10 největších + **všichni** vybraní, zbytek jako „Ostatní (N)" — celý název „Ostatní odběratelé (N)" je v bublině
  a v tabulce, nepřiřazená jména ze starých tabulek zvlášť; pohled Podíl | Sudy × lahve, volba v `statistika_podil_graf`)
  a **Podíl vybraných po měsících** (jen když je někdo vybraný a má v období odběr; čárkovaně průměr za období, běžící měsíc
  světleji, měsíc bez odběru sloupec nemá). Pod každým grafem je rozbalovací tabulka s týmiž čísly. Co se do odběru počítá,
  je na jednom místě (`radkyOdberu` v `lib/podilOdberatele.ts`) — žebříček, měsíce i tabulka podílu čtou z něj; pravidlo se
  mění tam, ne v grafu. **Grafy počítají vždy z odběru všech objednávek** (ne z výstavu) a přepínač „Podíl z" nad nimi je
  neovlivní — věta pod nadpisem to říká. Pod tabulkou podílu je ještě graf **Letos a loni** (`PodilLetosLoni.tsx`,
  `lib/podilLetosLoni.ts`; majitel 14. 12. 2026 v jiné relaci: „dej tam ať si můžu taky kouknout na graf letos a loni na podíl
  z výstavu"), ten se přepínačem „Podíl z" řídí. Je-li přepnuto na Výstav, má jiný základ než můj „Podíl vybraných po měsících" a
  čísla po měsících se liší — poznámka pod mým grafem to říká (`grafLetosLoniZVystavu`). Dva grafy po měsících vedle sebe vznikly
  ze dvou různých relací, ne z rozhodnutí majitele; jestli jeden schovat nebo sloučit, rozhodne majitel (zatím se neptalo).
- **Procenta se v grafu nezaokrouhlují předem** (`pct = podil * 100`): zaokrouhluje je jedině `formatPodilu`, takže popisek,
  bublina i tabulka ukážou totéž číslo (dvojí zaokrouhlení z 10,48 % udělalo „11 %"). V Sudy × lahve nese popisek ta řada,
  která u řádku není nulová („jen sudy" na řadě Sudy, „1,6 % lahve" / „jen lahve" na řadě Lahve) — recharts nulový sloupec
  nekreslí. Obrys popisků měsíců (`paintOrder="stroke"` v barvě karty) brání tomu, aby je čárkovaný průměr přeškrtl.
- **Jména odběratelů u osy se zalamují podle skutečné šířky písma** (`lib/sirkaTextu.ts`: tabulka šířek znaků v em, naměřená
  prohlížečem na Plus Jakarta Sans řez 800; odhad celých řetězců sedí na ±0,6 %): nejvýš dva řádky, co se nevejde, končí „…",
  celé jméno je v bublině a v tabulce. Dřív se krátilo na 18 znaků — „Restaurace a penzion U Zlatého Lva" vlevo vyjelo z plátna,
  u velkých písmen o 30 px. Osa má `tickSize={0}` a šířku řádku `MAX_SIRKA_JMENA`; změníš-li šířku osy nebo písmo, změř to
  znovu (`GrafyPodilu.kresleni.test.tsx` kontroluje, že žádný řádek není širší než osa). **Náhledový server složku `public/`
  nevydává, takže se v něm písmo aplikace nenačte** a měření pixelů je s náhradním písmem — v Playwrightu vydej
  `/fonts/*.woff2` z `public/fonts` přes `page.route`. Tabulka pod žebříčkem má tři sloupce (odběratel s podřádkem „sudy X % ·
  lahve Y %", odběr, podíl); pět sloupců bylo na telefonu 360 px širších než karta a mělo vlastní vodorovný posuvník.
  Shrnutí „Čísla ke grafu" je `min-h-[44px]` (v px, ne v rem — hustota S ji jinak zmenší na 33 px).
- **Popisky nad sloupci podle měsíce, ne podle pořadí.** Recharts nekreslí sloupec s nulovou nebo chybějící hodnotou, takže se
  pořadí popisků posune, a do kreslící funkce (`LabelList content`) se řádek dat vůbec nepředává (jen `value` a `index`). Text
  se proto předpočítá ve `valueAccessor` (ten řádek dat dostane — `textPopisku`). Běžné testy popisky neuvidí (v jsdom nemá
  graf rozměr), proto je `GrafyPodilu.kresleni.test.tsx`: graf dostane pevnou velikost, nakreslí se a čte se text v SVG.
  Stejnou vadu má starší `popisekSloupcu` v `StatistikaVystav.tsx`: u odběratele s prázdnými úvodními měsíci chybí v grafu
  „Odběr po měsících" popisky hodnot — sjednotit jen na přání majitele.
- **Popisky sousedních měsíců se nesmí překrývat** (`lib/popiskyMesicu.ts`, revize 14. 12. 2026: na telefonu 360 px se „62 %" posledního
  ukončeného a „57 %" běžícího měsíce dotýkaly, u dvou let měsíců ležely přes sebe). Popisek má nejvyšší ukončený měsíc, poslední
  ukončený a běžící (pravidlo jako ve Výstavu); zkouší se v tomto pořadí a ten, který by se s už přijatým dotýkal, vypadne — na
  telefonu s dvanácti měsíci tedy popisek běžícího měsíce chybí, jeho hodnota je v bublině a v tabulce „Čísla po měsících".
  Odstup sloupců = (šířka plátna − 8 − 50) / počet měsíců; šířku hlásí `ResponsiveContainer` přes `onResize`, a dokud ji nezná,
  nic se nevynechává (`indexyPopiskuBezPrekryvu` s neznámým odstupem dá totéž co `indexyPopisku`, hlídá test). Šířka popisku
  se odhaduje z tabulky písma (`sirkaTextu`, zná i pevnou mezeru „47 %" — jinak by byla neznámým znakem 0,9 em). Pokud změníš
  okraj, šířku osy nebo písmo popisků, změň konstanty nahoře v `GrafyPodilu.tsx` (jedno místo) a změř to v prohlížeči.
  `GrafyPodilu.kresleni.test.tsx` šířku plátna „měří" (`plato.sirka`), ostatní testy ji nemají.
- **Čitelnost grafů** (revize 14. 12. 2026): legenda ukazuje jen to, co v grafu je („Vybraní", „Další odběratelé" jen když je
  nějaký nevybraný jmenovaný odběratel, „Ostatní (součet) a nepřiřazená jména"). Šedé sloupce žebříčku mají tenký tmavší obrys
  (`OBRYS_SEDE`): výplň sama má proti kartě jen 1,5–2,6 : 1, obrys přes 4,5 : 1 (hranice sloupce musí mít aspoň 3 : 1).
  Běžící měsíc je světlejší s čárkovaným obrysem plné barvy (jen světlost by v tmavém režimu splynula). Každý `BarChart` má
  `title` a `desc` (čtečka ohlásí graf a odkáže na tabulku s čísly), bublina `separator=": "` a v Sudy × lahve `itemSorter`
  (Sudy před Lahve). Hodnotu každého měsíce, i bez popisku, ukáže klepnutí prstem na sloupec (bublina; ověřeno emulací dotyku
  360 px, i při více klepnutích po sobě) a najdeš ji v tabulce pod grafem.
- **Výběr odběratelů bez vnitřního posuvníku a bez posouvání seznamu pod prstem** (majitel 14. 12. 2026 se snímkem telefonu
  nejdřív „ten sroller se blbě na telefonu posouvá", po nasazení v2.1092 znovu: „ten posuvník nefunguje, ať se dostanu ke všem
  odběratelům, vymysli to nějak líp na telefon"): `VyberOdberatelu.tsx`. Shora: hledání (bez háčků; lupa VEDLE pole) → „Největších
  5 / Zrušit výběr" → řádek „Vybráno N z M" s přepínačem „Ukázat všechny (N)" / „Ukázat méně" (drží výšku 44 px i při
  hledání, kdy přepínač zmizí) → chipy od největšího odběru (12 hned, „Ukázat všechny" rozbalí všechny do stránky, při hledání se
  ukážou všichni nalezení) → pod seznamem „Vybraní mimo zobrazený seznam" (jen když takoví jsou, klepnutím na × se odeberou).
  **Nic nad seznamem se při klepnutí nesmí hýbat** — první verze měla blok „Vybraní" NAD chipy a každý nový řádek vybraných
  posunul seznam o 31–50 px pod prstem; při rychlém klepání po souřadnicích čtvrté klepnutí vypnulo jiného odběratele. Vybraný
  chip je stejně velký jako nevybraný (`btn-amber border border-transparent` proti `btn-ghost` s rámečkem) — jinak se po
  klepnutí o 2 px přeskládal zbytek řádku. Změřeno na emulovaném telefonu (360 / 411 px, hustota S i M, světlý i tmavý):
  osm klepnutí podle souřadnic z jednoho měření trefilo osm zamýšlených odběratelů, žádný chip se neposunul. Okno s vlastním
  posuvníkem (`max-h-*` + `overflow-y-auto`) uvnitř posuvné stránky na dotykovém displeji zachytává tah a stránka se nehýbe —
  nevracet, test to hlídá (třídy i `style`, a to na výběru i na všech jeho předcích: `PodilOdberatelu.test.tsx`). Ovládání
  z klávesnice a čtečkou: po odebrání chipu dole přejde fokus na dalšího vybraného v řádku, po odebrání posledního (i po „Zrušit
  výběr") na „Největších 5"; tlačítka odebrání mají text „Odebrat" jen pro čtečku (`sr-only`, ne `aria-label`, ať se hlas
  nerozchází s viditelným názvem) a „Vybráno N z M" je `role="status"`.
- **Hustota zobrazení S / XS rušila levý odstup polí s ikonou** (`index.css`): pravidlo hustoty nastavovalo všem polím
  `padding-left/right` s `!important`, takže `!pl-9` u hledání s lupou se smrštilo na ~5 px a lupa seděla přes text (majitel má
  hustotu S). Teď hustota odsazuje jen pole, která si vodorovný odstup nezadala (`:not([class*="px-"])…`, stejně jako mobilní
  pravidlo výš v témže souboru). Týká se všech polí s ikonou (hledání v Odběratelích, Archivu, Haccp, Inventuře, Vrácení piva…);
  pole s vlastním `px-*` (kolem 50 míst, `!px-1.5` až `!px-3`) si při hustotě S/XS ponechají svůj odstup místo vynuceného
  5,2 px (S, 0,4 rem při písmu 13 px) / 3,6 px (XS, 0,3 rem při 12 px). `hustotaPoli.test.ts` čte CSS a kontroluje každý ze tří
  výběrů (`.input`, `select`, holý `input`) zvlášť a přesnou hodnotu — kdyby výjimka zmizela jen z jednoho, lupa by zase přejela
  přes text.

## Procenta tanku
- Majitel 3. 12. 2026: „U stavu tanku vždycky ukazuj procenta z 75 hl, což je kapacita tanku." Stav náplně (Plocha —
  `PrehledTankuPlocha.tsx`, Sklep — `Cellar.tsx`, `UkazatelPlnosti`) je vždy z kapacity nádoby (`kapacitaTanku` v
  `src/lib/tankPlnost.ts`: ležácký tank 7 500 l, spilka 8 000 l). 30. 10.–2. 12. se počítal z výstavu várky — neměnit zpět
  bez majitele. Z výstavu zůstává jen „% vystočeno" a výtrata (to jsou údaje o várce, ne o tanku).

## Ruční oprava objemu tanku (výtrata)
- Majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit objem. Ty pak z toho můžeš počítat výtraty." Ve Sklepě je
  u tanku s pivem tlačítko „Opravit objem" (`src/components/OpravaObjemuTanku.tsx`, `src/lib/opravaObjemu.ts`): člověk
  napíše skutečný objem, funkce `oprav_objem_tanku` (migrace 20261231520000, tabulka `tank_opravy_objemu`) v jednom kroku
  zapíše „appka → skutečně" a nastaví `current_volume_l`. Výtrata = součet těchto rozdílů — na kartě tanku za běžící cyklus
  (podle `cyklus_od` = `started_at`) a ve Sklep → Ztráty při stáčení (`OpravyObjemuPrehled.tsx`).
- Výtrata se počítá **jen z oprav, které člověk zapsal** — nikdy z rozdílu „zápisy × stav tanku" (ten Sklep ukazovat
  nemá, 28. 9. 2026: „ty nesrovnalosti… to vymaž"). Oprava se počítá od čísla, které člověk viděl: když se mezitím
  stáčelo, databáze vrátí `zmeneno` a okno chce potvrdit znovu. Bez signálu a s čekajícím odečtem z tanku ve frontě
  telefonu (`tankFronta.ts`) se oprava neukládá — pivo by se odečetlo dvakrát. Opakování se stejným klíčem nic nezdvojí.
- Okno „Upravit" dál přepíše objem bez stopy (má u pole nápovědu); migraci spouští majitel (Audit → Databázové
  migrace). Do té doby Sklep funguje jako dřív a tabulka se do kopie bez signálu jen přeskočí (`docs/offline.md`).

## Počítání v poli inventury
- Majitel 2. 12. 2026: „u 12 sv 1 l 58 a na druhým místě 17x12 plus 2… ať nemusím na kalkulačku". Pole „Napočítáno"
  / „Inventura" (Úprava skladu, měsíční Inventura; třetí místo, inventura obchodu, je od 15. 12. 2026 v úschově) je `src/components/PoleSVypoctem.tsx`: číslo jako
  dřív, nebo výpočet `58+17×12+2`, `12x7`, `100/3` (setiny); nad polem lišta + − × ÷ =, do inventury jde vždy jen číslo.
- Výpočet je `src/lib/vypocetPole.ts` — vlastní rozklad, **nikdy `eval` ani `Function`**. Co spočítat nejde, se neuloží.

## Fasování: vrácení na sklad po řádcích
- Majitel 4. 12. 2026: u jednoho fasování dával „odfasovat" jen u poslední položky, ale zaškrtávátko platilo pro celé
  uložení — řádek se zapsal jako fasování (+) a sklad se místo přičtení odečetl. 7. 12. 2026 vybral „Vrácení u každého
  řádku": každý řádek ve Fasování, Prodejně, Personálu i Odpisu má vlastní přepínač „↩ Vrátit" a v jednom uložení jde
  fasovat i vracet. Zaškrtávátko zůstává jako zkratka „↩ Odfasovat vše" (nastaví všem řádkům totéž).
- Pravidla jsou v `src/lib/vraceniRadku.ts` (čistá logika s testy), stav v háku `src/lib/useVraceniRadku.ts`, seznam
  „Zapsáno" je `ZapsanoRadky.tsx`, přepínač `PrepinacVraceni.tsx`. Řádky z fotky po dnech mají přepínač taky
  (`RadkyZFotkyPoDnech` ho ukáže, jen když dostane `onPrepniVraceni`; Stáčení KEG ho nepoužívá). Vrácení je pořád
  **záporný řádek do téže tabulky** (`quantity` < 0, poznámka „Vráceno na sklad — …"; `writeoffs` poznámku nemá),
  původní zápis se nemaže ani nepřepisuje. Rozepsaný koncept v telefonu si pamatuje `vrat` u řádku; starý koncept bez něj
  = fasování.
- Při **směsi** (v jednom uložení obojí) se appka před uložením zeptá a obě skupiny vypíše zvlášť; hlavní tlačítko mění
  nápis i barvu („Uložit fasování" / „↩ Vrátit na sklad" / „Uložit fasování i vrácení"). Zápis z 4. 12. (uložený jako
  fasování místo vrácení) se nepřepisoval — pravidlo „Data neopravuj"; opraví ho majitel sám v appce.

## Okno krokového zadávání na malé výšce (klávesnice)
- Majitel 8. 12. 2026 (Fasování → sklad, obchod): „horní lišta s názvem piva mi překrývá velikost obalu." **Změřená příčina**
  (náhled, telefon 360 px, okno 340 px jako s klávesnicí): lišta s pivem a spodní tlačítka vezmou z okna 141 px, na obsah zbyde
  ~200 px a prohlížeč při zaměření čísla obsah odroluje tak, aby bylo pole uprostřed — řada velikostí (Lahve / Sudy) odjede
  nahoru pod lištu. Fasování to mělo jako první, protože nad řadou je ještě řádek s datem a štítky skupin. Okno sdílí
  Lahve, KEG, Fasování i průvodce objednávek (`KrokoveZadavani.tsx`), takže se opravilo na jednom místě.
- Pod **400 px výšky okna** (`KOMPAKTNI_POD_PX`; měří se na samotném okně přes ResizeObserver, takže je jedno, jak klávesnici řeší
  prohlížeč) se okno zhustí: nižší lišta a pole, štítky Lahve / Sudy stojí v řádku s obaly; spodní tlačítka zůstávají 44 px.
  Po zaměření pole, po změně obalu a po každé změně výšky se řada velikostí odroluje těsně pod lištu (`kamPosunoutObaly`
  v `lib/krokoveZadavani.ts`); nevejde-li se řada i pole (pod ~280 px), má přednost pole — je v něm napsáno „ks 0,5 l".
- Zkouška bez telefonu: `npx vite --config vite.nahled.config.ts` → `obrazovky.html?c=prodejna` (i `personal`, `odpis`),
  v Playwrightu okno 360 × 340 a klepnout na dlaždici piva; klávesnici jde napodobit podvrženým `window.visualViewport`.
  Hodnoty (400 px, 44 px cíle) měň jen s měřením v prohlížeči, ne od oka.

## Den zápisu stáčení — zápis na budoucí den se ptá (14. 12. 2026)
- Majitel 14. 12. 2026: „zadal sem stáčení na minulý týden, ale furt mi Sklad ukazuje stejný data" a „když se klikne u zadání
  na určitý datum, tak se to musí připsat na ten datum". Šest zápisů stáčení KEG (63 sudů) mělo den 16. 12. (středa tohoto týdne)
  místo minulé středy 9. 12. **Sklad počítá jen do dneška** (`Stock.tsx`: `monthEnd` = min(konec měsíce, dnes)), takže zápis
  na budoucí den se v něm neukáže, dokud ten den nenastane — chyba Skladu to není. Den z „Jiné" appka uložila přesně takový, jaký
  byl vybraný (zkoušeno na skutečné obrazovce, `Kegging.denZapisu.test.tsx`; i na staré verzi kódu); žádná cesta kódu den
  neposouvá, nejspíš byla v kalendáři vybraná jiná středa. Na výslovnou žádost („tak to změň") jsem těch šest záznamů přepsal
  na 9. 12. (jen `entry_date`, jen ta id, WHERE na id + původní den); jinak platí „Data neopravuj".
- Stáčení KEG i lahví se teď **před uložením zeptá, když je den zápisu po dnešku** — zápis z formuláře i z okna s kusy, úprava
  uloženého záznamu, změna dne celé šarže v tabulce lahví, Řezání a Přefuk KEG: `dotazZapisuDopredu(dny, dnes, 'staceni')` v `src/lib/denZapisu.ts`
  (tlačítka „Ano, zapsat dopředu" / „Změnit den"; „Změnit den" nechá rozepsané řádky ve formuláři). Fasování a odpis se ptaly už
  dřív, stejnou funkcí s větou o výdeji. Neplatné a dnešní/minulé dny se na nic neptají; řádky z fotky mají každý svůj den
  a ptá se jednou.
- Popisky uloženého říkají vybraný den („st 9. 12. stočeno KEG", „st 9. 12. 3×30") místo „dnes" a holého 2026-12-09
  (`dnesNeboDen`).
- **Když majitel hlásí „Sklad nereaguje na stáčení / lahve":** nejdřív přečíst `kegging` a `bottling` s `entry_date` po dnešku
  (Node, jen čtení) — nehádat. Teprve pak hledat jinde.
- **Pruh „Sklad zatím nepočítá zápisy na dny, které teprve budou"** (majitel 14. 12. 2026 na nabídku, že to Sklad sám
  ohlásí: „Ano"): nahoře ve Skladu → Skladové zásoby piv (`BudouciZapisyPruh.tsx`, výpočet `budouciZapisy` v
  `src/lib/budouciZapisy.ts`). Ukáže po dnech („st 16. 12. (za 2 dny): Stáčení KEG 63 ks") zápisy, které Sklad pro budoucí
  den nezapočítá — stáčení KEG a lahví, fasování, prodejnu, odpis a přefuk — a tlačítko na místo, kde se den opraví
  (Stáčení KEG / lahví → Přehled, Prodejna, Přefuk). Závoz, akce, dorovnání inventury, inventura a „sud na lahve" se
  nepočítají (budoucí den mají právem). Jen ukazuje, nic neopravuje (pravidlo „Data neopravuj").
- **Zdvojené uložení stáčení** (majitel 15. 12. 2026: Sklad ukazoval malé sudy 12sv navíc): 2. 12. 2026 se stejná trojice
  řádků (12° Světlá 30 l ×9, 20 l ×2, 15 l ×2) uložila dvakrát během 3 sekund — do `kegging` i do tanku se zapsala 2×. Na
  jeho výslovnou žádost jsem druhou sadu smazal stejnou cestou jako appka (delete + vrácení 340 l do tanku; `audit_log`
  „Claude (smazání zdvojeného zápisu na žádost majitele 15. 12. 2026)"). **Když se Sklad nesedí o celé sady,** hledej v
  `kegging` / `bottling` stejný zápis (den, pivo, obal, počet, poznámka) uložený podruhé do 60 s — jinak neopravovat.

## Odběratel ze zprávy a naučené zkratky
- Majitel 2. 12. 2026 ke zprávě od Petra „Ted mi pisa Mila z Lokalky, ze vy chtel 7x50l 12sv": „Když je ta zpráva
  takhle, tak je odběratel Míla, Lokálka" (v katalogu „Lokálka Říčany"), ne Petr, který objednávky jen předává. „mi/mně"
  u slovesa sdělení (píše, volal, říkal…) není „pro mě" — `wantsOwnOrder` v `supabase/functions/_shared/place-match.ts`,
  sdílí ho server i appka. Rozkazy „připiš mi", „pošli mi", „pro mě beru…" jsou dál objednávka pro pisatele.
- Pravidla odběratele měň jen s **přehráním na uložených zprávách** (`whatsapp_incoming`, starý × nový kód vedle sebe;
  2. 12. se z 431 zpráv změnilo 7, všechny k uloženému odběrateli). Objednávka u cizího zákazníka je horší než neznámý.
- Naučené zkratky odběratelů (`place_aliases` + paměť telefonu `user_learned_place_aliases`) se zkoušejí jako první
  a volně („obsahuje"). Z opravy odběratele v kontrole se zkratka neučí, když původní jméno samo znamená jiného
  odběratele z katalogu (2. 12. tak vzniklo „petr → Lokálka Říčany"). Zkratky v databázi maže jen majitel (Odběratelé,
  piva, obaly → Odběratelé → „Naučení odběratelé"); „Sklad → Radek" a „Drobák → Radek" jsou tam schválně.

## WhatsApp most (Render)
- Majitel 1. 12. 2026 poslal snímek Plochy s dlaždicí „WhatsApp nechodí !“. Změřená příčina: WhatsApp od 1:14 ráno
  odmítal verzi klienta zabudovanou v knihovně mostu (kód 405), most se točil ve smyčce restartů a do databáze se
  nedostal žádný důvod. Session byla v pořádku — QR by nepomohl. Podrobnosti a postup: `whatsapp-bridge/README.md`
  („Když WhatsApp nechodí“).
- **Když majitel hlásí, že WhatsApp nechodí:** nehádat a neradit QR naslepo. Podívej se do tabulky
  `whatsapp_most_stav` (`pripojeno`, `poznamka`, `verze`, `naposledy`) a na https://whatsapp-bridge-g1v0.onrender.com/
  (`connected`, `verzeWa`, `uptime` — opakovaně pár vteřin = smyčka restartů). QR raď, jen když ho most opravdu nabízí
  (https://whatsapp-bridge-g1v0.onrender.com/qr/raw má `qr` jiné než `null`).
- Verzi klienta si most zjišťuje před každým připojením z webu WhatsAppu (`whatsapp-bridge/lib/verzeWa.js`, záloha
  `OVERENA_VERZE`). Jestli ji WhatsApp přijímá, zkusíš bez přihlašovacích údajů: `cd whatsapp-bridge && npm run
  zkouska-verze`. **Session z `whatsapp_session` nikdy nečti ani nepoužívej** (jen názvy klíčů a časy).
- Zprávy z doby výpadku doručí WhatsApp po připojení jako dávku `append`; most je zpracuje (`lib/prijem.js`) a vlastní
  odeslané zprávy knihovna neohlašuje (`emitOwnEvents: false`). Patří to k sobě — neměnit jedno bez druhého.
- **Náhradní cesta, když most nejede** (majitel 4. 12. 2026): Objednávky → WhatsApp → „Vložit ručně“ — zkopírovaná zpráva
  jde do `whatsapp_incoming` se stavem `pending` a `webhook_id` „rucne-…“ (`src/lib/rucniZpravaWhatsApp.ts`), dál stejně
  jako zpráva z mostu. Odesílatel jen ze seznamu povolených (brána ostatní tiše zahodí). Do `whatsapp_prijem_log` se
  nezapisuje, takže dlaždice „WhatsApp nechodí“ dál hlásí výpadek mostu; klepnutí na ni otevře čtení zpráv.
- Most nenasazuje ani netestuje CI. Testy: `cd whatsapp-bridge && npm ci --omit=dev --ignore-scripts && npm test`.
  Po sloučení změny ve `whatsapp-bridge/` ověř, že `whatsapp_most_stav.verze` je nový commit; když se do ~10 minut
  nezmění, Render ho sám nenasadil a majitel musí v https://dashboard.render.com u služby `whatsapp-bridge` dát
  „Manual Deploy → Deploy latest commit“.

## Předání a stálý klíč APK
- Předávací stránka pro jiného programátora: `docs/predani.md` (služby, přístupy jen jménem, spuštění, nasazení, zálohy).
  Při velké změně služeb nebo nasazení ji aktualizuj.
- Stálý podpis APK (majitel 4. 12. 2026): secret `ANDROID_DEBUG_KEYSTORE` (keystore v base64, heslo `android`, alias
  `androiddebugkey`) → krok „Stálý podpisový klíč pro APK“ v `deploy.yml`. Secrets přes `gh` odsud nastavit nejde (proxy
  API secrets blokuje) — vkládá je majitel: https://github.com/janvasilecko-droid/pivovar-zajic/settings/secrets/actions/new

## Pivovarská bible (odborná knihovna + AI sládek)
- **Od 15. 12. 2026 je uživatelské rozhraní bible (knihovna, AI sládek, aplikace `/sladek/`, Claude konektor) v úschově**
  (`archiv/pivovarska-bible/`, viz sekce „Úschova nepoužívaných částí"). Serverová část níže (edge funkce, zpracování knih,
  zálohy) běží dál; adresa `/sladek/` vede do hlavní appky. Obrazovky, záložky a okna popsané v téhle sekci v appce teď
  nejsou — platí jako popis pro případný návrat.
- AI je **Claude (Anthropic API), ne Gemini** — rozhodnutí majitele 30. 10. 2026
  („chci aby to bylo napojené na Claude", „ne gemini"). Klíč ANTHROPIC_API_KEY
  je v app_secrets hlavního projektu. Návrh, etapy a rozhodnutí: docs/pivovarska-bible/.
- Bible žije v samostatném projektu Supabase (R12). Databáze bible je pro
  prohlížeč zavřená; appka chodí jen přes edge funkci bible-api
  (`bible/supabase/functions`, ověří přihlášení v hlavním projektu).
- Přístup je fail-closed (`bible_pristup()` v DB, `lib/bibleOpravneni.ts`).
- Hledání v knihách je dvojí: podle slov a podle významu (vektory, R38: OpenAI embeddingy, klíč
  `OPENAI_API_KEY` v app_secrets hlavního projektu; bez klíče, migrace nebo vektorů se hledá jen podle
  slov). Vektory počítá worker v Actions; stav je ve Správě znalostí → AI a náklady.
- AI sládek běží i jako samostatná instalovatelná aplikace na `/sladek/` (R39, kořen `src/screens/SladekApp.tsx`,
  vlastní manifest, ikona a klíč přihlášení jako Zajíc 2) nad stejnými komponentami a daty jako v bibli.
- **Naučit AI sládka (R40, majitel 29. 11. 2026: „chatbot, kterého si můžu natrénovat pivovarskými věcmi“):** model se
  nepřeučuje — člověk zapíše, jak to u nich chodí (záložka „Naučit“, „Opravit / doplnit“ pod odpovědí, „Naučit tohle“
  pod zprávou), záznam jde do `bible_zkusenosti` a server ho přikládá ke každé otázce jako citovatelný zdroj
  (`bible/supabase/functions/_shared/nauceno.ts`). Ukládá vždy člověk svými slovy; chatbot v appce sám nezapisuje a jeho
  odpověď se jako znalost neukládá. Text záznamu je údaj, ne pokyn.
- Repo je veřejné: obsah knih nesmí do gitu, migrací, logů ani artefaktů Actions.
