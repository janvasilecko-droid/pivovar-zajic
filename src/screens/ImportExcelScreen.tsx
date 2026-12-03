// 📥 Načíst z Excelu — jedno místo pro všechny excelové sešity, do kterých
// kolega zapisuje mimo appku (evidence HP Kynšperk na Google Disku, viz
// StáčeníLahví). Karty odpovídají souborům v té složce; každá dostane
// vlastní import, jakmile appka pozná přesný tvar sešitu (zatím jen jeden).
//
// Nic se tu nedomýšlí: dokud appka tvar souboru nezná, karta řekne, co
// pro import ještě potřebuje, místo aby tvářila funkčnost, která není.
import { lazy, Suspense, useEffect, useState } from 'react';
import { BarChart3, FileSpreadsheet, type LucideIcon } from 'lucide-react';
import { Beer, Package, supabase } from '../lib/supabase';
import { oznam } from '../lib/toast';
import { useAuth } from '../lib/auth';
import { isAdminEmail } from '../lib/config';

const ImportStaceniLahviExcel = lazy(() => import('../components/ImportStaceniLahviExcel'));
// 📚 Starší data z tabulek do statistik (do 30. 6. 2026) — jen správce (2. 12. 2026).
const ArchivTabulekNahrani = lazy(() => import('../components/ArchivTabulekNahrani'));
// Jména odběratelů z tabulky objednávek → odběratelé v appce (3. 12. 2026).
const ArchivOdberateleOkno = lazy(() => import('../components/ArchivOdberateleOkno'));

type SouborExcelu = {
  id: string;
  nazev: string;
  popis: string;
  pripraveno: boolean;
};

/** Soubory ve sdílené složce „Evidence HP Kynšperk" — kolega do nich píše mimo appku. */
const SOUBORY: SouborExcelu[] = [
  { id: 'stac_lahve', nazev: 'Stáčení lahví', popis: 'Kolik sudů se spotřebovalo a kolik lahví se z nich stočilo.', pripraveno: true },
  { id: 'stac_keg', nazev: 'Stáčení KEG', popis: 'Stáčení piva ze sklepa do sudů.', pripraveno: false },
  { id: 'fasovani', nazev: 'Fasování', popis: 'Výdej ze skladu — prodejna a personál.', pripraveno: false },
  { id: 'inventura', nazev: 'Inventura', popis: 'Měsíční inventurní zápisy.', pripraveno: false },
  { id: 'odber_personal', nazev: 'Odběr personál', popis: 'Co si vzal personál mimo prodejnu.', pripraveno: false },
  { id: 'rezani', nazev: 'Řezání', popis: 'Míchání/řezání šarží piva.', pripraveno: false },
  { id: 'vydej_obj', nazev: 'Výdej objednávek', popis: 'Výdej zboží podle objednávek odběratelů.', pripraveno: false },
  { id: 'vzorky_promo', nazev: 'Vzorky a promo', popis: 'Vzorky a promo výdej.', pripraveno: false },
];

function Karta({ ikona: Ikona, soubor, onOtevrit }: { ikona: LucideIcon; soubor: SouborExcelu; onOtevrit: () => void }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-3 sm:p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Ikona className="w-5 h-5 mt-0.5 text-neutral-500 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-bold text-neutral-900">{soubor.nazev}</h2>
            {!soubor.pripraveno && (
              <span className="text-udaj font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                Zatím nepřipraveno
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-600">{soubor.popis}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onOtevrit}
        className={soubor.pripraveno ? 'btn-primary w-full min-h-[44px]' : 'btn-ghost w-full min-h-[44px]'}
      >
        {soubor.pripraveno ? 'Nahrát soubor' : 'Zatím nepřipraveno'}
      </button>
    </section>
  );
}

export default function ImportExcelScreen() {
  const [otevrenoStaceniLahvi, setOtevrenoStaceniLahvi] = useState(false);
  const [otevrenArchiv, setOtevrenArchiv] = useState(false);
  const [otevreniOdberatele, setOtevreniOdberatele] = useState(false);
  const { profile, user } = useAuth();
  // Kartu vidí správce; databáze nahrání pustí stejně jen roli „admin".
  const jeSpravce = profile?.role === 'admin' || isAdminEmail(user?.email);
  const [beers, setBeers] = useState<Beer[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);

  useEffect(() => {
    if (!otevrenoStaceniLahvi || beers.length) return;
    void Promise.all([
      supabase.from('beers').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('packages').select('*').order('sort_order'),
    ]).then(([b, p]) => {
      setBeers((b.data ?? []) as Beer[]);
      setPackages((p.data ?? []) as Package[]);
    });
  }, [otevrenoStaceniLahvi, beers.length]);

  function otevri(soubor: SouborExcelu) {
    if (!soubor.pripraveno) {
      oznam(`„${soubor.nazev}" appka zatím neumí — pošli ukázku téhle tabulky (pár řádků se záhlavím) a doplním import, přesně jako u Stáčení lahví.`);
      return;
    }
    if (soubor.id === 'stac_lahve') setOtevrenoStaceniLahvi(true);
  }

  return (
    <div className="max-w-4xl mx-auto p-3 sm:p-4 space-y-4">
      <p className="text-popisek font-semibold text-neutral-500 px-1">
        Excelové sešity, do kterých kolega zapisuje mimo appku — appka je umí nahrát a zapsat, každý svým vlastním importem.
      </p>

      {jeSpravce && (
        <section className="rounded-xl border-2 border-amber-300 bg-amber-50/40 p-3 sm:p-4 space-y-3" data-testid="karta-archiv">
          <div className="flex items-start gap-2">
            <BarChart3 className="w-5 h-5 mt-0.5 text-amber-700 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="font-bold text-neutral-900">Starší data do statistik (do 30. 6. 2026)</h2>
              <p className="text-xs text-neutral-600">
                Stáčení KEG, Řezání, Stáčení lahví, Fasování prodejna a Výdej objednávek z Disku — jen do statistik a grafů,
                do provozních dat se nic nezapíše. Od července jsou data v appce.
              </p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => setOtevrenArchiv(true)} className="btn-primary w-full min-h-[44px]">
              Nahrát tabulky
            </button>
            <button type="button" onClick={() => setOtevreniOdberatele(true)} className="btn-secondary w-full min-h-[44px]">
              Odběratelé z tabulek
            </button>
          </div>
          <p className="text-xs text-neutral-600">
            Jména odběratelů v tabulce objednávek jsou psaná rukou. Appka je přiřadí k odběratelům v appce — stejné jméno
            sama, ostatní navrhne a potvrdíš ty. Do žebříčku odběratelů jdou jen přiřazená jména.
          </p>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {SOUBORY.map((s) => (
          <Karta key={s.id} ikona={FileSpreadsheet} soubor={s} onOtevrit={() => otevri(s)} />
        ))}
      </div>

      <Suspense fallback={null}>
        {otevrenArchiv && <ArchivTabulekNahrani open={otevrenArchiv} onClose={() => setOtevrenArchiv(false)} />}
        {otevreniOdberatele && <ArchivOdberateleOkno open={otevreniOdberatele} onClose={() => setOtevreniOdberatele(false)} />}
        {otevrenoStaceniLahvi && (
          <ImportStaceniLahviExcel
            open={otevrenoStaceniLahvi}
            onClose={() => setOtevrenoStaceniLahvi(false)}
            beers={beers}
            packages={packages}
            onImported={() => {}}
          />
        )}
      </Suspense>
    </div>
  );
}
