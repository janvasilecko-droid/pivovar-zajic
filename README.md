# Pivovar Zajíc

Výrobní a provozní systém pro minipivovar v Kynšperku nad Ohří. Objednávky,
stáčení do sudů i lahví, sklad, sklep, inventura a rozvoz.

Běží jako PWA (funguje offline, jde nainstalovat na plochu) a jako Android
aplikace přes Capacitor. Používá ho ~6 lidí, kteří sdílejí stejná provozní data.

- **Provoz:** https://zajic-pivovar.pages.dev
- **Data:** Supabase (PostgreSQL + auth + realtime)
- **Hosting:** Cloudflare Pages

## Rychlý start

```bash
npm install
npm run dev
```

Potřebuješ `.env` s přístupy k Supabase (vzor je v `.env.example`).

| Příkaz | Co dělá |
|---|---|
| `npm run dev` | Vývojový server na http://localhost:5173 |
| `npm run build` | Kontrola typů + produkční build do `dist/` |
| `npx vitest run` | Testy jednou a konec |
| `npm test` | Testy v režimu sledování (běží dál a čeká na změny) |
| `npx tsc --noEmit` | Jen kontrola typů |

## Nasazení

**Od `.github/workflows/deploy.yml` se nasazuje samo.** Push do `main`
spustí testy (vitest, tsc, kontroly níže, lint, E2E) a při úspěchu appku
sám sestaví, zvýší jí verzi (`bump-version-ci.mjs` — commitne se zpátky
jako `chore: bump version [skip ci]`) a nasadí na Cloudflare Pages i jako
APK. Stačí tedy commit a push; nic dalšího ručně dělat netřeba a **ruční
zvyšování verze před pushem už jen vytváří zbytečný merge konflikt** s tím,
co si CI zvýší samo (stalo se 8. 9. 2026).

⚠️ **`npm run deploy` NENÍ jednorázové nasazení.** Spouští `watch-deploy.mjs`,
což je trvale běžící hlídač souborů — nasadí až při dalším uložení souboru a
sám od sebe hned neudělá nic. Kdo ho spustí a čeká, čeká marně.

Ruční nasazení (jen když CI neběží nebo je potřeba nasadit mimo `main`) má
čtyři kroky a **první z nich se nesmí vynechat**:

```bash
# 1. Zvýšit verzi v src/lib/version.ts A ZÁROVEŇ v public/version.json
#    (bez toho service worker novou verzi nepozná a lidem zůstane stará appka)
# 2. Ověřit
npx tsc --noEmit && npx vitest run
# 3. Build a nasazení
npm run build
npx wrangler pages deploy dist --project-name zajic-pivovar --branch main
# 4. Commit a push
```

Po nasazení appka chvíli ukazuje starou verzi — service worker servíruje z
cache a novou verzi nabídne až po kontrole `version.json`. Není to vada
nasazení; uživatel musí kliknout na „Aktualizovat", nebo appku zavřít a otevřít.

## APK do telefonu

Každý push do `main` sestaví i APK a vyvěsí ho jako Release. Stálý odkaz,
který vede vždycky na tu nejnovější — dá se jednou uložit do záložek
v telefonu a už neřešit:

<https://github.com/janvasilecko-droid/pivovar-zajic/releases/latest/download/pivovar-zajic.apk>

Totéž v krátkém tvaru, který jde nadiktovat do telefonu: **<https://zajic-pivovar.pages.dev/apk>**
(přesměrování z `public/_redirects` na odkaz výš; hlídá ho `src/lib/instalace.test.ts`).
Člověku se ale neposílá holý odkaz, ale stránka **<https://zajic-pivovar.pages.dev/instalace>**
(`public/instalace.html`): pozná telefon (Android 7+, starší Android, iPhone, počítač, odkaz otevřený uvnitř jiné
aplikace, už nainstalováno) a ukáže jediný postup, který na něm funguje — na Androidu 7 a novějším stažení APK,
na starším Androidu a v počítači ikonu z Chromu, na iPhonu ikonu ze Safari. Odkazuje na ni pozvánka, Nastavení
(„Ikona se nespustí nebo to nejde?“) i návod.

