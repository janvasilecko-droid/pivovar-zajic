-- 🛢️ Vyškrtnuté malé sudy — kolik jich chybělo, protože nebyl prázdný obal.
--
-- Majitel 2. 12. 2026: „všechny vyškrtlé malé sudy, to znamená sudy, na
-- které nejsou prázdné obaly (typicky Radek nebo Maneo), počítej a přidej do
-- statistiky… ať jde vidět, kolik malých sudů bylo skutečně objednáno,
-- stočeno a odesláno a kolik jich mohlo být objednaných, kdybychom měli
-- malých obalů víc, ať kdyžtak můžeme koupit další". A na otázku, jak je
-- počítat: „Tlačítko Vyškrtnout od teď".
--
-- Do té doby se vyškrtnutí nikde neukládalo: položka nad počet svítila
-- v objednávkách červeně, pak se ručně snížila nebo smazala a stopa zmizela.
-- Teď u ní je tlačítko „Vyškrtnout — není prázdný sud": objednávku sníží
-- a do téhle tabulky zapíše, kolik sudů a čeho chybělo. Statistika malých
-- sudů je čte jako „vyškrtnuto" (červeně) vedle objednaných, stočených
-- a odeslaných.
--
-- Nic se tu nepřepočítává zpětně a nic se nemaže — tabulka je nová a začíná
-- prázdná. Starší vyškrtnutí v datech nejsou (pravidlo „Data nehádat").

CREATE TABLE IF NOT EXISTS public.male_sudy_vyskrtnute (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Objednávka a řádek, ze kterých se škrtalo. Smazání objednávky záznam
  -- nesmaže: chybějící obal je fakt i tak (jen ztratí odkaz).
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE SET NULL,
  -- Jméno odběratele, pivo a obal se ukládají i textem — statistika je musí
  -- umět ukázat, i když se objednávka změní nebo smaže.
  place_name text,
  beer_id uuid REFERENCES public.beers(id) ON DELETE SET NULL,
  beer_name text,
  package_id uuid REFERENCES public.packages(id) ON DELETE SET NULL,
  objem_l numeric,
  kusu integer NOT NULL,
  -- Den objednávky pro statistiku: den závozu, jinak den objednání.
  den date NOT NULL,
  duvod text NOT NULL DEFAULT 'není prázdný sud',
  -- Kdo škrtal: vyplní databáze z přihlášení (appka ho neposílá).
  created_by text DEFAULT (auth.jwt() ->> 'email'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT male_sudy_vyskrtnute_kusu CHECK (kusu > 0 AND kusu <= 1000),
  CONSTRAINT male_sudy_vyskrtnute_delky CHECK (
    char_length(coalesce(place_name, '')) <= 200
    AND char_length(coalesce(beer_name, '')) <= 200
    AND char_length(duvod) BETWEEN 1 AND 200
  )
);

COMMENT ON TABLE public.male_sudy_vyskrtnute IS
  'Malé sudy vyškrtnuté z objednávek, protože nebyl prázdný obal (tlačítko „Vyškrtnout" u položky nad počet). Čte je Statistika → Malé sudy.';

ALTER TABLE public.male_sudy_vyskrtnute ENABLE ROW LEVEL SECURITY;

-- Číst smí každý přihlášený (statistika); zapisovat ten, kdo smí upravovat
-- objednávky — stejně jako order_items. Mazat a měnit nesmí nikdo z appky:
-- je to záznam o tom, co se stalo.
DROP POLICY IF EXISTS "auth_read_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute;
CREATE POLICY "auth_read_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "perm_insert_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute;
CREATE POLICY "perm_insert_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.user_can_edit_module('orders') OR public.user_can_edit_module('zavoz'))
    AND created_by IS NOT DISTINCT FROM (auth.jwt() ->> 'email')
  );

-- Jediné smazání: appka smaže záznam, který sama právě zapsala, když se
-- objednávku potom nepodařilo snížit (aby statistika neukazovala vyškrtnutí,
-- které se nestalo). Jen vlastní záznam a jen do 10 minut od zápisu.
DROP POLICY IF EXISTS "perm_delete_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute;
CREATE POLICY "perm_delete_male_sudy_vyskrtnute" ON public.male_sudy_vyskrtnute
  FOR DELETE TO authenticated
  USING (
    (public.user_can_edit_module('orders') OR public.user_can_edit_module('zavoz'))
    AND created_at > now() - interval '10 minutes'
    AND created_by = (auth.jwt() ->> 'email')
  );

CREATE INDEX IF NOT EXISTS idx_male_sudy_vyskrtnute_den ON public.male_sudy_vyskrtnute (den DESC);
CREATE INDEX IF NOT EXISTS idx_male_sudy_vyskrtnute_order ON public.male_sudy_vyskrtnute (order_id);
