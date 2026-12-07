// ↩️ Stav „vrací se na sklad" u řádků výdeje (Fasování, Prodejna, Personál, Odpis) jako hák.
// ---------------------------------------------------------------------------
// Obrazovka ProdejnaScreen drží řádky formuláře (`entryRows`) a řádky z fotky po dnech
// (`fotoDny`); každý nese `vrat` (lib/vraceniRadku.ts, 7. 12. 2026). Tenhle hák k nim přidá
// směr „dalších řádků" a tři obslužné funkce — přepínač u řádku z formuláře, přepínač u řádku
// z fotky a zkratku „vrať všechny". Řádky samy zůstávají v obrazovce (ukládají se do konceptu).
import { useState, type Dispatch, type SetStateAction } from 'react';
import { nastavVsem, prepniRadek, vsechnyVraci, type RadekVydeje } from './vraceniRadku';

export function useVraceniRadku<E extends RadekVydeje, F extends RadekVydeje>(
  entryRows: E[],
  setEntryRows: Dispatch<SetStateAction<E[]>>,
  fotoDny: F[],
  setFotoDny: Dispatch<SetStateAction<F[]>>,
) {
  // Směr, který dostanou další řádky, dokud žádný není zapsaný („zaškrtnuto napřed").
  const [vraceni, setVraceni] = useState(false);
  /** Vracejí se všechny zapsané řádky? Bez zapsaného řádku platí směr pro další. */
  const vraceniVse = vsechnyVraci([...entryRows, ...fotoDny], vraceni);

  // Po každé změně se směr dalších řádků srovná s tím, co je vidět: vrací se všechno, nebo ne.
  function prepniVraceniRadku(index: number) {
    const dalsi = prepniRadek(entryRows, index);
    setEntryRows(dalsi);
    setVraceni(vsechnyVraci([...dalsi, ...fotoDny], vraceni));
  }
  function prepniVraceniFota(index: number) {
    const dalsi = prepniRadek(fotoDny, index);
    setFotoDny(dalsi);
    setVraceni(vsechnyVraci([...entryRows, ...dalsi], vraceni));
  }
  function nastavVraceniVsem(vrat: boolean) {
    setVraceni(vrat);
    setEntryRows((rs) => nastavVsem(rs, vrat));
    setFotoDny((rs) => nastavVsem(rs, vrat));
  }

  return { setVraceni, vraceniVse, prepniVraceniRadku, prepniVraceniFota, nastavVraceniVsem };
}
