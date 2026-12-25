"""Downloads and Swiss coordinates, shared by the data scripts."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

# Lugano and the communes that continue its built-up area.
LUGANO = ("Lugano","Massagno","Paradiso","Savosa","Porza","Canobbio","Vezia","Comano",
          "Cureglia","Sorengo","Muzzano","Collina d'Oro","Grancia")
TLM = "ch_038_1_v2_4_swisstlm3d_modello_topografico_paesaggio_"
TICINO_LAYERS = {
    "communes": "ac_002_1_v1_1_limiti_giurisdizionali_indicativi_limiti_comune",
    "streets": "ac_070_1_v1_1_assi_strade_comunali_altri_enti_assi_stradali",
    "roads": TLM+"rete_viaria_strade_sentieri",
    "buildings": TLM+"costruzioni_edifici",
    "carparks": TLM+"perimetri_aree_adibite_trasporti",
}

def fetch(url, data=None):
    request = Request(url, data, {"User-Agent":"parking-spots-refresh"})
    for delay in (10,20,40,None):
        try:
            with urlopen(request, timeout=120) as response:
                return response.read()
        except (HTTPError,URLError,TimeoutError) as error:
            if delay is None or getattr(error,"code",503) not in (429,502,503,504):
                raise
            time.sleep(delay)

def wgs84(east, north):
    """Swisstopo's approximate LV95 conversion, accurate to about a metre."""
    e,n = (east-2600000)/1e6, (north-1200000)/1e6
    lon = 2.6779094+4.728982*e+.791484*e*n+.1306*e*n*n-.0436*e**3
    lat = 16.9023892+3.238272*n-.270978*e*e-.002528*n*n-.0447*e*e*n-.0140*n**3
    return round(lon*100/36,6), round(lat*100/36,6)

def lv95(lon, lat):
    p,l = (lat*3600-169028.66)/1e4, (lon*3600-26782.5)/1e4
    return (2600072.37+211455.93*l-10938.51*l*p-.36*l*p*p-44.54*l**3,
            1200147.07+308807.95*p+3745.25*l*l+76.63*p*p-194.56*l*l*p+119.79*p**3)

def inside(x, y, ring):
    odd = False
    for (a,b,*_),(c,d,*_) in zip(ring,ring[1:]):
        if (b>y) != (d>y) and x < (c-a)*(y-b)/(d-b)+a:
            odd = not odd
    return odd

def ticino(layer):
    """Features of a cantonal layer around Lugano, in WGS84."""
    def load(corner):
        x,y = corner
        return json.loads(fetch("https://wfs.geo.ti.ch/service?SERVICE=WFS&VERSION=1.1.0"
            f"&REQUEST=GetFeature&OUTPUTFORMAT=application/json&TYPENAME={TICINO_LAYERS[layer]}"
            f"&BBOX={x},{y},{x+4000},{y+4000},EPSG:2056"))["features"]
    corners = [(x,y) for x in range(2712000,2728000,4000) for y in range(1088000,1108000,4000)]
    with ThreadPoolExecutor(4) as pool:
        return list({f["id"]:f for part in pool.map(load,corners) for f in part}.values())

def lugano_area():
    """Return a test for coordinates within the LUGANO communes."""
    rings = []
    for f in ticino("communes"):
        if f["properties"]["comune_min"] in LUGANO:
            shape = f["geometry"]["coordinates"]
            rings += [p[0] for p in (shape if f["geometry"]["type"]=="MultiPolygon" else [shape])]
    return lambda x,y: any(inside(x,y,r) for r in rings)
