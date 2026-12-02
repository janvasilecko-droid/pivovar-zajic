# Rozpracované (předávka mezi relacemi)

Majitel 2. 12. 2026 odpoledne: „zastav to, budu pokračovat doma na stejném účtu, ale jiném počítači, ulož to
rozdělané" a večer: „dej ten soubor na git, nemám jak ho stáhnout a přenést, ať si ho pak stáhne Claude doma".
Tenhle soubor říká, kde se skončilo. Až bude všechno hotové a nasazené, smaž ho (i `docs/rozpracovane-pr-male-sudy.md`).

## Jak pokračovat (pro Clauda v nové relaci)

- Rozpracované commity jsou **jen ve větvi `claude/pensive-curie-625lk7`**, v `main` nejsou.
  Nová relace má vlastní větev z `main` → nejdřív `git fetch origin claude/pensive-curie-625lk7 && git merge --no-edit FETCH_HEAD`.
- Pravidla z CLAUDE.md platí dál (česky, stručně, přesné odkazy, data neopravovat, sloučit do `main` jen po výslovném
  „ano" majitele přes AskUserQuestion).
- Postup nasazení: PR do `main` → komentář k vždy červené kontrole Vercel → souhlas majitele → squash merge →
  sledovat běh v Actions → ověřit https://zajic-pivovar.pages.dev/version.json a že živé kusy (seznam v `sw.js`) obsahují změnu.

## Hotové a nasazené (verze 2.1064, PR #584)

- Export do Excelu → „Odeslat e-mailem" (účetní + kopie). Majitel si musí jednou nastavit e-mail:
  https://zajic-pivovar.pages.dev/?page=export_excel → Nastavit e-mail (heslo pro aplikace z
  https://myaccount.google.com/apppasswords) → Poslat zkoušku mně.
- Počítání v poli inventury (58+17×12+2, 12x7, 100/3) — Inventura, Úprava skladu, inventura obchodu.

## 1. V této větvi, NEnasazené — malé sudy: „Vyškrtnout" + statistika

Majitel schválil způsob: „Tlačítko Vyškrtnout od teď" (vyškrtnutí se dřív nikde neukládalo; zpětně se nehádá).

Hotovo v kódu (celé `npx vitest run` prošlo: 647 souborů, 8 609 testů; mutační kontrola 20/20):
- migrace `supabase/migrations/20261231510000_male_sudy_vyskrtnute.sql` (nová tabulka, RLS),
- `src/lib/vyskrtnuteSudy.ts` + tlačítko v `src/screens/Orders.tsx` (červený rámeček malých sudů nad počet),
- `src/lib/poptavkaMalychSudu.ts` + `src/components/StatistikaMalychSudu.tsx` (objednáno / stočeno / odesláno,
  červeně vyškrtnuto a zrušeno, „Mohlo být objednáno"), načtení v `src/screens/History.tsx`,
- náhled `nahled/obrazovky.html?c=maleSudyNadPocet`, Návod k použití, CLAUDE.md.

Zbývá: `npm run build` + `npm run zkontroluj-css-podlaha` + `npm run zkontroluj-velikost`,
`node scripts/e2e.mjs` (náhled `npx vite --config vite.nahled.config.ts`, po úpravě mocku server restartovat),
pak PR — **hotový návrh popisu je v `docs/rozpracovane-pr-male-sudy.md`** (doplnit tři výsledky v místech
VITEST_VYSLEDEK / BUILD_VYSLEDEK / E2E_VYSLEDEK) — a se souhlasem majitele sloučit. Ruční krok po nasazení:
majitel spustí migraci v appce Audit → Databázové migrace.

## 2. Nová přání z 2. 12. večer — prozkoumaná, NEZAČATÁ (v kódu nic)

### A) Výběr dne ve stáčení: místo „Týden" tlačítko „Jiné" s kalendářem

Majitel: „Když zadávám stáčení, fasování a je tam výběr dne, tak tam dej místo Týden Jiné — při kliknutí se objeví
kalendář a můžu zadat jiný datum."

Co je dnes:
- Řádek „Týden · Po · Út …" nad otázkou „Kolik sudů?" v okně stáčení je `PrepinacDne`
  (`src/components/KrokoveZadavani.tsx` ~ř. 487, tlačítko „Týden" ~ř. 506). Používá ho stáčení KEG
  (`src/screens/Kegging.tsx` ~ř. 861, `krokKeg`) a stáčení lahví (`src/screens/BottlingScreen.tsx` ~ř. 819).
- Tlačítka přepínají **jen den plánu** (`tileDay` → Objednáno / Chybí pod polem), ne datum zápisu. Datum zápisu je
  stav `date` (pole `<input type="date">` na obrazovce: Kegging ~ř. 1729 a 1783, Bottling ~ř. 1623 a 1645). Při
  otevření okna se `tileDay` nastaví na den zápisu (`dayKeyFromISO(date)`), jinak na `'tyden'` (Kegging ~ř. 834).
- Fasování (`src/screens/ProdejnaScreen.tsx` ~ř. 932) má datum přímo v okně: prop `zmenaDne` komponenty
  `KrokoveZadavani` → `src/components/DenZapisu.tsx` (pole DATUM nahoře v okně, nasazeno ve v2.1063). Řádek dní
  „Týden / Po / Út" tam není. Stáčení KEG a lahví `zmenaDne` nepředávají.

Návrh (rozmyslet a ověřit v náhledu):
- V `PrepinacDne` nahradit „Týden" tlačítkem **„Jiné"**, které otevře kalendář a nastaví **datum zápisu**
  (`setDate`). Kalendář = nativní `<input type="date">`; `showPicker()` přes podlahu Chrome 66 nejde
  (`src/lib/starsiProhlizece.test.ts`, komentář v `DenZapisu.tsx`) — pole musí jít otevřít klepnutím i bez něj.
- Na tlačítku ukázat zvolené datum („Jiné: st 25. 11.") a jiný den než dnešek nahlas jako `DenZapisu`
  („Zapisuješ zpětně…"); uzamčený měsíc hlídat stejně jako fasování (`jeMesicUzamcen`).
- Po zvolení data přepnout i den plánu (`dayKeyFromISO`); když ten den v plánu nic není, zůstane vnitřně `'tyden'`
  (souhrn týdne) jako dnes — jen bez tlačítka „Týden".
- Fasování: datum v okně už má. Majitel psal „stáčení, fasování" — buď tam sjednotit vzhled s „Jiné", nebo nechat;
  nehádat, ukázat mu snímek obou a zeptat se jednou otázkou.

### B) Sklep → „Stáčení bez tanku": jen aktuální a předchozí měsíc, starší pod „Starší"

Majitel: „U sklepa, kde se ukazuje nezapsané stáčení z tanku, ukazuj jen aktuální měsíc nebo měsíc předchozí,
starší schovej pod políčko Starší."

Co je dnes:
- Záložka „Stáčení bez tanku" ve Sklepě = `src/components/StaceniBezTanku.tsx`: zápisy stáčení bez tanku za
  posledních `DNU_ZPET = 60` dní (ne před `SKLEP_OD`, `src/lib/sklepOd.ts`), filtr `cekaNaTank`
  (`src/lib/tankUZapisu.ts`), nejnovější nahoře; u řádku výběr tanku a „Přiřadit".
- Číslo na záložce = `pocetBezTanku` v `src/screens/Cellar.tsx` (~ř. 532), taky 60 dní, ale **bez** `SKLEP_OD`
  (může ukázat víc, než je v seznamu).

Návrh:
- Viditelné řádky od 1. dne předchozího měsíce (podle `businessDateISO`); zbytek (od `SKLEP_OD`) sbalený pod
  tlačítkem **„Starší (N)"**. Okno 60 dní pak nedává smysl (u 31denních měsíců by uřízlo 1. den předchozího měsíce).
- Číslo na záložce počítat stejnou funkcí jako seznam (jen viditelné), ať sedí.
- Říjen je uzavřený měsíc — appka dnes dovolí přiřadit tank i k říjnovému zápisu; to je věc uživatele v appce,
  Claude na data nesahá. Pod „Starší" to zůstane jako dnes.

## 3. Fronta dalších přání majitele (2. 12. 2026)

1. **Sklep** — u tanku ruční oprava objemu (změřený zbytek) a z rozdílu výtraty. Existuje `TankForm` v
   `src/screens/Cellar.tsx` (přepisuje `current_volume_l` bez záznamu) a log `tank_uprava_log` s RPC
   `adjust_tank_volume_once` (relativní delta, zdroj).
2. **Statistika → Po pivech** — grafy vývoje jednotlivých piv (měsíce v roce, týdny) a srovnání piv mezi sebou.
   Pomůcky: `staceniPivaPoObdobich` (lib/statistika.ts), trend `lib/trendRady.ts`, barvy `lib/barvyGrafu.ts`,
   vzor grafů `src/components/StatistikaVystav.tsx`. Barva musí patřit pivu, ne pořadí (max 8 čar naráz).
3. **Statistika → Odběratelé** — jeden odběratel: měsíce/roky v grafu, kdy nejvíc/nejmíň, trend, hl a sudy po
   velikostech, piva. Ve Výstavu už je žebříček 10 odběratelů (`odberatelPoMesicich`, `GrafOdberatele`).
4. **Statistika prodejny** — podrobně kolik, kdy a co se fasovalo (data appky od července).
5. **Starší data z tabulek na Google Disku** (leden–červen 2026: výstav KEG + řezání, další piva, lahve,
   fasování prodejny, objednávky) — jen pro statistiky, „nic neupravuj v datech", prázdná buňka pod datem = platí
   datum nahoře. Odkazy jsou soukromé (401) — majitel pošle soubory .xlsx do chatu. Data z tabulek nepatří do gitu
   (repo je veřejné).

## Postřeh na ověření

- Tabulka `audit_log` (historie změn řádků objednávek, `src/lib/objednavkaAudit.ts`) je v databázi úplně prázdná,
  přestože ji detail objednávky zapisuje. Nezjišťováno proč — jen čteno, nic neměněno.
