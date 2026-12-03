// Okno „Odběratelé z tabulek" — jména a katalog jsou VYMYŠLENÉ, databáze napodobená.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PodkladyOdberatelu, ZmenaOdberatele } from '../lib/archivOdberateleData';

const h = vi.hoisted(() => ({
  podklady: null as null | PodkladyOdberatelu,
  ulozeno: [] as ZmenaOdberatele[][],
  vysledek: { ok: true, pocet: 0 } as { ok: true; pocet: number } | { ok: false; chyba: string; chybiMigrace: boolean },
  nacteni: 0,
}));

vi.mock('../lib/archivOdberateleData', async (puvodni) => ({
  ...(await puvodni<object>()),
  nactiPodkladyOdberatelu: async () => { h.nacteni += 1; return h.podklady; },
  ulozRozhodnutiOdberatelu: async (z: ZmenaOdberatele[]) => { h.ulozeno.push(z); return h.vysledek; },
}));

import ArchivOdberateleOkno from './ArchivOdberateleOkno';

const KATALOG = [
  { id: 'p-rad', name: 'Radek' },
  { id: 'p-mal', name: 'Malešice' },
  { id: 'p-dad', name: 'Duck and Dog' },
  { id: 'p-ziz', name: 'Zizkov' },
];
const r = (jmeno: string | null, litry: number) => ({ odberatel_text: jmeno, litry, den: '2025-03-03', limonada: false });

beforeEach(() => {
  h.ulozeno = []; h.nacteni = 0; h.vysledek = { ok: true, pocet: 0 };
  h.podklady = {
    katalog: KATALOG,
    zkratky: [],
    rozhodnuti: [{ jmeno_norm: 'maelsice', jmeno: 'maelsice', place_id: 'p-mal', vlastni_jmeno: null, neuvedeny: false, nastavil_jmeno: 'Majitel', updated_at: '2026-12-03T08:00:00Z' }],
    radky: [
      r('Radek', 500), r('Trilobit', 400), r('DaD', 300), r('eadek', 120), r('eadek', 80),
      r('Radek + žižkov', 100), r('maelsice', 50), r('winter ale', 30), r(null, 20),
    ],
    chybiMigrace: false,
    chyba: null,
  };
});

const radekJmena = (jmeno: string) => screen.getAllByTestId('odberatel-radek').find((li) => within(li).queryByText(jmeno, { selector: 'label' })) as HTMLElement;
const tlacitkoUlozit = () => screen.getByRole('button', { name: /Uložit označené/ }) as HTMLButtonElement;

