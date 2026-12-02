// 📧 „Odeslat e-mailem" pod stažením sešitu v Exportu do Excelu.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „udělej tam tlačítko rovnou odeslat email, ať to
// nemusím ukládat, ale rovnou poslat na mail účetní a sobě".
//
// Tlačítko pošle tentýž sešit, který by se stáhl (stejné období, stejné
// zaškrtnuté listy). Před odesláním se zeptá a řekne, kam to půjde. Správce
// tu má i nastavení: schránku, ze které se posílá, heslo pro aplikace, Komu
// (účetní) a Kopii (sebe) — a zkušební e-mail jen sobě.
import { useEffect, useState } from 'react';
import { Mail, Settings } from 'lucide-react';
import { Modal } from './ui';
import { chyba, potvrd, uspech, varovani } from '../lib/toast';
import { zavibruj } from '../lib/haptika';
import {
  kamToPujde, posliExportEmailem, posliZkusebniEmail, stavEmailu, ulozNastaveniEmailu, type StavEmailuExportu,
} from '../lib/exportEmailem';
import type { MesicniExportVstup } from '../lib/mesicniExport';
import { serverPodleAdresy } from '../../supabase/functions/_shared/export-email';

type Props = {
  /** Co se má poslat — totéž, co by se stáhlo. */
  vstup: MesicniExportVstup | null;
  /** Názvy zaškrtnutých listů a počet řádků (do textu e-mailu a otázky). */
  listy: string[];
  radku: number;
  /** Název souboru a období pro otázku před odesláním. */
  nazevSouboru: string;
  popisObdobi: string;
};

export function EmailExportu({ vstup, listy, radku, nazevSouboru, popisObdobi }: Props) {
  const [stav, setStav] = useState<StavEmailuExportu | null>(null);
  const [chybaStavu, setChybaStavu] = useState<string | null>(null);
  const [posilam, setPosilam] = useState(false);
  const [nastaveni, setNastaveni] = useState(false);

  useEffect(() => {
    let zruseno = false;
    stavEmailu()
      .then((s) => { if (!zruseno) { setStav(s); setChybaStavu(null); } })
      .catch((e: unknown) => { if (!zruseno) setChybaStavu(e instanceof Error ? e.message : String(e)); });
    return () => { zruseno = true; };
  }, []);

  async function odesli() {
    if (!vstup || !stav?.nastaveno) return;
    const kam = kamToPujde(stav);
    if (!(await potvrd(
      `Poslat sešit ${nazevSouboru} (${popisObdobi}, ${radku} ${radku === 1 ? 'řádek' : radku < 5 ? 'řádky' : 'řádků'}) e-mailem?\n\nKomu: ${kam}`,
      { titulek: 'Odeslat e-mailem', potvrdit: 'Odeslat' },
    ))) return;
    setPosilam(true);
    try {
      const r = await posliExportEmailem(vstup, listy, radku);
      if (!r) { varovani('V tomhle období není žádný zápis, není co posílat.'); return; }
      zavibruj('hotovo');
      uspech(`Odesláno: ${r.nazev} → ${r.prijemci.join(', ')}`);
    } catch (e) {
      chyba(e, { trvani: 15000 });
    } finally {
      setPosilam(false);
    }
  }

  const jeAdmin = stav?.jeAdmin === true;
  return (
    <div className="space-y-1.5" data-testid="email-exportu">
      <button
        type="button"
        onClick={() => void odesli()}
        disabled={posilam || !vstup || radku === 0 || !stav?.nastaveno}
        className="btn-secondary !rounded-xl w-full !min-h-[52px] disabled:opacity-50"
      >
        <Mail className="w-5 h-5" aria-hidden="true" />
        {posilam ? 'Odesílám…' : 'Odeslat e-mailem'}
      </button>
      <p className="text-udaj font-semibold text-neutral-500" role="status">
        {chybaStavu
          ? `Nastavení e-mailu se nenačetlo: ${chybaStavu}`
          : !stav
            ? 'Načítám nastavení e-mailu…'
            : stav.nastaveno
              ? <>Půjde na: <span className="font-black text-neutral-700">{kamToPujde(stav)}</span></>
              : jeAdmin ? 'E-mail ještě není nastavený — nastav, ze které schránky a komu se má posílat.' : 'E-mail ještě není nastavený — nastaví ho správce.'}
      </p>
      {jeAdmin && (
        <button type="button" className="btn-ghost !min-h-[44px] !text-xs" onClick={() => setNastaveni(true)}>
          <Settings className="w-4 h-4" aria-hidden="true" /> Nastavit e-mail
        </button>
      )}
      {nastaveni && stav && (
        <NastaveniEmailuExportu stav={stav} onZavrit={() => setNastaveni(false)} onUlozeno={setStav} />
      )}
    </div>
  );
}

