# Parking Spots

[Open the parking map](https://denysvitali.github.io/parking-spots/)

Parking Spots maps public street parking using municipal open data. Search by street, filter by markings or payment, and select a bay or parking strip for prices and directions.

## City coverage

**Zürich, Switzerland** is the first supported city. The map covers blue and white parking areas. Other cities can be added as local data becomes available. Each city needs its own data sources, parking categories and pricing rules.

## Development

The app uses React, MapLibre GL JS and [OpenFreeMap](https://openfreemap.org/) tiles.

Run `npm ci` and `npm run dev` with Node 24. Use `npm run build` and `npm run preview` to test the static site. The Pages workflow publishes `dist/` on pushes to `main`. Set the Pages source to GitHub Actions.

## Zürich data and pricing

Run `npm run refresh` with Python 3 to update the bundled snapshot, then commit the resulting JSON.

- [Stadt Zürich DAV](https://data.stadt-zuerich.ch/dataset/geo_oeffentlich_zugaengliche_parkplaetze_dav) supplies public standard bays, blue zones, disc parking, unmarked strips and meter identifiers. Reserved and special-use bays are excluded. Strip capacity assumes six metres per car. Counts describe estimated capacity, with no occupancy information.
- [City addresses](https://data.stadt-zuerich.ch/dataset/geo_adressen_stadt_zuerich) supply missing street names by street ID or nearest address. Search matches parking labels.
- [City fee schedule, articles 3–5](https://www.stadt-zuerich.ch/dam/web/de/politik-verwaltung/politik-recht/amtliche-sammlung/551/330/551.330_Parkierungs-%20und%20Parkuhrkontrollgeb%C3%BChren17_V3.pdf) supplies standard tariff examples. Review rates when updating the data. Signs and meters take precedence.

### Stay estimates

Set arrival and departure in Zürich local time. The map and list then show matching spaces, and Free or Paid refers to the estimated total for the stay. Run `npm test` to check the rules.

- For standard meters, the estimate counts minutes inside the posted schedule toward the time limit and rounds each fee component up to its billing increment. It treats city holidays like Sundays. Special tariffs and spaces without a known time limit are omitted.
- [Blue-zone disc rules](https://www.sportamt.stadt-zuerich.ch/blaue-zone) include lunch, overnight and holiday allowances. To avoid suggesting unrestricted Sunday parking on [affected streets near the zoo](https://www.stadt-zuerich.ch/de/aktuell/medienmitteilungen/2026/03/tagesbewilligung-blaue-zone-digital.html), the estimate applies daily restrictions along their entire length.
- No resident or day permits are assumed. Estimates cannot confirm availability or account for temporary signs.
