// AI sládek: chat, učení a hledání v knihách na třech kartách (sdílí Pivovarská bible i samostatná aplikace /sladek/, R39, R40).
// Chat, učení a hledání mají vlastní testy; tady se hlídá jen to, co přidává tahle skládačka: karty, předání otázky,
// cesta z citace naučeného záznamu na kartu Naučit a to, komu se nabídne správa knihovny.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

type ChatProps = {
  otevri: (id: string, list: number) => void;
  problem?: { id: string; nazev: string } | null;
  otazkaZvenku?: { text: string; klic: number } | null;
  role?: string | null;
  doKnihovny?: () => void;
  otevriNaucene?: (id: string) => void;
  poNauceni?: () => void;
};
type NaucitProps = {
  role: string; vyzkouset: (q: string) => void; zvyraznit?: { id: string; klic: number } | null; obnov?: number; doKnihovny?: () => void;
};
type HledaniProps = { otevri: (id: string, list: number) => void; pocatecniDotaz?: string; zeptatSe: (q: string) => void };

vi.mock('./BibleChat', () => ({
  BibleChat: (p: ChatProps) => (
    <div data-testid="chat" data-role={String(p.role)} data-problem={p.problem?.id ?? ''} data-otazka={p.otazkaZvenku?.text ?? ''} data-klic={String(p.otazkaZvenku?.klic ?? '')}
      data-knihovna={String(Boolean(p.doKnihovny))}>
      <button type="button" onClick={() => p.otevriNaucene?.('aaaaaaaa-0000-4000-8000-000000000001')}>Citace naučeného</button>
      <button type="button" onClick={() => p.poNauceni?.()}>Naučeno z chatu</button>
    </div>
  ),
}));
let pripojeniNaucit = 0;
vi.mock('./BibleNaucit', async () => {
  const { useEffect } = await import('react');
  return {
    BibleNaucit: (p: NaucitProps) => {
      useEffect(() => { pripojeniNaucit += 1; }, []);
      return (
        <div data-testid="naucit" data-role={p.role} data-zvyraznit={p.zvyraznit ? `${p.zvyraznit.id}#${p.zvyraznit.klic}` : ''} data-obnov={String(p.obnov ?? '')}
          data-knihovna={String(Boolean(p.doKnihovny))}>
          <button type="button" onClick={() => p.vyzkouset('Co jsme tě naučili o tomhle: Podlahy?')}>Vyzkoušet v chatu</button>
        </div>
      );
    },
  };
});
vi.mock('./BibleHledani', () => ({
  BibleHledani: (p: HledaniProps) => (
    <div data-testid="hledani" data-dotaz={p.pocatecniDotaz ?? ''}>
      <button type="button" onClick={() => p.zeptatSe('Co je to rmutování?')}>Zeptat se AI sládka</button>
      <button type="button" onClick={() => p.otevri('11111111-2222-3333-4444-555555555555', 7)}>Otevřít stranu</button>
    </div>
  ),
}));

import { BibleAiSladek, OTAZKA_PROBLEMU } from './BibleAiSladek';

const panelChatu = () => screen.getByTestId('chat').parentElement as HTMLElement;
const panelNaucit = () => document.getElementById('bible-panel-naucit') as HTMLElement;
const panelHledani = () => screen.getByTestId('hledani').parentElement as HTMLElement;
const zalozka = (nazev: string) => screen.getByRole('tab', { name: nazev });

describe('AI sládek: karty Zeptat se a Hledání v knihách', () => {
  it('začíná chatem; druhá karta ukáže hledání a chat zůstane načtený (jen skrytý)', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    expect(zalozka('Zeptat se').getAttribute('aria-selected')).toBe('true');
    expect(zalozka('Hledání v knihách').getAttribute('aria-selected')).toBe('false');
    expect(panelChatu().hidden).toBe(false);
    expect(panelHledani().hidden).toBe(true);
    fireEvent.click(zalozka('Hledání v knihách'));
    expect(zalozka('Hledání v knihách').getAttribute('aria-selected')).toBe('true');
    expect(zalozka('Zeptat se').getAttribute('aria-selected')).toBe('false');
    expect(panelChatu().hidden).toBe(true);
    expect(panelHledani().hidden).toBe(false);
    expect(screen.getByTestId('chat')).toBeTruthy();
  });

  it('s předaným dotazem začne hledáním a předvyplní ho', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="cte" dotazHledani="chmelovar odpar" />);
    expect(zalozka('Hledání v knihách').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('hledani').getAttribute('data-dotaz')).toBe('chmelovar odpar');
    expect(panelChatu().hidden).toBe(true);
  });

  it('bez dotazu hledání nic nepředvyplňuje', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="cte" />);
    expect(screen.getByTestId('hledani').getAttribute('data-dotaz')).toBe('');
  });

  it('analýza problému: chat dostane problém a první otázku, kterou pošle sám', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" problem={{ id: 'p1', nazev: 'Pivo málo pění' }} />);
    const chat = screen.getByTestId('chat');
    expect(chat.getAttribute('data-problem')).toBe('p1');
    expect(chat.getAttribute('data-otazka')).toBe(OTAZKA_PROBLEMU);
    expect(chat.getAttribute('data-klic')).toBe('1');
    expect(OTAZKA_PROBLEMU).toMatch(/Najdi možné příčiny tohoto problému/);
  });

  it('bez problému chat žádnou otázku předem nedostane', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    expect(screen.getByTestId('chat').getAttribute('data-otazka')).toBe('');
    expect(screen.getByTestId('chat').getAttribute('data-problem')).toBe('');
  });

  it('„Zeptat se AI sládka“ z hledání přepne na chat a pošle mu otázku; každá další má nový klíč', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" dotazHledani="rmutování" />);
    fireEvent.click(screen.getByRole('button', { name: 'Zeptat se AI sládka' }));
    expect(zalozka('Zeptat se').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('chat').getAttribute('data-otazka')).toBe('Co je to rmutování?');
    expect(screen.getByTestId('chat').getAttribute('data-klic')).toBe('1');
    fireEvent.click(zalozka('Hledání v knihách'));
    fireEvent.click(screen.getByRole('button', { name: 'Zeptat se AI sládka' }));
    expect(screen.getByTestId('chat').getAttribute('data-klic')).toBe('2');
  });

  it('klepnutí na stranu v hledání i citaci v chatu otevře knihu přes předanou funkci', () => {
    const otevri = vi.fn();
    render(<BibleAiSladek otevri={otevri} role="spravuje" dotazHledani="x" />);
    fireEvent.click(screen.getByRole('button', { name: 'Otevřít stranu' }));
    expect(otevri).toHaveBeenCalledWith('11111111-2222-3333-4444-555555555555', 7);
  });

  it('správa knihovny („Přidat další knihu“) se nabídne jen přispěvateli a správci, a jen když je kam vést', () => {
    const doKnihovny = vi.fn();
    for (const [role, ocekavano] of [['cte', 'false'], ['prispiva', 'true'], ['spravuje', 'true'], [null, 'false']] as const) {
      const v = render(<BibleAiSladek otevri={vi.fn()} role={role} doKnihovny={doKnihovny} />);
      expect(screen.getByTestId('chat').getAttribute('data-knihovna'), String(role)).toBe(ocekavano);
      v.unmount();
    }
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    expect(screen.getByTestId('chat').getAttribute('data-knihovna')).toBe('false');
  });
});

