// 📚 Starší data do statistik — nahrání tabulek z Disku (do 30. 6. 2026).
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „ber tyhle data jen pro tvorbu statistik a grafu",
// „tyhle data vem do června a od července už máš v aplikaci" a na otázku, jak
// je dostat do appky: „Obrazovka v appce" (nahraju 5 souborů, appka ukáže
// součty a sporné řádky, dám Uložit). Sporná místa: „Ber, jak je; opravím
// v tabulce".
//
// Okno přečte soubory v telefonu/počítači (lib/archivTabulek.ts), ukáže co
// v nich je a co je sporné, a po „Uložit" je pošle do archivu
// (lib/archivNahrani.ts). Do stáčení, objednávek, skladu ani fasování se nic
// nezapisuje. Nahrání téže tabulky znovu nahradí to dřívější.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { Modal, Spinner } from './ui';
import { supabase } from '../lib/supabase';
import {
  NAZVY_ZDROJU, POPIS_SPORU, ZDROJE_ARCHIVU, datumCesky, souhrnTabulky,
  type DruhSporu, type VysledekTabulky, type ZdrojArchivu,
} from '../lib/archivTabulek';
import { MIGRACE_ARCHIVU, nactiStavArchivu, prectiSesit, ulozTabulku, type StavArchivu } from '../lib/archivNahrani';
import ArchivProtiAppce from './ArchivProtiAppce';

