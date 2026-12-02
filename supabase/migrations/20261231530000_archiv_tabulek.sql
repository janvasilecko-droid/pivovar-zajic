-- 📚 Starší data z tabulek na Disku (do 30. 6. 2026) — jen pro statistiky.
--
-- Majitel 2. 12. 2026: „ber tyhle data jen pro tvorbu statistik a grafu",
-- „tyhle data vem do června a od července už máš v aplikaci" a „nic
-- neupravuj v datech". Tabulky: Stáčení KEG, Řezání, Stáčení lahví,
-- Fasování prodejna, Výdej objednávky WhatsApp.
--
-- Soubory nahrává správce v appce (Excel → Import → Starší data do
-- statistik). Appka je přečte v telefonu nebo počítači a pošle sem řádky po
-- dávkách: archiv_tabulek_zacni → archiv_tabulek_pridej (opakovaně) →
-- archiv_tabulek_dokonci. Teprve dokončení nové nahrání zapne a dřívější
-- nahrání téhož druhu smaže — do té doby statistiky vidí to staré celé, nikdy
-- půlku (RLS níž ukazuje jen řádky zapnutého nahrání).
--
-- Do provozních tabulek (stáčení, objednávky, sklad, fasování) se odsud nic
-- nezapisuje a nic se tu nepřepočítává. Řádek = jeden obal jednoho řádku
-- tabulky (např. 13× 50 l 12° Světlé z řádku 16), jak je v tabulce napsaný.

CREATE TABLE IF NOT EXISTS public.archiv_tabulek_nahrani (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zdroj text NOT NULL,
  soubor text NOT NULL,
  -- priprava = řádky se teprve posílají; aktivni = statistiky z něj počítají.
  stav text NOT NULL DEFAULT 'priprava',
  radku_ocekavano integer NOT NULL,
  -- Co appka v souboru spočítala (litry po měsících, sporná místa…) — k přehledu.
  souhrn jsonb,
  nahral uuid DEFAULT auth.uid(),
  nahral_jmeno text,
  created_at timestamptz NOT NULL DEFAULT now(),
  aktivovano_at timestamptz,
  CONSTRAINT archiv_tabulek_nahrani_zdroj CHECK (zdroj IN ('keg', 'rezani', 'lahve', 'prodejna', 'objednavky')),
  CONSTRAINT archiv_tabulek_nahrani_stav CHECK (stav IN ('priprava', 'aktivni')),
  CONSTRAINT archiv_tabulek_nahrani_radku CHECK (radku_ocekavano BETWEEN 1 AND 50000),
  CONSTRAINT archiv_tabulek_nahrani_soubor CHECK (char_length(soubor) BETWEEN 1 AND 300)
);

-- Zapnuté je u každého druhu nejvýš jedno nahrání.
CREATE UNIQUE INDEX IF NOT EXISTS uq_archiv_tabulek_nahrani_aktivni
  ON public.archiv_tabulek_nahrani (zdroj) WHERE stav = 'aktivni';

