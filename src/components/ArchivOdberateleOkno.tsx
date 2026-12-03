// 🏠 Okno „Odběratelé z tabulek" (Excel → Import a Statistika, jen správce).
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026 k jménům odběratelů ze starých tabulek: „Tak to udělej"
// a „co ty neznámý nebo nejasný položky". Seznam jmen z tabulky Výdej
// objednávek (do 30. 6. 2026) seřazený podle objemu. U každého jména je
// předvybraný návrh appky (lib/archivOdberatele.ts) — správce ho potvrdí
// zaškrtnutím, nebo vybere jiného odběratele, vlastní jméno (bývalý odběratel,
// který v appce není), nebo „bez odběratele". Nic se nehádá: co správce
// nepotvrdí, se do žebříčku odběratelů nepočítá (do celku ano).
import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Modal, Spinner } from './ui';
import {
  navrhOdberatele, normJmena, POPIS_DUVODU, skupinyJmen, vysledekOdberatele,
  type MistoKatalogu, type Navrh, type RozhodnutiOdberatele, type SkupinaJmena, type Vysledek,
} from '../lib/archivOdberatele';
import {
  MIGRACE_ODBERATELU, nactiPodkladyOdberatelu, ulozRozhodnutiOdberatelu,
  type PodkladyOdberatelu, type ZmenaOdberatele,
} from '../lib/archivOdberateleData';

const NA_STRANKU = 40;
const VLASTNI = 'vlastni:';
const hl = (l: number) => `${(l / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} hl`;
const datum = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

/** Hodnota výběru: 'p:<id>' odběratel z katalogu, 'v:<jméno>' vlastní jméno, 'novy' nové vlastní jméno, 'bez' bez odběratele. */
type Volba = string;

type Radek = SkupinaJmena & { navrh: Navrh; rozhodnuti?: RozhodnutiOdberatele; vysledek: Vysledek };

function volbaZNavrhu(n: Navrh): Volba {
  if (n.druh !== 'navrh' && n.druh !== 'jiste') return '';
  return n.place.id.startsWith(VLASTNI) ? `v:${n.place.name}` : `p:${n.place.id}`;
}

function popisNavrhu(n: Navrh): string | null {
  if (n.druh === 'navrh') return `Návrh: ${n.place.name} (${POPIS_DUVODU[n.duvod]})`;
  if (n.druh === 'vice') return `Víc možností: ${n.kandidati.map((k) => k.place.name).join(', ')} — vyber`;
  return null;
}

