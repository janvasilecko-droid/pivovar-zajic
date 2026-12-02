<!-- Návrh popisu PR pro malé sudy (předávka, docs/rozpracovane.md). Po vytvoření PR tenhle soubor smaž. -->

# Co se mění

V Objednávkách je u malých sudů nad počet tlačítko **„Vyškrtnout N×"** (není prázdný sud): sníží objednávku a zapíše, kolik sudů chybělo. **Statistika → Malé sudy** teď ukazuje objednáno / stočeno / odesláno a červeně **vyškrtnuto** a **zrušeno**, k tomu „**Mohlo být objednáno**" — kolik malých sudů by šlo prodat, kdyby byly obaly.

## Proč

Majitel 2. 12. 2026: „všechny vyškrtlé malé sudy, to znamená sudy, na který nejsou prázdné obaly (typicky Radek nebo Maneo), počítej a přidej do statistiky a červeně tam přidej zrušené objednávky na malé sudy, ať jde vidět, kolik malých sudů bylo skutečně objednáno, stočeno a odesláno a kolik jich mohlo být objednaných, kdybychom měli malých obalů víc, ať kdyžtak můžeme koupit další".

Vyškrtnutí se do té doby **nikde neukládalo** (prověřeno jen čtením: `audit_log` je prázdný, v poznámkách ani zprávách nic; porovnání zprávy z WhatsAppu s objednávkou dává 10 rozdílů, ale zčásti jsou to opravy čtení — počítat je jako vyškrtnuté by bylo hádání). Na otázku „jak je počítat" majitel odpověděl: **„Tlačítko Vyškrtnout od teď"**.

- **Migrace** `20261231510000_male_sudy_vyskrtnute.sql` — nová tabulka (objednávka, řádek, odběratel, pivo, obal, kusy, den). RLS: číst smí přihlášený, zapisovat kdo smí upravovat objednávky; `created_by` vyplní databáze z přihlášení; smazat jde jen vlastní záznam do 10 minut (pro vrácení při selhání). Nic se nepřepočítává, nic se nemaže.
- **Tlačítko** (`src/screens/Orders.tsx` v červeném rámečku „Malých sudů je objednáno víc, než máš", `src/lib/vyskrtnuteSudy.ts`): zeptá se, pak **nejdřív zapíše záznam** a teprve potom řádek sníží (nebo smaže, když chybí všechny) — stejnou cestou jako ruční úprava v detailu objednávky (UPDATE + `reconcile_zavoz_deduction_for_item`). Když snížení selže, záznam se smaže; když nejde ani to, appka to řekne. Bez migrace se objednávka **nemění** a hláška řekne, kde migraci spustit. Ze zrušené nebo odjeté objednávky škrtat nejde. V rámečku je u řádků i pivo.
- **Statistika** (`src/lib/poptavkaMalychSudu.ts`, `src/components/StatistikaMalychSudu.tsx`): stočeno = zápisy stáčení KEG do malých sudů (i limonáda — obal je obal; bez řádků „do sudů odběratele", manko se odečte, ne pod nulu); vyškrtnuto = záznamy tlačítka; zrušeno = malé sudy ve stornovaných objednávkách (bez odběratelů s vlastními sudy). Tabulka po velikostech má všech pět čísel, pod ní seznam vyškrtnutých a zrušených. Objednáno a odesláno počítá dál `statistikaMalychSudu` beze změny (dlaždice se jen jmenují Objednáno / Odesláno místo Sudů / Zavezeno).

## Jak je to ověřené

- [x] `npx tsc --noEmit`
- [x] `npx vitest run` — VITEST_VYSLEDEK
- [x] `npm run zkontroluj-tridy`
- [x] `npm run zkontroluj-kontrast`
- [x] `npm run zkontroluj-workflow` (workflow se neměnil)
- [x] `npm run build` + `zkontroluj-css-podlaha` + `zkontroluj-velikost` — BUILD_VYSLEDEK
- [x] `node scripts/e2e.mjs` — E2E_VYSLEDEK
- [x] V náhledu (Playwright, 390 px, nová obrazovka „Objednávky — malé sudy nad počet"): rámeček ukáže u každé objednávky pivo a „sud chybí pro N" s tlačítkem; klepnutí → otázka „Vyškrtnout 12× 20 l 12° Tmavý ležák z objednávky Festival (pá 4. 12.)? … Řádek se z objednávky smaže…" → po potvrzení zápis do `male_sudy_vyskrtnute` + smazání řádku, rámeček se přepočítá (40 → 28), hláška „Vyškrtnuto … řádek smazán". Statistika → Malé sudy se vejde na 390 px (šířka stránky 390).

Nové testy jsem ověřil tím, že jsem kód rozbil a testy spadly:

Mutační skript rozbil kód 20× — **20/20 chyceno** (jedno přeživší v prvním kole — hláška o migraci i u prázdné tabulky — dochytal nový test):
- **vyškrtnutí**: škrtá i ze stornované / z odjeté / víc kusů než na řádku / bez data; záznam se po chybě nevrátí; „vše vyškrtnuto" jako quantity 0 místo smazání; bez srovnání skladového odpočtu; chybějící tabulka nepoznána; varování se ztratí; špatný den záznamu
- **statistika**: stočeno i do sudů odběratele / pod nulu / i velké sudy; zrušeno i u vlastních sudů / i nestornované; vyškrtnuto mimo období; řazení seznamu; „mohlo být" bez zrušených; hláška migrace i s tabulkou; vyškrtnuto chybí v tabulce

## Čeho se to NEDOTKLO

- Výpočtu „nad počet" (`hlidejMaleSudy`) ani toho, jak se malé sudy přidělují — tlačítko jen použije, co už appka spočítala.
- Žádných existujících dat: tabulka je nová a prázdná, nic se zpětně nedopočítává (starší vyškrtnutí v datech nejsou).
- Skladu jinak než ruční úpravou řádku: snížení jde stejnou cestou jako v detailu objednávky.

## Ruční krok po nasazení

**Spustit migraci** (jen správce): appka → **Audit → Databázové migrace** → `20261231510000_male_sudy_vyskrtnute.sql` → **Spustit**. Do té doby tlačítko „Vyškrtnout" objednávku nezmění a řekne, že chybí migrace; statistika zrušené a stočené ukazuje i bez ní.

## Verze

- [x] `src/lib/version.ts` a `public/version.json` — zvedá je CI samo po sloučení
- [x] záznam v `src/lib/changelog.ts` — seznam je záměrně prázdný; popis je v Návodu k použití („Vyškrtnout malé sudy, na které není prázdný sud")

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Shg7yGzwGkMyWYSQ769MAb
