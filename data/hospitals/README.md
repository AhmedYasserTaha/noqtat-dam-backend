# Dakahlia hospital seed (unreviewed)

`dakahlia-osm.json` is import-ready for `npm run import:hospitals -- data/hospitals/dakahlia-osm.json`.
It has no `verifiedAt`, so every row is stored as **unreviewed** and the app shows the "location not reviewed" note.
Nothing was visited, checked on the ground, or matched against an official list.

## Source and license
- OpenStreetMap contributors, via the HDX dataset `hotosm_egy_health_facilities` (HOT export, 2026-11-16).
  https://data.humdata.org/dataset/hotosm_egy_health_facilities
- HDX lists the license as Open Database License (ODC-ODbL). Credit: "© OpenStreetMap contributors".
- This file is a derivative database of OSM data. Keep this attribution with it, and show an OSM credit
  in the app (the app now shows it next to hospital locations and in the picker). ODbL share-alike applies to the derived database. Get your own license advice before
  publishing the data or the app's directory contents. Do not merge Google Maps/Places data into it.

## What was done
- Took Dakahlia (adm1 EG12) features tagged hospital (amenity or healthcare).
- Kept only entries whose Arabic name contains "مستشفى/مستشفي". Dropped clinics, pharmacies, health units, insurance offices (see `dakahlia-osm-excluded.json`).
- Polygons (building outlines) use the area-weighted centroid of the outline. That is a point inside the building, not the entrance or the emergency door.
- District comes from the OSM adm2 code, which matches the app's district ids.
- Entries with no Arabic name (4) are listed in the excluded file, not imported.

## Desk review (name and area only)
Nov 24 2026, by web search of independent public pages (news, ministry/governorate pages, hospital sites). It confirms the hospital exists in the area the OSM district says. It does not confirm the pin, and no coordinates were copied from those pages.
Confirmed in area: Sinbillawin General, Mansoura Military (Sandoub, Mansoura 1), Al-Ahram Specialized (Mansoura), Demira Mental Health (Talkha), Al-Sadr Mansoura, Al-Gezira International/Elsallab (Mansoura), Mansoura Ophthalmology (الرمد), Al-Kordy Central (Minya Al-Nasr), Manshat Al-Ikhwa charity (Aga), Al-Takamol Mit Mohsen (Mit Ghamr).
Excluded after review: generic "المستشفى الدولي" and "مستشفى التكامل الصحي" in Aga (could not confirm). See `dakahlia-osm-excluded.json`.
`verifiedAt` stays empty for all rows: nobody has checked the pins on a map or on site.

## Known gaps (needs a human)
- Coverage is partial. Large hospitals in Mansoura (for example the university hospitals) do not appear, probably because of how
  OSM tags them or because they are missing. Many other Dakahlia hospitals are likely missing too.
- Names and pins are volunteer-edited and can be wrong or outdated. Confirm each one in Maps before setting `verifiedAt`.

## Licence text
ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/ . OSM copyright and credit info: https://www.openstreetmap.org/copyright .
Per the OSMF attribution guideline (https://osmfoundation.org/wiki/Licence/Attribution_Guidelines), a database must carry the OpenStreetMap attribution and the ODbL text or a link to it where users look for it (this README). The app shows "OpenStreetMap" as a link to openstreetmap.org/copyright wherever a row from an OSM source is used; the API marks such rows with `dataCredit: "openstreetmap"` based on the stored `source` text, so keep "OpenStreetMap" in `source` for every OSM-derived row.
