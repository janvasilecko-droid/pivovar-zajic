# Úschova nepoužívaných částí aplikace

Majitel 15. 12. 2026: „z aplikace odstraň někam do úschovy přebytečné věci: obchod, pivovarská bible, exkurze,
knihu jízd, sanitační deníky… funkce, který jsou rozdělaný a nepoužívají se, hlavně musí fungovat čtení z WhatsAppu,
objednávky, fasování celkově, tanky, závoz… kalkulačky, rozbor, aplikace stále musí být funkční — jen ulož
a odstraň z aplikace nepotřebné věci, případně rozdělané; teď se na nich dělat nebude, ať tam zbytečně nepřekážejí
a zjednoduší to tu appku."

Tahle složka **není součást aplikace**. Zdrojáky tu leží, aby se neztratily; appka je nesestavuje, netestuje
a nenabízí. Návrat je možný kdykoli (viz níže), nic se nemazalo.

## Co tu je

| Složka | Co to bylo | Souborů | Databáze (zůstala beze změny) |
|---|---|---|---|
| `obchod/` | Obchod: zboží, naskladnění, inventura, uzávěrky z pokladny (i čtení fotky uzávěrky), mezery, statistika | 38 | `obchod_*` (7 tabulek), edge funkce `parse-uzaverka-image` |
| `pivovarska-bible/` | Pivovarská bible: knihovna knih, AI sládek (chat, hledání, „Naučit"), samostatná aplikace `/sladek/`, připojení Claude konektoru | 115 | samostatný projekt Supabase bible, edge funkce `bible-*` |
| `exkurze/` | Exkurze (rezervace, přehled) + obal stránky Marketing | 4 | `exkurze` |
| `kniha-jizd/` | Kniha jízd: zápisy jízd, uzávěrka měsíce, řetěz tachometru, vzdálenost přes OSRM | 20 | `logbook_entries`, `logbook_closures`, funkce `kniha_jizd_*` |
| `sanitacni-denik-haccp/` | Sanitační deníky (lahve, kegy, výčepy, tanky), HACCP, údržba plnicí linky, export | 12 | `tap_sanitation_logs`, `bottling_line_maintenance_tasks` (+ sdílené `sanitation_logs`, `keg_sanitation_logs`, `bottle_sanitation_logs`) |
| `sklo-etikety-podtacky/` | Sklo, Etikety, Podtácky: nákupy a stavy obalového materiálu | 1 | `sklo_promo_entries` (+ sdílené `label_purchases`, `obal_nakupy`) |
| `kalendar-upozorneni/` | Kalendář & Upozornění (stránka kalendáře) | 1 | `calendar_events` |
| `zpetna-vazba/` | Zpětná vazba (poznámky k pivu, rozbor recenzí Untappd) + obal Plánování | 3 | `feedback_notes` |
| `checklisty-plocha/` | Okno s check-listy na ploše (nedosažitelné, příznak `CHECKLISTY_ZAPNUTE` je vypnutý) | 2 | `checklisty_hotovo` (sdílená se stáčením) |

Každá složka má vlastní `NAVRAT.md`: co obsahovala, kde bylo zapojeno, na co dát pozor.

**Co zůstalo na svém místě (schválně, běží dál):**

- **Databáze.** Nic se nemazalo, žádná migrace se nespouštěla ani nepřidávala. Tabulky odstraněných částí se dál
  zálohují (`scripts/lib/zalohaTabulky.mjs`) a jejich migrace jsou v `supabase/migrations/`.
- **Serverová část bible:** `bible/` (edge funkce `bible-api`, `bible-chat`, `bible-mcp`, `bible-migrace`, migrace,
  testy), `scripts/bible/`, `scripts/bible-nasazeni.mjs`, workflow `.github/workflows/bible-zpracovani.yml`
  (cron každé 3 hodiny), kroky bible v nasazení, záloze a kontrole AI služeb, `docs/pivovarska-bible/` a soubor
  `public/.well-known/oauth-authorization-server` (adresa `/claude-pripojeni` — obrazovka pro schválení konektoru je
  v úschově, takže se konektor nově připojit nedá). Jestli má do úschovy i tohle (a tím se zastaví zpracování knih
  a náklady na ně), rozhodne majitel.
- **Edge funkce hlavního projektu**, které z appky už nikdo nevolá: `parse-uzaverka-image` (čtení uzávěrky obchodu)
  a `analyze-reviews` (rozbor recenzí). Zůstávají nasazené.
- **Věci zapletené do živých toků:** check-listy před/po stáčení (`CHECKLISTY_ZAPNUTE`), CO2 (`CO2_ZAPNUTO`), Měsíční
  úklid, sanitace tanků ve Sklepě, Časovač, Výčepy, Auta (`vehicles`, Historie tras), Akce, prodejní statistiky.
  Viz `docs/skryte-moduly.md`.

## Jak to hlídají nástroje

- `tsconfig.json` zahrnuje jen `src/`, takže archiv se **nekontroluje typově**.
- `vitest.config.ts` testy v `archiv/` **nepouští** (`exclude '**/archiv/**'`), `eslint.config.js` je přeskakuje.
- `.github/workflows/deploy.yml`: změna jen v `archiv/` appku **nenasazuje** (`paths-ignore`).
- Důsledek: archivní kód může časem zastarat (sdílené knihovny se mezitím změní). Po vrácení ho vždy prověř
  `npx tsc --noEmit` a `npx vitest run`.

## Jak to vrátit

Soubory v archivu mají **původní cesty od kořene repozitáře** (`archiv/<složka>/src/screens/…` = dřív
`src/screens/…`), takže se vrací prostým přesunem a jejich relativní importy zůstanou platné.

1. **Soubory zpět** (jedna složka; příklad pro Knihu jízd):

   ```bash
   cd archiv/kniha-jizd
   git ls-files | grep -v '^NAVRAT.md$' | while read -r f; do mkdir -p "../../$(dirname "$f")"; git mv "$f" "../../$f"; done
   cd ../..
   ```

   Při vracení celého archivu je jedna výjimka: `archiv/checklisty-plocha/src/screens/BreweryScreens.checklisty.tsx` je jen
   opis kódu vyjmutého z `BreweryScreens.tsx`, který krok 2 vrací na původní místo — po přesunu ten soubor zase smaž
   (`git rm src/screens/BreweryScreens.checklisty.tsx`).

2. **Zapojení zpět** (stránka, dlaždice, nabídka, práva, Návod, testy). Změny mimo `archiv/` jsou uložené
   v `archiv/zapojeni.patch`. Vrací **všechno najednou** (všech devět částí), proto se hodí, když se vrací celý archiv:

   ```bash
   git apply -R --3way archiv/zapojeni.patch
   ```

   V patchi **není** `CLAUDE.md`, `docs/*` (věty o úschově se upraví ručně) ani trvalá konfigurace, která archiv
   přeskakuje — `vitest.config.ts` (`exclude`), `eslint.config.js` (`ignores`), `.github/workflows/deploy.yml`
   (`paths-ignore`) a `src/lib/prehledUdrzby.test.ts` (ten hlídá seznam `paths-ignore`). Ty si přeskakování `archiv/`
   nechají klidně i po návratu — jen pokud složku `archiv/` úplně zrušíš, vyřaď je i odtamtud.

   Chceš-li vrátit jen jednu část, zapoj ji ručně podle seznamu v jejím `NAVRAT.md`; původní podobu každého
   souboru ukáže `git show 0a991f8c:<cesta>` (poslední stav před úklidem, verze appky z 15. 12. 2026).
   Patch platí přesně pro commit `0a991f8c`; po dalších změnách týchž souborů nemusí jít použít čistě
   (`--3way` pomůže, ale je to vodítko, ne záruka).

3. **Ověřit:** `npx tsc --noEmit`, `npx vitest run`, `npm run build` a hlavně `npm run zkontroluj-velikost`
   (strop startu appky je 270 kB; po úklidu 15. 12. 2026 je start 237,3 kB, před ním 246,6 kB).

   Postup (celý archiv zpět = přesun všech složek + patch) se 15. 12. 2026 zkoušel v čisté kopii commitu: strom mimo
   `archiv/`, `CLAUDE.md`, `docs/` a konfiguraci přeskakující archiv byl pak shodný se stavem před úklidem
   (`0a991f8c`) a `npx tsc --noEmit` prošel.

4. **Jen u bible:** `vite.config.ts` měl blok, který při sestavení generoval `public/migrace-bible*.json`, a plugin
   `pdfjsWasm` (čtení PDF v prohlížeči). Obojí je v patchi. `public/_redirects` mělo přesměrování `/sladek` na
   samostatnou aplikaci, `index.html` rozlišovalo manifest a ikonu AI sládka. Návod a pozvánka (e-mailová šablona
   Supabase se obnoví při nasazení sama) se musí vrátit s nimi.

## Kdy co mazat

Úschova je pojistka, ne sklad navždy. Když majitel řekne, že některou část už nikdy nasadit nebude, smaž její
složku (`git rm -r archiv/<složka>`) — historie v gitu ji drží dál. **Databázi to nijak neovlivní**; tabulky a funkce
se mažou jen výslovně, po souhlasu majitele (pravidlo „Data neopravuj, nemaž").
