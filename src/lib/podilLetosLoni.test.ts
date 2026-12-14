// Podíl po měsících letos × loni. Vymyšlená data: dnes 15. 3. 2026; odběratel Alfa, sudy 30 l.
import { describe, expect, it } from 'vitest';
import type { Obal, VyrobniRadek } from './statistika';
import type { ObjednavkaOdberatele, PolozkaOdberatele } from './statistikaOdberatele';
import { podilLetosLoni, podilRoku, stejnyDenLoni, type VstupLetosLoni } from './podilLetosLoni';

const OBALY = new Map<string, Obal>([['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }]]);
const obj = (id: string, jmeno: string, den: string, status = 'nova'): ObjednavkaOdberatele => ({ id, place_name: jmeno, delivery_date: den, order_date: den, status });
const pol = (order_id: string, quantity: number): PolozkaOdberatele => ({ order_id, package_id: 'k30', quantity, beer_id: 'b' });
const vyr = (entry_date: string, quantity: number): VyrobniRadek => ({ entry_date, package_id: 'k30', quantity, beer_id: 'b' } as VyrobniRadek);

const OBJ = [
  obj('a', 'Alfa', '2025-01-10'), obj('b', 'Alfa', '2025-03-20'), obj('c', 'Alfa', '2025-12-31'),
  obj('d', 'Alfa', '2026-01-05'), obj('e', 'Alfa', '2026-03-10'), obj('f', 'Alfa', '2026-03-25'), // po dnešku
  obj('g', 'Alfa', '2026-02-02', 'storno'),
];
const POL = [pol('a', 1), pol('b', 2), pol('c', 1), pol('d', 2), pol('e', 1), pol('f', 5), pol('g', 9)];
// Výstav v litrech: loni leden 300, březen 300, prosinec 300; letos leden 300, březen 300 (do dneška) + 900 na 20. 3.
const SUDY = [vyr('2025-01-03', 10), vyr('2025-03-03', 10), vyr('2025-12-03', 10), vyr('2026-01-03', 10), vyr('2026-03-03', 10), vyr('2026-03-20', 30)];

const vstup = (d: Partial<VstupLetosLoni> = {}): VstupLetosLoni => ({
  nazvy: ['Alfa'], srovnani: 'vystav', dnes: '2026-03-15', obaly: OBALY, piva: new Map(),
  objednavky: OBJ, polozky: POL, sudy: SUDY, lahve: [], ...d,
});

describe('podilRoku', () => {
  it('počítá podíl po měsících a měsíce po dnešku jsou mezera', () => {
    const r = podilRoku(vstup(), 2026);
    expect(r.mesice).toHaveLength(12);
    expect(r.mesice[0]).toMatchObject({ odberatelL: 60, celekL: 300, podil: 0.2 });
    expect(r.mesice[1]).toMatchObject({ odberatelL: 0, celekL: 0, podil: null }); // únor bez výstavu = ne 0 %
    // březen jen do 15. 3.: výstav z 20. 3. a objednávka z 25. 3. se nepočítají
    expect(r.mesice[2]).toMatchObject({ odberatelL: 30, celekL: 300, podil: 0.1 });
    expect(r.mesice[3].podil).toBeNull();
    expect(r.odberatelL).toBe(90);
    expect(r.celekL).toBe(600);
    expect(r.podil).toBeCloseTo(0.15);
  });

  it('loňský rok počítá celý, i když je dnes už letos', () => {
    const r = podilRoku(vstup({ dnes: '2025-12-31' }), 2025);
    expect(r.mesice[11]).toMatchObject({ odberatelL: 30, celekL: 300 });
    expect(r.odberatelL).toBe(120);
    expect(r.celekL).toBe(900);
  });
});

describe('podilLetosLoni', () => {
  it('složí letos, loni a loni do stejného dne', () => {
    const r = podilLetosLoni(vstup());
    expect(r.letos.rok).toBe(2026);
    expect(r.loni.rok).toBe(2025);
    expect(r.loni.podil).toBeCloseTo(120 / 900);
    // 1. 1.–15. 3. 2025: objednávky z 10. 1. (30 l); výstav 300 + 300
    expect(r.loniDoDne).toMatchObject({ odberatelL: 30, celekL: 600 });
    expect(r.maData).toBe(true);
  });

  it('bez dat v obou rocích říká, že není z čeho počítat', () => {
    const r = podilLetosLoni(vstup({ objednavky: [], polozky: [], sudy: [] }));
    expect(r.maData).toBe(false);
    expect(r.letos.podil).toBeNull();
  });

  it('podíl ze všech odběratelů bere i cizí objednávky', () => {
    const r = podilLetosLoni(vstup({
      srovnani: 'odberatele', vsechnyObjednavky: [...OBJ, obj('x', 'Jiný', '2026-01-20')], vsechnyPolozky: [...POL, pol('x', 2)],
    }));
    expect(r.letos.mesice[0]).toMatchObject({ odberatelL: 60, celekL: 120 });
  });
});

describe('stejnyDenLoni', () => {
  it('přestupný den spadne na 28. 2.', () => {
    expect(stejnyDenLoni('2028-02-29')).toBe('2027-02-28');
    expect(stejnyDenLoni('2026-03-15')).toBe('2025-03-15');
  });
});
