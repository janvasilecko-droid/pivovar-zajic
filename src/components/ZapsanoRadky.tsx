// 📝 „Zapsáno" — rozepsané řádky výdeje pod dlaždicemi, každý s přepínačem „vrátit na sklad".
// Seznam byl dřív přímo v ProdejnaScreen jen ke čtení (úprava se dělá klepnutím na dlaždici).
// Od 7. 12. 2026 má každý řádek vlastní přepínač ↩ (lib/vraceniRadku.ts): vrácený řádek je
// modrý, s mínusem před počtem — ať je na první pohled vidět, co se vrací a co fasuje.
import { beerBg, beerName, formatPackageLabel, type Beer, type Package } from '../lib/supabase';
import { vraci, type RadekVydeje } from '../lib/vraceniRadku';
import { PrepinacVraceni } from './PrepinacVraceni';

type Props = {
  /** Všechny řádky formuláře (i prázdné) — `index` v `onPrepni` je pozice v tomhle poli. */
  radky: (RadekVydeje & { who?: string })[];
  beers: Beer[];
  packages: Package[];
  /** Ukázat u řádku, komu se fasuje (Personál). */
  zobrazKdo: boolean;
  onPrepni: (index: number) => void;
};

export function ZapsanoRadky({ radky, beers, packages, zobrazKdo, onPrepni }: Props) {
  const zapsane = radky.map((r, index) => ({ r, index })).filter(({ r }) => r.pkgId && Number(r.qty) > 0);
  if (zapsane.length === 0) return null;
  return (
    <div className="rounded border border-neutral-200 bg-white p-3 space-y-1.5 mb-4">
      <div className="text-[11px] font-black uppercase tracking-wider text-neutral-500 mb-1">Zapsáno</div>
      <p className="text-[11px] font-medium text-neutral-600 mb-1">„↩ Vrátit“ u řádku = vrátí se na sklad místo fasování.</p>
      {zapsane.map(({ r, index }) => {
        const beer = beers.find((b) => b.id === r.beerId);
        const pkg = packages.find((p) => p.id === r.pkgId);
        const vrat = vraci(r);
        return (
          <div
            key={index}
            data-vraceni={vrat ? 'ano' : 'ne'}
            className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold py-1.5 border-b border-neutral-100 last:border-0 ${vrat ? 'bg-sky-50 text-sky-900 px-2 rounded' : 'text-neutral-800'}`}
          >
            {/* Název se láme, nikdy se neřeže: velikost obalu je to, podle čeho se řádky rozlišují. Přepínač
                je na telefonu vždy na druhém řádku (vpravo) — všechny řádky vypadají stejně; od šířky „sm" sedí vedle počtu. */}
            <span className="flex flex-1 min-w-[10rem] items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20" style={{ backgroundColor: beerBg(beer) }} />
              <span className="min-w-0 break-words">{beerName(beer)} {pkg ? `· ${formatPackageLabel(pkg.label)}` : ''}</span>
              {zobrazKdo && r.who && <span className="text-neutral-600 font-medium shrink-0">· {r.who}</span>}
            </span>
            <span className={`shrink-0 font-black ${vrat ? 'text-sky-900' : 'text-emerald-700'}`}>{vrat ? '−' : ''}{r.qty} ks</span>
            <span className="flex w-full shrink-0 justify-end sm:ml-auto sm:w-auto">
              <PrepinacVraceni vraci={vrat} onPrepni={() => onPrepni(index)} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
