# Zürich Parking

A React and MapLibre street parking map with [OpenFreeMap](https://openfreemap.org/) tiles. Search across the city, filter by markings or payment, then select a bay or strip for its tariff and directions.

Run `npm ci` and `npm run dev` with Node 24. Use `npm run build` and `npm run preview` to test the static site. The Pages workflow publishes `dist/` on pushes to `main`. Set the Pages source to GitHub Actions.

## Data

Run `npm run refresh` with Python 3 to update the bundled snapshot, then commit the resulting JSON.

- [Stadt Zürich DAV](https://data.stadt-zuerich.ch/dataset/geo_oeffentlich_zugaengliche_parkplaetze_dav) supplies public standard bays, blue zones, disc parking, unmarked strips and meter identifiers. Reserved and special-use bays are excluded. Strip capacity assumes six metres per car. Counts describe estimated capacity, with no occupancy information.
- [City addresses](https://data.stadt-zuerich.ch/dataset/geo_adressen_stadt_zuerich) supply missing street names by street ID or nearest address. Search matches parking labels.
- [City fee schedule, articles 3–5](https://www.stadt-zuerich.ch/dam/web/de/politik-verwaltung/politik-recht/amtliche-sammlung/551/330/551.330_Parkierungs-%20und%20Parkuhrkontrollgeb%C3%BChren17_V3.pdf) supplies standard tariff examples. Review rates when updating the data. Signs and meters take precedence.