/** Okno nastavení e-mailu exportu (jen správce). */
export function NastaveniEmailuExportu({ stav, onZavrit, onUlozeno }: {
  stav: StavEmailuExportu;
  onZavrit: () => void;
  onUlozeno: (s: StavEmailuExportu) => void;
}) {
  const [odesilatel, setOdesilatel] = useState(stav.odesilatel ?? '');
  const [server, setServer] = useState(stav.server ?? '');
  // Server se doplňuje podle schránky, dokud ho člověk nepřepíše sám.
  const [serverRucne, setServerRucne] = useState(!!stav.server && stav.server !== serverPodleAdresy(stav.odesilatel ?? ''));
  const [heslo, setHeslo] = useState('');
  const [komu, setKomu] = useState(stav.komu.join(', '));
  const [kopie, setKopie] = useState(stav.kopie.join(', '));
  const [ukladam, setUkladam] = useState(false);
  const [ulozeno, setUlozeno] = useState(stav.nastaveno);
  const [zkousim, setZkousim] = useState(false);
  const [chybaUlozeni, setChybaUlozeni] = useState<string | null>(null);

  const serverZobrazeny = serverRucne ? server : serverPodleAdresy(odesilatel);

  async function uloz() {
    setUkladam(true);
    setChybaUlozeni(null);
    try {
      const novy = await ulozNastaveniEmailu({ odesilatel, server: serverZobrazeny, komu, kopie, heslo });
      setHeslo('');
      setUlozeno(true);
      onUlozeno(novy);
      uspech('Nastavení e-mailu uloženo. Zkus „Poslat zkoušku mně".');
    } catch (e) {
      setChybaUlozeni(e instanceof Error ? e.message : String(e));
    } finally {
      setUkladam(false);
    }
  }

  async function zkouska() {
    setZkousim(true);
    setChybaUlozeni(null);
    try {
      const r = await posliZkusebniEmail();
      uspech(`Zkušební e-mail odešel na ${r.prijemci.join(', ')} — podívej se do schránky.`, { trvani: 10000 });
    } catch (e) {
      setChybaUlozeni(e instanceof Error ? e.message : String(e));
    } finally {
      setZkousim(false);
    }
  }

  return (
    <Modal open onClose={onZavrit} title="Nastavit e-mail exportu">
      <form onSubmit={(e) => { e.preventDefault(); void uloz(); }} className="space-y-3">
        <p className="text-sm font-semibold text-neutral-700">
          Sešit se pošle z tvé schránky. Přihlašuje se <b>heslem pro aplikace</b>, ne heslem ke schránce: u Gmailu zapni
          dvoufázové ověření a vytvoř heslo na{' '}
          <a className="underline font-black" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a>{' '}
          (název třeba „Pivovar"). Heslo se uloží na server a do appky se už nikdy neukáže.
        </p>
        <div>
          <label className="label" htmlFor="email-odesilatel">Tvoje schránka (odesílatel)</label>
          <input id="email-odesilatel" type="email" autoComplete="email" className="input" value={odesilatel} onChange={(e) => setOdesilatel(e.target.value)} placeholder="jmeno@gmail.com" />
        </div>
        <div>
          <label className="label" htmlFor="email-heslo">Heslo pro aplikace</label>
          <input
            id="email-heslo" type="password" autoComplete="new-password" className="input" value={heslo}
            onChange={(e) => setHeslo(e.target.value)}
            placeholder={stav.maHeslo ? 'uložené — vyplň jen při změně' : '16 znaků od Googlu'}
          />
        </div>
        <div>
          <label className="label" htmlFor="email-server">Poštovní server</label>
          <input
            id="email-server" type="text" autoCapitalize="none" className="input" value={serverZobrazeny}
            onChange={(e) => { setServerRucne(true); setServer(e.target.value); }}
            placeholder="smtp.gmail.com"
          />
          <p className="text-udaj font-semibold text-neutral-500 mt-1">Doplní se podle schránky (Gmail, Seznam). Posílá se přes port 465.</p>
        </div>
        <div>
          <label className="label" htmlFor="email-komu">Komu (účetní)</label>
          <input id="email-komu" type="text" autoCapitalize="none" className="input" value={komu} onChange={(e) => setKomu(e.target.value)} placeholder="ucetni@firma.cz" />
        </div>
        <div>
          <label className="label" htmlFor="email-kopie">Kopie (sobě)</label>
          <input id="email-kopie" type="text" autoCapitalize="none" className="input" value={kopie} onChange={(e) => setKopie(e.target.value)} placeholder="jmeno@gmail.com" />
          <p className="text-udaj font-semibold text-neutral-500 mt-1">Víc adres odděl čárkou.</p>
        </div>
        {chybaUlozeni && (
          <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-800">{chybaUlozeni}</div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => void zkouska()} disabled={!ulozeno || zkousim || ukladam}>
            {zkousim ? 'Posílám zkoušku…' : 'Poslat zkoušku mně'}
          </button>
          <button type="submit" className="btn-primary" disabled={ukladam}>{ukladam ? 'Ukládám…' : 'Uložit'}</button>
        </div>
      </form>
    </Modal>
  );
}
