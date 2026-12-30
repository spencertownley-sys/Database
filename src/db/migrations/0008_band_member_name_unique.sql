-- Member names are unique per band, ignoring case. Older versions of
-- updateMemberProfile let a member rename themselves to a name already in use,
-- so a database may hold such duplicates; creating the index would then fail
-- and stop the app from starting. In that case this skips the index (with a
-- NOTICE listing how many) instead: rename the duplicates and run the CREATE
-- UNIQUE INDEX statement below by hand. The app checks names before writing
-- either way, so the index only closes the race between two simultaneous joins.
DO $$
DECLARE
	duplicate_count integer;
BEGIN
	SELECT count(*) INTO duplicate_count FROM (
		SELECT 1 FROM "band_members" GROUP BY "band_id", lower("name") HAVING count(*) > 1
	) d;
	IF duplicate_count = 0 THEN
		CREATE UNIQUE INDEX IF NOT EXISTS "band_members_band_name_unique" ON "band_members" USING btree ("band_id",lower("name"));
	ELSE
		RAISE NOTICE 'Skipped band_members_band_name_unique: % band/name pairs are duplicated.', duplicate_count;
	END IF;
END $$;
