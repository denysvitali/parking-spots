"""Convert open parking data into one small browser snapshot per city.

Usage: python3 refresh.py [city ...]

Row fields: x, y, name, n (spaces), blue (null if unknown), rate (null if free,
"" if unknown), minutes (maximum stay). Optional: line (strip geometry), limit
(hours in which the maximum applies), approx (n is estimated), street (placed
somewhere along the street).
"""
import csv
import io
import json
import math
import re
import sys
import zipfile
from collections import defaultdict
from functools import cache
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from geo import LUGANO, fetch, inside, lugano_area, ticino, wgs84

def feed(layer, dataset="oeffentlich_zugaengliche_Parkplaetze_DAV"):
    url = (f"https://www.ogd.stadt-zuerich.ch/wfs/geoportal/{dataset}"
           f"?service=WFS&version=1.0.0&request=GetFeature&typeName={layer}"
           "&outputFormat=application/json&srsName=EPSG:4326")
    with urlopen(url, timeout=120) as response:
        for feature in json.load(response)["features"]:
            yield feature["geometry"]["coordinates"], feature["properties"]

def cell(x, y):
    return int(750*x), int(1100*y)

def zurich():
    addresses = defaultdict(list)
    streets = {}
    for (x,y,*_), a in feed("adrstzh_adressen_stzh_p","Adressen_Stadt_Zuerich"):
        name = a["lokalisationsname"]
        if not name:
            continue
        streets[a["lokalisationnummer"]] = name
        addresses[cell(x,y)].append((x,y,name))

    def nearest(x,y):
        i,j = cell(x,y)
        candidates = (a for u in range(i-2,i+3) for v in range(j-2,j+3)
                      for a in addresses[u,v])
        return min(candidates, key=lambda a: ((a[0]-x)*.68)**2+(a[1]-y)**2,
                   default=(0,0,"Zürich"))[2]

    meters = defaultdict(set)
    for _, m in feed("oeff_strassenparkierung_spuzpu"):
        meters[m["davnr"]].add(m["tarif"])

    rows = []
    for [(x,y)], p in feed("oeff_strassenparkierung_dav_p"):
        if p["art"] not in ("Standard","Blaue Zone","Parkscheibe"):
            continue
        paid = p["gebpflicht"] == "1"
        tariffs = meters[p["davnr"]]
        rate = next(iter(tariffs)) if len(tariffs)==1 else "Meter"
        name = p["bezeichnung"] or nearest(x,y)
        if name.startswith(("Niedertarif","Hochtarif")):
            name = nearest(x,y)
        rows.append(dict(x=x,y=y,name=name,blue=p["art"]=="Blaue Zone",n=1,
                         minutes=p["parkdauer"],rate=rate if paid else None))
        date = p["stand"]

    for [line], p in feed("oeff_strassenparkierung_dav_l"):
        if p["typ"] not in ("Blaue Zone","Parkscheibe"):
            continue
        lengths = [math.hypot((a[0]-b[0])*.68,a[1]-b[1]) for a,b in zip(line,line[1:])]
        remaining = sum(lengths)/2
        for a,b,length in zip(line,line[1:],lengths):
            if length and remaining <= length:
                x,y = [round(u+(v-u)*remaining/length,6) for u,v in zip(a,b)]
                break
            remaining -= length
        else:
            x,y = line[0]
        rows.append(dict(x=x,y=y,name=streets.get(p["lokalisationnummer"]) or nearest(x,y),
                         blue=p["typ"]=="Blaue Zone",n=max(1,round(p["laenge"]/6)),line=line))
    if not streets or not meters:
        raise ValueError("Incomplete Zürich data")
    return date, rows

@cache
def directory():
    """Swiss addresses as {municipality: [(x, y, street, postcode)]}."""
    base = "amtliches-gebaeudeadressverzeichnis"
    archive = zipfile.ZipFile(io.BytesIO(fetch(
        f"https://data.geo.admin.ch/ch.swisstopo.{base}/{base}_ch/{base}_ch_2056.csv.zip")))
    member = next(n for n in archive.namelist() if n.endswith(".csv"))
    names = ("Basel","Riehen","Bettingen","Luzern","Bern",*LUGANO)
    wanted = re.compile(";(COM_NAME|"+"|".join(names)+");")
    towns = defaultdict(list)
    with archive.open(member) as file:
        # The file covers the whole country, so discard other lines before parsing.
        lines = filter(wanted.search,io.TextIOWrapper(file,"utf-8-sig"))
        for a in csv.DictReader(lines,delimiter=";"):
            if a["COM_NAME"] in names and a["ADR_EASTING"] and a["STN_LABEL"]:
                towns[a["COM_NAME"]].append((
                    *wgs84(float(a["ADR_EASTING"]),float(a["ADR_NORTHING"])),
                    a["STN_LABEL"],a["ZIP_LABEL"][:4]))
    return towns

