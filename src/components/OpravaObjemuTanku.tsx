// 🛢️ Okno „Opravit objem" u tanku — kolik v tanku skutečně je; rozdíl proti
// zápisům se zapíše jako výtrata (lib/opravaObjemu.ts, migrace 20261231520000).
//
// Majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit objem. Ty pak
// z toho můžeš počítat výtraty."
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Field, Modal } from './ui';
import PoleSVypoctem from './PoleSVypoctem';
import {
  cekajiciOdecty, litryCesky, novyKlic, opravObjemTanku, popisRozdilu, popisSouhrnuCyklu, souhrnOprav,
  zkontrolujSkutecnyObjem, type OpravaObjemu,
} from '../lib/opravaObjemu';
import type { UlozisteFronty } from '../lib/tankFronta';

export type TankKOprave = {
  id: string;
  label: string;
  current_volume_l: number | string | null;
  initial_volume_l: number | string | null;
  current_beer_name: string | null;
};

type Props = {
  tank: TankKOprave;
  /** Kolik se do nádoby vejde (lib/tankPlnost.ts kapacitaTanku). */
  kapacitaL: number;
  /** Opravy, které už v běžícím cyklu tanku jsou. */
  opravyVCyklu: OpravaObjemu[];
  onClose: () => void;
  /** Oprava je uložená — `zprava` je věta pro oznámení. */
  onUlozeno: (zprava: string) => void;
  /** Jen pro testy: odkud číst frontu odečtů (výchozí = paměť telefonu). */
  uloziste?: UlozisteFronty | null;
};

const hl = (l: number) => `${(l / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} hl`;

export default function OpravaObjemuTanku({ tank, kapacitaL, opravyVCyklu, onClose, onUlozeno, uloziste }: Props) {
  // Číslo, od kterého se oprava počítá: co appka ukazovala, když se okno
  // otevřelo. Když se mezitím z tanku stáčelo, databáze opravu nepřijme
  // a pošle nové číslo (stav „zmeneno").
  const [ocekavany, setOcekavany] = useState(() => Math.round(Number(tank.current_volume_l ?? 0) * 10) / 10);
  const [skutecny, setSkutecny] = useState('');
  const [poznamka, setPoznamka] = useState('');
  const [busy, setBusy] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  // Jeden klíč na celou opravu: opakované „Uložit" po výpadku se nezapíše dvakrát.
  const [klic] = useState(novyKlic);

  const pocatek = Number(tank.initial_volume_l ?? 0) || null;
  const kontrola = skutecny.trim() === '' ? null : zkontrolujSkutecnyObjem(skutecny, kapacitaL);
  const litry = kontrola?.ok ? kontrola.litry : null;
  const bezeZmeny = litry !== null && Math.round((ocekavany - litry) * 10) === 0;
  const cekaji = cekajiciOdecty(tank.id, uloziste);
  const bezSignalu = typeof navigator !== 'undefined' && navigator.onLine === false;
  const dosud = popisSouhrnuCyklu(souhrnOprav(opravyVCyklu, pocatek));
  const lzeUlozit = litry !== null && !bezeZmeny && cekaji === 0 && !bezSignalu && !busy;

  async function uloz() {
    if (!lzeUlozit || litry === null) return;
    setBusy(true);
    setChyba(null);
    const v = await opravObjemTanku({ tankId: tank.id, ocekavanyL: ocekavany, skutecnyL: litry, klic, poznamka });
    setBusy(false);
    if (v.ok) {
      onUlozeno(v.stav === 'nic'
        ? `${tank.label}: objem sedí, nic se neměnilo.`
        : `${tank.label}: objem opraven na ${litryCesky(litry)} · ${popisRozdilu(ocekavany, litry, pocatek)}`);
      return;
    }
    if (v.zmenenoNa != null) setOcekavany(v.zmenenoNa);
    setChyba(v.chyba);
  }

  return (
    <Modal open onClose={onClose} title={`Opravit objem — ${tank.label}`}>
      <div className="space-y-4" data-testid="oprava-objemu">
        <div className="text-sm text-neutral-700 space-y-1">
          {tank.current_beer_name && (
            <p>{tank.current_beer_name}{pocatek ? ` · výstav ${hl(pocatek)}` : ''}</p>
          )}
          <p>
            Podle zápisů je v tanku:{' '}
            <span className="font-bold text-neutral-900 tabular-nums" data-testid="oprava-appka">{litryCesky(ocekavany)}</span>
            <span className="text-neutral-500"> ({hl(ocekavany)})</span>
          </p>
          {dosud && <p className="text-xs text-neutral-600" data-testid="oprava-dosud">V tomhle cyklu už: {dosud}</p>}
        </div>

        <Field label="Skutečně v tanku (l)" hint="Jde i výpočet, třeba 3700-120.">
          <PoleSVypoctem
            value={skutecny}
            onZmena={setSkutecny}
            id="oprava-skutecne"
            ariaLabel="Skutečně v tanku v litrech"
            placeholder={`např. ${Math.max(0, Math.round(ocekavany - 20))}`}
            className="input w-full tabular-nums"
            obalClassName="relative block w-full min-w-0"
          />
        </Field>

        {kontrola && !kontrola.ok && (
          <p className="text-sm font-bold text-rose-700" role="alert">{kontrola.chyba}</p>
        )}
        {litry !== null && (
          <p
            data-testid="oprava-nahled"
            className={`text-sm font-bold ${bezeZmeny ? 'text-neutral-600' : litry < ocekavany ? 'text-rose-700' : 'text-sky-800'}`}
          >
            {popisRozdilu(ocekavany, litry, pocatek)}
          </p>
        )}

        <Field label="Poznámka (nepovinné)">
          <input
            className="input w-full"
            aria-label="Poznámka k opravě objemu"
            value={poznamka}
            maxLength={500}
            onChange={(e) => setPoznamka(e.target.value)}
            placeholder="např. změřeno stavoznakem, kvasnice na dně"
          />
        </Field>

        {cekaji > 0 && (
          <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="alert" data-testid="oprava-fronta">
            <AlertTriangle className="ikona-text" /> V tomhle telefonu {cekaji === 1 ? 'čeká 1 neodeslaný odečet' : `čekají ${cekaji} neodeslané odečty`} z {tank.label} (stáčení bez signálu).
            Oprav objem, až se odešlou — appka je pošle sama, jakmile bude signál. Jinak by se pivo odečetlo dvakrát.
            Přehled: Audit → Nedokončené odečty z tanků.
          </p>
        )}
        {bezSignalu && cekaji === 0 && (
          <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="alert">
            <AlertTriangle className="ikona-text" /> Bez signálu se oprava neuloží — počítá se od čísla v appce, a to musí platit. Ulož ji, až budeš mít signál.
          </p>
        )}
        {chyba && (
          <p className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded px-3 py-2" role="alert" data-testid="oprava-chyba">{chyba}</p>
        )}

        <p className="text-xs text-neutral-500">
          Rozdíl se zapíše jako výtrata tanku (kdo a kdy) a ukáže se na kartě tanku a v záložce Ztráty.
          Stav tanku se nastaví na skutečný objem.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={onClose}>Zrušit</button>
          <button type="button" className="btn-primary" disabled={!lzeUlozit} onClick={uloz}>
            {busy ? 'Ukládám…' : 'Uložit opravu'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
