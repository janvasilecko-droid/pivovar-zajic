// 📦 Karta jedné objednávky v přehledu — část obrazovky Objednávky.

import { rozdelSudyLahve } from '../../lib/sudyLahve';
import { DvaSloupcePolozek } from '../DvaSloupcePolozek';
import { poradiPolozekObjednavky } from '../../lib/poradiPolozek';
import { MaleSudyRadek, tridaRadkuSudu } from '../MaleSudyVolne';
import { AlertTriangle, Ban, Beer as BeerIcon, Calendar, Check, CheckCircle2, Hourglass, MapPin, MessageCircle, NotebookPen, Pencil, Phone, RotateCcw, Split, Trash2, Truck, Undo2, Droplet } from 'lucide-react';
import { Beer, Package, Place, beerBg, formatPackageLabel } from '../../lib/supabase';

import { schodkyObjednavky } from '../../lib/tydenniZbytek';
import { bezSuduOdberatele, doSuduOdberatelePolozky } from '../../lib/vlastniSudy';
import type {  } from '../../lib/stockLedger';

import { DAYS } from '../../lib/shared';

import type {  } from '../../lib/tankUZapisu';

import { shareOrderToWhatsApp } from '../../lib/whatsapp';

import { StitekStavu } from '../StitekStavu';
import { jeVyrizena, terminZavozu, popisekVyjezdu } from '../../lib/stavyObjednavek';
import { businessDateISO } from '../../lib/businessDate';
import { vracenoPodleObjednavky } from '../../lib/vraceniZObjednavky';
import { maViceMist, mistaOdberatele, mistoObjednavky, nazevHlavnihoMista } from '../../lib/mistaZavozu';

import { type Order, type OrderItem, dayColor, getTapNameForOrder } from './spolecne';
import { IkonaBezZavozu, StitekBezZavozu, jeBezZavozu } from './BezZavozu';

