# Obnova ze zálohy

**Od 13. 9. 2026 jsou zálohy zašifrované** (repozitář je veřejný). Obnova
potřebuje heslo — v `.env` jako `ZALOHA_HESLO=…` (stejné jako secret
`ZALOHA_HESLO` v GitHubu). **Bez hesla zálohu nikdo neobnoví**, proto musí
být uložené i mimo GitHub (správce hesel, papír v trezoru).

Skript napřed ukáže, co by se změnilo, a **nic nezapíše**, dokud nedostane
`--opravdu`:

```bash
node scripts/obnov-ze-zalohy.mjs
```

Vypíše u každé tabulky, kolik řádků chybí, kolik se liší a kolik je
v databázi navíc. Když to sedí:

```bash
node scripts/obnov-ze-zalohy.mjs --opravdu
```

### Návrat ke konkrétnímu dni

```bash
node scripts/obnov-ze-zalohy.mjs --datum 2026-08-20
```

Vezme zálohu z posledního commitu k tomu dni. Zálohy před 13. 9. 2026 jsou
nešifrované a obsahují jen objednávky, položky a stáčení — přečtou se bez
hesla.

### Co se doplňuje a co se maže

Ve výchozím stavu se jen **doplňuje a opravuje**. Srovnat databázi **přesně**
do stavu zálohy (a smazat všechno novější):

```bash
node scripts/obnov-ze-zalohy.mjs --datum 2026-08-20 --smazat-navic --opravdu
```

### Jen jedna tabulka

```bash
node scripts/obnov-ze-zalohy.mjs --tabulka orders
```

Pořadí tabulek a vazby řeší skript sám (`scripts/lib/zalohaTabulky.mjs`),
včetně kruhového odkazu objednávky ↔ WhatsApp zprávy — ten se doplní ve
druhém kole.

Dvě tabulky se neobnovují podle klíče, ale **podle obsahu** (řádek se stejným
obsahem se nechá být, chybějící se vloží): starší data z tabulek
(`archiv_tabulek` — číslo řádku přiděluje databáze, po obnově je jiné)
a říjnový archiv tanků (`cellar_tanks_archiv_2026_10` — nemá klíč, přebytečné
řádky v něm proto `--smazat-navic` nesmaže). Opakované spuštění nic nezdvojí.

### Je v záloze všechno?

Záloha se při každém běhu zeptá databáze, jaké tabulky v ní jsou. Když najde
tabulku, která není v záloze ani mezi vědomě vynechanými, zálohu uloží, ale běh
skončí chybou a založí se issue — a v `zalohy/README.md` je ji vidět jménem.
Do 4. 12. 2026 se takhle potichu nezálohovalo dvanáct novějších tabulek.

### Co v záloze není

API klíče (`app_secrets`), přihlášení WhatsApp mostu (`whatsapp_session`),
push odběry a rozběhnuté odpočty na Ploše (`odpocty_push`). Po obnově na novou
databázi se musí klíče vložit znovu,
WhatsApp spárovat a prohlížeče se k upozorněním přihlásí samy.

### Zkouška obnovy

Jednou měsíčně ji dělá GitHub Actions (`zkouska-obnovy.yml`) do prázdné
dočasné databáze. Ručně bez databáze (jen rozšifrování a kontrola manifestu):

```bash
node scripts/zkouska-obnovy.mjs
```

### Staré nešifrované zálohy

Zůstávají **v historii gitu** a jsou pořád veřejně čitelné. Odstranit je jde
jen přepsáním historie (nevratné, rozbije klony repozitáře) nebo přechodem na
nový repozitář.

### Přístup k databázi

`VITE_SUPABASE_URL` a `VITE_SUPABASE_SERVICE_ROLE_KEY` z `.env`, nebo
`SUPABASE_URL` a `SUPABASE_SERVICE_ROLE_KEY` z prostředí.

## Projekt bible (zalohy/bible/)

Pivovarská bible má od 31. 10. 2026 vlastní projekt Supabase (rozhodnutí R12
v `docs/pivovarska-bible/ROZHODNUTI.md`). Zálohuje se zvlášť do `zalohy/bible/`
(stejné heslo): katalog knihovny, nastavení, náklady na AI, evidence migrací
a od 11. 11. 2026 i všechno, co lidé do bible zapisují ručně — zkušenosti
sládků, profil pivovaru (zařízení, provozní postupy), receptury a várky,
webové zdroje, problémy a jejich zjištění (free tarif Supabase vlastní zálohy
nemá). Obsah knih (strany, kapitoly, pasáže) se nezálohuje — zpracování ho
vytvoří znovu z originálů; originály mají druhou kopii u majitele. Vědomě
vynechané jsou i přehledy témat a historie chatu AI sládka (citují knihy),
dodatky k PDF (worker je postaví znovu), slovník z migrace a tokeny konektoru
(seznam s důvody: `scripts/lib/zalohaTabulky.mjs`, NEZALOHOVAT_BIBLE).

Obnova potřebuje v `.env` klíč projektu bible
`BIBLE_SUPABASE_SERVICE_ROLE_KEY=…` (Secret key z
https://supabase.com/dashboard/project/cegrelgvkygcatupqwrx/settings/api-keys):

```bash
node scripts/obnov-ze-zalohy.mjs --sada bible
node scripts/obnov-ze-zalohy.mjs --sada bible --opravdu
```

