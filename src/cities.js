const fixed = ["01-01", "08-01", "12-25"];

// Easter offsets: -2 Good Friday, 1 Easter Monday, 39 Ascension,
// 50 Whit Monday, 60 Corpus Christi. Holidays are treated like Sundays.
export const cities = [
  {
    id: "zurich",
    name: "Zürich",
    center: [8.535, 47.3723],
    bounds: [
      [8.46, 47.32],
      [8.61, 47.435],
    ],
    holidays: [...fixed, "01-02", "05-01", "12-26"],
    easter: [-2, 1, 39, 50],
    // Blue-zone rules also apply on Sundays along these streets near the zoo.
    daily:
      /^(Billeterstrasse|Flobotstrasse|Pilgerweg|Rosenbühlstrasse|Susenbergstrasse|Zürichbergstrasse)/i,
    source: [
      "Stadt Zürich DAV",
      "https://data.stadt-zuerich.ch/dataset/geo_oeffentlich_zugaengliche_parkplaetze_dav",
    ],
    note: "City addresses supply missing street names. Strip capacity assumes one space per six metres.",
  },
  {
    id: "basel",
    name: "Basel",
    center: [7.589, 47.556],
    bounds: [
      [7.55, 47.517],
      [7.695, 47.602],
    ],
    holidays: [...fixed, "05-01", "12-26"],
    easter: [-2, 1, 39, 50],
    source: ["Kanton Basel-Stadt", "https://data.bs.ch/explore/dataset/100329/"],
    note: "Basel publishes spaces per street, not their exact position. Each marker sums the spaces of one type and sits somewhere along that street.",
  },
  {
    id: "bern",
    name: "Bern",
    center: [7.444, 46.948],
    bounds: [
      [7.29, 46.915],
      [7.5, 46.995],
    ],
    holidays: [...fixed, "01-02", "12-26"],
    easter: [-2, 1, 39, 50],
    source: [
      "OpenStreetMap contributors",
      "https://www.openstreetmap.org/copyright",
    ],
    note: "Coverage is incomplete: many streets are missing, and markings, prices and time limits are often unknown.",
  },
  {
    id: "lucerne",
    name: "Lucerne",
    center: [8.306, 47.05],
    bounds: [
      [8.21, 47.005],
      [8.37, 47.08],
    ],
    holidays: [...fixed, "08-15", "11-01", "12-08"],
    easter: [-2, 39, 60],
    source: [
      "Stadt Luzern",
      "https://opendata.swiss/de/dataset/parkplatze-auf-offentlichem-grund",
    ],
    note: "Street names come from the nearest official address.",
  },
  {
    id: "lugano",
    name: "Lugano",
    center: [8.953, 46.008],
    bounds: [
      [8.9, 45.94],
      [9.08, 46.13],
    ],
    holidays: [
      ...fixed,
      "01-06",
      "03-19",
      "05-01",
      "06-29",
      "08-15",
      "11-01",
      "12-08",
      "12-26",
    ],
    easter: [1, 39, 50, 60],
    source: [
      "Canton Ticino and swisstopo",
      "https://www4.ti.ch/dt/sg/sai/ugeo/temi/geoportale-ticino/geoportale",
    ],
    note: "Car parks come from the official map. Blue zones were detected in aerial photos from 2021 and 2024, so some bays are missing and a few are wrong. City meters normally charge Mon–Sat 7:00–19:00.",
  },
];
