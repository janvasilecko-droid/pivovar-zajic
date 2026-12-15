# Skryté a odstraněné části aplikace

## Odstraněno do úschovy (15. 12. 2026)

Majitel 15. 12. 2026: „z aplikace odstraň někam do úschovy přebytečné věci: obchod, pivovarská bible, exkurze,
knihu jízd, sanitační deníky… funkce, který jsou rozdělaný a nepoužívají se, hlavně musí fungovat čtení z WhatsAppu,
objednávky, fasování celkově, tanky, závoz… kalkulačky, rozbor, aplikace stále musí být funkční — jen ulož a odstraň
z aplikace nepotřebné věci, případně rozdělané; teď se na nich dělat nebude, ať tam zbytečně nepřekážejí
a zjednoduší to tu appku."

Zdrojáky leží ve složce `archiv/` — **co tam je, proč a jak to vrátit: `archiv/README.md`** (a `NAVRAT.md`
v každé podsložce). V appce po těchto částech nezbyla dlaždice, stránka, záložka ani odkaz. Starý odkaz nebo záznam
v historii prohlížeče nevede na prázdnou obrazovku, ale na Domů (`ODSTRANENE_STRANKY` v `src/lib/skryteModuly.ts`).
Data v databázi se nemazala, migrace se nespouštěly, edge funkce na serveru zůstaly.

Do úschovy šlo: Obchod, Pivovarská bible (knihovna, AI sládek, samostatná aplikace `/sladek/`), Exkurze, Kniha jízd,
Sanitační deníky + HACCP, Sklo / Etikety / Podtácky, Kalendář, Zpětná vazba a okno s check-listy na ploše.

Dřívější příznaky `SANITACE_ZAPNUTA`, `SKLO_PROMO_ZAPNUTO` a `KALENDAR_ZAPNUT` (od 13. 10. 2026 vypnuté) zanikly —
kód, který vypínaly, už v appce není.

## Stále skryté (kód zůstává v živých tocích)

Zadání 13. 10. 2026: „pojďme tu aplikaci ostrouhat — zatím odstraň, ale ulož, budeme je později nasazovat."
Tyhle dvě věci jsou zapletené do stáčení a plochy, proto se jen vypínají na jednom místě:
`src/lib/skryteModuly.ts`.

| Příznak | Co skrývá | Návrat |
|---|---|---|
| `CHECKLISTY_ZAPNUTE` | check-listy a úkoly před/po stáčením (KEG, Lahve); brána „před uložením stáčení vyplň checklist" se nehlídá | přepnout na `true` |
| `CO2_ZAPNUTO` | Foukání CO2 (dlaždice i kulaté tlačítko nahoře) | přepnout na `true` |

`TYDENNI_INVENTURA_DO_SKLADU` (zapnuto) není skrytí — říká, že týdenní počítání je základem skladu.

Dlaždice „Nová obj." není na ploše ani v nabídce dlaždic (`DLAZDICE_JEN_V_OBJEDNAVKACH`),
zůstává jako záložka uvnitř Objednávek a ve spodní liště.

„Audit" se přejmenoval na **Systém** (v menu, nadpisu i nápovědách; interní id stránky zůstává `audit`).

Skryté a odstraněné stránky se přesměrují na Domů (`App.tsx`), nenabízejí se na ploše ani ve vyhledávání.
Data v databázi se nemění.
