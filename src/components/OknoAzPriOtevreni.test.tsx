// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { lazy, useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { OknoAzPriOtevreni } from './OknoAzPriOtevreni';

/** Okno s rozepsaným textem — pozná se na něm, jestli zůstalo připojené i zavřené. */
function Okno({ isOpen }: { isOpen: boolean }) {
  const [text, setText] = useState('');
  return (
    <div data-testid="okno" data-otevreno={isOpen ? 'ano' : 'ne'}>
      <input aria-label="poznámka" value={text} onChange={(e) => setText(e.target.value)} />
    </div>
  );
}

/** Líně načítané okno, u kterého si test sám řekne, kdy se „stáhlo". */
function lineOkno() {
  let hotovo: (m: { default: typeof Okno }) => void = () => {};
  const nacti = vi.fn(() => new Promise<{ default: typeof Okno }>((r) => { hotovo = r; }));
  const LineOkno = lazy(nacti);
  return { LineOkno, nacti, stahni: async () => { await act(async () => { hotovo({ default: Okno }); }); } };
}

function Plocha({ LineOkno }: { LineOkno: ReturnType<typeof lineOkno>['LineOkno'] }) {
  const [otevreno, setOtevreno] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOtevreno((o) => !o)}>přepnout</button>
      <div data-testid="misto">
        <OknoAzPriOtevreni otevreno={otevreno}>
          <LineOkno isOpen={otevreno} />
        </OknoAzPriOtevreni>
      </div>
    </div>
  );
}

describe('OknoAzPriOtevreni — okno se stáhne až při prvním otevření', () => {
  it('dokud se okno neotevře, nic se nestahuje ani nekreslí', () => {
    const { LineOkno, nacti } = lineOkno();
    render(<Plocha LineOkno={LineOkno} />);
    expect(nacti).not.toHaveBeenCalled();
    expect(screen.queryByTestId('okno')).toBeNull();
    expect(screen.getByTestId('misto').innerHTML).toBe('');
  });

  it('první otevření spustí stažení; než doběhne, nekreslí se nic, pak se okno ukáže otevřené', async () => {
    const { LineOkno, nacti, stahni } = lineOkno();
    render(<Plocha LineOkno={LineOkno} />);
    fireEvent.click(screen.getByText('přepnout'));
    expect(nacti).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('okno')).toBeNull();
    expect(screen.getByTestId('misto').innerHTML).toBe('');
    await stahni();
    expect(screen.getByTestId('okno').getAttribute('data-otevreno')).toBe('ano');
  });

  it('po zavření zůstává okno připojené — rozepsaný text přežije zavření i nové otevření', async () => {
    const { LineOkno, nacti, stahni } = lineOkno();
    render(<Plocha LineOkno={LineOkno} />);
    fireEvent.click(screen.getByText('přepnout'));
    await stahni();
    fireEvent.change(screen.getByLabelText('poznámka'), { target: { value: 'zítra stáčíme od sedmi' } });

    fireEvent.click(screen.getByText('přepnout')); // zavřít
    expect(screen.getByTestId('okno').getAttribute('data-otevreno')).toBe('ne');
    expect((screen.getByLabelText('poznámka') as HTMLInputElement).value).toBe('zítra stáčíme od sedmi');

    fireEvent.click(screen.getByText('přepnout')); // znovu otevřít
    expect(screen.getByTestId('okno').getAttribute('data-otevreno')).toBe('ano');
    expect((screen.getByLabelText('poznámka') as HTMLInputElement).value).toBe('zítra stáčíme od sedmi');
    expect(nacti).toHaveBeenCalledTimes(1);
  });

  it('okno otevřené už při připojení se stáhne hned', async () => {
    const { LineOkno, nacti, stahni } = lineOkno();
    render(
      <OknoAzPriOtevreni otevreno>
        <LineOkno isOpen />
      </OknoAzPriOtevreni>,
    );
    expect(nacti).toHaveBeenCalledTimes(1);
    await stahni();
    expect(screen.getByTestId('okno').getAttribute('data-otevreno')).toBe('ano');
  });
});
