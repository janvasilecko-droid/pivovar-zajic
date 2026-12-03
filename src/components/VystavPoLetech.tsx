// 📅 Statistika → Výstav: porovnání let (každý rok jedna čára, tabulka po letech).
// Majitel 3. 12. 2026: „Nevím výstav 2024 rok. Jen 25 26" — graf Výstavu uměl
// jen letošek proti loňsku. Tady jsou všechny roky se zápisy (tabulky z Disku
// od 4. 11. 2024 + appka). Výstav = stočené sudy (KEG + řezání), lahve zvlášť —
// plní se ze sudů, sečíst je by počítalo pivo dvakrát.
// Vkládá se do StatistikaVystav zvenku (History.tsx), ať se moduly navzájem
// neimportují dokola.
import { useMemo, useState } from 'react';
import PorovnaniLet from './PorovnaniLet';
import { Prepinac } from './StatistikaVystav';
import { litryPoDnech, prvniDen } from '../lib/porovnaniLet';
import type { Obal, VyrobniRadek } from '../lib/statistika';

type Props = {
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
  obaly: Obal[];
  dnes: string;
  /** V řádcích jsou i starší data z tabulek na Disku (do 30. 6. 2026). */
  sArchivem?: boolean;
};

export default function VystavPoLetech({ sudy, lahve, obaly, dnes, sArchivem = false }: Props) {
  const [co, setCo] = useState<'sudy' | 'lahve'>('sudy');
  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const radky = co === 'sudy' ? sudy : lahve;
  const poDnech = useMemo(() => litryPoDnech(radky, mapaObalu), [radky, mapaObalu]);
  const pokryti = useMemo(() => prvniDen(radky), [radky]);
  return (
    <PorovnaniLet
      nadpis="Porovnání let"
      popis={co === 'sudy'
        ? 'Výstav (stočené sudy KEG + řezání) po měsících — každý rok jedna čára.'
        : 'Stočeno do lahví a PET po měsících — každý rok jedna čára. Lahve se plní ze sudů, k výstavu se nepřičítají.'}
      poDnech={poDnech}
      pokrytiOd={pokryti}
      dnes={dnes}
      testId="vystav-po-letech"
      poznamka={sArchivem ? 'Do 30. 6. 2026 ze starých tabulek z Disku, od 1. 7. 2026 z appky.' : undefined}
    >
      <Prepinac volby={[['sudy', 'Výstav (sudy)'], ['lahve', 'Do lahví']] as const} vybrano={co} onZmena={setCo} />
    </PorovnaniLet>
  );
}
