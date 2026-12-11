-- OpenStreetMap way 1562531600, west of the Academic Block (relation 4110699).
-- Prefer the site that already contains the mapped Academic Block.
WITH academic_site AS (
  SELECT DISTINCT b.site_id AS id FROM buildings b
  JOIN sites s ON s.id=b.site_id AND s.org_id=b.org_id
  WHERE b.org_id='bmsit-pilot' AND b.footprint_key='academic'
), campus AS (
  SELECT id FROM academic_site
  UNION ALL
  SELECT id FROM sites
  WHERE org_id='bmsit-pilot' AND lower(trim(name)) IN ('main campus','bmsit campus')
    AND NOT EXISTS (SELECT 1 FROM academic_site)
)
INSERT INTO buildings (id,org_id,site_id,name,latitude,longitude,radius,footprint_key)
SELECT 'bmsit-silver-jubilee','bmsit-pilot',id,'Silver Jubilee Block',13.13337865,77.56707535,31,'sjb'
FROM campus
WHERE (SELECT COUNT(*) FROM campus)=1
  AND NOT EXISTS (
    SELECT 1 FROM buildings WHERE org_id='bmsit-pilot' AND
      (footprint_key='sjb' OR lower(trim(name)) IN
       ('sjb block','sjb','silver jubilee block','silver jubliee block','silver jubilee wing','sj block'))
  );
--> statement-breakpoint
WITH existing AS (
  SELECT id FROM buildings
  WHERE org_id='bmsit-pilot' AND
    (footprint_key='sjb' OR (footprint_key IS NULL AND lower(trim(name)) IN
     ('sjb block','sjb','silver jubilee block','silver jubliee block','silver jubilee wing','sj block')))
)
UPDATE buildings
SET name='Silver Jubilee Block', latitude=13.13337865, longitude=77.56707535, radius=31, footprint_key='sjb'
WHERE id=(SELECT id FROM existing) AND (SELECT COUNT(*) FROM existing)=1;
--> statement-breakpoint
WITH levels (name) AS (
  VALUES ('Ground floor'), ('1st floor'), ('2nd floor'), ('3rd floor'), ('4th floor')
)
INSERT INTO floors (id,building_id,name)
SELECT lower(hex(randomblob(16))), b.id, l.name
FROM buildings b CROSS JOIN levels l
WHERE b.org_id='bmsit-pilot' AND b.footprint_key='sjb'
  AND NOT EXISTS (SELECT 1 FROM floors f WHERE f.building_id=b.id AND f.name=l.name COLLATE NOCASE);
