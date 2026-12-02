# Rozpracované (předávka mezi relacemi)

Majitel 2. 12. 2026 odpoledne: „zastav to, budu pokračovat doma na stejném účtu, ale jiném počítači, ulož to
rozdělané". Tenhle soubor říká, kde se skončilo. Až bude všechno hotové a nasazené, soubor smaž.

## Hotové a nasazené (verze 2.1064, PR #584)

- Export do Excelu → „Odeslat e-mailem" (účetní + kopie). Majitel si musí jednou nastavit e-mail:
  https://zajic-pivovar.pages.dev/?page=export_excel → Nastavit e-mail (heslo pro aplikace z
  https://myaccount.google.com/apppasswords) → Poslat zkoušku mně.
- Počítání v poli inventury (58+17×12+2, 12x7, 100/3) — Inventura, Úprava skladu, inventura obchodu.

## V této větvi, NEnasazené — malé sudy: „Vyškrtnout" + statistika

Majitel schválil způsob: „Tlačítko Vyškrtnout od teď" (vyškrtnutí se dřív nikde neukládalo; zpětně se nehádá).

Hotovo v kódu (testy a mutační kontrola 20/20 prošly po jednom, celé `npx vitest run` ještě doběhnout):
- migrace `supabase/migrations/20261231510000_male_sudy_vyskrtnute.sql` (nová tabulka, RLS),
- `src/lib/vyskrtnuteSudy.ts` + tlačítko v `src/screens/Orders.tsx` (červený rámeček malých sudů nad počet),
- `src/lib/poptavkaMalychSudu.ts` + `src/components/StatistikaMalychSudu.tsx` (objednáno / stočeno / odesláno,
  červeně vyškrtnuto a zrušeno, „Mohlo být objednáno"), načtení v `src/screens/History.tsx`,
- náhled `nahled/obrazovky.html?c=maleSudyNadPocet`, Návod k použití, CLAUDE.md.

Zbývá: celé `npx vitest run`, `npm run build` + `zkontroluj-css-podlaha` + `zkontroluj-velikost`,
`node scripts/e2e.mjs` (náhled `npx vite --config vite.nahled.config.ts`, po úpravě mocku server restartovat),
pak PR (ruční krok: majitel spustí migraci v appce Audit → Databázové migrace) a se souhlasem majitele sloučit.

## Fronta dalších přání majitele (2. 12. 2026)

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