def street_finder(*towns):
    grid = defaultdict(list)
    for town in towns:
        for a in directory()[town]:
            grid[cell(*a[:2])].append(a)
    def find(x, y):
        i,j = cell(x,y)
        near = (a for u in range(i-2,i+3) for v in range(j-2,j+3) for a in grid[u,v])
        return min(near, key=lambda a: ((a[0]-x)*.68)**2+(a[1]-y)**2,
                   default=(0,0,towns[0]))[2]
    return find

def basel():
    """The city publishes tariffs by street, without coordinates."""
    catalog = "https://data.bs.ch/api/explore/v2.1/catalog/datasets/100329"
    # Spellings differ, such as "St.Alban-Ring" and "St. Alban-Ring".
    key = lambda name: re.sub(r"[\s.-]","",name).lower()
    streets = defaultdict(set)
    for town in ("Basel","Riehen","Bettingen"):
        for x,y,street,postcode in directory()[town]:
            streets[key(street),postcode].add((x,y))
            streets[key(street),None].add((x,y))
    groups = defaultdict(lambda: defaultdict(int))
    missing = 0
    for p in json.loads(fetch(catalog+"/exports/json")):
        if p["typ"] not in ("Blaue Zone","Parkplätze gebührenpflichtig",
                            "Parkplätze mit Zeitbeschränkung","Parkplätze unbewirtschaftet"):
            continue
        n = p["anzahl_parkfelder"] or 0
        place = p["strasse"],p["plz"]
        if not n:
            continue
        if (key(p["strasse"]),None) not in streets:
            missing += n
            continue
        rate = limit = None
        if p["typ"] == "Parkplätze gebührenpflichtig":
            hours = re.fullmatch(r"MO-(SA|SO): (\d\d:00-\d\d:00)",p["gebpflicht"] or "")
            rate = (f"CHF {p['sopfg_geb']}/h Mo-{hours[1].title()} {hours[2]}"
                    if hours and p["sopfg_geb"] else p["gebpflicht"] or "")
            if p["keinl"] == "MO-SO: 19:00-06:00":
                limit = "06-19"
        groups[place][p["typ"]=="Blaue Zone",rate,p["maxparkz"],limit] += n
    print("Basel: no address for",missing,"spaces")
    rows = []
    for place,kinds in groups.items():
        points = list(streets.get((key(place[0]),place[1])) or streets[key(place[0]),None])
        spread = [max(p[i] for p in points)-min(p[i] for p in points) for i in (0,1)]
        points.sort(key=lambda p: p[spread[0]*.68 < spread[1]])
        for i,((blue,rate,minutes,limit),n) in enumerate(kinds.items()):
            # Spread different categories along the street so markers stay separate.
            x,y = points[len(points)*(i+1)//(len(kinds)+1)]
            rows.append(dict(x=x,y=y,name=place[0],blue=blue,n=n,minutes=minutes,
                             rate=rate,street=True,**({"limit":limit} if limit else {})))
    return json.loads(fetch(catalog))["metas"]["default"]["modified"][:10], rows

def lucerne():
    archive = zipfile.ZipFile(io.BytesIO(fetch(
        "https://map.stadtluzern.ch/ogd/ogddownload/gis/parkplatz/parkplatz/v_parkplatz_ogd_json.zip")))
    member = next(i for i in archive.infolist() if i.filename.endswith(".json"))
    find = street_finder("Luzern")
    rows = []
    for feature in json.loads(archive.read(member))["features"]:
        p = feature["properties"]
        regime = p["BETRIEBSKONZEPT_TEXT"] or ""
        # Keep public car bays. Skip those closed to the public for part of the day.
        if p["SUBTYPE"] != 1 or p["PP_TYP"] not in (0,1,2) or not p["PP_ZAHL"] \
           or regime.startswith(("Handwerker","Mo-Fr, 17.00","Tägl. 06 - 22")):
            continue
        shape = feature["geometry"]["coordinates"]
        ring = shape[0][0] if feature["geometry"]["type"]=="MultiPolygon" else shape[0]
        x,y = wgs84(*(sum(c[i] for c in ring[:-1])/(len(ring)-1) for i in (0,1)))
        fee = p["GEBUEHR_TEXT"]
        rate = None if fee=="Keine" or p["PP_TYP"]==2 else "" if fee in (None,"unbekannt") else fee
        tariff = re.fullmatch(r"([\d.]+)/(30 Min|Std)\. ?, ?(24 ?h|07\.00-19\.00),? tägl\.",rate or "")
        if tariff:
            price = float(tariff[1])*(2 if tariff[2]=="30 Min" else 1)
            hours = "07:00-19:00" if tariff[3][:2]=="07" else "00:00-24:00"
            rate = f"CHF {price:g}/h Mo-So {hours}"
        row = dict(x=x,y=y,name=find(x,y),blue=p["PP_TYP"]==2,n=p["PP_ZAHL"],
                   minutes=p["ZEIT"] if (p["ZEIT"] or 0)>1 else None,rate=rate)
        if "07 - 19 u. 12 Std." in regime:
            row["limit"] = "07-19"
        rows.append(row)
    return "%d-%02d-%02d" % member.date_time[:3], rows

def openstreetmap(town):
    """Mapped public surface parking. Tags are often incomplete."""
    query = f'''[out:json][timeout:100];
        area["boundary"="administrative"]["admin_level"="8"]["name"="{town}"]->.a;
        nwr(area.a)["amenity"="parking"];out tags geom;'''
    data = json.loads(fetch("https://overpass-api.de/api/interpreter",
                            urlencode({"data":query}).encode()))
    if "remark" in data:
        raise ValueError(data["remark"])
    find = street_finder(town)
    rows = []
    for e in data["elements"]:
        t = e["tags"]
        kind,access = t.get("parking"),t.get("access")
        roadside = kind in ("street_side","lane")
        if kind not in (None,"surface","street_side","lane") \
           or not (access in ("yes","permissive") or (roadside and access is None)):
            continue
        shape = e.get("geometry") or []
        if e["type"] == "node":
            x,y = round(e["lon"],6),round(e["lat"],6)
        else:
            b = e["bounds"]
            x,y = round((b["minlon"]+b["maxlon"])/2,6),round((b["minlat"]+b["maxlat"])/2,6)
        reserved = t.get("capacity:disabled","")
        reserved = int(reserved) if reserved.isdigit() else 0
        capacity = t.get("capacity","")
        approx = not capacity.isdigit()
        if approx:
            points = [(p["lon"]*111320*math.cos(math.radians(y)),p["lat"]*111320) for p in shape]
            points = [(u-points[0][0],v-points[0][1]) for u,v in points]
            area = abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]))/2)
            n = max(1,round(area/(13 if roadside else 25)))
        else:
            n = int(capacity)-reserved
        if n < 1:
            continue
        stay = re.fullmatch(r"([\d.]+) ?(minutes?|hours?|h|days?)?",t.get("maxstay",""))
        unit = (stay[2] or "m")[0] if stay else ""
        fee = t.get("fee","")
        blue = t.get("zone:colour") in ("blue","blau") or fee=="blue_zone"
        rows.append(dict(x=x,y=y,name=t.get("name") or t.get("addr:street") or find(x,y),
            blue=blue or None,n=n,
            minutes=round(float(stay[1])*{"m":1,"h":60,"d":1440}[unit]) if stay else None,
            rate=None if blue or fee=="no" else "Meter" if fee=="yes" else "" if not fee else fee,
            **({"approx":True} if approx else {})))
    return data["osm3s"]["timestamp_osm_base"][:10], rows

