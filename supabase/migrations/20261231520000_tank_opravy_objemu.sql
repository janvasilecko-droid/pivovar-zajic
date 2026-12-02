-- 🛢️ Ruční oprava objemu tanku — skutečný zbytek a výtrata z něj.
--
-- Majitel 2. 12. 2026: „U sklepa dej možnost ručně opravit objem. Ty pak
-- z toho můžeš počítat výtraty."
--
-- Objem v tanku appka vede sama: počáteční objem cyklu mínus to, co se
-- stočilo, plus nebo mínus přečerpání. Skutečnost se od toho liší (kvasnice,
-- vzorky, pěna, odhad výstavu) a dosud se to dalo jen přepsat v okně
-- „Upravit" — bez stopy, takže z toho nešlo nic spočítat.
--
-- Teď je u tanku tlačítko „Opravit objem": člověk napíše, kolik v tanku
-- skutečně je, a appka zavolá funkci níž. Ta v jednom kroku zapíše, co appka
-- ukazovala a co je skutečně (rozdíl = výtrata, nebo „navíc"), a stav tanku
-- nastaví na skutečný. Sklep z těch záznamů ukazuje výtratu u tanku
-- i v záložce Ztráty.
--
-- Nic se tu nepřepočítává zpětně a nic se nemaže — tabulka je nová a začíná
-- prázdná (pravidlo „Data neopravuj").

CREATE TABLE IF NOT EXISTS public.tank_opravy_objemu (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Jednorázový klíč z appky: druhý pokus po výpadku spojení (odpověď
  -- nedošla, ale oprava už proběhla) se nezapíše podruhé.
  klic text NOT NULL UNIQUE,
  tank_id uuid REFERENCES public.cellar_tanks(id) ON DELETE SET NULL,
  -- Tank a pivo i textem — záznam musí jít ukázat, i když se tank přejmenuje
  -- nebo se v něm vystřídá pivo.
  tank_label text,
  beer_id uuid REFERENCES public.beers(id) ON DELETE SET NULL,
  beer_name text,
  -- Začátek cyklu tanku v okamžiku opravy (cellar_tanks.started_at): podle
  -- něj se oprava přiřadí k cyklu.
  cyklus_od timestamptz,
  -- Počáteční objem cyklu (výstav) v okamžiku opravy — základ pro procento.
  pocatek_l numeric,
  -- Co appka ukazovala a co je v tanku skutečně.
  objem_pred_l numeric NOT NULL,
  objem_po_l numeric NOT NULL,
  -- Skutečnost − appka: záporné = výtrata (v tanku je méně), kladné = navíc.
  rozdil_l numeric GENERATED ALWAYS AS (objem_po_l - objem_pred_l) STORED,
  poznamka text,
  -- Kdo opravoval: vyplní databáze z přihlášení (appka to neposílá).
  provedl uuid DEFAULT auth.uid(),
  provedl_jmeno text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tank_opravy_objemu_po CHECK (objem_po_l >= 0 AND objem_po_l <= 100000),
  CONSTRAINT tank_opravy_objemu_delky CHECK (
    char_length(klic) BETWEEN 8 AND 100
    AND char_length(coalesce(poznamka, '')) <= 500
    AND char_length(coalesce(tank_label, '')) <= 200
    AND char_length(coalesce(beer_name, '')) <= 200
  )
);

COMMENT ON TABLE public.tank_opravy_objemu IS
  'Ruční opravy objemu tanku (tlačítko „Opravit objem" ve Sklepě): co appka ukazovala, co je skutečně, rozdíl = výtrata. Zapisuje jen funkce oprav_objem_tanku.';

ALTER TABLE public.tank_opravy_objemu ENABLE ROW LEVEL SECURITY;

-- Číst smí každý přihlášený (Sklep, Ztráty). Zapisovat z appky přímo nesmí
-- nikdo — jen funkce níž, která zároveň nastaví stav tanku. Jinak by mohl
-- vzniknout záznam o opravě, která se v tanku neprovedla, nebo naopak.
DROP POLICY IF EXISTS "auth_read_tank_opravy_objemu" ON public.tank_opravy_objemu;
CREATE POLICY "auth_read_tank_opravy_objemu" ON public.tank_opravy_objemu
  FOR SELECT TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_tank_opravy_objemu_tank
  ON public.tank_opravy_objemu (tank_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tank_opravy_objemu_kdy
  ON public.tank_opravy_objemu (created_at DESC);

-- Oprava objemu v jednom kroku.
--
-- p_ocekavany_l = kolik appka ukazovala, když člověk psal skutečný objem.
-- Když je v tanku mezitím jiné číslo (z tanku se zrovna stáčelo, nebo ho
-- opravil někdo jiný), nic se nezmění a funkce vrátí 'zmeneno' s tím, co
-- v tanku je teď — člověk se má podívat znovu. Jinak by se oprava počítala
-- od čísla, které už neplatí, a výtrata by vyšla špatně.
--
-- Výsledek (jsonb):
--   {"stav": "provedeno", "objem_l": …}  oprava zapsaná, tank nastavený
--   {"stav": "jiz_provedeno"}             stejný klíč už jednou prošel
--   {"stav": "zmeneno", "objem_l": …}     tank mezitím ukazuje jiné číslo
--   {"stav": "nic", "objem_l": …}         skutečnost = appka, není co opravit
CREATE OR REPLACE FUNCTION public.oprav_objem_tanku(
  p_tank_id uuid,
  p_ocekavany_l numeric,
  p_skutecny_l numeric,
  p_klic text,
  p_poznamka text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tank public.cellar_tanks%ROWTYPE;
  v_ted numeric;
  v_jmeno text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.user_can_edit_module('cellar') THEN
    RAISE EXCEPTION 'Nemas opravneni upravovat Sklep';
  END IF;
  IF p_klic IS NULL OR char_length(p_klic) < 8 OR char_length(p_klic) > 100 THEN
    RAISE EXCEPTION 'Chybi klic opravy';
  END IF;
  IF p_tank_id IS NULL OR p_ocekavany_l IS NULL THEN
    RAISE EXCEPTION 'Chybi tank nebo puvodni objem';
  END IF;
  IF p_skutecny_l IS NULL OR p_skutecny_l < 0 OR p_skutecny_l > 100000 THEN
    RAISE EXCEPTION 'Skutecny objem musi byt 0 az 100000 l';
  END IF;
  IF char_length(coalesce(p_poznamka, '')) > 500 THEN
    RAISE EXCEPTION 'Poznamka je moc dlouha';
  END IF;

  -- Zámek tanku: souběžné stáčení nebo druhá oprava počká, až tahle doběhne.
  SELECT * INTO v_tank FROM public.cellar_tanks WHERE id = p_tank_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tank neexistuje';
  END IF;

  -- Až po zámku: opakovaný pokus se stejným klíčem tu už najde záznam
  -- z prvního (a neskončí omylem jako 'zmeneno').
  IF EXISTS (SELECT 1 FROM public.tank_opravy_objemu WHERE klic = p_klic) THEN
    RETURN jsonb_build_object('stav', 'jiz_provedeno');
  END IF;

  v_ted := round(coalesce(v_tank.current_volume_l, 0), 1);
  IF v_ted <> round(p_ocekavany_l, 1) THEN
    RETURN jsonb_build_object('stav', 'zmeneno', 'objem_l', v_ted);
  END IF;
  IF v_ted = round(p_skutecny_l, 1) THEN
    RETURN jsonb_build_object('stav', 'nic', 'objem_l', v_ted);
  END IF;

  SELECT nullif(btrim(display_name), '') INTO v_jmeno FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.tank_opravy_objemu (
    klic, tank_id, tank_label, beer_id, beer_name, cyklus_od, pocatek_l,
    objem_pred_l, objem_po_l, poznamka, provedl_jmeno
  ) VALUES (
    p_klic, v_tank.id, v_tank.label, v_tank.current_beer_id, v_tank.current_beer_name,
    v_tank.started_at, v_tank.initial_volume_l,
    coalesce(v_tank.current_volume_l, 0), round(p_skutecny_l, 1),
    nullif(btrim(coalesce(p_poznamka, '')), ''),
    coalesce(v_jmeno, auth.jwt() ->> 'email')
  );

  UPDATE public.cellar_tanks
  SET current_volume_l = round(p_skutecny_l, 1),
      updated_at = now()
  WHERE id = v_tank.id;

  RETURN jsonb_build_object('stav', 'provedeno', 'objem_l', round(p_skutecny_l, 1));
END;
$$;

REVOKE ALL ON FUNCTION public.oprav_objem_tanku(uuid, numeric, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.oprav_objem_tanku(uuid, numeric, numeric, text, text) TO authenticated;
