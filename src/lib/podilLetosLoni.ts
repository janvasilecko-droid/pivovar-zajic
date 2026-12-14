// 📈 Podíl vybraných odběratelů po měsících: letos × loni (majitel 14. 12. 2026: „dej tam ať si můžu taky kouknout na graf
// letos a loni na podíl z výstavu"). Jen výpočet nad `podilOdberatelu` — každý měsíc se počítá stejným pravidlem jako
// tabulka podílu (celek = výstav nebo všichni odběratelé, den závozu, bez storna), takže graf a tabulka nemůžou vyjít různě.
// Měsíc, který ještě nezačal, je mezera (null), ne nula; měsíc bez celku (nic se nestočilo) taky — podíl z nuly není nula.
import { podilOdberatelu, type VstupPodilu } from './podilOdberatele';

export type MesicPodilu = {
  /** 1–12 */
  mesic: number;
  odberatelL: number;
  celekL: number;
  /** null = měsíc ještě nezačal nebo nemá celek. */
  podil: number | null;
};

export type RokPodilu = {
  rok: number;
  mesice: MesicPodilu[];
  /** Celý rok (letos jen do dneška). */
  odberatelL: number;
  celekL: number;
  podil: number | null;
};

export type VstupLetosLoni = Omit<VstupPodilu, 'od' | 'do'> & { dnes: string };

const dvouciferne = (n: number) => String(n).padStart(2, '0');
const posledniDen = (rok: number, mesic: number) => new Date(Date.UTC(rok, mesic, 0)).getUTCDate();

/** Podíl po měsících pro jeden rok; měsíce po `dnes` jsou mezera, běžící měsíc končí dneškem. */
export function podilRoku(v: VstupLetosLoni, rok: number): RokPodilu {
  const { dnes, ...zbytek } = v;
  const mesice: MesicPodilu[] = [];
  let odberatelL = 0;
  let celekL = 0;
  for (let m = 1; m <= 12; m++) {
    const od = `${rok}-${dvouciferne(m)}-01`;
    if (od > dnes) { mesice.push({ mesic: m, odberatelL: 0, celekL: 0, podil: null }); continue; }
    const konec = `${rok}-${dvouciferne(m)}-${dvouciferne(posledniDen(rok, m))}`;
    const r = podilOdberatelu({ ...zbytek, od, do: konec < dnes ? konec : dnes });
    odberatelL += r.odberatelL;
    celekL += r.celekL;
    mesice.push({ mesic: m, odberatelL: r.odberatelL, celekL: r.celekL, podil: r.podil });
  }
  return { rok, mesice, odberatelL, celekL, podil: celekL > 0 ? odberatelL / celekL : null };
}

export type LetosLoni = {
  letos: RokPodilu;
  loni: RokPodilu;
  /** Loni od 1. 1. do stejného dne jako dnes — férové srovnání s rozběhnutým letoškem. */
  loniDoDne: { odberatelL: number; celekL: number; podil: number | null };
  /** Aspoň jeden z roků má nějaký celek, ke kterému se dá měřit. */
  maData: boolean;
};

/** Loňský den odpovídající dnešku (29. 2. → 28. 2.). */
export function stejnyDenLoni(dnes: string): string {
  const rok = Number(dnes.slice(0, 4)) - 1;
  const mesic = Number(dnes.slice(5, 7));
  const den = Math.min(Number(dnes.slice(8, 10)), posledniDen(rok, mesic));
  return `${rok}-${dvouciferne(mesic)}-${dvouciferne(den)}`;
}

export function podilLetosLoni(v: VstupLetosLoni): LetosLoni {
  const rok = Number(v.dnes.slice(0, 4));
  const letos = podilRoku(v, rok);
  const loni = podilRoku({ ...v, dnes: `${rok - 1}-12-31` }, rok - 1);
  const { dnes, ...zbytek } = v;
  const doDne = podilOdberatelu({ ...zbytek, od: `${rok - 1}-01-01`, do: stejnyDenLoni(dnes) });
  return {
    letos,
    loni,
    loniDoDne: { odberatelL: doDne.odberatelL, celekL: doDne.celekL, podil: doDne.podil },
    maData: letos.celekL > 0 || loni.celekL > 0,
  };
}