export function OrderCard({ o, items, stockRemainingForOrder, nadPocetMalychSudu, sudyPoPolozce, selected, onToggleSelect, onClick, onToggleFlag, onToggleItemFlag, onUpdateDeliveryDay, onUpdateZavoz, onPrepniBezZavozu, onSetStatus, onDelete, onEdit, onSplit, onVratitPivo, vracenoZaznamy, beers, packages, places, activeBeerId, activePackageId, itemMatchesFilter }: {
  o: Order; items: OrderItem[];
  /**
   * Zbytek skladu ke konci týdne PRO TUHLE KONKRÉTNÍ objednávku — objednávky
   * stejného týdne na stejné pivo+obal soutěží o sklad podle dne dovozu (viz
   * zbytekPodleObjednavek v lib/tydenniZbytek.ts), takže dvě různé objednávky
   * mohou pro stejné pivo+obal dostat různý zbytek.
   */
  stockRemainingForOrder: (o: Order) => Map<string, number>;
  /** Kusy položek nad naklikaný počet malých sudů (id položky → kusy), lib/maleSudy.ts. */
  nadPocetMalychSudu?: Map<string, number>;
  /** Přidělení malých sudů po položce — zelená / oranžová / červená. */
  sudyPoPolozce?: Map<string, { kryto: number; chybi: number }>;
  selected: boolean; onToggleSelect: () => void; onClick: () => void;
  onToggleFlag: (o: Order, key: 'is_prepared' | 'is_packaged' | 'is_delivered') => void;
  onToggleItemFlag: (o: Order, it: OrderItem, key: 'is_bottled' | 'is_prepared') => void;
  onUpdateDeliveryDay: (o: Order, day: string) => void;
  /** 1. / 2. závoz (29. 9. 2026: „dej ten druhý závoz i na objednávkách"). */
  onUpdateZavoz?: (o: Order, cislo: number) => void;
  /**
   * Přepne „bez závozu" u hotové objednávky — tlačítko „Bez" v řádku Závoz
   * (23. 11. 2026). Bez něj se tlačítko neukáže; štítek se ukazuje vždy.
   */
  onPrepniBezZavozu?: (o: Order) => void;
  onSetStatus: (o: Order, status: string) => void;
  onDelete: (id: string) => void;
  onEdit: (o: Order) => void;
  /** Rozdělit na dva odběratele (viz SplitOrderModal) — jen když má aspoň 2 položky. */
  onSplit: (o: Order) => void;
  /** „Vrátit pivo" — otevře VratitPivoModal pro tuhle objednávku (viz Orders.tsx). */
  onVratitPivo?: (o: Order) => void;
  /** Řádky inventory_adjustments s order_id téhle objednávky — pro dopočet efektivního množství. */
  vracenoZaznamy?: { beer_id: string | null; package_id: string | null; quantity: number }[];
  beers: Beer[];
  packages: Package[];
  places: Place[];
  activeBeerId?: string | null;
  activePackageId?: string | null;
  /**
   * Filtr obalu/piva/druhu z Přehledu (viz matchesItemFilters u Orders).
   * Objednávka se zobrazuje celá, jakmile filtru vyhoví JEDEN její řádek
   * (viz searchedFiltered) — bez tohohle by ale karta pořád vypisovala i
   * ty řádky, které filtru nevyhovují. Z provozu 9. 9. 2026: „dal jsem
   * filtr na sudy KEG a stejně tam vidím objednávky na PET 1l" — objednávka
   * měla sudy i petky dohromady, karta ukázala obojí.
   * `undefined` = žádný filtr aktivní, zobrazí se úplně všechno jako dřív.
   * (Převzato z nesloučeného PR #37.)
   */
  itemMatchesFilter?: (item: OrderItem) => boolean;
}) {

  const total = items.reduce((s, i) => s + Number(i.quantity), 0);
  // 🚚❌ Bez závozu (lib/bezZavozu.ts) — odběratel si bere pivo sám. Do 23. 11.
  // 2026 karta ukazovala auto a den jako u každé jiné objednávky a nešlo to poznat.
  const bezZavozu = jeBezZavozu(o);
  // ⚠️ CO TENHLE ODZNAK VLASTNĚ MĚŘÍ. Ne „na tuhle objednávku nemám pivo",
  // ale „tahle kombinace piva a obalu je ke konci týdne závozu v mínusu" —
  // počítá se ze skladové knihy přes VŠECHNY pohyby toho týdne. Proto se
  // ukáže na každé objednávce, která tu kombinaci obsahuje.
  //
  // U objednávky, která už fyzicky odjela, to nedává smysl a mate to:
  // z provozu přišlo „stočil jsem 4×30, a u objednávky mi to píše, že
  // 4×30 chybí" — u objednávky se stavem Zavezeno. To pivo už je pryč,
  // varovat u ní o nedostatku je rada, kterou nejde uposlechnout.
  const odbaveno = o.is_delivered || jeVyrizena(o.status) || o.status === 'storno';
  // Schodek se posuzuje podle PIVA A OBALU: chybějící sudy nevykryjí lahve,
  // i když je v nich totéž pivo (viz lib/tydenniZbytek.ts).
  const remaining = stockRemainingForOrder(o);
  // Obal patří do popisku: schodek se počítá po pivu A obalu, takže bez něj by
  // dvě velikosti téhož piva vypadaly jako tentýž údaj napsaný dvakrát.
  const jehoSudy = doSuduOdberatelePolozky(o.place_name, items, packages, o.note);
  const uniqueDeficits = (odbaveno ? [] : schodkyObjednavky(bezSuduOdberatele(o.place_name, items, packages, o.note), remaining)).map((s) => {
    const obal = packages.find((p) => p.id === s.package_id);
    return {
      name: obal ? `${s.beer_name} ${formatPackageLabel(obal.label)}` : s.beer_name,
      missing: s.chybi,
    };
  });
  
  const nadMale = items
    .filter((it) => (nadPocetMalychSudu?.get(it.id) ?? 0) > 0)
    .map((it) => {
      const obal = packages.find((p) => p.id === it.package_id);
      return { name: `${it.beer_name ?? ''} ${obal ? formatPackageLabel(obal.label) : it.package_label ?? ''}`.trim(), nad: nadPocetMalychSudu!.get(it.id)! };
    });

  // Seřadit položky podle piv a velikosti obalu, jako všude v aplikaci
  // (pořadí z katalogu, viz lib/poradiPolozek.ts).
  const sortedItems = poradiPolozekObjednavky(items, packages, beers);

  // Karta se ukazuje celá, jakmile filtru vyhoví JEDEN řádek — řádky, které
  // nevyhovují, se ale v seznamu nezobrazují (viz itemMatchesFilter výše).
  // `total` a `uniqueDeficits` výš záměrně počítají se VŠEMI položkami
  // objednávky — je to skutečný stav objednávky, ne stav po filtru.
  const viditelnePolozky = itemMatchesFilter ? sortedItems.filter(itemMatchesFilter) : sortedItems;
  const skrytoFiltrem = sortedItems.length - viditelnePolozky.length;

  // ↩️ Vrácené kusy po (pivo, obal) — položky objednávky se NEMĚNÍ (svědectví
  // o tom, co se doopravdy zavezlo), jen se u nich dopočítá efektivní počet.
  // Z provozu 21. 9. 2026: „obednavka zustane stejna ale pribude radek kde
  // bude vraceny pivo... bude tam napsano ze se pocita 4x30 a 1x30 vraceno."
  const jizVraceno = vracenoZaznamy?.length ? vracenoPodleObjednavky(vracenoZaznamy) : null;

  return (
    <div
      className={`card-hover p-2.5 cursor-pointer relative overflow-hidden transition-all border-2 bg-white border-neutral-200 ${selected ? 'ring-2 ring-primary-500' : ''}`}
      onClick={onClick}
    >
      {bezZavozu ? (
        <div data-testid="prouzek-bez-zavozu" className="absolute left-0 top-0 bottom-0 w-1 bg-neutral-900" />
      ) : dayColor(o.delivery_day) && (
        <div className={`absolute left-0 top-0 bottom-0 w-1 ${dayColor(o.delivery_day)!.bar}`} />
      )}
      <div className="flex flex-col gap-1.5 pl-1.5">
        {/* Řádek 1: checkbox + název odběratele. Nic jiného — jméno se nesmí
            zkracovat, je to první věc, podle které se objednávka pozná. */}
        <div className="flex items-start gap-1.5 min-w-0">
          <input type="checkbox" checked={selected} onClick={(e) => e.stopPropagation()} onChange={onToggleSelect}
            className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 accent-amber-500 shrink-0 mt-0.5" />
          <span className="font-display font-black text-sm sm:text-base text-neutral-800 break-words min-w-0 flex-1">
            {/* o.place_name je denormalizovaná kopie jména odběratele — u pár
                objednávek (podle zdroje vzniku) zůstala prázdná i když
                place_id na skutečného odběratele ukazuje. Dřív se v takovém
                případě nezobrazilo vůbec nic (jen "—" pro NULL, ale prázdný
                řetězec `?? '—'` nechytí), takže šlo omylem přehlídnout, kdo
                objednávku vlastně zadal. Teď se jako záloha dohledá podle
                place_id v katalogu odběratelů. */}
            {(o.place_name && o.place_name.trim())
              || (o.place_id && places.find((p) => p.id === o.place_id)?.name)
              || '—'}
          </span>
        </div>

        {/* Řádek 2: štítky (výčep, stav, termíny) a akce. Dřív stály na jedné
            řádce s názvem odběratele — všechny mají shrink-0, takže na telefonu
            ukrojily celou šířku a z „Louka" zbylo „L…". */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {(() => { const tn = getTapNameForOrder(o.id); return tn ? (
            <span title={`Rezervace výčepu: ${tn}`} className="chip bg-violet-600 text-white font-black shrink-0 flex items-center gap-1">
              <BeerIcon className="ikona-text" /> {tn}
            </span>
          ) : null; })()}
          <StitekStavu status={o.status} tridy="font-black shrink-0" />
          {o.delivery_date && (
            <span className="chip bg-amber-700 text-white font-black shadow-2xs shrink-0 flex items-center gap-1" title="Datum akce / závozu">
              <Calendar size={12} /> {new Date(o.delivery_date).toLocaleDateString('cs-CZ')}
            </span>
          )}
          {/* Bez závozu: na místě dne s autem černý štítek. Kdy si odběratel pivo
              bere, říká datum vedle. */}
          {bezZavozu ? <StitekBezZavozu /> : o.delivery_day && (
            <span data-testid="stitek-dne-zavozu" className={`text-lg font-black leading-none px-2 py-1 rounded shrink-0 flex items-center gap-1 ${dayColor(o.delivery_day)!.chip}`}>
              <Truck size={18} /> {DAYS.find((d) => d.v === o.delivery_day)?.label ?? o.delivery_day}
            </span>
          )}
          {/* 📍 Kam se veze — jen u odběratele s víc místy závozu (Radek: Praha / Hradec).
              Nevybrané místo je vidět, ať se dá doplnit dřív, než se podle něj naviguje Rozvoz. */}
          {(() => {
            const odberatel = places.find((p) => p.id === o.place_id);
            if (!maViceMist(odberatel)) return null;
            const cil = mistoObjednavky(o, odberatel);
            const moznosti = [nazevHlavnihoMista(odberatel), ...mistaOdberatele(odberatel).map((m) => m.nazev)].join(' / ');
            return cil.zvoleno ? (
              <span className="chip bg-white text-neutral-900 border border-neutral-300 font-black shrink-0 flex items-center gap-1" title="Kam se veze — mění se v Rozvozu nebo v detailu objednávky">
                <MapPin size={12} className="text-amber-700" /> {cil.nazev}
              </span>
            ) : (
              <span className="chip bg-amber-100 text-amber-950 border border-amber-300 font-black shrink-0 flex items-center gap-1" title="Kam se veze — vyber v Rozvozu nebo v detailu objednávky">
                <MapPin size={12} /> kam? {moznosti}
              </span>
            );
          })()}
          {(() => {
            const termin = terminZavozu(o, businessDateISO());
            if (termin === 'po_terminu') return (
              <span className="text-lg font-black leading-none text-rose-800 bg-rose-100 border border-rose-300 rounded px-2 py-1 shrink-0">
                po termínu
              </span>
            );
            // V den závozu „závoz dnes“, ne „po termínu“ (5. 11. 2026).
            if (termin === 'dnes') return (
              <span className="text-lg font-black leading-none text-amber-900 bg-amber-100 border border-amber-300 rounded px-2 py-1 shrink-0">
                {bezZavozu ? 'odběr dnes' : 'závoz dnes'}
              </span>
            );
            return null;
          })()}
          <span className="text-udaj font-bold text-neutral-500 bg-white/80 border border-neutral-200 rounded-md px-1.5 py-0.5 shadow-2xs shrink-0 flex items-center gap-1" title="Datum zadání">
            <Calendar size={12} /> {new Date(o.order_date).toLocaleDateString('cs-CZ')}
          </span>
          <div className="ml-auto flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            {/* Připraveno: stejný formát jako akce dole — ikona 32×32,
                stav nese barva (zelená = připraveno, bílá = čeká). */}
            <button
              onClick={() => onToggleFlag(o, 'is_prepared')}
              className={`btn-ikona ${
                o.is_prepared
                  ? 'bg-emerald-700 text-white border border-emerald-700'
                  : 'bg-white text-neutral-800 border border-neutral-300 hover:bg-emerald-50'
              }`}
              title={o.is_prepared ? 'Připraveno — klepnutím zrušit' : 'Označit jako připraveno'}
              aria-label={o.is_prepared ? 'Připraveno' : 'Označit jako připraveno'}
            >
              {o.is_prepared ? <Check size={14} /> : <Hourglass size={14} />}
            </button>
          </div>
        </div>

        {/* Řádek 2: položky jako SEZNAM, ne jako rámečky.
            Rámečky (chipy) se na telefonu lámaly doprostřed řádku a čtyři
            piva vypadala jako jedna dlouhá věta. Seznam se čte shora dolů
            a hlavně: je v něm místo na odškrtnutí.

            Dvě zaškrtávátka u každé položky — stočeno (kapka) a připraveno
            (fajfka). Jsou to tytéž sloupce, které odškrtává Závoz, takže se
            to propíše na obě strany a jde to odškrtnout i zpátky. Schválně
            bez popisků: v přehledu jde o rychlé přejetí očima, ne o čtení. */}
        {viditelnePolozky.length > 0 && (
          <div className="space-y-0.5" onClick={(e) => e.stopPropagation()}>
            {skrytoFiltrem > 0 && (
              <div className="text-udaj font-bold text-neutral-600 px-1.5 py-0.5">
                Filtr schoval {skrytoFiltrem} {skrytoFiltrem === 1 ? 'položku' : skrytoFiltrem < 5 ? 'položky' : 'položek'}.
              </div>
            )}
            {/* Sudy vlevo, lahve vpravo (30. 10. 2026) — na telefonu je hned vidět, co jde do sudů a co do lahví. */}
            <DvaSloupcePolozek
              rozdeleni={rozdelSudyLahve(viditelnePolozky, packages)}
              klic={(i) => i.id}
              radek={(i) => {
              const beer = i.beer_id ? beers.find((b) => b.id === i.beer_id) : null;
              const isBeerMatch = !!(activeBeerId && i.beer_id === activeBeerId);
              const isPkgMatch = !!(activePackageId && i.package_id === activePackageId);
              const bothActive = !!(activeBeerId && activePackageId);
              const zvyrazneno = bothActive ? (isBeerMatch && isPkgMatch) : (isBeerMatch || isPkgMatch);
              // Malé sudy: část bez sudu oranžově, celé bez sudu červeně.
              const sudyPolozky = odbaveno ? undefined : sudyPoPolozce?.get(i.id);
              const vraceno = jizVraceno && i.beer_id && i.package_id
                ? (jizVraceno.get(`${i.beer_id}__${i.package_id}`) ?? 0)
                : 0;
              return (
                <div
                  key={i.id}
                  className={`rounded px-1 py-1 min-w-0 space-y-1 ${
                    zvyrazneno ? 'bg-violet-100 ring-1 ring-violet-400' : sudyPolozky ? `border ${tridaRadkuSudu(sudyPolozky, '')}` : ''
                  }`}
                >
                  {/* Úzký sloupec: nahoře pivo a obal, pod tím odškrtávátka a kusy (30. 10. 2026). */}
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    {beer && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs border border-black/20 vlastni-vyska"
                        style={{ backgroundColor: beerBg(beer) }}
                      />
                    )}
                    <span className={`font-black text-xs min-w-0 ${i.is_prepared ? 'text-neutral-500 line-through' : 'text-neutral-900'}`}>
                      {i.beer_name ?? '?'}
                    </span>
                    <span className="text-xs font-bold text-neutral-700 shrink-0">
                      {formatPackageLabel(i.package_label)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleItemFlag(o, i, 'is_bottled')}
                      title={i.is_bottled ? 'Stočeno — klepnutím zrušit' : 'Označit jako stočené'}
                      aria-label={i.is_bottled ? 'Stočeno' : 'Označit jako stočené'}
                      aria-pressed={!!i.is_bottled}
                      className={`w-6 h-6 shrink-0 grid place-items-center rounded border-2 transition ${
                        i.is_bottled
                          ? 'bg-amber-500 border-amber-600 text-neutral-950'
                          : 'bg-white border-neutral-400 text-neutral-600'
                      }`}
                    >
                      <Droplet size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleItemFlag(o, i, 'is_prepared')}
                      title={i.is_prepared ? 'Připraveno — klepnutím zrušit' : 'Označit jako připravené'}
                      aria-label={i.is_prepared ? 'Připraveno' : 'Označit jako připravené'}
                      aria-pressed={!!i.is_prepared}
                      className={`w-6 h-6 shrink-0 grid place-items-center rounded border-2 transition ${
                        i.is_prepared
                          ? 'bg-emerald-700 border-emerald-800 text-white'
                          : 'bg-white border-neutral-400 text-neutral-600'
                      }`}
                    >
                      <Check size={13} />
                    </button>
                    <span className="ml-auto text-xs font-black text-amber-900 bg-amber-100 rounded px-1.5 py-0.5 shrink-0 tabular-nums">
                      {i.quantity} ks
                    </span>
                    {vraceno > 0 && (
                      <span
                        className="text-udaj font-black text-sky-900 bg-sky-100 border border-sky-300 rounded px-1.5 py-0.5 shrink-0 tabular-nums"
                        title={`Vráceno ${vraceno} ks zpátky na sklad — u objednávky se teď počítá ${Math.max(0, i.quantity - vraceno)} ks.`}
                      >
                        ↩ počítá se {Math.max(0, i.quantity - vraceno)}, {vraceno} vráceno
                      </span>
                    )}
                    <MaleSudyRadek prideleni={sudyPolozky} obal={formatPackageLabel(i.package_label)} />
                  </div>
                </div>
              );
              }}
            />
          </div>
        )}

        {/* Řádek 3: souhrn + stav skladu */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <span className="text-[11px] font-black text-neutral-700 shrink-0">
            {items.length} položek · {total} ks
          </span>
          {/* Poznámka se zalamuje a ukáže CELÁ (dřív byla na jednom řádku a useklá). */}
          {o.note && <span className="text-udaj font-extrabold min-w-0 max-w-full whitespace-normal break-words text-neutral-900 bg-amber-100 border border-amber-300 rounded-md px-1.5 py-0.5"><NotebookPen className="ikona-text" /> {o.note}</span>}
          {(() => { const _ph = places.find(p => p.id === o.place_id)?.phone; return _ph ? (
            <a href={`tel:${_ph}`} className="text-udaj text-sky-700 font-bold flex items-center gap-0.5 hover:underline shrink-0">
              <Phone size={12} /> <span>{_ph}</span>
            </a>
          ) : null; })()}
          {/* emerald, ne violet — "zavezeno" je stejný stav jako "připraveno"
              o pár řádků níž a jinde v souboru (2504, 3487), jen tady byl
              omylem jinou barvou. Podle docs/jednotny-styl.md emerald =
              potvrzení hotového (Hotovo, Zavezeno, Schválit). */}
          {popisekVyjezdu(o) && (
            <span className={`text-sm font-black shrink-0 ${o.is_delivered ? 'text-emerald-800' : 'text-amber-900'}`}>
              {popisekVyjezdu(o)}
            </span>
          )}
        </div>

        {/* Řádek 3: sklad + připraveno + den + akce */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {/* 🛢️ Malé sudy nad počet (29. 9. 2026) — kolik kusů téhle objednávky
              se už do naklikaného počtu nevejde (Stáčení KEG → Malé sudy). */}
          {!odbaveno && nadMale.length > 0 && (
            <span
              className="flex items-center gap-1 text-udaj font-black text-rose-950 bg-rose-100 border border-rose-300 rounded-lg px-2 py-0.5 shadow-2xs"
              title="Malých sudů tohoto obalu je v otevřených objednávkách víc, než je naklikáno v Objednávky → Malé sudy. Sudy se přidělují od nejbližšího dovozu, v objednávce od nejsilnějšího piva."
            >
              <AlertTriangle size={12} />
              <span>Malé sudy nad počet: {nadMale.map((d) => `${d.name} ${d.nad} ks`).join(', ')}</span>
            </span>
          )}
          {uniqueDeficits.length > 0 ? (
            <span
              className="flex items-center gap-1 text-udaj font-black text-rose-950 bg-rose-100 border border-rose-300 rounded-lg px-2 py-0.5 shadow-2xs"
              title={'Ke konci týdne závozu je tahle kombinace piva a obalu ve skladu v mínusu — počítá se ze všech pohybů toho týdne, ne jen z téhle objednávky.'}
            >
              <AlertTriangle size={12} />
              <span>Ke konci týdne chybí: {uniqueDeficits.map((d) => `${d.name} ${d.missing} ks`).join(', ')}</span>
            </span>
          ) : odbaveno ? null : items.length > 0 ? (
            <>
              {jehoSudy.length < items.length && (
                <span className="flex items-center gap-1 text-udaj font-black text-emerald-950 bg-emerald-100 border border-emerald-300 rounded-lg px-2 py-0.5 shadow-2xs">
                  <CheckCircle2 size={12} />
                  <span>Vše skladem</span>
                </span>
              )}
              {jehoSudy.length > 0 && (
                <span
                  className="flex items-center gap-1 text-udaj font-black text-amber-950 bg-amber-100 border border-amber-300 rounded-lg px-2 py-0.5 shadow-2xs"
                  title="Tyhle sudy jsou odběratele — sklad pivovaru je neobsahuje. Pivo se do nich musí stočit a zapsat ve Stáčení KEG."
                >
                  <AlertTriangle size={12} />
                  <span>Do jeho sudů — zadej stáčení</span>
                </span>
              )}
            </>
          ) : null}
          {o.is_prepared && <span className="chip bg-emerald-700 text-white font-black shadow-2xs flex items-center gap-1"><Check size={12} /> Připr.</span>}

          <div className="flex items-center gap-1 ml-auto flex-wrap justify-end" onClick={(e) => e.stopPropagation()}>
            <span className="text-udaj font-extrabold text-neutral-900 shrink-0">Závoz:</span>
            {/* „Bez" = bez závozu. S dny tvoří jednu volbu: buď nejede, nebo jede
                v jeden z dnů. Přepnutí den ani datum nemění, takže se sklad nehýbe. */}
            {onPrepniBezZavozu && (
              <button
                type="button"
                data-testid="prepni-bez-zavozu"
                className={`${bezZavozu ? 'btn-den-bez' : 'btn-den'} flex items-center gap-1`}
                onClick={() => onPrepniBezZavozu(o)}
                aria-pressed={bezZavozu}
                aria-label={bezZavozu ? 'Bez závozu — klepnutím vrátit do závozu' : 'Označit bez závozu'}
                title={bezZavozu ? 'Bez závozu — klepnutím vrátit do závozu' : 'Označit bez závozu — odběratel si bere pivo sám'}
              >
                <IkonaBezZavozu size={12} /> Bez
              </button>
            )}
            {/* Jedno klepnutí místo rozklikávacího <select>u — pivovar rozváží
                jen v pracovní dny, proto jen 5 tlačítek (Po–Pá). Klepnutí na
                už vybraný den ho zase zruší. */}
            {DAYS.slice(0, 5).map((d) => (
              <button
                key={d.v}
                type="button"
                className={`btn-den ${!bezZavozu && o.delivery_day === d.v ? 'btn-den-aktivni' : ''}`}
                onClick={() => onUpdateDeliveryDay(o, !bezZavozu && o.delivery_day === d.v ? '' : d.v)}
                title={bezZavozu ? `Pojede závozem: ${d.label}` : o.delivery_day === d.v ? `Zrušit den závozu (${d.label})` : `Nastavit den závozu: ${d.label}`}
              >
                {d.label}
              </button>
            ))}
            {/* 1. / 2. závoz — jen když je sloupec v databázi (po migraci). */}
            {onUpdateZavoz && !bezZavozu && o.zavoz_cislo !== undefined && o.delivery_day && [1, 2].map((c) => (
              <button
                key={`z${c}`}
                type="button"
                className={`btn-den ${(o.zavoz_cislo ?? 1) === c ? 'btn-den-aktivni' : ''}`}
                onClick={() => onUpdateZavoz(o, c)}
                aria-pressed={(o.zavoz_cislo ?? 1) === c}
                title={`Pojede ${c}. závozem toho dne`}
              >
                {c}.z
              </button>
            ))}
            {/* 🔸 Akce jsou jen ikony (32×32), jednotně ve všech kartách —
                dřív měly texty (Upravit / WhatsApp / Duplik. / Zrušit /
                Smazat) a zalamovaly se přes celou šířku, takže na položky
                a ikony piv nad nimi zbývalo místo na jeden řádek. Význam
                nese barva a `title`/`aria-label`; ikona je 14 px, cíl 32. */}
            <button className="btn-ikona bg-amber-500 hover:bg-amber-400 text-neutral-950" onClick={() => onEdit(o)} title="Upravit objednávku" aria-label="Upravit objednávku">
              <Pencil size={14} />
            </button>
            <button className="btn-ikona bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300" onClick={() => shareOrderToWhatsApp(o, items)} title="Sdílet objednávku na WhatsApp" aria-label="Sdílet objednávku na WhatsApp">
              <MessageCircle size={14} />
            </button>
            {/* ↩️ Vrátit na sklad. Zadání 22. 9. 2026: „u objednávky přehled
                odstraň kopírovat objednávku, ale místo toho dej ikonu vrátit,
                po kliknutí můžu vybrané položky vrátit na sklad."
                Duplikování („Vytvořit stejnou objednávku znovu") tím z karty
                zmizelo; stejnou objednávku dál nabízí „To co posledně"
                v zadávání.
                POZOR na podmínku: do 22. 9. se tlačítko ukazovalo jen
                u objednávek s `is_delivered`, jenže ten příznak se v provozu
                skoro nepoužívá (195 z 219 objednávek zůstává „Nová“, viz
                poznámka „Zavezeno se nepoužívá") — tlačítko tak prakticky
                nebylo vidět a vrácení se nedalo zadat. Teď stačí, že
                objednávka má položky a není stornovaná. */}
            {onVratitPivo && items.length > 0 && o.status !== 'storno' && (
              <button
                className="btn-ikona bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300"
                onClick={() => onVratitPivo(o)}
                title="Vrátit vybrané položky z téhle objednávky zpátky na sklad"
                aria-label="Vrátit položky na sklad"
              >
                <Undo2 size={14} />
              </button>
            )}
            {items.length > 1 && (
              <button className="btn-ikona bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-300" onClick={() => onSplit(o)} title="Rozdělit na dva odběratele" aria-label="Rozdělit objednávku na dva odběratele"><Split size={14} /></button>
            )}
            {o.status !== 'storno' && (
              <button className="btn-ikona bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200" onClick={() => onSetStatus(o, 'storno')} title="Zrušit / stornovat objednávku" aria-label="Zrušit objednávku"><Ban size={14} /></button>
            )}
            {o.status === 'storno' && (
              <button className="btn-ikona bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200" onClick={() => onSetStatus(o, 'nova')} title="Obnovit objednávku" aria-label="Obnovit objednávku"><RotateCcw size={14} /></button>
            )}
            <button className="btn-ikona bg-rose-100 hover:bg-rose-200 text-rose-700 border border-rose-300" onClick={() => onDelete(o.id)} title="Smazat objednávku" aria-label="Smazat objednávku"><Trash2 size={14} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

