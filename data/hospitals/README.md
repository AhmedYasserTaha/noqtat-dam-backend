# Dakahlia hospital seed (unreviewed)

`dakahlia-osm.json` is import-ready for `npm run import:hospitals -- data/hospitals/dakahlia-osm.json`.
It has no `verifiedAt`, so every row is stored as **unreviewed** and the app shows the "location not reviewed" note.
Nothing was visited, checked on the ground, or matched against an official list.

## Source and license
- OpenStreetMap contributors, via the HDX dataset `hotosm_egy_health_facilities` (HOT export, 2026-11-16).
  https://data.humdata.org/dataset/hotosm_egy_health_facilities
- HDX lists the license as Open Database License (ODC-ODbL). Credit: "© OpenStreetMap contributors".
- This file is a derivative database of OSM data. Keep this attribution with it, and show an OSM credit
  in the app (not added yet). ODbL share-alike applies to the derived database. Get your own license advice before
  publishing the data or the app's directory contents. Do not merge Google Maps/Places data into it.

## What was done
- Took Dakahlia (adm1 EG12) features tagged hospital (amenity or healthcare).
- Kept only entries whose Arabic name contains "مستشفى/مستشفي". Dropped clinics, pharmacies, health units, insurance offices (see `dakahlia-osm-excluded.json`).
- Polygons are reduced to the average of their outline points, so the pin may sit a bit off the entrance.
- District comes from the OSM adm2 code, which matches the app's district ids.
- Entries with no Arabic name (4) are listed in the excluded file, not imported.

## Known gaps (needs a human)
- Coverage is partial. Large hospitals in Mansoura (for example the university hospitals) do not appear, probably because of how
  OSM tags them or because they are missing. Many other Dakahlia hospitals are likely missing too.
- Names and pins are volunteer-edited and can be wrong or outdated. Confirm each one in Maps before setting `verifiedAt`.
- "المستشفى الدولي" is a generic name; confirm which hospital it is.