describe('AI sládek: karta Naučit (R40)', () => {
  it('karty jdou v pořadí Zeptat se, Naučit, Hledání v knihách; Naučit se načte až při otevření a pak zůstává', () => {
    pripojeniNaucit = 0;
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['Zeptat se', 'Naučit', 'Hledání v knihách']);
    expect(screen.queryByTestId('naucit')).toBeNull();
    expect(panelNaucit().hidden).toBe(true);
    fireEvent.click(zalozka('Naučit'));
    expect(zalozka('Naučit').getAttribute('aria-selected')).toBe('true');
    expect(panelNaucit().hidden).toBe(false);
    expect(panelChatu().hidden).toBe(true);
    expect(screen.getByTestId('naucit').getAttribute('data-role')).toBe('spravuje');
    // Přepnutí jinam kartu neodpojí — rozepsaný text by se ztratil.
    fireEvent.click(zalozka('Zeptat se'));
    expect(panelNaucit().hidden).toBe(true);
    expect(screen.getByTestId('naucit')).toBeTruthy();
    fireEvent.click(zalozka('Naučit'));
    expect(pripojeniNaucit).toBe(1);
  });

  it('„Vyzkoušet v chatu“ přepne na chat a předá mu otázku', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    fireEvent.click(zalozka('Naučit'));
    fireEvent.click(screen.getByRole('button', { name: 'Vyzkoušet v chatu' }));
    expect(zalozka('Zeptat se').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('chat').getAttribute('data-otazka')).toBe('Co jsme tě naučili o tomhle: Podlahy?');
    expect(screen.getByTestId('chat').getAttribute('data-klic')).toBe('1');
  });

  it('citace naučeného záznamu v odpovědi otevře kartu Naučit na tom záznamu; podruhé s novým klíčem', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="cte" />);
    fireEvent.click(screen.getByRole('button', { name: 'Citace naučeného' }));
    expect(zalozka('Naučit').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('naucit').getAttribute('data-zvyraznit')).toBe('aaaaaaaa-0000-4000-8000-000000000001#1');
    fireEvent.click(zalozka('Zeptat se'));
    fireEvent.click(screen.getByRole('button', { name: 'Citace naučeného' }));
    expect(screen.getByTestId('naucit').getAttribute('data-zvyraznit')).toBe('aaaaaaaa-0000-4000-8000-000000000001#2');
  });

  it('naučení přímo z chatu dá kartě Naučit vědět, ať seznam načte znovu', () => {
    render(<BibleAiSladek otevri={vi.fn()} role="spravuje" />);
    fireEvent.click(zalozka('Naučit'));
    expect(screen.getByTestId('naucit').getAttribute('data-obnov')).toBe('0');
    fireEvent.click(zalozka('Zeptat se'));
    fireEvent.click(screen.getByRole('button', { name: 'Naučeno z chatu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Naučeno z chatu' }));
    expect(screen.getByTestId('naucit').getAttribute('data-obnov')).toBe('2');
  });

  it('bez přístupu do bible se na kartě Naučit nic neukáže; knihovnu nabídne jen přispěvateli a správci', () => {
    const bez = render(<BibleAiSladek otevri={vi.fn()} role={null} />);
    fireEvent.click(zalozka('Naučit'));
    expect(screen.queryByTestId('naucit')).toBeNull();
    bez.unmount();
    for (const [role, ocekavano] of [['cte', 'false'], ['prispiva', 'true'], ['spravuje', 'true']] as const) {
      const v = render(<BibleAiSladek otevri={vi.fn()} role={role} doKnihovny={vi.fn()} />);
      fireEvent.click(zalozka('Naučit'));
      expect(screen.getByTestId('naucit').getAttribute('data-knihovna'), role).toBe(ocekavano);
      v.unmount();
    }
  });
});
