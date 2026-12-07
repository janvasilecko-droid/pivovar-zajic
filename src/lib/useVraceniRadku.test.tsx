// ↩️ Hák, který drží směr „dalších řádků" a obslužné funkce přepínačů (lib/useVraceniRadku.ts).
// Řádky samy drží obrazovka; tady se hlídá, že směr dalších řádků vždy odpovídá tomu, co je vidět.
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { useVraceniRadku } from './useVraceniRadku';
import type { RadekVydeje } from './vraceniRadku';

const r = (beerId: string, qty: string, vrat?: boolean): RadekVydeje => ({ beerId, pkgId: beerId ? 'p' : '', qty, ...(vrat === undefined ? {} : { vrat }) });

function pripoj(pocatek: { entry: RadekVydeje[]; foto?: RadekVydeje[] }) {
  return renderHook(() => {
    const [entry, setEntry] = useState<RadekVydeje[]>(pocatek.entry);
    const [foto, setFoto] = useState<RadekVydeje[]>(pocatek.foto ?? []);
    const h = useVraceniRadku(entry, setEntry, foto, setFoto);
    return { entry, foto, setEntry, setFoto, ...h };
  });
}
const smery = (rs: RadekVydeje[]) => rs.map((x) => x.vrat === true);

describe('useVraceniRadku', () => {
  it('bez zapsaného řádku platí směr pro další řádky: zaškrtnutí napřed ho nastaví', () => {
    const { result } = pripoj({ entry: [r('', ''), r('', '')] });
    expect(result.current.vraceniVse).toBe(false);
    act(() => result.current.nastavVraceniVsem(true));
    expect(result.current.vraceniVse).toBe(true);
    act(() => result.current.nastavVraceniVsem(false));
    expect(result.current.vraceniVse).toBe(false);
  });

  it('zkratka převrátí všechny řádky (i z fotky), přepínač jen jeden', () => {
    const { result } = pripoj({ entry: [r('a', '5', false), r('b', '3', false)], foto: [r('c', '2', false)] });
    act(() => result.current.nastavVraceniVsem(true));
    expect(smery(result.current.entry)).toEqual([true, true]);
    expect(smery(result.current.foto)).toEqual([true]);
    act(() => result.current.prepniVraceniRadku(0));
    expect(smery(result.current.entry)).toEqual([false, true]);
    expect(smery(result.current.foto)).toEqual([true]);
    act(() => result.current.prepniVraceniFota(0));
    expect(smery(result.current.foto)).toEqual([false]);
    expect(smery(result.current.entry)).toEqual([false, true]);
  });

  it('„vrací se všechno" se řídí tím, co je zapsané — i řádky z fotky, ne prázdné', () => {
    const { result } = pripoj({ entry: [r('a', '5', true), r('', '', false)], foto: [r('c', '2', true)] });
    expect(result.current.vraceniVse).toBe(true);
    act(() => result.current.prepniVraceniFota(0));
    expect(result.current.vraceniVse).toBe(false);
    act(() => result.current.prepniVraceniFota(0));
    expect(result.current.vraceniVse).toBe(true);
  });

  it('po přepnutí posledního fasovaného řádku na vrácení platí zkratka i pro další řádky', () => {
    const { result } = pripoj({ entry: [r('a', '5', true), r('b', '3', false)] });
    expect(result.current.vraceniVse).toBe(false);
    act(() => result.current.prepniVraceniRadku(1));
    expect(result.current.vraceniVse).toBe(true);
    // Když zapsané řádky zmizí, směr dalších zůstane ten poslední známý — vrací se.
    act(() => result.current.setVraceni(false));
    expect(result.current.vraceniVse).toBe(true);
  });

  // Zapsané řádky určují směr samy; „směr dalších řádků" se uplatní, až když žádný zapsaný není. Aby člověka
  // nepřekvapil, srovnává se po každém přepnutí s tím, co právě viděl — to se pozná, když řádky zmizí.
  describe('směr dalších řádků po přepnutí řádku', () => {
    const prazdne = () => [r('', '')];

    it('řádek z formuláře zpět na fasování: další řádky se fasují, i když zkratka byla zaškrtnutá', () => {
      const { result } = pripoj({ entry: [r('a', '5', false)] });
      act(() => result.current.nastavVraceniVsem(true));
      act(() => result.current.prepniVraceniRadku(0));
      act(() => result.current.setEntry(prazdne()));
      expect(result.current.vraceniVse).toBe(false);
    });

    it('řádek z formuláře: do „všechno se vrací" se počítají i řádky z fotky', () => {
      const { result } = pripoj({ entry: [r('a', '5', false)], foto: [r('c', '2', false)] });
      act(() => result.current.prepniVraceniRadku(0)); // formulář se vrací, fotka se fasuje — není to „všechno"
      act(() => { result.current.setEntry(prazdne()); result.current.setFoto([]); });
      expect(result.current.vraceniVse).toBe(false);
    });

    it('řádek z formuláře: počítá se stav PO přepnutí, ne před ním', () => {
      const { result } = pripoj({ entry: [r('a', '5', false)], foto: [r('c', '2', true)] });
      act(() => result.current.prepniVraceniRadku(0)); // teď se vrací všechno
      act(() => { result.current.setEntry(prazdne()); result.current.setFoto([]); });
      expect(result.current.vraceniVse).toBe(true);
    });

    it('řádek z fotky zpět na fasování: další řádky se fasují, i když zkratka byla zaškrtnutá', () => {
      const { result } = pripoj({ entry: [], foto: [r('c', '2', false)] });
      act(() => result.current.nastavVraceniVsem(true));
      act(() => result.current.prepniVraceniFota(0));
      act(() => result.current.setFoto([]));
      expect(result.current.vraceniVse).toBe(false);
    });

    it('řádek z fotky: počítá se stav PO přepnutí, ne před ním', () => {
      const { result } = pripoj({ entry: [r('a', '5', true)], foto: [r('c', '2', false)] });
      act(() => result.current.prepniVraceniFota(0)); // teď se vrací všechno
      act(() => { result.current.setEntry(prazdne()); result.current.setFoto([]); });
      expect(result.current.vraceniVse).toBe(true);
    });
  });

  it('neexistující řádek nic nemění', () => {
    const { result } = pripoj({ entry: [r('a', '5', true)] });
    act(() => result.current.prepniVraceniRadku(9));
    act(() => result.current.prepniVraceniFota(3));
    expect(smery(result.current.entry)).toEqual([true]);
  });
});
