import { describe, it, expect } from 'vitest';
import { koncentraceTrzby, pohybOdberatelu, sezonnostVystavu } from './statistikaVyvoj';
import type { Obal } from './statistika';

const OBALY = new Map<string, Obal>([['k50', { id: 'k50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 }]]);

describe('koncentraceTrzby', () => {
  it('podíly, top 1/3/5 a počet na 80 %', () => {
    const r = koncentraceTrzby([
      { nazev: 'A', castka: 500, objednavek: 1, bezCeny: 0 },
      { nazev: 'B', castka: 300, objednavek: 1, bezCeny: 0 },
      { nazev: 'C', castka: 100, objednavek: 1, bezCeny: 0 },
      { nazev: 'D', castka: 100, objednavek: 1, bezCeny: 0 },
      { nazev: 'E', castka: 0, objednavek: 1, bezCeny: 2 },
    ])!;
    expect(r.celkem).toBe(1000);
    expect(r.podilTop1).toBe(50);
    expect(r.podilTop3).toBe(90);
    expect(r.naOsmdesat).toBe(2);
    expect(r.radky.map((x) => x.nazev)).toEqual(['A', 'B', 'C', 'D']);
  });
  it('bez tržby null', () => {
    expect(koncentraceTrzby([{ nazev: 'A', castka: 0, objednavek: 1, bezCeny: 1 }])).toBeNull();
    expect(koncentraceTrzby([])).toBeNull();
  });
});

describe('pohybOdberatelu', () => {
  const dnes = '2026-12-14'; // okno 2025-12-15 … 2026-12-14, předtím 2024-12-15 … 2025-12-14
  const o = (id: string, jm: string, den: string, status = 'nova') => ({ id, place_name: jm, delivery_date: den, order_date: den, status });
  const p = (id: string, ks: number) => ({ order_id: id, package_id: 'k50', quantity: ks });
  const obj = [
    o('0', 'Základ', '2024-12-10'),
    o('1', 'Stálý', '2025-03-01'), o('2', 'Stálý', '2026-03-01'),
    o('3', 'Ztracený', '2025-05-01'),
    o('4', 'Nový', '2026-06-01'),
    o('5', 'Klesá', '2025-04-01'), o('6', 'Klesá', '2026-04-01'),
    o('7', 'Roste', '2025-04-01'), o('8', 'Roste', '2026-04-01'),
    o('9', 'Plánovaný', '2025-05-01'), o('10', 'Plánovaný', '2027-01-10'),
    o('11', 'Storno', '2025-05-01', 'storno'),
    o('12', 'Malý', '2025-04-01'), o('13', 'Malý', '2026-04-01'),
  ];
  const pol = [
    p('0', 1), p('1', 10), p('2', 10), p('3', 10), p('4', 4), p('5', 10), p('6', 3), p('7', 10), p('8', 20),
    p('9', 10), p('10', 5), p('11', 10), p('12', 1), p('13', 0),
  ];
  const r = pohybOdberatelu(obj, pol, OBALY, dnes);

  it('rozdělí odběratele', () => {
    expect(r.pokryto).toBe(true);
    expect(r.novi.map((x) => x.nazev)).toEqual(['Nový']);
    expect(r.ztraceni.map((x) => x.nazev)).toEqual(['Ztracený']);
    expect(r.klesaji.map((x) => x.nazev)).toEqual(['Klesá']);
    expect(r.rostou.map((x) => x.nazev)).toEqual(['Roste']);
  });
  it('litry a změna v %', () => {
    const k = r.klesaji[0];
    expect(k.litry).toBe(150);
    expect(k.litryPred).toBe(500);
    expect(Math.round(k.zmena!)).toBe(-70);
  });
  it('kdo má naplánovaný závoz, není ztracený; storno a malé odběry nehlásí', () => {
    const jmena = [...r.novi, ...r.ztraceni, ...r.klesaji, ...r.rostou].map((x) => x.nazev);
    expect(jmena).not.toContain('Plánovaný');
    expect(jmena).not.toContain('Storno');
    expect(jmena).not.toContain('Malý'); // předtím 50 l < 100 l
    expect(jmena).not.toContain('Stálý');
  });
  it('bez dat před předchozím oknem nesrovnává', () => {
    const kratce = pohybOdberatelu(obj.slice(1), pol, OBALY, dnes);
    expect(kratce.pokryto).toBe(false);
    expect(kratce.novi).toEqual([]);
  });
});

describe('sezonnostVystavu', () => {
  const radek = (d: string, ks: number) => ({ entry_date: d, beer_id: 'b', package_id: 'k50', quantity: ks });
  const sudy = [
    radek('2024-01-01', 10), radek('2024-07-10', 30),
    radek('2025-01-10', 20), radek('2025-07-10', 50),
    radek('2026-01-10', 30), radek('2026-02-10', 10), radek('2026-03-10', 10),
  ];
  it('průměr z úplných let, index a tempo letošku', () => {
    const s = sezonnostVystavu(sudy, OBALY, '2026-12-14')!;
    expect(s.roky).toEqual([2024, 2025]);
    expect(s.mesice[0].prumer).toBe(750); // (10+20)/2 × 50 l
    expect(s.mesice[6].prumer).toBe(2000);
    expect(s.mesice[6].index).toBeGreaterThan(s.mesice[0].index);
    expect(s.mesice[0].letos).toBe(1500);
    expect(s.mesice[3].letos).toBe(0);
  });
  it('výhled přes konec roku a tempo jen od 3 skončených měsíců', () => {
    const s = sezonnostVystavu(sudy, OBALY, '2026-12-14')!;
    expect(s.vyhled.map((v) => v.mesic)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect(s.vyhled[0].prumer).toBe(750);
    const brzy = sezonnostVystavu(sudy, OBALY, '2026-03-14')!;
    expect(brzy.tempo).toBeNull();
    expect(brzy.vyhled[0].stTempem).toBeNull();
  });
  it('rok s daty až od půlky roku se do průměru nebere; bez úplného roku null', () => {
    expect(sezonnostVystavu([radek('2025-07-10', 5)], OBALY, '2026-12-14')).toBeNull();
    expect(sezonnostVystavu([], OBALY, '2026-12-14')).toBeNull();
    const s = sezonnostVystavu([radek('2024-07-10', 5), radek('2025-01-05', 5), radek('2025-07-10', 5)], OBALY, '2026-12-14')!;
    expect(s.roky).toEqual([2025]);
  });
});
