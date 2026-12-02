// Bohatší vymyšlená data pro náhled grafů Statistiky (obrazovky.html?c=vystavGrafy).
// Běžná data náhledu mají pár řádků — na nich není vidět, jak graf vypadá, když
// má dvanáct měsíců a dvanáct týdnů. Čísla jsou vymyšlená (sezóna s vrcholem
// v létě a šum), stejná při každém spuštění.
import { businessDateISO } from '../../src/lib/businessDate';

const OBALY = [
  { id: 'v-k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 },
  { id: 'v-k30', label: 'KEG 30l', kind: 'keg', volume_l: 30 },
  { id: 'v-k20', label: 'KEG 20l', kind: 'keg', volume_l: 20 },
  { id: 'v-l05', label: 'Lahev 0,5l', kind: 'bottle', volume_l: 0.5 },
  { id: 'v-l1', label: 'PET 1l', kind: 'bottle', volume_l: 1 },
];
const PIVA = [
  { id: 'v-12', name: '12° Světlý ležák' },
  { id: 'v-11', name: '11° Světlá' },
  { id: 'v-10', name: '10° Desítka' },
  { id: 'v-ja', name: 'Jantar' },
  { id: 'v-ipa', name: '14° IPA' },
];

/** Pevný „náhodný" šum 0–1 podle čísla (žádný Math.random — snímky musí vyjít stejně). */
const sum = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
const posun = (iso: string, dnu: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + dnu); return d.toISOString().slice(0, 10); };

export function bohatyVystav() {
  const dnes = businessDateISO();
  const keggingRows: any[] = [];
  const bottlingRows: any[] = [];
  const orders: any[] = [];
  const orderItems: any[] = [];
  const odberatele = ['Hospoda U Lípy', 'Restaurace Na Mlýně', 'Pivnice Sokolovna', 'Zahrada U Rybníka', 'Bistro Nádraží'];
  // 520 dní zpátky, stáčí se v úterý a ve čtvrtek.
  for (let i = 520; i >= 0; i--) {
    const den = posun(dnes, -i);
    const d = new Date(den + 'T00:00:00Z');
    const denTydne = d.getUTCDay();
    if (denTydne !== 2 && denTydne !== 4) continue;
    const mesic = d.getUTCMonth();
    // sezóna: vrchol v červenci, dno v lednu; k tomu pozvolný růst a šum
    const sezona = 0.55 + 0.45 * Math.cos(((mesic - 6) / 12) * 2 * Math.PI);
    const rust = 1 + (520 - i) / 1600;
    const sila = sezona * rust * (0.6 + 0.8 * sum(i));
    PIVA.forEach((p, pi) => {
      const k50 = Math.round(sila * (pi === 0 ? 14 : pi === 1 ? 8 : 4) * (0.5 + sum(i * 7 + pi)));
      const k30 = Math.round(sila * (pi === 0 ? 6 : 3) * sum(i * 11 + pi));
      const k20 = Math.round(sila * 2 * sum(i * 13 + pi));
      if (k50 > 0) keggingRows.push({ entry_date: den, beer_id: p.id, package_id: 'v-k50', quantity: k50 });
      if (k30 > 0) keggingRows.push({ entry_date: den, beer_id: p.id, package_id: 'v-k30', quantity: k30 });
      if (k20 > 0 && pi < 3) keggingRows.push({ entry_date: den, beer_id: p.id, package_id: 'v-k20', quantity: k20 });
      const lahve = Math.round(sila * 120 * sum(i * 17 + pi));
      if (lahve > 20 && pi < 2) bottlingRows.push({ entry_date: den, beer_id: p.id, package_id: 'v-l05', quantity: lahve });
    });
    odberatele.forEach((o, oi) => {
      if (sum(i * 3 + oi) < 0.55) return;
      const id = `vo-${i}-${oi}`;
      orders.push({ id, place_name: o, delivery_date: den, order_date: posun(den, -2), status: 'delivered' });
      orderItems.push({ order_id: id, package_id: 'v-k50', quantity: Math.max(1, Math.round(sila * (5 - oi) * (0.5 + sum(i + oi)))) });
      if (oi % 2 === 0) orderItems.push({ order_id: id, package_id: 'v-k30', quantity: Math.max(1, Math.round(sila * 3 * sum(i * 5 + oi))) });
    });
  }
  return { dnes, obaly: OBALY, piva: PIVA, keggingRows, bottlingRows, fasovaniRows: [], writeoffRows: [], orders, orderItems };
}
