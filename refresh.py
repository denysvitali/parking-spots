"""Convert the city's WFS feeds into a small browser snapshot."""
import json
import math
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

def feed(layer, dataset="oeffentlich_zugaengliche_Parkplaetze_DAV"):
    url = (f"https://www.ogd.stadt-zuerich.ch/wfs/geoportal/{dataset}"
           f"?service=WFS&version=1.0.0&request=GetFeature&typeName={layer}"
           "&outputFormat=application/json&srsName=EPSG:4326")
    with urlopen(url, timeout=120) as response:
        for feature in json.load(response)["features"]:
            yield feature["geometry"]["coordinates"], feature["properties"]

def cell(x, y):
    return int(750*x), int(1100*y)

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

if len(rows)<15000 or not streets or not meters:
    raise ValueError("Incomplete city data")
Path("public/parking.json").write_text(json.dumps(dict(date=date,rows=rows),
    ensure_ascii=False,separators=(",",":")))
print(date,len(rows),"records",sum(r["n"] for r in rows),"estimated spaces")
