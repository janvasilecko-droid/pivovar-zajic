// Náhled řádku tanků nahoře na ploše (components/PrehledTankuPlocha.tsx).
//
// Všechny fáze tanku vedle sebe, i s nejdelším štítkem „vysanitovaný" —
// 18. 11. 2026 se na telefonu ořízl na „vysanitovan…". Šířku písma jednotkový
// test nevidí, proto to hlídá E2E scénář (scripts/e2e.mjs) na skutečném CSS.
// Otevírá se `/tanky.html`, šířku okna řídí prohlížeč.
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { PrehledTankuPlocha } from '../src/components/PrehledTankuPlocha';
import type { FazeTanku } from '../src/lib/fazeTanku';

const bezPiva = (id: string, label: string, faze: FazeTanku | null) =>
  ({ id, label, pivo: '', barva: null, litry: 0, kapacita: 7500, prazdny: true, faze });

const tanky = [
  bezPiva('t1', 'Tank 1', 'vysanitovany'),
  bezPiva('t2', 'Tank 2', 'uzavreny'),
  bezPiva('t3', 'Tank 3', 'po_oplachu'),
  bezPiva('t4', 'Tank 4', 'po_louhu'),
  { id: 't5', label: 'Tank 5', pivo: '12° Světlá', barva: '#f4c430', litry: 3750, kapacita: 7500, prazdny: false, faze: null },
  bezPiva('t6', 'Tank 6', null),
  bezPiva('t7', 'Tank 7', 'vysanitovany'),
  bezPiva('t8', 'Tank 8', 'vysanitovany'),
];

// Tanky s pivem — procenta z kapacity 75 hl (majitel 3. 12. 2026), i plný tank a dojezd. Čísla vymyšlená.
const sPivem = (id: string, label: string, pivo: string, barva: string | null, litry: number) =>
  ({ id, label, pivo, barva, litry, kapacita: 7500, prazdny: false, faze: null });
const plne = [
  sPivem('p1', 'Tank 1', '12° Tmavá', '#3b1f0a', 5800),
  sPivem('p2', 'Tank 2', 'winter', '#f8a5a5', 2100),
  sPivem('p3', 'Tank 3', 'Osma', '#14b8a6', 1400),
  sPivem('p4', 'Tank 4', '12° Světlá', '#f59e0b', 90),
  sPivem('p5', 'Tank 5', '12° Světlá', '#f59e0b', 7500),
  sPivem('p6', 'Tank 6', '10° Desítka', '#86efac', 3100),
  sPivem('p7', 'Tank 7', '10° Desítka', '#86efac', 7480),
  sPivem('p8', 'Tank 8', '11° Světlá', '#fde68a', 3600),
];

createRoot(document.getElementById('tanky')!).render(
  <div style={{ display: 'grid', gap: 12 }}>
    <PrehledTankuPlocha tanky={tanky} onOtevrit={() => {}} />
    <PrehledTankuPlocha tanky={plne} onOtevrit={() => {}} />
  </div>,
);