Přehled všech verzí je na [stránce Releases](https://github.com/janvasilecko-droid/pivovar-zajic/releases).

Dvě věci, které při instalaci překvapí:

- APK je z `assembleDebug`, tedy podepsané **ladicím klíčem**. Telefon si
  vyžádá povolení instalace z neznámých zdrojů a přes appku podepsanou jiným
  klíčem se nenainstaluje — tu je nutné nejdřív odinstalovat.
- Web běží na téže verzi a aktualizuje se sám. APK je potřeba jen tehdy, když
  má appka běžet jako appka; jinak stačí otevřít web.

Artefakt `pivovar-zajic-apk` u každého běhu v Actions zůstává taky, ale je to
zip, chce přihlášení a po 90 dnech ho GitHub smaže. Na instalaci do telefonu
slouží odkaz výš.

### Starší telefon

APK potřebuje **Android 7 a novější** (`minSdkVersion = 24`) a v telefonu
aktuální „Android System WebView“ a Chrome — aplikace jede od verze **66**,
vzhledem stejně jako na novém od **90**. Když nejde, otevři v telefonu
<https://zajic-pivovar.pages.dev/diagnostika.html>: řekne česky, co telefonu
chybí (starý WebView, špatné datum, nejde spojení), a nabídne zprávu pro správce
ke zkopírování. Stejnou stránku ukáže APK místo bílé obrazovky, když je WebView
příliš starý. Na Androidu 6 a starším se APK nenainstaluje; tam stačí otevřít
web v Chrome a zvolit „Přidat na plochu“ (nebo si ho uložit do záložek).
Ikona z prohlížeče se na starších telefonech někdy nespustí — proto stránka Instalace
nabízí na Androidu 7+ APK jako první. Bez signálu a bez uložené kopie ukáže service worker místo holého
„Offline“ českou stránku „Bez připojení“, která se po připojení sama načte (`public/sw.js`, hlídá
`src/lib/swOffline.test.ts`). V Auditu → Verze aplikace je u každého uživatele vidět, jak aplikaci otevírá
(„Aplikace (APK)“, „Ikona na ploše“, „Prohlížeč“) a na čem (Android, Chrome/WebView, model); zápis dělá
`src/lib/zarizeni.ts`. Co se změřilo a opravilo: [docs/starsi-telefony.md](docs/starsi-telefony.md).

## Kontroly před commitem

`zkontroluj-tridy` a `zkontroluj-kontrast` jsou v CI **podmínkou nasazení** —
`build-and-deploy` na nich visí přes `needs: test`. Když spadnou, deploy job se
ani nezaloží a nic nekřičí; pozná se to jen tím, že „appka nechce aktualizovat".
Takhle skončily tři pushe za sebou.

Obě běží pár sekund, takže je má smysl pustit už před commitem:

```bash
git config core.hooksPath .githooks   # jednou na každém klonu
```

Když potřebuješ commitnout rozpracované, `git commit --no-verify`.

Po sestavení běží v CI ještě `zkontroluj-velikost` (strop na to, co se stahuje při
startu) a `zkontroluj-css-podlaha` (hotové CSS a `index.html` musí rozebrat i
starší Android: bez `:is(.dark *)` a `inset:`, `dvh` se zálohou, záplaty jako
klasické skripty). Obě čtou `dist/`, takže se pouští po `npm run build`.

Hook pouští i `zkontroluj-workflow`. Ten hlídá chybu, která je ještě tišší než
spadlý test: GitHub kontroluje výrazy `${{ }}` už při čtení workflow souboru, a
když v nich najde kontext, který na daném místě nesmí být (typicky `secrets`
ve `if:`), **zahodí celý soubor** — běh se objeví červený, bez jediného jobu, a
v seznamu se místo jména workflow ukáže cesta k souboru. Soubor je přitom
platné YAML, takže ověření YAML tuhle chybu nenajde. `secrets` patří do `env:`,
`with:` nebo `run:`; ve `if:` smí být jen `vars`.

## Databázové migrace

Migrace jsou v `supabase/migrations/`. Na produkci se pouští přes Management
API (token v `.env`):

```bash
node scripts/apply-migration.mjs 20261220000000_nazev_migrace.sql
```

Vzor pro novou tabulku najdeš v poslední existující migraci. Platí:
zapnout RLS, čtení `TO authenticated USING (true)`, zápis přes
`public.user_can_edit_module('modul')`.

## Kde co je

```
src/
  App.tsx          Přepínač obrazovek (žádný router; historie se řeší ručně
                   kvůli tlačítku Zpět na Androidu)
  screens/         Obrazovky — jedna na modul
  components/      Sdílené prvky a modály
  lib/             Veškerá logika a výpočty. Tady se testuje.
supabase/
  migrations/      Schéma databáze
scripts/           Nasazovací a diagnostické skripty
```

Obrazovky se načítají až při otevření (`React.lazy`) — dřív se všech ~40
stahovalo naráz při startu.

## Čtyři pravidla, o která se to opírá

Tohle nejsou názory, ale místa, kde už jednou vznikla chyba. Kdo je poruší,
vyrobí ji znovu.

### 1. Sklad počítá jedině `lib/stockLedger.ts`

Každý zápis v aplikaci je **pohyb se znaménkem**, inventura je **reset**.
Stav k datu = poslední reset + pohyby po něm.

Nikde se nic neořezává na nulu. **Záporný stav je platná odpověď** a znamená,
že se vydalo víc, než evidence zná — aplikace to má ukázat, ne schovat.

Dřív to počítal `getStartingStockMap`, kde se ořezávalo, a schodky se tím
ztrácely. Pokud potřebuješ stav skladu, sáhni po skladové knize; nový výpočet
nepiš.

### 2. Očekávaný stav pro inventuru je čistá teorie

`expectedForMonth` schválně **nezapočítává opravy pořízené při té inventuře** —
ani napočítaný stav, ani dorovnání. Kdyby je počítal, porovnával by se sám se
sebou a manko by nešlo zjistit.

Pozor na datum: fyzická i schválená inventura se ukládá k **prvnímu** dni
měsíce, na stejné datum jako počáteční stav. Nestačí proto vyřadit inventury
„novější než první den".

### 3. Originál dat je v databázi, `localStorage` je jen kopie

Když něco existuje jen v prohlížeči, existuje to jen na jednom telefonu.
Přesně tak se roky ztrácely rezervace výčepů.

Kde `localStorage` zůstal (checklisty), je to **lokální zrcadlo** sdíleného
stavu, protože bránu čte spousta míst synchronně při vykreslování. Zrcadlo se
s databází srovnává **sjednocením** — kdo odškrtával offline, o svou práci
nepřijde.

### 4. Tanky jsou litry, sklad kusy

Objem tanku není součástí skladové knihy; odečítá ho RPC `adjust_tank_volume`
zvlášť, až po uložení stáčení. Když ten druhý krok selže, stáčení je uložené a
tank zůstane plný. Proto Sklep objem **dopočítává ze zapsaných pohybů a rozdíl
hlásí** (`lib/tankKontrola.ts`).

Kontrolují se jen tanky s živým cyklem — u vymytého spadne objem na nulu,
zatímco `initial_volume_l` drží starý cyklus.

## Testy

```bash
npx vitest run                    # vše
npx vitest run src/lib/nazev.test.ts   # jeden soubor
```

Logika patří do `lib/`, kde jde otestovat. Obrazovky testy skoro nemají — to je
známá slabina, viz `Orders.tsx` (přes 3 000 řádků).

Za pozornost stojí dva testy, které hlídají celek, ne detail:

- `lib/auditRetezce.test.ts` — celý řetězec od prázdné aplikace: tank → sudy →
  lahve → výdej → přefuk → inventura. Ověřuje i to, co se stát **nesmí**
  (lahve neubírají tank, sourozenecké řádky odečtou sudy jen jednou).
- `lib/rokProvozu.test.ts` — simulace roku provozu proti skladové knize.

Když píšeš test na výpočet, zkus ho **schválně rozbít** a ověř, že spadne.
Test, který nemůže selhat, je horší než žádný — vypadá jako pojistka.

## Poznámky k provozu

- **Datum se bere přes `businessDateISO()`**, ne `new Date()`. Pivovar jede v
  Praze bez ohledu na to, jak má kdo nastavený telefon.
- **Sanitační záznamy (např. sanitace tanků ve Sklepě) jsou HACCP záznamy.** Nezakládej je „na zkoušku" —
  dokládají, že sanitace proběhla.
- **Checklist „Začátek stáčení" odemyká zápis stáčení.** Brána se kontroluje i
  při ukládání, ne jen v UI.

## Náhled obrazovek bez databáze

Ladit vzhled se dá jen tak, že ho člověk vidí — appka se ale bez přístupu k
Supabase zastaví na přihlášení. Proto je tu náhledová stránka: vykreslí panel
samostatně, nad vymyšlenými daty a s podstrčenou náhradou Supabase.

```bash
npx vite --config vite.nahled.config.ts    # http://localhost:5199
```

Přepíná se šířka (telefon / tablet / počítač), zápisy do „databáze" se vypisují
vedle panelu a „Začít znovu" vrátí data do výchozího stavu. Zápisy MĚNÍ data
v paměti, takže srovnání rozdílu jde vyzkoušet celé.

Panel běží v `iframe` (`nahled/panel.html`), a to schválně: Tailwind rozhoduje
o `sm:`/`md:` podle šířky OKNA, ne rodičovského prvku. Dokud se vykresloval
přímo ve stránce, „Telefon (390)" jen zúžil rámeček a uvnitř zůstalo
desktopové rozložení — takže se právě to, kvůli čemu náhled vznikl, nedalo
vidět. Iframe má vlastní okno, takže zadaná šířka platí.

Na `/prvky.html` je **vzorník**: role tlačítek, štítky stavů, škála písma,
pole, číselné dlaždice, tabulka se zebrou, záložky, plnost tanku, kostra
načítání a oba prázdné stavy (prázdno vs. chyba) — všechno na jedné stránce
a s přepínačem tmavého režimu. Ladit vzhled po obrazovkách znamená projít
jednačtyřicet obrazovek a stejně přehlédnout stav, který se běžně nezobrazí.

```bash
node scripts/snimky.mjs pred     # vyfotí vzorník ve 3 šířkách × 2 režimech
# …úprava vzhledu…
node scripts/snimky.mjs po       # a znovu, pro porovnání
```

A `node scripts/e2e.mjs` projde jeden scénář zápisu tak, jak ho projde
člověk: napočítat kusy v týdenní inventuře, uložit, ověřit, že zápis
dorazil — proti skutečné komponentě aplikace, jen s paměťovou náhradou
Supabase. Kontroluje i to, co jednotkový test nevidí: že se pole a
tlačítko dají trefit prstem (44 px) a že stránka nevyhodila chybu.

Scénáře okna Nová objednávka jedou na **pevném „dnes“** (pondělí 9. 11. 2026;
jiný den na zkoušku: `E2E_DNES=2026-11-20T11:00:00Z node scripts/e2e.mjs`),
ne na skutečném datu. Okno totiž chce potvrdit závoz, který spadne do dalšího
měsíce, takže test se skutečným datem padal vždy pár dní před koncem měsíce
(nasazení 26. 11. 2026) — a nic v kódu se přitom nezměnilo. Konec měsíce má
vlastní scénář na čtvrtku 26. 11. 2026.

Snímky jdou do `nahled/snimky/` (mimo git). Prohlížeč se bere ze systému
(`CHROMIUM_PATH`, jinak obvyklá umístění); když žádný není, skript to řekne
a skončí bez chyby.

Na `/plocha.html` je druhá stránka: srovnání rozložení domovské plochy na
telefonu (390 px) ve třech variantách vedle sebe, s přepínačem upozornění.
Není to obrazovka Domů z aplikace — ta se bez databáze nespustí — ale mřížka
ze stejného CSS (`HomeScreen.css`), takže na otázky rozvržení (kolik dlaždic
na řádek, co dělají upozornění s výškou) odpovídá věrně. Na cokoliv, co
závisí na obsahu, se tím spoléhat nedá.

Do produkčního buildu to nechodí — ten bere `index.html` v korenu. Nová data
patří do `nahled/mock/data.ts`, náhrada Supabase je v `nahled/mock/supabase.ts`.
Rámování stránky je schválně v `style`, ne v Tailwindu: `tailwind.config.js`
prochází jen `src/`, takže třídy napsané v `nahled/` by se nevygenerovaly.
