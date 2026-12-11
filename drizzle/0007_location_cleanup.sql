ALTER TABLE locations ADD archived integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- Keep the existing floor ID when it already uses the standard spelling.
CREATE TABLE _floor_cleanup AS
WITH aliases (level, word, ordinal, label) AS (
  VALUES (0,'ground','g','Ground floor'), (1,'first','1st','1st floor'),
    (2,'second','2nd','2nd floor'), (3,'third','3rd','3rd floor'),
    (4,'fourth','4th','4th floor'), (5,'fifth','5th','5th floor'),
    (6,'sixth','6th','6th floor'), (7,'seventh','7th','7th floor'),
    (8,'eighth','8th','8th floor'), (9,'ninth','9th','9th floor'),
    (10,'tenth','10th','10th floor')
), names AS (
  SELECT f.id, f.building_id, f.name, a.label
  FROM floors f JOIN aliases a ON lower(trim(f.name)) IN (
    a.word, a.word || ' floor', 'floor ' || a.word,
    a.ordinal, a.ordinal || ' floor', 'floor ' || a.ordinal,
    CAST(a.level AS TEXT), a.level || ' floor', 'floor ' || a.level
  )
)
SELECT *, ROW_NUMBER() OVER (PARTITION BY building_id,label ORDER BY name=label DESC,id) AS keep
FROM names;
--> statement-breakpoint
UPDATE locations AS l
SET floor = f.label
FROM _floor_cleanup f
WHERE l.building_id=f.building_id AND l.floor=f.name;
--> statement-breakpoint
DELETE FROM floors WHERE id IN (SELECT id FROM _floor_cleanup WHERE keep>1);
--> statement-breakpoint
UPDATE floors AS f SET name=c.label FROM _floor_cleanup c WHERE f.id=c.id AND c.keep=1;
--> statement-breakpoint
DROP TABLE _floor_cleanup;
--> statement-breakpoint
-- Retire the three legacy placeholders when they occur together on a BMSIT floor.
-- Keeping the location rows preserves the foreign keys for existing complaints and sessions.
WITH placeholders AS (
  SELECT org_id, building_id, floor FROM locations
  WHERE org_id='bmsit-pilot' AND kind='other' AND faculty_only=0
    AND lower(trim(name)) IN ('classrooms and labs','corridor and stairs','washrooms')
  GROUP BY org_id, building_id, floor
  HAVING COUNT(DISTINCT lower(trim(name)))=3
)
UPDATE locations AS l SET archived=1
FROM placeholders p
WHERE l.org_id=p.org_id AND l.building_id=p.building_id AND l.floor=p.floor
  AND l.kind='other' AND l.faculty_only=0
  AND lower(trim(l.name)) IN ('classrooms and labs','corridor and stairs','washrooms');
--> statement-breakpoint
-- Backfill the fixed, sourced outlines for recognised BMSIT buildings.
-- The centres and radii come from the same outlines used in lib/campus.ts.
WITH aliases (outline, name) AS (
  VALUES ('bsn','bsnblock'), ('bsn','bsn'), ('bsn','bsnarayanblock'),
    ('lab','labblockcvramanblock'), ('lab','labblock'), ('lab','laboratoryblock'),
    ('lab','cvramanblock'), ('lab','cvramanblocklabblock'),
    ('academic','academicblock'), ('academic','mainblock'), ('academic','mainacademicblock'),
    ('sjb','sjbblock'), ('sjb','sjb'), ('sjb','silverjubileeblock'),
    ('sjb','silverjubileewing'), ('sjb','sjblock')
), bounds (outline, latitude, longitude, radius) AS (
  VALUES ('bsn',13.13396485,77.56806365,37),
    ('lab',13.13442805,77.56809250,50),
    ('academic',13.13339935,77.56726840,55),
    ('sjb',13.13337865,77.56707535,31)
), matches AS (
  SELECT b.id, a.outline, COUNT(*) OVER (PARTITION BY a.outline) AS matches
  FROM buildings b JOIN aliases a ON
    lower(replace(replace(replace(replace(b.name,' ',''),'-',''),'(',''),')',''))=a.name
  WHERE b.org_id='bmsit-pilot'
)
UPDATE buildings AS b
SET footprint_key=geo.outline, latitude=geo.latitude, longitude=geo.longitude, radius=geo.radius
FROM matches m JOIN bounds geo ON geo.outline=m.outline
WHERE b.id=m.id AND m.matches=1 AND b.footprint_key IS NULL
  AND NOT EXISTS (SELECT 1 FROM buildings existing WHERE existing.org_id=b.org_id AND existing.footprint_key=geo.outline);
