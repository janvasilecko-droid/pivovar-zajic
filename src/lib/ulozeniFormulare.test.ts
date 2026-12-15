// Uložení formuláře: jedno naráz, každý řádek jednou (viz lib/ulozeniFormulare.ts, 2. 12. 2026).
// Data jsou vymyšlená.
import { describe, expect, it, vi } from 'vitest';
import { vytvorUlozeni, type RadekFormulare } from './ulozeniFormulare';

/** Uložení, které doběhne, až když se to řekne. */
function rucni(vysledek = true) {
  let dokonci!: (uspelo?: boolean) => void;
  let selze!: (chyba: Error) => void;
  const slib = new Promise<boolean>((resolve, reject) => {
    dokonci = (uspelo = vysledek) => resolve(uspelo);
    selze = reject;
  });
  const uloz = vi.fn((_cekalo: boolean) => slib);
  return { uloz, dokonci, selze };
}
/** Nechá doběhnout vyřizování slibů. */
const dokonciVse = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('spust — uložení běží vždy jen jedno', () => {
  it('když nic neběží, spustí se hned a vrátí výsledek', async () => {
    const u = vytvorUlozeni();
    const { uloz, dokonci } = rucni();
    const vysledek = u.spust(uloz);
    expect(uloz).toHaveBeenCalledWith(false);
    expect(u.bezi()).toBe(true);
    dokonci();
    await expect(vysledek).resolves.toBe(true);
    expect(u.bezi()).toBe(false);
  });

  it('vrací i neúspěch a po něm jde hned spustit další', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni(false);
    const vysledek = u.spust(prvni.uloz);
    prvni.dokonci();
    await expect(vysledek).resolves.toBe(false);
    const druhe = rucni();
    void u.spust(druhe.uloz);
    expect(druhe.uloz).toHaveBeenCalledWith(false);
    druhe.dokonci();
    await dokonciVse();
  });

  it('druhá žádost za chodu nezačne vedle prvního, ale po něm — a už jako odložená', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    void u.spust(prvni.uloz);
    const druheVysledek = u.spust(druhe.uloz);
    expect(druhe.uloz).not.toHaveBeenCalled();
    prvni.dokonci();
    await dokonciVse();
    expect(druhe.uloz).toHaveBeenCalledTimes(1);
    expect(druhe.uloz).toHaveBeenCalledWith(true);
    expect(u.bezi()).toBe(true);
    druhe.dokonci();
    await expect(druheVysledek).resolves.toBe(true);
    expect(u.bezi()).toBe(false);
  });

  it('víc žádostí za chodu se sloučí do jedné; spustí se ta poslední zadaná a všechny dostanou její výsledek', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    const treti = rucni();
    void u.spust(prvni.uloz);
    const a = u.spust(druhe.uloz);
    const b = u.spust(treti.uloz);
    expect(a).toBe(b);
    prvni.dokonci();
    await dokonciVse();
    expect(druhe.uloz).not.toHaveBeenCalled();
    expect(treti.uloz).toHaveBeenCalledTimes(1);
    treti.dokonci();
    await expect(Promise.all([a, b])).resolves.toEqual([true, true]);
  });

  it('žádost, která přijde za chodu odloženého uložení, čeká na další a nevmáčkne se mezi ně', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    const treti = rucni();
    void u.spust(prvni.uloz);
    void u.spust(druhe.uloz);
    prvni.dokonci();
    await dokonciVse();
    // Odložené běží; třetí žádost musí počkat na jeho konec.
    expect(u.bezi()).toBe(true);
    void u.spust(treti.uloz);
    expect(treti.uloz).not.toHaveBeenCalled();
    druhe.dokonci();
    await dokonciVse();
    expect(treti.uloz).toHaveBeenCalledWith(true);
    treti.dokonci();
    await dokonciVse();
    expect(u.bezi()).toBe(false);
  });

  it('po neúspěšném uložení se čekající samo nepustí (formulář zůstal celý, člověk vidí chybu)', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni(false);
    const druhe = rucni();
    void u.spust(prvni.uloz);
    const cekajici = u.spust(druhe.uloz);
    prvni.dokonci();
    await expect(cekajici).resolves.toBe(false);
    expect(druhe.uloz).not.toHaveBeenCalled();
    expect(u.bezi()).toBe(false);
  });

  it('po chybě (výjimce) se čekající nepustí, volající první žádosti chybu dostane a zámek se uvolní', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    const prvniVysledek = u.spust(prvni.uloz);
    const cekajici = u.spust(druhe.uloz);
    prvni.selze(new Error('spadlo to'));
    await expect(prvniVysledek).rejects.toThrow('spadlo to');
    await expect(cekajici).resolves.toBe(false);
    expect(druhe.uloz).not.toHaveBeenCalled();
    expect(u.bezi()).toBe(false);
    const dalsi = rucni();
    void u.spust(dalsi.uloz);
    expect(dalsi.uloz).toHaveBeenCalledWith(false);
    dalsi.dokonci();
    await dokonciVse();
  });

  it('chyba odloženého uložení se předá tomu, kdo na něj čeká, a zámek se uvolní', async () => {
    const u = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    void u.spust(prvni.uloz);
    const cekajici = u.spust(druhe.uloz);
    const odmitnuto = expect(cekajici).rejects.toThrow('až při druhém');
    prvni.dokonci();
    await dokonciVse();
    druhe.selze(new Error('až při druhém'));
    await odmitnuto;
    expect(u.bezi()).toBe(false);
  });

  it('dvě samostatná uložení (dva formuláře) se navzájem neblokují', () => {
    const a = vytvorUlozeni();
    const b = vytvorUlozeni();
    const prvni = rucni();
    const druhe = rucni();
    void a.spust(prvni.uloz);
    void b.spust(druhe.uloz);
    expect(druhe.uloz).toHaveBeenCalledWith(false);
  });
});

