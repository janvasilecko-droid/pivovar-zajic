// Okno „Opravit objem" (majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit
// objem. Ty pak z toho můžeš počítat výtraty.").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rpc: [] as { fn: string; par: Record<string, unknown> }[],
  odpovedi: [] as { data: unknown; error: null | { code?: string; message: string } }[],
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: async (fn: string, par: Record<string, unknown>) => {
      h.rpc.push({ fn, par });
      return h.odpovedi.shift() ?? { data: { stav: 'provedeno', objem_l: par.p_skutecny_l }, error: null };
    },
  },
}));

import OpravaObjemuTanku, { type TankKOprave } from './OpravaObjemuTanku';
import type { OpravaObjemu } from '../lib/opravaObjemu';
import { KLIC_ULOZISTE } from '../lib/tankFronta';

const TANK: TankKOprave = { id: 't3', label: 'Tank 3', current_volume_l: 412, initial_volume_l: 3700, current_beer_name: '12° Světlá' };
const prazdnaFronta = { getItem: () => null, setItem: () => {} };

function vykresli(extra: Partial<Parameters<typeof OpravaObjemuTanku>[0]> = {}) {
  const onUlozeno = vi.fn();
  const onClose = vi.fn();
  render(
    <OpravaObjemuTanku tank={TANK} kapacitaL={7500} opravyVCyklu={[]} onClose={onClose} onUlozeno={onUlozeno} uloziste={prazdnaFronta} {...extra} />,
  );
  return { onUlozeno, onClose };
}
const pole = () => screen.getByLabelText('Skutečně v tanku v litrech') as HTMLInputElement;
const pis = (t: string) => fireEvent.change(pole(), { target: { value: t } });
const ulozit = () => screen.getByRole('button', { name: 'Uložit opravu' }) as HTMLButtonElement;