export default function ArchivOdberateleOkno({ open, onClose }: { open: boolean; onClose: (zmeneno: boolean) => void }) {
  const [podklady, setPodklady] = useState<PodkladyOdberatelu | null>(null);
  const [nacita, setNacita] = useState(false);
  const [volby, setVolby] = useState<Map<string, Volba>>(new Map());
  const [nova, setNova] = useState<Map<string, string>>(new Map());
  const [oznaceno, setOznaceno] = useState<Set<string>>(new Set());
  const [upravit, setUpravit] = useState<Set<string>>(new Set());
  const [hledat, setHledat] = useState('');
  const [kolik, setKolik] = useState(NA_STRANKU);
  const [ukladani, setUkladani] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const [hotovo, setHotovo] = useState<string | null>(null);
  const [zmeneno, setZmeneno] = useState(false);

  async function nacti() {
    setNacita(true);
    try {
      setPodklady(await nactiPodkladyOdberatelu());
    } finally {
      setNacita(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setChyba(null); setHotovo(null); setZmeneno(false); setUpravit(new Set()); setHledat(''); setKolik(NA_STRANKU);
    void nacti();
  }, [open]);

  const katalog = podklady?.katalog ?? [];
  const vlastniJmena = useMemo(
    () => [...new Set((podklady?.rozhodnuti ?? []).map((r) => (r.vlastni_jmeno ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'cs')),
    [podklady],
  );
  const katalogSerazeny = useMemo(() => [...katalog].sort((a, b) => a.name.localeCompare(b.name, 'cs')), [katalog]);

  const radky: Radek[] = useMemo(() => {
    if (!podklady) return [];
    const katalogNavrhu: MistoKatalogu[] = [...podklady.katalog, ...vlastniJmena.map((n) => ({ id: `${VLASTNI}${n}`, name: n }))];
    const podle = new Map(podklady.rozhodnuti.map((r) => [r.jmeno_norm, r]));
    return skupinyJmen(podklady.radky)
      .filter((s) => s.jmenoNorm)
      .map((s) => {
        const navrh = navrhOdberatele(s.jmenoNorm, katalogNavrhu, podklady.zkratky);
        const rozhodnuti = podle.get(s.jmenoNorm);
        return { ...s, navrh, rozhodnuti, vysledek: vysledekOdberatele(s.jmenoNorm, navrh, rozhodnuti, podklady.katalog) };
      });
  }, [podklady, vlastniJmena]);
  const bezJmena = useMemo(() => (podklady ? skupinyJmen(podklady.radky).find((s) => !s.jmenoNorm) ?? null : null), [podklady]);

  // Předvyplnit výběr a zaškrtnutí z návrhů (jen u jmen, kde správce ještě nic nezměnil).
  useEffect(() => {
    if (!podklady) return;
    setVolby((pred) => {
      const nove = new Map(pred);
      for (const r of radky) if (!nove.has(r.jmenoNorm)) nove.set(r.jmenoNorm, volbaZNavrhu(r.navrh));
      return nove;
    });
    setOznaceno((pred) => {
      const nove = new Set(pred);
      for (const r of radky) if (r.vysledek.stav === 'neprirazeno' && r.navrh.druh === 'navrh' && !pred.has(r.jmenoNorm)) nove.add(r.jmenoNorm);
      return nove;
    });
    // Jen při načtení podkladů — výběr dál řídí správce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podklady]);

  const ceka = radky.filter((r) => r.vysledek.stav === 'neprirazeno' || upravit.has(r.jmenoNorm));
  const hotove = radky.filter((r) => r.vysledek.stav !== 'neprirazeno' && !upravit.has(r.jmenoNorm));
  const q = normJmena(hledat);
  const cekaFiltr = q ? ceka.filter((r) => r.jmenoNorm.includes(q) || normJmena(popisNavrhu(r.navrh) ?? '').includes(q)) : ceka;

  const souhrn = useMemo(() => {
    let prirazeno = 0; let neuvedeno = bezJmena?.litry ?? 0; let cekaL = 0; let celkem = bezJmena?.litry ?? 0;
    for (const r of radky) {
      celkem += r.litry;
      if (r.vysledek.stav === 'prirazeno') prirazeno += r.litry;
      else if (r.vysledek.stav === 'neuvedeny') neuvedeno += r.litry;
      else cekaL += r.litry;
    }
    return { prirazeno, neuvedeno, ceka: cekaL, celkem };
  }, [radky, bezJmena]);
  const procent = (l: number) => (souhrn.celkem > 0 ? Math.round((l / souhrn.celkem) * 100) : 0);

  function zvol(jmenoNorm: string, v: Volba) {
    setVolby((p) => new Map(p).set(jmenoNorm, v));
    setOznaceno((p) => {
      const n = new Set(p);
      if (v) n.add(jmenoNorm); else n.delete(jmenoNorm);
      return n;
    });
  }
  function prepni(jmenoNorm: string) {
    setOznaceno((p) => {
      const n = new Set(p);
      if (n.has(jmenoNorm)) n.delete(jmenoNorm); else n.add(jmenoNorm);
      return n;
    });
  }

  /** Změna z výběru; null = výběr nejde uložit (prázdný, nové jméno bez textu). */
  function zmenaZVolby(r: Radek): ZmenaOdberatele | null {
    const v = volby.get(r.jmenoNorm) ?? '';
    const zaklad = { jmeno_norm: r.jmenoNorm, jmeno: r.jmeno || r.jmenoNorm };
    if (v.startsWith('p:')) return { ...zaklad, place_id: v.slice(2) };
    if (v.startsWith('v:')) return { ...zaklad, vlastni_jmeno: v.slice(2) };
    if (v === 'bez') return { ...zaklad, neuvedeny: true };
    if (v === 'novy') {
      const jmeno = (nova.get(r.jmenoNorm) ?? '').trim();
      return jmeno ? { ...zaklad, vlastni_jmeno: jmeno.slice(0, 120) } : null;
    }
    return null;
  }

  const kUlozeni = ceka.filter((r) => oznaceno.has(r.jmenoNorm));
  const zmeny = kUlozeni.map(zmenaZVolby);
  const neplatnych = zmeny.filter((z) => z === null).length;
  const lzeUlozit = kUlozeni.length > 0 && neplatnych === 0 && !ukladani && !!podklady && !podklady.chybiMigrace;

  async function uloz(seznam: ZmenaOdberatele[], popis: string) {
    setUkladani(true); setChyba(null); setHotovo(null);
    try {
      const v = await ulozRozhodnutiOdberatelu(seznam);
      if (!v.ok) { setChyba(v.chyba); return false; }
      setZmeneno(true);
      setHotovo(popis);
      return true;
    } finally {
      setUkladani(false);
    }
  }

  async function ulozOznacene() {
    if (!lzeUlozit) return;
    const seznam = zmeny.filter((z): z is ZmenaOdberatele => z !== null);
    const jmena = new Set(seznam.map((z) => z.jmeno_norm));
    if (await uloz(seznam, `Uloženo ${seznam.length} ${seznam.length === 1 ? 'jméno' : seznam.length < 5 ? 'jména' : 'jmen'} — Statistika s nimi počítá (otevřená se načte znovu po zavření okna).`)) {
      setOznaceno((p) => new Set([...p].filter((k) => !jmena.has(k))));
      setUpravit((p) => new Set([...p].filter((k) => !jmena.has(k))));
      await nacti();
    }
  }

  async function zrus(r: Radek) {
    if (await uloz([{ jmeno_norm: r.jmenoNorm, smazat: true }], `„${r.jmeno}" je zpátky na návrhu appky.`)) {
      setVolby((p) => { const n = new Map(p); n.delete(r.jmenoNorm); return n; });
      await nacti();
    }
  }

  function zmenit(r: Radek) {
    setUpravit((p) => new Set(p).add(r.jmenoNorm));
    const aktualni = r.vysledek.stav === 'prirazeno'
      ? (r.vysledek.placeId ? `p:${r.vysledek.placeId}` : `v:${r.vysledek.nazev}`)
      : r.vysledek.stav === 'neuvedeny' ? 'bez' : '';
    setVolby((p) => new Map(p).set(r.jmenoNorm, aktualni));
  }

  return (
    <Modal open={open} onClose={() => { if (!ukladani) onClose(zmeneno); }} title="Odběratelé z tabulek" wide>
      <div className="space-y-4">
        <p className="text-sm text-neutral-700">
          Jména odběratelů z tabulky <b>Výdej objednávek</b> (do 30. 6. 2026). Appka navrhne odběratele z appky —
          návrh potvrdíš zaškrtnutím, nebo vybereš jiného, <b>vlastní jméno</b> (bývalý odběratel, který v appce není)
          či <b>bez odběratele</b>. Co nepotvrdíš, se do žebříčku odběratelů nepočítá (do celku ano). Stejné jméno jako v appce
          a naučené zkratky platí samy.
        </p>

        {podklady?.chybiMigrace && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900" data-testid="odberatele-migrace">
            Ukládat půjde, až správce spustí migraci {MIGRACE_ODBERATELU} (Audit → Databázové migrace). Návrhy se dají prohlédnout už teď.
          </p>
        )}
        {podklady?.chyba && <p className="text-sm font-semibold text-rose-700" data-testid="odberatele-chyba-nacteni">{podklady.chyba}</p>}

        {nacita && !podklady ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : podklady && radky.length === 0 ? (
          <p className="text-sm text-neutral-600" data-testid="odberatele-prazdno">
            V archivu zatím nejsou objednávky z tabulek — nahraj tabulku Výdej objednávek (Excel → Import → Starší data do statistik).
          </p>
        ) : podklady && (
          <>
            <section className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 space-y-2" data-testid="odberatele-souhrn">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span><b className="tabular-nums">{hl(souhrn.prirazeno)}</b> přiřazeno ({procent(souhrn.prirazeno)} %)</span>
                <span><b className="tabular-nums">{hl(souhrn.ceka)}</b> čeká ({procent(souhrn.ceka)} %)</span>
                <span><b className="tabular-nums">{hl(souhrn.neuvedeno)}</b> bez odběratele</span>
              </div>
              <div className="h-2 w-full rounded-full bg-neutral-200 overflow-hidden flex" aria-hidden>
                <div className="h-full bg-emerald-500" style={{ width: `${procent(souhrn.prirazeno)}%` }} />
                <div className="h-full bg-neutral-400" style={{ width: `${procent(souhrn.neuvedeno)}%` }} />
              </div>
              {bezJmena && bezJmena.litry !== 0 && (
                <p className="text-udaj font-semibold text-neutral-500">
                  Řádky bez jména v tabulce ({bezJmena.radku}×, {hl(bezJmena.litry)}) zůstanou „Neuvedený odběratel".
                </p>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display font-black text-base text-neutral-900">Čeká na rozhodnutí ({ceka.length})</h4>
                <label className="relative flex-1 min-w-[10rem] max-w-xs">
                  <Search className="ikona-text absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden />
                  <input
                    className="input !pl-8 !py-1.5 text-sm"
                    placeholder="Hledat jméno"
                    value={hledat}
                    onChange={(e) => { setHledat(e.target.value); setKolik(NA_STRANKU); }}
                    aria-label="Hledat jméno z tabulky"
                  />
                </label>
              </div>
              {ceka.length === 0 ? (
                <p className="text-sm font-semibold text-emerald-700" data-testid="odberatele-vse-hotovo">
                  <Check className="ikona-text" aria-hidden /> Všechna jména jsou rozhodnutá.
                </p>
              ) : (
                <ul className="space-y-2" data-testid="odberatele-ceka">
                  {cekaFiltr.slice(0, kolik).map((r) => {
                    const v = volby.get(r.jmenoNorm) ?? '';
                    const popis = popisNavrhu(r.navrh);
                    const idVyberu = `odb-${r.jmenoNorm.replace(/[^a-z0-9]/g, '-')}`;
                    return (
                      <li key={r.jmenoNorm} className="rounded-xl border border-neutral-200 p-2.5 flex items-start gap-2.5" data-testid="odberatel-radek">
                        <input
                          type="checkbox"
                          className="mt-1 w-5 h-5 shrink-0 accent-emerald-600"
                          checked={oznaceno.has(r.jmenoNorm)}
                          onChange={() => prepni(r.jmenoNorm)}
                          aria-label={`Potvrdit ${r.jmeno}`}
                          disabled={ukladani}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm">
                            <label htmlFor={idVyberu} className="font-bold text-neutral-900 break-words">{r.jmeno}</label>{' '}
                            <span className="text-udaj font-semibold text-neutral-500 tabular-nums whitespace-nowrap">{r.radku}× · {hl(r.litry)}</span>
                          </p>
                          {popis && <p className="text-udaj font-semibold text-neutral-600" data-testid="odberatel-navrh">{popis}</p>}
                          <select
                            id={idVyberu}
                            className="input !py-1.5 text-sm"
                            value={v}
                            onChange={(e) => zvol(r.jmenoNorm, e.target.value)}
                            disabled={ukladani}
                          >
                            <option value="">— vyber —</option>
                            {r.navrh.druh === 'vice' && (
                              <optgroup label="Kandidáti">
                                {r.navrh.kandidati.map((k) => (
                                  <option key={`k-${k.place.id}`} value={k.place.id.startsWith(VLASTNI) ? `v:${k.place.name}` : `p:${k.place.id}`}>{k.place.name}</option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="Odběratelé v appce">
                              {katalogSerazeny.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}
                            </optgroup>
                            {vlastniJmena.length > 0 && (
                              <optgroup label="Vlastní jména (nejsou v appce)">
                                {vlastniJmena.map((n) => <option key={`v-${n}`} value={`v:${n}`}>{n}</option>)}
                              </optgroup>
                            )}
                            <option value="novy">➕ Nový odběratel, který v appce není…</option>
                            <option value="bez">Bez odběratele (pivo, akce, nesmysl)</option>
                          </select>
                          {v === 'novy' && (
                            <input
                              className="input !py-1.5 text-sm"
                              placeholder={`Jméno pro statistiku (např. ${r.jmeno})`}
                              value={nova.get(r.jmenoNorm) ?? ''}
                              onChange={(e) => setNova((p) => new Map(p).set(r.jmenoNorm, e.target.value))}
                              aria-label={`Jméno nového odběratele pro ${r.jmeno}`}
                              maxLength={120}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {cekaFiltr.length > kolik && (
                <button type="button" className="btn-secondary w-full min-h-[44px]" onClick={() => setKolik((k) => k + NA_STRANKU)}>
                  Zobrazit další ({cekaFiltr.length - kolik})
                </button>
              )}
            </section>

            {hotove.length > 0 && (
              <details className="rounded-xl border border-neutral-200 p-3" data-testid="odberatele-hotovo">
                <summary className="cursor-pointer font-bold text-sm text-neutral-800">Přiřazeno ({hotove.length})</summary>
                <ul className="mt-2 divide-y divide-neutral-100">
                  {hotove.map((r) => (
                    <li key={r.jmenoNorm} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="odberatel-hotovo">
                      <span className="min-w-0 break-words">
                        <b>{r.jmeno}</b> → {r.vysledek.stav === 'prirazeno' ? r.vysledek.nazev : 'bez odběratele'}{' '}
                        <span className="text-udaj font-semibold text-neutral-500">
                          {hl(r.litry)} · {r.rozhodnuti
                            ? `potvrdil ${r.rozhodnuti.nastavil_jmeno ?? 'správce'}${r.rozhodnuti.updated_at ? ` ${datum(r.rozhodnuti.updated_at)}` : ''}`
                            : r.navrh.druh === 'jiste' ? POPIS_DUVODU[r.navrh.duvod] : ''}
                        </span>
                      </span>
                      <span className="flex gap-1.5">
                        <button type="button" className="btn-ghost btn-sm tap" onClick={() => zmenit(r)} disabled={ukladani}>Změnit</button>
                        {r.rozhodnuti && (
                          <button type="button" className="btn-ghost btn-sm tap" onClick={() => void zrus(r)} disabled={ukladani || podklady.chybiMigrace}>Zrušit</button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {chyba && <p className="text-sm font-semibold text-rose-700" data-testid="odberatele-chyba">{chyba}</p>}
            {hotovo && <p className="text-sm font-semibold text-emerald-700" data-testid="odberatele-ulozeno"><Check className="ikona-text" aria-hidden /> {hotovo}</p>}

            {ceka.length > 0 && (
              <div className="sticky bottom-0 bg-white/95 backdrop-blur-sm pt-2 pb-1 space-y-1">
                {neplatnych > 0 && (
                  <p className="text-udaj font-semibold text-amber-800">
                    U {neplatnych} označených chybí výběr nebo jméno nového odběratele.
                  </p>
                )}
                <button type="button" className="btn-primary w-full min-h-[44px]" onClick={() => void ulozOznacene()} disabled={!lzeUlozit}>
                  {ukladani ? <Spinner className="w-4 h-4" /> : null} Uložit označené ({kUlozeni.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