type Radek = RadekFormulare & { tankId: string };
const radek = (beerId: string, pkgId: string, qty: string, tankId = ''): Radek => ({ beerId, pkgId, qty, tankId });
const prazdny = () => radek('', '', '');

describe('zbytek — co po uložení zůstane ve formuláři', () => {
  it('uložené řádky odejdou, zbytek zůstane na svých místech', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const b = radek('A', '20', '3');
    const start = [a, b, prazdny(), prazdny()];
    const novy = radek('B', '30', '4');
    // Za chodu uložení člověk napsal pivo B do třetího řádku.
    const ted = [a, b, novy, start[3]];
    expect(u.zbytek(ted, start, [a, b])).toEqual([null, null, novy, null]);
  });

  it('řádek napůl rozepsaný (nešel do databáze) a nezměněný odejde taky — jako dřív celý formulář', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const polovic = radek('B', '', '');
    const start = [a, polovic];
    expect(u.zbytek([a, polovic], start, [a])).toEqual([null, null]);
  });

  it('napůl rozepsaný řádek, který člověk za chodu dopsal, zůstane', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const polovic = radek('B', '', '');
    const dopsany = { ...polovic, pkgId: '30', qty: '2' };
    expect(u.zbytek([a, dopsany], [a, polovic], [a])).toEqual([null, dopsany]);
  });

  it('uložený řádek s počtem přepsaným nahoru: zbývá rozdíl (formulář ukazuje celkový počet)', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7', 't1');
    const prepsany = { ...a, qty: '9' };
    const vysledek = u.zbytek([prepsany], [a], [a]);
    expect(vysledek).toEqual([{ beerId: 'A', pkgId: '30', qty: '2', tankId: 't1' }]);
  });

  it('uložený řádek s počtem přepsaným na stejný nebo nižší (i smazaný křížkem): nic nezbývá', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const b = radek('B', '30', '5');
    expect(u.zbytek([{ ...a, qty: '7' }, { ...b, qty: '3' }], [a, b], [a, b])).toEqual([null, null]);
    expect(u.zbytek([{ ...a, qty: '0' }], [a], [a])).toEqual([null]);
  });

  it('jiné pivo nebo obal ve stejném místě je nový řádek, ne přepsaný uložený', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const jinePivo = radek('B', '30', '4');
    const jinyObal = radek('A', '20', '4');
    expect(u.zbytek([jinePivo], [a], [a])).toEqual([jinePivo]);
    expect(u.zbytek([jinyObal], [a], [a])).toEqual([jinyObal]);
  });

  it('nový řádek stejného piva a obalu v JINÉM místě (hlas, fotka) se nepočítá jako přepsání', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const dopsany = radek('A', '30', '3');
    expect(u.zbytek([a, dopsany], [a, prazdny()], [a])).toEqual([null, dopsany]);
  });

  it('s volbou rozdil: false se přepsaný řádek nechá, jak je', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const prepsany = { ...a, qty: '9' };
    expect(u.zbytek([prepsany], [a], [a], { rozdil: false })).toEqual([prepsany]);
  });

  it('nic nemění na vstupu', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const ted = [{ ...a, qty: '9' }];
    const kopie = JSON.parse(JSON.stringify(ted));
    u.zbytek(ted, [a], [a]);
    expect(ted).toEqual(kopie);
  });

  it('opakované zavolání dá totéž (React si funkci při aktualizaci stavu může zavolat víckrát)', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const novy = radek('B', '30', '4');
    const ted = [{ ...a, qty: '9' }, novy];
    const prvni = u.zbytek(ted, [a, prazdny()], [a]);
    const druhe = u.zbytek(ted, [a, prazdny()], [a]);
    expect(druhe).toEqual(prvni);
  });

  it('nic si nepamatuje — nic neoznačí jako uložené (od toho je `oznac`)', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    u.zbytek([a], [a], [a]);
    expect(u.neulozene([a])).toEqual([a]);
  });
});