CREATE TABLE IF NOT EXISTS public.archiv_tabulek (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nahrani_id uuid NOT NULL REFERENCES public.archiv_tabulek_nahrani(id) ON DELETE CASCADE,
  zdroj text NOT NULL,
  den date NOT NULL,
  -- Číslo řádku v tabulce — ať jde každé číslo dohledat v původním souboru.
  radek integer NOT NULL,
  -- Přiřazené pivo (jméno z katalogu appky, vlastní jméno, nebo „Neuvedené pivo")
  -- a jak bylo napsané v tabulce (sloupec piva, poznámka, sloupec odběratele).
  pivo text NOT NULL,
  pivo_text text,
  beer_id uuid REFERENCES public.beers(id) ON DELETE SET NULL,
  limonada boolean NOT NULL DEFAULT false,
  -- Jen objednávky a prodejna: odběratel, jak je v tabulce (i doplněný z řádku výš).
  odberatel_text text,
  druh_obalu text NOT NULL,
  objem_l numeric(6, 2) NOT NULL,
  -- Záporné kusy = vratka, jak je v tabulce.
  kusu numeric(10, 2) NOT NULL,
  litry numeric(12, 2) GENERATED ALWAYS AS (round(kusu * objem_l, 2)) STORED,
  CONSTRAINT archiv_tabulek_zdroj CHECK (zdroj IN ('keg', 'rezani', 'lahve', 'prodejna', 'objednavky')),
  -- Z tabulek jen do 30. 6. 2026; od 1. 7. 2026 jsou data v appce.
  CONSTRAINT archiv_tabulek_den CHECK (den BETWEEN DATE '2015-01-01' AND DATE '2026-06-30'),
  CONSTRAINT archiv_tabulek_radek CHECK (radek BETWEEN 1 AND 1000000),
  CONSTRAINT archiv_tabulek_obal CHECK (druh_obalu IN ('keg', 'bottle') AND objem_l > 0 AND objem_l <= 100),
  CONSTRAINT archiv_tabulek_kusu CHECK (kusu <> 0 AND abs(kusu) <= 100000),
  CONSTRAINT archiv_tabulek_delky CHECK (
    char_length(pivo) BETWEEN 1 AND 120
    AND char_length(coalesce(pivo_text, '')) <= 300
    AND char_length(coalesce(odberatel_text, '')) <= 300
  )
);

CREATE INDEX IF NOT EXISTS idx_archiv_tabulek_nahrani ON public.archiv_tabulek (nahrani_id);
CREATE INDEX IF NOT EXISTS idx_archiv_tabulek_zdroj_den ON public.archiv_tabulek (zdroj, den);

COMMENT ON TABLE public.archiv_tabulek IS
  'Starší data z tabulek na Disku (do 30. 6. 2026) jen pro statistiky. Zapisují jen funkce archiv_tabulek_*; statistiky vidí jen zapnuté nahrání.';
COMMENT ON TABLE public.archiv_tabulek_nahrani IS
  'Nahrání starých tabulek (jedno zapnuté na druh). Zapisují jen funkce archiv_tabulek_*.';

ALTER TABLE public.archiv_tabulek_nahrani ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archiv_tabulek ENABLE ROW LEVEL SECURITY;

-- Číst smí každý přihlášený (statistiky); zapisovat jen funkce níž (žádná
-- politika na INSERT/UPDATE/DELETE = z appky přímo nejde).
DROP POLICY IF EXISTS "auth_read_archiv_tabulek_nahrani" ON public.archiv_tabulek_nahrani;
CREATE POLICY "auth_read_archiv_tabulek_nahrani" ON public.archiv_tabulek_nahrani
  FOR SELECT TO authenticated USING (true);

-- Řádky jen ze zapnutého nahrání — rozpracované (nebo spadlé) nahrání
-- statistiky nikdy neuvidí napůl.
DROP POLICY IF EXISTS "auth_read_archiv_tabulek" ON public.archiv_tabulek;
CREATE POLICY "auth_read_archiv_tabulek" ON public.archiv_tabulek
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.archiv_tabulek_nahrani n
      WHERE n.id = archiv_tabulek.nahrani_id AND n.stav = 'aktivni'
    )
  );

-- Kdo smí nahrávat: správce (profiles.role = 'admin'), stejně jako u
-- nastavení Exportu e-mailem.
CREATE OR REPLACE FUNCTION public.archiv_tabulek_je_spravce()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin');
$$;

-- 1) Začít nahrání jednoho souboru (jednoho druhu).
CREATE OR REPLACE FUNCTION public.archiv_tabulek_zacni(
  p_zdroj text,
  p_soubor text,
  p_radku integer,
  p_souhrn jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_jmeno text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.archiv_tabulek_je_spravce() THEN
    RAISE EXCEPTION 'Nahravat smi jen spravce';
  END IF;
  IF p_zdroj IS NULL OR p_zdroj NOT IN ('keg', 'rezani', 'lahve', 'prodejna', 'objednavky') THEN
    RAISE EXCEPTION 'Neznamy druh tabulky';
  END IF;
  IF p_radku IS NULL OR p_radku < 1 OR p_radku > 50000 THEN
    RAISE EXCEPTION 'Pocet radku musi byt 1 az 50000';
  END IF;
  IF p_soubor IS NULL OR char_length(btrim(p_soubor)) = 0 THEN
    RAISE EXCEPTION 'Chybi nazev souboru';
  END IF;

  -- Rozpracované (spadlé) nahrání téhož druhu pryč — zapnuté zůstává.
  DELETE FROM public.archiv_tabulek_nahrani WHERE zdroj = p_zdroj AND stav = 'priprava';

  SELECT nullif(btrim(display_name), '') INTO v_jmeno FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.archiv_tabulek_nahrani (zdroj, soubor, radku_ocekavano, souhrn, nahral_jmeno)
  VALUES (p_zdroj, left(btrim(p_soubor), 300), p_radku, p_souhrn, coalesce(v_jmeno, auth.jwt() ->> 'email'))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- 2) Přidat dávku řádků (nejvýš 2000 najednou).