const MAX_MB = 10;
const hl = (l: number) => `${(l / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} hl`;
const litry = (l: number) => `${l.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} l`;
const MESICE = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const mesicCesky = (m: string) => `${MESICE[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const POCET_RADKU = (n: number) => `${n.toLocaleString('cs-CZ')} ${n === 1 ? 'řádek' : n >= 2 && n <= 4 ? 'řádky' : 'řádků'}`;

type Soubor = {
  klic: string;
  nazev: string;
  bajty: Uint8Array;
  zdroj: ZdrojArchivu | null;
  list: string | null;
  vysledek: VysledekTabulky | null;
  chyba: string | null;
};

function KartaSouboru({ s, duplicita, onZdroj, onOdebrat, zamceno }: {
  s: Soubor; duplicita: boolean; onZdroj: (z: ZdrojArchivu) => void; onOdebrat: () => void; zamceno: boolean;
}) {
  const sh = useMemo(() => (s.vysledek ? souhrnTabulky(s.vysledek) : null), [s.vysledek]);
  const skupiny = useMemo(() => {
    const m = new Map<DruhSporu, { radek: number; text: string }[]>();
    for (const x of s.vysledek?.sporne ?? []) m.set(x.druh, [...(m.get(x.druh) ?? []), { radek: x.radek, text: x.text }]);
    return [...m.entries()];
  }, [s.vysledek]);
  const idVyberu = `archiv-druh-${s.klic}`;

  return (
    <section className="rounded-xl border border-neutral-200 p-3 space-y-2" data-testid="archiv-soubor">
      <div className="flex items-start gap-2">
        <FileSpreadsheet className="w-5 h-5 mt-0.5 text-neutral-400 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-sm text-neutral-900 break-words">{s.nazev}</p>
          <label htmlFor={idVyberu} className="text-udaj font-black uppercase tracking-wider text-neutral-500">Která tabulka</label>
          <select
            id={idVyberu}
            className="input mt-0.5 !py-1.5 text-sm"
            value={s.zdroj ?? ''}
            disabled={zamceno}
            onChange={(e) => onZdroj(e.target.value as ZdrojArchivu)}
          >
            {!s.zdroj && <option value="">— vyber —</option>}
            {ZDROJE_ARCHIVU.map((z) => <option key={z} value={z}>{NAZVY_ZDROJU[z]}</option>)}
          </select>
        </div>
        <button type="button" onClick={onOdebrat} disabled={zamceno} className="btn-ghost tap !p-2 shrink-0" aria-label={`Odebrat ${s.nazev}`}>
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>

      {s.chyba && <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2" data-testid="archiv-chyba-souboru">{s.chyba}</p>}
      {duplicita && (
        <p className="text-sm font-bold text-rose-700" data-testid="archiv-duplicita">
          Tuhle tabulku máš vybranou dvakrát — nech jen jeden soubor.
        </p>
      )}

      {s.vysledek && sh && (
        <>
          <p className="text-sm text-neutral-800" data-testid="archiv-souhrn-souboru">
            <b>{POCET_RADKU(sh.radku)}</b>
            {s.vysledek.od && s.vysledek.do && <> · {datumCesky(s.vysledek.od)} – {datumCesky(s.vysledek.do)}</>}
            {' · '}<b>{hl(sh.litry)}</b>{sh.limonadyLitry > 0 && <> · limonády zvlášť {litry(sh.limonadyLitry)}</>}
          </p>
          {s.vysledek.poMezi > 0 && (
            <p className="text-udaj font-semibold text-neutral-500">
              Po 30. 6. 2026: {POCET_RADKU(s.vysledek.poMezi)} — ty jsou v appce, sem nejdou.
            </p>
          )}
          {s.zdroj && s.vysledek.poMeziRadky.length > 0 && <ArchivProtiAppce zdroj={s.zdroj} radky={s.vysledek.poMeziRadky} />}
          {sh.radku === 0 && <p className="text-sm font-bold text-rose-700">Do 30. 6. 2026 tu nic není — není co uložit.</p>}

          {skupiny.length > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50/50" data-testid="archiv-sporna">
              <summary className="cursor-pointer select-none px-2.5 py-2 text-sm font-black text-amber-900">
                <AlertTriangle className="inline w-4 h-4 -mt-0.5 mr-1" aria-hidden />
                Sporná místa ({s.vysledek.sporne.length}) — opravíš v tabulce a nahraješ znovu
              </summary>
              <div className="px-2.5 pb-2 space-y-2">
                {skupiny.map(([druh, polozky]) => (
                  <div key={druh}>
                    <p className="text-xs font-black text-neutral-700">{POPIS_SPORU[druh]} ({polozky.length})</p>
                    <ul className="text-xs text-neutral-700 space-y-0.5 mt-0.5">
                      {polozky.map((p, i) => <li key={`${p.radek}-${i}`}><span className="font-bold tabular-nums">ř. {p.radek}</span> — {p.text}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}

          {sh.poMesicich.length > 0 && (
            <details className="rounded-lg border border-neutral-200">
              <summary className="cursor-pointer select-none px-2.5 py-2 text-sm font-black text-neutral-700">Po měsících (bez limonád)</summary>
              <table className="w-full text-sm mb-1">
                <tbody>
                  {sh.poMesicich.map((m) => (
                    <tr key={m.mesic} className="border-t border-neutral-100">
                      <td className="px-2.5 py-1 text-neutral-700">{mesicCesky(m.mesic)}</td>
                      <td className="px-2.5 py-1 text-right tabular-nums font-bold text-neutral-900">{hl(m.litry)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          {sh.podlePiv.length > 0 && (
            <details className="rounded-lg border border-neutral-200">
              <summary className="cursor-pointer select-none px-2.5 py-2 text-sm font-black text-neutral-700">Po pivech</summary>
              <ul className="text-sm px-2.5 pb-2 space-y-0.5">
                {sh.podlePiv.map((p) => (
                  <li key={p.pivo} className="flex justify-between gap-2">
                    <span className="text-neutral-800">{p.pivo}{p.limonada && <span className="text-neutral-500"> (limonáda, zvlášť)</span>}</span>
                    <span className="tabular-nums font-bold text-neutral-900">{hl(p.litry)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

export default function ArchivTabulekNahrani({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [stav, setStav] = useState<StavArchivu | null>(null);
  const [katalog, setKatalog] = useState<{ id: string; name: string | null }[]>([]);
  const [soubory, setSoubory] = useState<Soubor[]>([]);
  const [cte, setCte] = useState(false);
  const [prubeh, setPrubeh] = useState<string | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [hotovo, setHotovo] = useState<string | null>(null);

  async function obnovStav() {
    setStav(await nactiStavArchivu());
  }

  useEffect(() => {
    if (!open) return;
    void obnovStav();
    // Celý katalog i s neaktivními pivy (Summer Ale, Hazy Spring Day…).
    void supabase.from('beers').select('id,name').then(({ data }) => setKatalog((data ?? []) as { id: string; name: string | null }[]));
  }, [open]);

  async function precti(klic: string, nazev: string, bajty: Uint8Array, zdroj: ZdrojArchivu | null): Promise<Soubor> {
    try {
      const { list, vysledek } = await prectiSesit(bajty, zdroj);
      return { klic, nazev, bajty, zdroj: vysledek.zdroj, list, vysledek, chyba: null };
    } catch (e) {
      return { klic, nazev, bajty, zdroj, list: null, vysledek: null, chyba: e instanceof Error ? e.message : String(e) };
    }
  }

  async function pridat(e: React.ChangeEvent<HTMLInputElement>) {
    const vybrane = [...(e.target.files ?? [])];
    e.target.value = '';
    if (vybrane.length === 0) return;
    setCte(true); setChyba(null); setHotovo(null);
    try {
      const nove: Soubor[] = [];
      for (const f of vybrane) {
        const klic = `${f.name}-${f.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (f.size > MAX_MB * 1024 * 1024) {
          nove.push({ klic, nazev: f.name, bajty: new Uint8Array(), zdroj: null, list: null, vysledek: null, chyba: `Soubor je moc velký (max ${MAX_MB} MB).` });
          continue;
        }
        nove.push(await precti(klic, f.name, new Uint8Array(await f.arrayBuffer()), null));
      }
      setSoubory((p) => [...p, ...nove]);
    } finally {
      setCte(false);
    }
  }

  async function zmenZdroj(klic: string, zdroj: ZdrojArchivu) {
    const s = soubory.find((x) => x.klic === klic);
    if (!s) return;
    const novy = await precti(klic, s.nazev, s.bajty, zdroj);
    setSoubory((p) => p.map((x) => (x.klic === klic ? novy : x)));
  }

  const duplicitni = useMemo(() => {
    const pocty = new Map<ZdrojArchivu, number>();
    for (const s of soubory) if (s.zdroj) pocty.set(s.zdroj, (pocty.get(s.zdroj) ?? 0) + 1);
    return new Set([...pocty.entries()].filter(([, n]) => n > 1).map(([z]) => z));
  }, [soubory]);

  const ukladani = prubeh !== null;
  const lzeUlozit = soubory.length > 0
    && soubory.every((s) => s.vysledek && s.zdroj && s.vysledek.radky.length > 0)
    && duplicitni.size === 0
    && !ukladani && !cte
    && !!stav && !stav.chybiMigrace;

  async function ulozit() {
    if (!lzeUlozit) return;
    setChyba(null); setHotovo(null);
    let radku = 0;
    const ulozene: string[] = [];
    try {
      for (const s of soubory) {
        const zdroj = s.zdroj as ZdrojArchivu;
        setPrubeh(`Ukládám ${NAZVY_ZDROJU[zdroj]}…`);
        const v = await ulozTabulku(
          { zdroj, soubor: s.nazev, vysledek: s.vysledek as VysledekTabulky, katalog },
          (h, c) => setPrubeh(`Ukládám ${NAZVY_ZDROJU[zdroj]}: ${h} z ${c} ${c === 1 ? 'dávky' : 'dávek'}`),
        );
        if (!v.ok) {
          setChyba(`${NAZVY_ZDROJU[zdroj]}: ${v.chyba}${ulozene.length ? ` (Uloženo už: ${ulozene.join(', ')}.)` : ''}`);
          return;
        }
        radku += v.radku;
        ulozene.push(NAZVY_ZDROJU[zdroj]);
      }
      setSoubory([]);
      setHotovo(`Uloženo: ${ulozene.join(', ')} — ${POCET_RADKU(radku)}. Statistiky je ukážou po otevření (Statistika).`);
    } finally {
      setPrubeh(null);
      void obnovStav();
    }
  }

  const nahranoPodle = new Map((stav?.nahrani ?? []).map((n) => [n.zdroj, n]));

  return (
    <Modal open={open} onClose={() => { if (!ukladani) onClose(); }} title="Starší data do statistik" wide>
      <div className="space-y-4">
        <p className="text-sm font-semibold text-neutral-600">
          Tabulky z Disku (Stáčení KEG, Řezání, Stáčení lahví, Fasování prodejna, Výdej objednávek) <b>do 30. 6. 2026</b> — jen
          do statistik, od července jsou data v appce. Do stáčení, objednávek, skladu ani fasování se nic nezapíše. Appka
          tabulky bere, jak jsou; sporná místa ukáže s číslem řádku — oprav je v tabulce a nahraj ji znovu (nahradí to dřívější).
        </p>

        {stav?.chybiMigrace && (
          <p className="text-sm font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3" data-testid="archiv-migrace">
            Nejdřív spusť migraci <b>{MIGRACE_ARCHIVU}</b>: Audit → Databázové migrace → Spustit.
          </p>
        )}
        {stav?.chyba && <p className="text-sm font-bold text-rose-700">{stav.chyba}</p>}

        <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-3" data-testid="archiv-stav">
          <h4 className="font-black text-sm text-neutral-800 mb-1.5">Co je v archivu</h4>
          {!stav ? (
            <div className="flex items-center gap-2 text-sm text-neutral-500"><Spinner /> Načítám…</div>
          ) : (
            <ul className="space-y-1 text-sm">
              {ZDROJE_ARCHIVU.map((z) => {
                const n = nahranoPodle.get(z);
                return (
                  <li key={z} className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="font-bold text-neutral-900">{NAZVY_ZDROJU[z]}</span>
                    <span className="text-xs text-neutral-600">
                      {n
                        ? `${POCET_RADKU(n.radku)}${n.litry !== null ? ` · ${hl(n.litry)}` : ''} · nahráno ${n.kdy ? new Date(n.kdy).toLocaleDateString('cs-CZ') : ''}${n.nahral ? ` (${n.nahral})` : ''}`
                        : 'zatím nenahráno'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <label className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-neutral-300 p-6 transition ${ukladani ? 'opacity-60' : 'cursor-pointer hover:border-amber-400 hover:bg-amber-50/40'}`}>
          <Upload className="w-7 h-7 text-neutral-400" aria-hidden />
          <span className="font-bold text-sm text-neutral-700">Vyber soubory .xlsx (klidně všech pět najednou)</span>
          <span className="text-udaj font-semibold text-neutral-500">Stáhni je z Disku jako Excel (Soubor → Stáhnout → Microsoft Excel)</span>
          <input type="file" accept=".xlsx,.xls" multiple className="hidden" onChange={pridat} disabled={ukladani} aria-label="Vybrat soubory .xlsx" />
        </label>

        {cte && <div className="flex items-center gap-2 text-sm font-semibold text-neutral-500"><Spinner /> Čtu soubory…</div>}

        {soubory.map((s) => (
          <KartaSouboru
            key={s.klic}
            s={s}
            duplicita={!!s.zdroj && duplicitni.has(s.zdroj)}
            zamceno={ukladani}
            onZdroj={(z) => void zmenZdroj(s.klic, z)}
            onOdebrat={() => setSoubory((p) => p.filter((x) => x.klic !== s.klic))}
          />
        ))}

        {soubory.length > 0 && (
          <button type="button" onClick={() => void ulozit()} disabled={!lzeUlozit} className="btn-primary w-full min-h-[44px]">
            {ukladani ? 'Ukládám…' : `Uložit do statistik (${soubory.length} ${soubory.length === 1 ? 'tabulka' : soubory.length <= 4 ? 'tabulky' : 'tabulek'})`}
          </button>
        )}
        {prubeh && <div className="flex items-center gap-2 text-sm font-semibold text-neutral-600" data-testid="archiv-prubeh"><Spinner /> {prubeh}</div>}
        {chyba && <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3" data-testid="archiv-chyba">{chyba}</p>}
        {hotovo && (
          <p className="text-sm font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-start gap-2" data-testid="archiv-hotovo">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {hotovo}
          </p>
        )}
      </div>
    </Modal>
  );
}