describe('oznac a neulozene — co se už uložilo, se podruhé nenabídne', () => {
  it('uložené řádky ze starého stavu obrazovky se vyřadí, ostatní zůstanou', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const b = radek('B', '30', '4');
    // Starý stav obrazovky (ještě před překreslením po uložení A) ukazuje A i B.
    const staryStav = [a, b];
    expect(u.neulozene(staryStav)).toEqual([a, b]);
    u.oznac(staryStav, [a], [a]);
    expect(u.neulozene(staryStav)).toEqual([b]);
  });

  it('vyřadí i uložený řádek, který člověk za chodu přepsal (jeho původní podoba může být ve starém stavu)', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const prepsany = { ...a, qty: '9' };
    u.oznac([prepsany], [a], [a]);
    expect(u.neulozene([a])).toEqual([]);          // starý stav s původním řádkem
    expect(u.neulozene([prepsany])).toEqual([]);   // přepsaný řádek už je započítaný v rozdílu
    // Rozdíl, který ve formuláři zbude, je nový řádek — ten se uložit smí.
    const zbyva = u.zbytek([prepsany], [a], [a]).filter((r): r is Radek => r !== null);
    expect(u.neulozene(zbyva)).toHaveLength(1);
  });

  it('s volbou rozdil: false přepsaný řádek označený není (nechá se, jak je)', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const prepsany = { ...a, qty: '9' };
    u.oznac([prepsany], [a], [a], { rozdil: false });
    expect(u.neulozene([a])).toEqual([]);
    expect(u.neulozene([prepsany])).toEqual([prepsany]);
  });

  it('uložené řádky se vyřadí, i když už v aktuálním formuláři nejsou', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    u.oznac([], [a], [a]);
    expect(u.neulozene([a])).toEqual([]);
  });

  it('nic nezapamatuje o řádcích, které se neuložily', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const polovic = radek('B', '', '');
    u.oznac([a, polovic], [a, polovic], [a]);
    expect(u.neulozene([polovic])).toEqual([polovic]);
  });

  it('řádek nového piva ve stejném místě, jako byl uložený, se neoznačí', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const jinePivo = radek('B', '30', '4');
    u.oznac([jinePivo], [a], [a]);
    expect(u.neulozene([jinePivo])).toEqual([jinePivo]);
  });

  it('nic nemění na vstupu', () => {
    const u = vytvorUlozeni();
    const a = radek('A', '30', '7');
    const ted = [{ ...a, qty: '9' }];
    const kopie = JSON.parse(JSON.stringify(ted));
    u.oznac(ted, [a], [a]);
    expect(ted).toEqual(kopie);
  });
});