CREATE OR REPLACE FUNCTION public.archiv_tabulek_pridej(p_nahrani uuid, p_radky jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zdroj text;
  v_stav text;
  v_pocet integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.archiv_tabulek_je_spravce() THEN
    RAISE EXCEPTION 'Nahravat smi jen spravce';
  END IF;
  SELECT zdroj, stav INTO v_zdroj, v_stav FROM public.archiv_tabulek_nahrani WHERE id = p_nahrani FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nahrani neexistuje (zacni znovu)';
  END IF;
  IF v_stav <> 'priprava' THEN
    RAISE EXCEPTION 'Nahrani uz je dokoncene';
  END IF;
  IF p_radky IS NULL OR jsonb_typeof(p_radky) <> 'array'
     OR jsonb_array_length(p_radky) = 0 OR jsonb_array_length(p_radky) > 2000 THEN
    RAISE EXCEPTION 'Davka musi mit 1 az 2000 radku';
  END IF;

  INSERT INTO public.archiv_tabulek (
    nahrani_id, zdroj, den, radek, pivo, pivo_text, beer_id, limonada, odberatel_text, druh_obalu, objem_l, kusu
  )
  SELECT
    p_nahrani, v_zdroj, r.den, r.radek, btrim(r.pivo), nullif(btrim(r.pivo_text), ''), r.beer_id,
    coalesce(r.limonada, false), nullif(btrim(r.odberatel_text), ''), r.druh_obalu, r.objem_l, r.kusu
  FROM jsonb_to_recordset(p_radky) AS r(
    den date, radek integer, pivo text, pivo_text text, beer_id uuid, limonada boolean,
    odberatel_text text, druh_obalu text, objem_l numeric, kusu numeric
  );
  GET DIAGNOSTICS v_pocet = ROW_COUNT;
  RETURN v_pocet;
END;
$$;

-- 3) Dokončit: sedí počet → zapnout nové nahrání, dřívější téhož druhu smazat.
CREATE OR REPLACE FUNCTION public.archiv_tabulek_dokonci(p_nahrani uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zdroj text;
  v_stav text;
  v_ocekavano integer;
  v_pocet integer;
  v_litry numeric;
  v_od date;
  v_do date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.archiv_tabulek_je_spravce() THEN
    RAISE EXCEPTION 'Nahravat smi jen spravce';
  END IF;
  SELECT zdroj, stav, radku_ocekavano INTO v_zdroj, v_stav, v_ocekavano
  FROM public.archiv_tabulek_nahrani WHERE id = p_nahrani FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nahrani neexistuje (zacni znovu)';
  END IF;

  SELECT count(*), coalesce(sum(litry), 0), min(den), max(den)
  INTO v_pocet, v_litry, v_od, v_do
  FROM public.archiv_tabulek WHERE nahrani_id = p_nahrani;

  IF v_stav = 'aktivni' THEN
    RETURN jsonb_build_object('stav', 'jiz_dokonceno', 'zdroj', v_zdroj, 'radku', v_pocet, 'litry', v_litry, 'od', v_od, 'do', v_do);
  END IF;
  IF v_pocet <> v_ocekavano THEN
    RAISE EXCEPTION 'Doslo % radku z % (zkus Ulozit znovu)', v_pocet, v_ocekavano;
  END IF;

  -- Dřívější nahrání téhož druhu (i jeho řádky — ON DELETE CASCADE) pryč…
  DELETE FROM public.archiv_tabulek_nahrani WHERE zdroj = v_zdroj AND id <> p_nahrani;
  -- …a nové zapnout. Obojí v jedné transakci: statistiky vidí buď staré, nebo nové.
  UPDATE public.archiv_tabulek_nahrani
  SET stav = 'aktivni', aktivovano_at = now()
  WHERE id = p_nahrani;

  RETURN jsonb_build_object('stav', 'dokonceno', 'zdroj', v_zdroj, 'radku', v_pocet, 'litry', v_litry, 'od', v_od, 'do', v_do);
END;
$$;

REVOKE ALL ON FUNCTION public.archiv_tabulek_je_spravce() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archiv_tabulek_zacni(text, text, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archiv_tabulek_pridej(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archiv_tabulek_dokonci(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archiv_tabulek_je_spravce() TO authenticated;
GRANT EXECUTE ON FUNCTION public.archiv_tabulek_zacni(text, text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archiv_tabulek_pridej(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archiv_tabulek_dokonci(uuid) TO authenticated;