describe('Odběratelé z tabulek', () => {
  it('souhrn a seznam čekajících podle objemu; návrh je předvybraný a zaškrtnutý, nejasné ne', async () => {
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    await screen.findByTestId('odberatele-ceka');
    // Radek (stejné jméno) a maelsice (rozhodnutí) nečekají; řádek bez jména jen v souhrnu.
    expect(screen.getAllByTestId('odberatel-radek').map((li) => within(li).getByText(/./, { selector: 'label' }).textContent))
      .toEqual(['Trilobit', 'DaD', 'eadek', 'Radek + žižkov', 'winter ale']);
    expect(screen.getByTestId('odberatele-souhrn').textContent).toContain('5,5 hl přiřazeno (34 %)');
    expect(screen.getByTestId('odberatele-souhrn').textContent).toContain('Řádky bez jména v tabulce (1×, 0,2 hl)');
    // eadek: 2 řádky dohromady, návrh Radek (překlep) předvybraný a zaškrtnutý.
    const eadek = radekJmena('eadek');
    expect(within(eadek).getByText('2× · 2 hl')).toBeTruthy();
    expect(within(eadek).getByTestId('odberatel-navrh').textContent).toBe('Návrh: Radek (překlep)');
    expect((within(eadek).getByRole('combobox') as HTMLSelectElement).value).toBe('p:p-rad');
    expect((within(eadek).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    // Víc odběratelů na řádku: jen kandidáti, nic předvybraného.
    const vice = radekJmena('Radek + žižkov');
    expect(within(vice).getByTestId('odberatel-navrh').textContent).toBe('Víc možností: Radek, Zizkov — vyber');
    expect((within(vice).getByRole('combobox') as HTMLSelectElement).value).toBe('');
    expect((within(vice).getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    expect(tlacitkoUlozit().textContent).toContain('Uložit označené (2)');
  });

  it('uloží označené: návrhy, vybraného kandidáta, nové vlastní jméno i „bez odběratele"; pak načte znovu', async () => {
    h.vysledek = { ok: true, pocet: 5 };
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    await screen.findByTestId('odberatele-ceka');
    fireEvent.change(within(radekJmena('Radek + žižkov')).getByRole('combobox'), { target: { value: 'p:p-ziz' } });
    fireEvent.change(within(radekJmena('winter ale')).getByRole('combobox'), { target: { value: 'bez' } });
    fireEvent.change(within(radekJmena('Trilobit')).getByRole('combobox'), { target: { value: 'novy' } });
    // Nové jméno chybí → uložit nejde a appka řekne proč.
    expect(tlacitkoUlozit().disabled).toBe(true);
    expect(screen.getByText(/U 1 označených chybí výběr nebo jméno/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Jméno nového odběratele pro Trilobit'), { target: { value: ' Trilobit ' } });
    expect(tlacitkoUlozit().textContent).toContain('(5)');
    fireEvent.click(tlacitkoUlozit());
    await waitFor(() => expect(h.ulozeno).toHaveLength(1));
    expect(h.ulozeno[0]).toEqual([
      { jmeno_norm: 'trilobit', jmeno: 'Trilobit', vlastni_jmeno: 'Trilobit' },
      { jmeno_norm: 'dad', jmeno: 'DaD', place_id: 'p-dad' },
      { jmeno_norm: 'eadek', jmeno: 'eadek', place_id: 'p-rad' },
      { jmeno_norm: 'radek zizkov', jmeno: 'Radek + žižkov', place_id: 'p-ziz' },
      { jmeno_norm: 'winter ale', jmeno: 'winter ale', neuvedeny: true },
    ]);
    expect((await screen.findByTestId('odberatele-ulozeno')).textContent).toContain('Uloženo 5 jmen — Statistika s nimi počítá');
    await waitFor(() => expect(h.nacteni).toBe(2));
  });

  it('odškrtnutý návrh se neuloží; chyba uložení se ukáže a nic se nesmaže', async () => {
    h.vysledek = { ok: false, chyba: 'Přiřazovat odběratele smí jen správce.', chybiMigrace: false };
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    await screen.findByTestId('odberatele-ceka');
    fireEvent.click(within(radekJmena('DaD')).getByRole('checkbox'));
    fireEvent.click(tlacitkoUlozit());
    await waitFor(() => expect(h.ulozeno).toHaveLength(1));
    expect(h.ulozeno[0].map((z) => z.jmeno_norm)).toEqual(['eadek']);
    expect((await screen.findByTestId('odberatele-chyba')).textContent).toBe('Přiřazovat odběratele smí jen správce.');
    expect(h.nacteni).toBe(1);
    expect((within(radekJmena('eadek')).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
  });

  it('přiřazené: rozhodnutí jde zrušit (zpět na návrh), automatické změnit', async () => {
    h.vysledek = { ok: true, pocet: 1 };
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    const hotovo = await screen.findByTestId('odberatele-hotovo');
    const radky = within(hotovo).getAllByTestId('odberatel-hotovo');
    expect(radky.map((li) => li.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/^Radek → Radek 5 hl · stejné jméno/),
      expect.stringMatching(/^maelsice → Malešice 0,5 hl · potvrdil Majitel 3\. 12\. 2026/),
    ]);
    fireEvent.click(within(radky[1]).getByRole('button', { name: 'Zrušit' }));
    await waitFor(() => expect(h.ulozeno).toEqual([[{ jmeno_norm: 'maelsice', smazat: true }]]));
    // „Změnit" u automatického přesune jméno mezi čekající s předvyplněným odběratelem.
    fireEvent.click(within(radky[0]).getByRole('button', { name: 'Změnit' }));
    expect((within(radekJmena('Radek')).getByRole('combobox') as HTMLSelectElement).value).toBe('p:p-rad');
  });

  it('hledání bez háčků; bez migrace se ukládat nedá', async () => {
    h.podklady = { ...h.podklady!, chybiMigrace: true, rozhodnuti: [] };
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    await screen.findByTestId('odberatele-ceka');
    expect(screen.getByTestId('odberatele-migrace').textContent).toContain('20261231540000_archiv_odberatele.sql');
    expect(tlacitkoUlozit().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Hledat jméno z tabulky'), { target: { value: 'ŽIŽKOV' } });
    expect(screen.getAllByTestId('odberatel-radek').map((li) => within(li).getByText(/./, { selector: 'label' }).textContent)).toEqual(['Radek + žižkov']);
  });

  it('prázdný archiv řekne, co nahrát', async () => {
    h.podklady = { ...h.podklady!, radky: [] };
    render(<ArchivOdberateleOkno open onClose={() => {}} />);
    expect((await screen.findByTestId('odberatele-prazdno')).textContent).toContain('Výdej objednávek');
  });
});
