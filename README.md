# Parking Spots

[Open the parking map](https://denysvitali.github.io/parking-spots/)

Parking Spots maps public street parking using municipal open data. Search by street, filter by markings or payment, and select a bay or parking strip for prices and directions.

## City coverage

| City | Source | Detail |
| --- | --- | --- |
| Zürich | [Stadt Zürich DAV](https://data.stadt-zuerich.ch/dataset/geo_oeffentlich_zugaengliche_parkplaetze_dav) | Bays and strips with tariffs |
| Basel | [Kanton Basel-Stadt](https://data.bs.ch/explore/dataset/100329/) | Tariffs, positioned by street only |
| Lucerne | [Stadt Luzern](https://opendata.swiss/de/dataset/parkplatze-auf-offentlichem-grund) | Parking areas with tariffs |
| Lugano | [Canton Ticino](https://www4.ti.ch/dt/sg/sai/ugeo/temi/geoportale-ticino/geoportale) and swisstopo | Car parks, plus blue zones detected in aerial photos |
| Bern | [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) | Incomplete, prices mostly unknown |

Link to a city with its id, for example `#basel`.

To add a city, write a loader in `refresh.py` that returns the row format described there, then add its map area, holidays and source to `src/cities.js`.

## Development

The app uses React, MapLibre GL JS and [OpenFreeMap](https://openfreemap.org/) tiles.

Run `npm ci` and `npm run dev` with Node 24. Use `npm run build` and `npm run preview` to test the static site. The Pages workflow publishes `dist/` on pushes to `main`. Set the Pages source to GitHub Actions.

## Data and pricing

Run `npm run refresh` with Python 3 to update every city, or `npm run refresh -- basel` for one. Commit the resulting JSON.

### Outside Zürich

- [Swisstopo's address directory](https://data.geo.admin.ch/browser/index.html#/collections/ch.swisstopo.amtliches-gebaeudeadressverzeichnis) supplies street names, and positions for Basel. Basel spaces on streets without an address are left out.
- Bern also publishes [official parking data](https://opendata.swiss/de/dataset/parkplatze-offentlich). It would be the better source, but its server refused our requests in December 2026.
- OpenStreetMap entries count only if they are open to the public. Missing capacity is estimated from the mapped area.
- Flat hourly rates are prorated, because the billing increments are not published. Rates with day passes or free periods are shown but not estimated.

### Lugano

- The city publishes no positions for street parking. Car parks are the areas marked as public parking in the official swissTLM3D map, served by the canton. Their capacity is estimated from the area and their prices are unknown.
- `detect_blue_bays.py` finds blue bays in swisstopo's 10 cm aerial photos of 2021 and 2024 and writes `data/lugano-blue.json`. Rerun it with `uv run detect_blue_bays.py` when new photos appear, about every three years. It misses bays under trees or worn paint, and white metered bays.

### Zürich

- [Stadt Zürich DAV](https://data.stadt-zuerich.ch/dataset/geo_oeffentlich_zugaengliche_parkplaetze_dav) supplies public standard bays, blue zones, disc parking, unmarked strips and meter identifiers. Reserved and special-use bays are excluded. Strip capacity assumes six metres per car. Counts describe estimated capacity, with no occupancy information.
- [City addresses](https://data.stadt-zuerich.ch/dataset/geo_adressen_stadt_zuerich) supply missing street names by street ID or nearest address. Search matches parking labels.
- [City fee schedule, articles 3–5](https://www.stadt-zuerich.ch/dam/web/de/politik-verwaltung/politik-recht/amtliche-sammlung/551/330/551.330_Parkierungs-%20und%20Parkuhrkontrollgeb%C3%BChren17_V3.pdf) supplies standard tariff examples. Review rates when updating the data. Signs and meters take precedence.

### Stay estimates

Set arrival and departure in local time. The map and list then show matching spaces, and Free or Paid refers to the estimated total for the stay. Run `npm test` to check the rules.

- For standard Zürich meters, the estimate counts minutes inside the posted schedule toward the time limit and rounds each fee component up to its billing increment. Each city's public holidays count as Sundays. Special tariffs and spaces without a known time limit are omitted.
- [Blue-zone disc rules](https://www.sportamt.stadt-zuerich.ch/blaue-zone) include lunch, overnight and holiday allowances. To avoid suggesting unrestricted Sunday parking on [affected streets near the zoo](https://www.stadt-zuerich.ch/de/aktuell/medienmitteilungen/2026/03/tagesbewilligung-blaue-zone-digital.html), the estimate applies daily restrictions along their entire length.
- No resident or day permits are assumed. Estimates cannot confirm availability or account for temporary signs.
