-- 🏠 Odběratelé ze starých tabulek (Výdej objednávek do 30. 6. 2026) → odběratelé v appce.
--
-- Majitel 3. 12. 2026 k odběratelům z tabulek: „Tak to udělej" a „co ty
-- neznámý nebo nejasný položky". Jméno odběratele v tabulce je psané rukou
-- (zkratky, překlepy, víc odběratelů na řádku). Appka navrhne odběratele
-- z katalogu (lib/archivOdberatele.ts) a správce návrh potvrdí nebo rozhodne
-- jinak. Tady se ukládá jen to rozhodnutí — jedno na zápis jména:
--   • place_id       … odběratel z katalogu appky,
--   • vlastni_jmeno  … odběratel, který v appce není (bývalý) — jméno pro statistiku,
--   • neuvedeny      … bez odběratele (v tabulce je pivo, akce, nesmysl).
-- Archiv (archiv_tabulek) ani provozní tabulky se nemění; nové nahrání
-- tabulky rozhodnutí neruší (klíčem je zápis jména bez háčků a velkých písmen).
--
-- Číst smí každý přihlášený (statistiky), zapisovat jen správce přes funkci.

CREATE TABLE IF NOT EXISTS public.archiv_odberatele (
  -- Jméno z tabulky bez háčků, malými, interpunkce = mezera (normPlaceName v appce).
  jmeno_norm text PRIMARY KEY,
  -- Jak je jméno v tabulce napsané (nejčastější zápis) — k přehledu.
  jmeno text NOT NULL,
  place_id uuid REFERENCES public.places(id) ON DELETE SET NULL,
  vlastni_jmeno text,
  neuvedeny boolean NOT NULL DEFAULT false,
  nastavil uuid DEFAULT auth.uid(),
  nastavil_jmeno text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT archiv_odberatele_jmeno_norm_delka CHECK (char_length(jmeno_norm) BETWEEN 1 AND 200 AND jmeno_norm = btrim(jmeno_norm)),
  CONSTRAINT archiv_odberatele_jmeno_delka CHECK (char_length(jmeno) BETWEEN 1 AND 200),
  CONSTRAINT archiv_odberatele_vlastni_delka CHECK (vlastni_jmeno IS NULL OR char_length(btrim(vlastni_jmeno)) BETWEEN 1 AND 120),
  -- Nejvýš jedno z rozhodnutí (odběratel smazaný z katalogu → place_id NULL = zase nepřiřazené).
  CONSTRAINT archiv_odberatele_jedno CHECK (
    (CASE WHEN place_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN vlastni_jmeno IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN neuvedeny THEN 1 ELSE 0 END) <= 1
  )
);

ALTER TABLE public.archiv_odberatele ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS archiv_odberatele_cteni ON public.archiv_odberatele;
CREATE POLICY archiv_odberatele_cteni ON public.archiv_odberatele
  FOR SELECT TO authenticated USING (true);
-- Žádná politika pro zápis: zapisuje jen funkce níž (SECURITY DEFINER, kontrola správce).

-- Uložit rozhodnutí (dávka až 500 jmen najednou — „Potvrdit" u skupiny návrhů).
-- Prvek: {"jmeno_norm": "...", "jmeno": "...", "place_id": "uuid"} nebo
-- {"vlastni_jmeno": "..."} nebo {"neuvedeny": true} nebo {"smazat": true}
-- (smazat = zpět na návrh appky). Vrací počet zpracovaných jmen.
CREATE OR REPLACE FUNCTION public.archiv_odberatele_uloz(p_zmeny jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  z jsonb;
  v_n integer := 0;
  v_jmeno text;
  v_norm text;
  v_place uuid;
  v_vlastni text;
  v_neuvedeny boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.archiv_tabulek_je_spravce() THEN
    RAISE EXCEPTION 'Prirazovat smi jen spravce';
  END IF;
  IF p_zmeny IS NULL OR jsonb_typeof(p_zmeny) <> 'array' OR jsonb_array_length(p_zmeny) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Zmen musi byt 1 az 500';
  END IF;

  SELECT nullif(btrim(display_name), '') INTO v_jmeno FROM public.profiles WHERE id = auth.uid();
  v_jmeno := coalesce(v_jmeno, auth.jwt() ->> 'email');

  FOR z IN SELECT * FROM jsonb_array_elements(p_zmeny) LOOP
    v_norm := btrim(coalesce(z ->> 'jmeno_norm', ''));
    IF v_norm = '' THEN
      RAISE EXCEPTION 'Chybi jmeno_norm';
    END IF;
    IF coalesce((z ->> 'smazat')::boolean, false) THEN
      DELETE FROM public.archiv_odberatele WHERE jmeno_norm = v_norm;
    ELSE
      v_place := nullif(z ->> 'place_id', '')::uuid;
      v_vlastni := nullif(btrim(coalesce(z ->> 'vlastni_jmeno', '')), '');
      v_neuvedeny := coalesce((z ->> 'neuvedeny')::boolean, false);
      IF v_place IS NULL AND v_vlastni IS NULL AND NOT v_neuvedeny THEN
        RAISE EXCEPTION 'Chybi rozhodnuti pro %', v_norm;
      END IF;
      INSERT INTO public.archiv_odberatele AS a (jmeno_norm, jmeno, place_id, vlastni_jmeno, neuvedeny, nastavil, nastavil_jmeno, updated_at)
      VALUES (v_norm, left(coalesce(nullif(btrim(z ->> 'jmeno'), ''), v_norm), 200), v_place, v_vlastni, v_neuvedeny, auth.uid(), v_jmeno, now())
      ON CONFLICT (jmeno_norm) DO UPDATE SET
        jmeno = EXCLUDED.jmeno,
        place_id = EXCLUDED.place_id,
        vlastni_jmeno = EXCLUDED.vlastni_jmeno,
        neuvedeny = EXCLUDED.neuvedeny,
        nastavil = EXCLUDED.nastavil,
        nastavil_jmeno = EXCLUDED.nastavil_jmeno,
        updated_at = now();
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.archiv_odberatele_uloz(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archiv_odberatele_uloz(jsonb) TO authenticated;
