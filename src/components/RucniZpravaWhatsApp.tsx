// ✍️ Okno „Vložit zprávu ručně“ — náhradní cesta pro objednávky z WhatsAppu,
// když most nejede. Logika a důvody: src/lib/rucniZpravaWhatsApp.ts.
import { useState } from 'react';
import { Field, Modal } from './ui';
import type { WhatsAppSender } from '../lib/whatsappApi';
import { datetimeLocal, vlozRucniZpravu } from '../lib/rucniZpravaWhatsApp';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Povolení odesílatelé — zpráva od jiného by se do fronty nedostala. */
  odesilatele: WhatsAppSender[];
  /** Zpráva je ve frontě (zavolá se po úspěšném uložení). */
  onVlozeno: () => void;
};

export function RucniZpravaWhatsApp({ open, onClose, odesilatele, onVlozeno }: Props) {
  const [odesilatel, setOdesilatel] = useState(odesilatele.length === 1 ? odesilatele[0].sender_name : '');
  const [kdoPsal, setKdoPsal] = useState('');
  const [text, setText] = useState('');
  const [kdy, setKdy] = useState(() => datetimeLocal(new Date()));
  const [chyba, setChyba] = useState<string | null>(null);
  const [ukladam, setUkladam] = useState(false);

  async function ulozit() {
    setUkladam(true);
    setChyba(null);
    try {
      const v = await vlozRucniZpravu({ odesilatel, kdoPsal, text, kdy });
      if (!v.ok) {
        setChyba(v.chyba);
        return;
      }
      setText('');
      setKdoPsal('');
      onVlozeno();
    } finally {
      setUkladam(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Vložit zprávu z WhatsAppu ručně">
      <div className="space-y-4">
        <p className="text-sm text-neutral-700">
          Když WhatsApp do appky nechodí, zkopíruj zprávu v WhatsAppu (podrž ji → Kopírovat) a vlož ji sem.
          Přečte se a zkontroluje stejně jako zpráva, která přišla sama.
        </p>
        {odesilatele.length > 0 ? (
          <Field label="Od koho" hint="Skupina nebo odesílatel ze seznamu povolených.">
            <select className="input" value={odesilatel} onChange={(e) => setOdesilatel(e.target.value)} aria-label="Od koho">
              <option value="">— vyber —</option>
              {odesilatele.map((s) => (
                <option key={s.id} value={s.sender_name}>{s.sender_name}</option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Od koho" hint="Jméno odesílatele nebo skupiny, jak je v WhatsAppu.">
            <input className="input" value={odesilatel} onChange={(e) => setOdesilatel(e.target.value)} aria-label="Od koho" />
          </Field>
        )}
        <Field label="Kdo psal (nepovinné)" hint="U skupiny jméno toho, kdo zprávu napsal — pomáhá poznat odběratele.">
          <input className="input" value={kdoPsal} onChange={(e) => setKdoPsal(e.target.value)} aria-label="Kdo psal" />
        </Field>
        <Field label="Text zprávy">
          <textarea className="input min-h-[140px]" value={text} onChange={(e) => setText(e.target.value)} aria-label="Text zprávy" />
        </Field>
        <Field label="Kdy zpráva přišla" hint="Podle toho se počítá „zítra“, „v pátek“ a podobně.">
          <input type="datetime-local" className="input" value={kdy} onChange={(e) => setKdy(e.target.value)} aria-label="Kdy zpráva přišla" />
        </Field>
        {chyba && <div role="alert" className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded p-2">{chyba}</div>}
        <div className="lista-akci">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={ukladam}>Zrušit</button>
          <button type="button" className="btn-primary" onClick={ulozit} disabled={ukladam}>
            {ukladam ? 'Ukládám…' : 'Vložit zprávu'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
