# Kniha jízd — úschova (15. 12. 2026)

**Co to bylo:** daňová evidence služebních jízd: zápisy jízd a tankování, stav tachometru a řetěz km, příplatky,
uzávěrka a otevření měsíce, vzdálenost trasy přes veřejné OSRM (`router.project-osrm.org`), export do Excelu a tisk.
20 souborů: `src/screens/KnihaJizdScreen.tsx`, `src/components/KnihaJizdJizdaModal.tsx`,
`KnihaJizdUzaverkaModal.tsx`, `src/lib/knihaJizd*.ts`, `routeDistance.ts` a jejich testy.

**Proč v úschově:** nepoužívané (majitel 15. 12. 2026).

## Databáze (zůstala beze změny)

- Tabulky `logbook_entries`, `logbook_closures` a funkce `kniha_jizd_uloz_davku`, `kniha_jizd_uzavrit_mesic`,
  `kniha_jizd_otevrit_mesic` — data jsou v databázi, dál se zálohují.
- **Uzavřené měsíce** knihy jízd se nemění ani po návratu (pravidlo majitele o uzavřených měsících).

## Co v živé appce zůstalo (nevracet)

**Auta** (`VehiclesTabbed.tsx`): záložky Vozový park a Historie tras (zavezené objednávky po dnech, trasovka).
Tabulka `vehicles` se Knihou jízd sdílela, teď ji čte jen Vozový park. Test: `src/screens/VehiclesTabbed.test.tsx`.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx`, `src/components/Layout.tsx`, `src/components/QuickSearchModal.tsx` — stránka `kniha_jizd`.
- `src/screens/VehiclesTabbed.tsx` — třetí záložka Kniha jízd (+ úvodní akce `uvodniAkce`).
- `src/screens/HomeScreen.tsx` — zkratky „Kniha jízd — nová jízda" a „Zapsat tankování PHM" na ploše.
- `src/lib/homeLayout.ts` — dlaždice; `src/lib/permissions.ts` — modul `kniha_jizd` (a předvolby rolí; řidič se
  jmenoval „Řidič (Závoz a kniha jízd)").
- **`src/lib/mistaZavozu.ts`** — seznam velkých měst (pro rozlišení místa závozu) se bral z `knihaJizd.ts`;
  teď je v samostatném `src/lib/velkaMesta.ts` (+ test). Po návratu `mistaZavozu.ts` může zůstat, jak je.
- `src/lib/predvolbyRoli.test.ts`, `src/components/NavodPouziti.test.tsx` — aserce na modul.

## Při návratu

Vrať `routeDistance.ts` spolu s ostatními: volá externí OSRM (bez klíče). Vrať i zkratky na ploše (HomeScreen).
