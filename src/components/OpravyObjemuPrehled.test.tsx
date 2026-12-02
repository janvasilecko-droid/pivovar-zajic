// Sklep → Ztráty: výtraty z ručních oprav objemu (2. 12. 2026: „…z toho můžeš počítat výtraty").
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { OpravyObjemuPrehled, OPRAV_NA_ZACATKU } from './OpravyObjemuPrehled';
import { ZtratyTankuPrehled } from './ZtratyTankuPrehled';
import type { OpravaObjemu } from '../lib/opravaObjemu';

const oprava = (id: string, pred: number, po: number, extra: Partial<OpravaObjemu> = {}): OpravaObjemu => ({
  id, tank_id: 't3', tank_label: 'Tank 3', beer_id: 'b12', beer_name: '12° Světlá', cyklus_od: null, pocatek_l: 3700,
  objem_pred_l: pred, objem_po_l: po, poznamka: null, provedl_jmeno: null, created_at: '2026-12-02T13:05:00Z', ...extra,
});

describe('OpravyObjemuPrehled', () => {
  it('bez oprav jen vysvětlí, odkud se berou', () => {
    render(<OpravyObjemuPrehled opravy={[]} podle="pivo" />);
    expect(screen.getByText('Zatím žádná ruční oprava objemu.')).toBeTruthy();
    expect(screen.queryByTestId('opravy-souhrn')).toBeNull();
  });

  it('součet čisté výtraty, tabulka po pivech a seznam s kdo a proč', () => {
    render(
      <OpravyObjemuPrehled
        podle="pivo"
        opravy={[
          oprava('a', 412, 350, { provedl_jmeno: 'Honza', poznamka: 'změřeno stavoznakem' }),
          oprava('b', 300, 200, { tank_label: 'Tank 4', tank_id: 't4', beer_id: 'bj', beer_name: 'Jantar' }),
          oprava('c', 350, 360),
        ]}
      />,
    );
    expect(screen.getByTestId('opravy-souhrn').textContent).toBe('Celkem výtrata 1,52 hl · 3 opravy');
    const radky = within(screen.getByTestId('opravy-skupiny')).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(radky).toEqual(['Jantar1100 l', '12° Světlá252 l']);
    expect(screen.getByText(/Výtrata = co v tanku chybělo, mínus opravy nahoru/).textContent).toContain('0,10 hl');
    const seznam = within(screen.getByTestId('opravy-seznam')).getAllByRole('listitem').map((r) => r.textContent);
    expect(seznam[0]).toContain('Tank 3 · 12° Světlá−62 l');
    expect(seznam[0]).toContain('412 l → 350 l · Honza · změřeno stavoznakem');
    expect(seznam[2]).toContain('+10 l');
  });

  it('po tancích se seskupí podle tanku', () => {
    render(<OpravyObjemuPrehled podle="tank" opravy={[oprava('a', 412, 350), oprava('b', 300, 200, { tank_label: 'Tank 4', tank_id: 't4' })]} />);
    expect(within(screen.getByTestId('opravy-skupiny')).getByRole('columnheader', { name: 'Tank' })).toBeTruthy();
    const radky = within(screen.getByTestId('opravy-skupiny')).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(radky).toEqual(['Tank 41100 l', 'Tank 3162 l']);
  });

  it('jen opravy nahoru → „Celkem navíc"; jedna oprava se skloňuje', () => {
    render(<OpravyObjemuPrehled podle="pivo" opravy={[oprava('a', 350, 380)]} />);
    expect(screen.getByTestId('opravy-souhrn').textContent).toBe('Celkem navíc 0,30 hl · 1 oprava');
  });

  it(`ukáže posledních ${OPRAV_NA_ZACATKU}, zbytek po rozbalení`, () => {
    const mnoho = Array.from({ length: 12 }, (_, i) => oprava(`o${i}`, 400, 390));
    render(<OpravyObjemuPrehled podle="pivo" opravy={mnoho} />);
    expect(within(screen.getByTestId('opravy-seznam')).getAllByRole('listitem')).toHaveLength(OPRAV_NA_ZACATKU);
    expect(screen.getByTestId('opravy-souhrn').textContent).toBe('Celkem výtrata 1,20 hl · 12 oprav');
    fireEvent.click(screen.getByRole('button', { name: 'Všechny opravy (12)' }));
    expect(within(screen.getByTestId('opravy-seznam')).getAllByRole('listitem')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: 'Jen posledních 10' }));
    expect(within(screen.getByTestId('opravy-seznam')).getAllByRole('listitem')).toHaveLength(OPRAV_NA_ZACATKU);
  });
});

describe('ZtratyTankuPrehled s opravami', () => {
  it('přepínač Po pivech / Po tancích platí i pro výtraty z oprav', () => {
    render(<ZtratyTankuPrehled cycles={[]} opravy={[oprava('a', 412, 350), oprava('b', 300, 200, { tank_label: 'Tank 4', tank_id: 't4' })]} />);
    const skupiny = () => within(screen.getByTestId('opravy-skupiny')).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(skupiny()).toEqual(['12° Světlá2162 l']);
    fireEvent.click(screen.getByRole('button', { name: 'Po tancích' }));
    expect(skupiny()).toEqual(['Tank 41100 l', 'Tank 3162 l']);
  });

  it('bez oprav (třeba před migrací) Ztráty fungují jako dřív', () => {
    render(<ZtratyTankuPrehled cycles={[]} />);
    expect(screen.getByText('Zatím není žádný ukončený cyklus tanku s počátečním objemem.')).toBeTruthy();
    expect(screen.getByText('Zatím žádná ruční oprava objemu.')).toBeTruthy();
  });
});