beforeEach(() => {
  h.rpc = [];
  h.odpovedi = [];
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('OpravaObjemuTanku', () => {
  it('ukáže, co je podle zápisů, a náhled výtraty s procentem výstavu', () => {
    vykresli();
    expect(screen.getByTestId('oprava-appka').textContent).toBe('412 l');
    expect(screen.getByText(/výstav 37,00 hl/)).toBeTruthy();
    expect(ulozit().disabled).toBe(true);
    pis('350');
    expect(screen.getByTestId('oprava-nahled').textContent).toBe('Výtrata 62 l (1,7 % výstavu)');
    expect(ulozit().disabled).toBe(false);
  });

  it('víc než v zápisech je „navíc"; stejné číslo nejde uložit; nad kapacitu chyba', () => {
    vykresli();
    pis('420');
    expect(screen.getByTestId('oprava-nahled').textContent).toBe('V tanku je o 8 l víc, než ukazují zápisy');
    pis('412');
    expect(screen.getByTestId('oprava-nahled').textContent).toBe('Stejné jako v appce — není co opravit.');
    expect(ulozit().disabled).toBe(true);
    pis('8000');
    expect(screen.getByRole('alert').textContent).toBe('Do tanku se vejde jen 7 500 l.');
    expect(ulozit().disabled).toBe(true);
  });

  it('jde napsat i výpočet (3700-120)', () => {
    vykresli({ tank: { ...TANK, current_volume_l: 3600 } });
    pis('3700-120'); // = 3 580 l, o 20 l míň než v zápisech
    expect(screen.getByTestId('oprava-nahled').textContent).toBe('Výtrata 20 l (0,5 % výstavu)');
  });

  it('uloží opravu: tank, co appka ukazovala, skutečnost, poznámka; oznámení s výtratou', async () => {
    const { onUlozeno } = vykresli();
    pis('350');
    fireEvent.change(screen.getByLabelText('Poznámka k opravě objemu'), { target: { value: 'změřeno stavoznakem' } });
    await act(async () => { fireEvent.click(ulozit()); });
    expect(h.rpc).toHaveLength(1);
    expect(h.rpc[0].fn).toBe('oprav_objem_tanku');
    expect(h.rpc[0].par).toMatchObject({ p_tank_id: 't3', p_ocekavany_l: 412, p_skutecny_l: 350, p_poznamka: 'změřeno stavoznakem' });
    expect(String(h.rpc[0].par.p_klic).length).toBeGreaterThanOrEqual(8);
    expect(onUlozeno).toHaveBeenCalledWith('Tank 3: objem opraven na 350 l · Výtrata 62 l (1,7 % výstavu)');
  });

  it('tank mezitím ukazuje jiné číslo → okno počítá od nového, chce znovu potvrdit a pošle stejný klíč', async () => {
    h.odpovedi.push({ data: { stav: 'zmeneno', objem_l: 362 }, error: null });
    const { onUlozeno } = vykresli();
    pis('350');
    await act(async () => { fireEvent.click(ulozit()); });
    expect(onUlozeno).not.toHaveBeenCalled();
    expect(screen.getByTestId('oprava-chyba').textContent).toContain('appka teď ukazuje 362 l');
    expect(screen.getByTestId('oprava-appka').textContent).toBe('362 l');
    expect(screen.getByTestId('oprava-nahled').textContent).toBe('Výtrata 12 l (0,3 % výstavu)');
    await act(async () => { fireEvent.click(ulozit()); });
    expect(h.rpc).toHaveLength(2);
    expect(h.rpc[1].par.p_ocekavany_l).toBe(362);
    expect(h.rpc[1].par.p_klic).toBe(h.rpc[0].par.p_klic);
    expect(onUlozeno).toHaveBeenCalledWith('Tank 3: objem opraven na 350 l · Výtrata 12 l (0,3 % výstavu)');
  });

  it('výpadek spojení: chyba, okno zůstane a další pokus jde se stejným klíčem', async () => {
    h.odpovedi.push({ data: null, error: { message: 'Failed to fetch' } });
    h.odpovedi.push({ data: { stav: 'jiz_provedeno' }, error: null });
    const { onUlozeno } = vykresli();
    pis('350');
    await act(async () => { fireEvent.click(ulozit()); });
    expect(screen.getByTestId('oprava-chyba').textContent).toContain('dvakrát se nezapíše');
    await act(async () => { fireEvent.click(ulozit()); });
    expect(h.rpc[1].par.p_klic).toBe(h.rpc[0].par.p_klic);
    expect(onUlozeno).toHaveBeenCalledTimes(1);
  });

  it('chybějící migrace: hláška s cestou v appce, nic se neuloží', async () => {
    h.odpovedi.push({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.oprav_objem_tanku' } });
    const { onUlozeno } = vykresli();
    pis('350');
    await act(async () => { fireEvent.click(ulozit()); });
    expect(screen.getByTestId('oprava-chyba').textContent).toContain('Audit → Databázové migrace → „tank_opravy_objemu"');
    expect(onUlozeno).not.toHaveBeenCalled();
  });

  it('čekající odečet z tohohle tanku v telefonu opravu zablokuje (jinak by se pivo odečetlo dvakrát)', () => {
    const fronta = JSON.stringify([
      { klic: 'k1', tankId: 't3', label: 'Tank 3', deltaL: -50, zdroj: 'staceni', pokusu: 1, vytvoreno: '', poslednePokus: null, chyba: null, vzdano: false },
    ]);
    vykresli({ uloziste: { getItem: (k: string) => (k === KLIC_ULOZISTE ? fronta : null), setItem: () => {} } });
    pis('350');
    expect(screen.getByTestId('oprava-fronta').textContent).toContain('čeká 1 neodeslaný odečet z Tank 3');
    expect(ulozit().disabled).toBe(true);
  });

  it('odečet jiného tanku nevadí', () => {
    const fronta = JSON.stringify([
      { klic: 'k1', tankId: 't4', label: 'Tank 4', deltaL: -50, zdroj: 'staceni', pokusu: 1, vytvoreno: '', poslednePokus: null, chyba: null, vzdano: false },
    ]);
    vykresli({ uloziste: { getItem: (k: string) => (k === KLIC_ULOZISTE ? fronta : null), setItem: () => {} } });
    pis('350');
    expect(screen.queryByTestId('oprava-fronta')).toBeNull();
    expect(ulozit().disabled).toBe(false);
  });

  it('bez signálu se oprava neuloží', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vykresli();
    pis('350');
    expect(screen.getByText(/Bez signálu se oprava neuloží/)).toBeTruthy();
    expect(ulozit().disabled).toBe(true);
  });

  it('ukáže, kolik výtraty už cyklus má', () => {
    const dosavadni: OpravaObjemu = {
      id: 'o1', tank_id: 't3', tank_label: 'Tank 3', beer_id: null, beer_name: null, cyklus_od: null, pocatek_l: 3700,
      objem_pred_l: 500, objem_po_l: 460, poznamka: null, provedl_jmeno: null, created_at: '2026-12-01T10:00:00Z',
    };
    vykresli({ opravyVCyklu: [dosavadni] });
    expect(screen.getByTestId('oprava-dosud').textContent).toBe('V tomhle cyklu už: Výtrata z oprav: 40 l · 1,1 %');
  });
});