def area(ring):
    """Square metres of a small WGS84 polygon."""
    scale = 111320*math.cos(math.radians(ring[0][1]))
    points = [((p[0]-ring[0][0])*scale,(p[1]-ring[0][1])*111320) for p in ring]
    return abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]))/2)

def lugano():
    """Official car parks, plus blue bays found by detect_blue_bays.py."""
    within = lugano_area()
    find = street_finder(*LUGANO)
    rows,lots,dates = [],[],[]
    for f in ticino("carparks"):
        p = f["properties"]
        if p["oggetto_topografico"] != "Parcheggio pubblico":
            continue
        ring = f["geometry"]["coordinates"][0]
        x,y = (round(sum(c[i] for c in ring[:-1])/(len(ring)-1),6) for i in (0,1))
        if within(x,y):
            lots.append(ring)
            dates.append(p["data_aggiornamento"])
            rows.append(dict(x=x,y=y,name=find(x,y),blue=None,n=max(1,round(area(ring)/25)),
                             minutes=None,rate="",approx=True))
    for s in json.loads(Path("data/lugano-blue.json").read_text())["strips"]:
        a,b = s["line"][(len(s["line"])-1)//2:][:2]
        x,y = (round((u+v)/2,6) for u,v in zip(a,b))
        if not any(inside(x,y,ring) for ring in lots):
            rows.append(dict(x=x,y=y,name=s["name"] or find(x,y),blue=True,n=s["n"],
                             minutes=None,rate=None,line=s["line"]))
    return max(dates), rows

# Each city has a minimum row count to catch truncated downloads.
CITIES = {
    "zurich": (zurich,15000),
    "basel": (basel,500),
    "lucerne": (lucerne,900),
    "bern": (lambda: openstreetmap("Bern"),150),
    "lugano": (lugano,500),
}

for city in sys.argv[1:] or CITIES:
    load,minimum = CITIES[city]
    date,rows = load()
    if len(rows) < minimum:
        raise ValueError(f"Incomplete data for {city}: {len(rows)} records")
    Path(f"public/{city}.json").write_text(json.dumps(dict(date=date,rows=rows),
        ensure_ascii=False,separators=(",",":")))
    print(city,date,len(rows),"records",sum(r["n"] for r in rows),"estimated spaces")
