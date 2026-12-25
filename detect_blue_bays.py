# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow", "scipy"]
# ///
"""Find painted blue parking bays around Lugano in official aerial photos.

Lugano does not publish its blue-zone bays. This script looks for thin, straight
blue lines on asphalt in swisstopo's 10 cm SWISSIMAGE, close to public roads and
away from buildings. Rerun it with `uv run detect_blue_bays.py` when new photos
appear (every three years). It downloads about 10 GB and writes
data/lugano-blue.json for refresh.py.
"""
import io
import json
import math
import re
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree

from geo import fetch, lugano_area, lv95, ticino, wgs84

Image.MAX_IMAGE_PIXELS = None
SIZE = 10000  # Pixels per tile, at 10 cm.
REACH = 9  # Metres from the road axis to the far end of a bay.
CACHE = Path(tempfile.gettempdir()) / "blue-bays"
AREA = 8.88, 45.93, 9.09, 46.13
PHOTOS = "https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissimage-dop10/items"


def photos():
    """The two latest 10 cm photos of each square kilometre.

    Cars and shadows differ between them, so together they show more paint.
    """
    url = PHOTOS + "?bbox={},{},{},{}&limit=100".format(*AREA)
    found = {}
    while url:
        page = json.loads(fetch(url))
        for item in page["features"]:
            for asset in item["assets"].values():
                m = re.search(r"dop10_(\d{4})_(\d+-\d+)_0\.1_2056\.tif$", asset["href"])
                if m:
                    found.setdefault(m[2], {})[m[1]] = asset["href"]
        url = next((l["href"] for l in page["links"] if l["rel"] == "next"), None)
    return {tile: sorted(years.items())[-2:] for tile, years in found.items()}


def road_mask(tile, roads, buildings):
    """Pixels to search, and the distance to the next building on a 0.5 m grid."""
    x0, y0 = (int(v) * 1000 for v in tile.split("-"))
    mask = Image.new("1", (SIZE, SIZE))
    draw = ImageDraw.Draw(mask)
    pixels = lambda line: [((x - x0) * 10, (y0 + 1000 - y) * 10) for x, y in line]
    for line in roads:
        draw.line(pixels(line), fill=1, width=REACH * 20, joint="curve")
    for ring in buildings:
        ring = pixels(ring)
        draw.polygon(ring, fill=0)
        # Roofs lean away from their footprint in the photo.
        draw.line(ring + ring[:2], fill=0, width=30)
    footprints = Image.new("1", (SIZE // 5, SIZE // 5), 1)
    draw = ImageDraw.Draw(footprints)
    for ring in buildings:
        draw.polygon([(x / 5, y / 5) for x, y in pixels(ring)], fill=0)
    return np.asarray(mask), ndimage.distance_transform_edt(footprints).astype(np.float32) / 2


def blue_pixels(image, mask):
    """Pixels bluer than their surroundings, which also works in shadow."""
    found = np.zeros_like(mask)
    block, margin = 2000, 20
    for y in range(0, SIZE, block):
        for x in range(0, SIZE, block):
            top, left = max(0, y - margin), max(0, x - margin)
            part = slice(top, y + block + margin), slice(left, x + block + margin)
            if not mask[part].any():
                continue
            r, g, b = np.moveaxis(image[part].astype(np.float32), 2, 0)
            excess = b - (r + g) / 2
            local = excess - ndimage.uniform_filter(excess, 21)
            blue = (local > 9) & (b - r > 0.1 * b + 6) & (b >= g) & mask[part]
            inner = slice(y - top, y - top + block), slice(x - left, x - left + block)
            found[y : y + block, x : x + block] = blue[inner]
    return found


def straight_lines(blue):
    """Blue pixels on a thin straight run of 3 m, with the run's angle."""
    pad = 40
    wide = np.pad(ndimage.binary_dilation(blue), pad)
    points = np.argwhere(blue) + pad
    batches = [straight_batch(wide, *points[i : i + 50000].T) for i in range(0, len(points), 50000)]
    ys, xs, angle = np.concatenate([np.empty((3, 0)), *batches], axis=1)
    return ys.astype(int) - pad, xs.astype(int) - pad, angle


def straight_batch(wide, ys, xs):
    along = np.arange(-15, 16)
    best, angle = np.zeros(len(ys)), np.zeros(len(ys))
    for a in np.arange(24) * math.pi / 24:
        dx, dy = math.cos(a), math.sin(a)

        def share(offset):
            return wide[
                ys[:, None] + np.rint(along * dy + offset * dx).astype(int),
                xs[:, None] + np.rint(along * dx - offset * dy).astype(int),
            ].mean(1)

        centre = share(0)
        better = (centre >= 0.7) & (centre > best) & (np.maximum(share(6), share(-6)) < 0.35)
        best[better], angle[better] = centre[better], a
    keep = best > 0
    return np.stack([ys[keep], xs[keep], angle[keep]])


def on_asphalt(image, ys, xs, angle):
    """Line quality: valid, brightness, contrast between both sides.

    Require smooth grey ground on one side. This rejects cars, roofs and grass.
    """
    along = np.arange(-12, 13, 3)
    dx, dy = np.cos(angle)[:, None], np.sin(angle)[:, None]

    def sample(offset):
        y = np.rint(ys[:, None] + along * dy + offset * dx).astype(int).clip(0, SIZE - 1)
        x = np.rint(xs[:, None] + along * dx - offset * dy).astype(int).clip(0, SIZE - 1)
        return image[y, x].astype(np.float32)

    paint = sample(0).mean((1, 2))
    asphalt = np.zeros(len(ys), bool)
    grass = np.zeros(len(ys), bool)
    levels = []
    for side in (1, -1):
        ground = np.concatenate([sample(5 * side), sample(8 * side)], 1)
        light = ground.mean(2)
        mean, noise = light.mean(1), light.std(1)
        levels.append(mean)
        r, g, b = ground.mean(1).T
        grass |= (g - np.maximum(r, b) > 12) & (mean > 40)
        asphalt |= (
            (noise < 11 * np.clip(mean / 110, 0.45, 1.2))
            & (np.ptp(ground.mean(1), 1) < 16)
            & (b - r < 13)
            & (mean > 14)
            & (mean < 185)
            & (abs(paint - mean) < 29)
        )
    return asphalt & ~grass, paint, np.abs(levels[0] - levels[1])


def scan(job):
    """Line points as LV95 east and north, angle, brightness, contrast, clearance. Finished photos are cached so a stopped run can resume."""
    tile, (year, url), roads, buildings = job
    cache = CACHE / f"{tile}-{year}.npy"
    if not cache.exists():
        mask, clearance = road_mask(tile, roads, buildings)
        with Image.open(io.BytesIO(fetch(url))) as photo:
            image = np.asarray(photo)[..., :3]
        ys, xs, angle = straight_lines(blue_pixels(image, mask))
        keep, light, contrast = on_asphalt(image, ys, xs, angle)
        x0, y0 = (int(v) * 1000 for v in tile.split("-"))
        east, north = x0 + xs / 10, y0 + 1000 - ys / 10
        # Image rows run south, so the angle flips.
        np.save(cache, np.column_stack([east, north, -angle, light, contrast, clearance[ys // 5, xs // 5]])[keep])
        print(tile, year, keep.sum(), "line pixels", flush=True)
    return year, np.load(cache)


def nearest_road(points, roads):
    """For each point: road index, metres along it, signed offset, road angle."""
    starts, ends, before, index = [], [], [], []
    for i, road in enumerate(roads):
        road = np.array(road)
        steps = np.hypot(*np.diff(road, axis=0).T)
        starts.append(road[:-1])
        ends.append(road[1:])
        before.append(np.cumsum(steps) - steps)
        index.append(np.full(len(steps), i))
    starts, ends, before, index = map(np.concatenate, (starts, ends, before, index))
    span = ends - starts
    length = np.hypot(*span.T)
    span = span / np.maximum(length, 1e-9)[:, None]
    # Sample the axes every 2 m to find candidates quickly.
    owner = np.repeat(np.arange(len(starts)), np.ceil(length / 2).astype(int) + 1)
    first = np.r_[0, np.nonzero(np.diff(owner))[0] + 1]
    step = np.arange(len(owner)) - np.repeat(first, np.diff(np.r_[first, len(owner)]))
    samples = starts[owner] + span[owner] * np.minimum(step * 2, length[owner])[:, None]
    segment = owner[cKDTree(samples).query(points)[1]]
    offset = points - starts[segment]
    dx, dy = span[segment].T
    along = np.clip(offset[:, 0] * dx + offset[:, 1] * dy, 0, length[segment])
    side = offset[:, 1] * dx - offset[:, 0] * dy
    return index[segment], before[segment] + along, side, np.arctan2(dy, dx)


def strips(points, roads, names):
    """Turn painted lines into parking strips with an estimated capacity."""
    road, along, offset, heading = nearest_road(points[:, :2], roads)
    turn = np.abs((points[:, 2] - heading + math.pi / 2) % math.pi - math.pi / 2)
    crosswise = turn > math.radians(35)
    # Blue lines across the middle of the road mark the start of a 30 zone.
    keep = ~(crosswise & (np.abs(offset) < 2))
    group = road * 2 + (offset > 0)
    order = np.lexsort((along, group))
    order = order[keep[order]]
    # A parked car can hide the paint for its whole length.
    cuts = np.nonzero((np.diff(group[order]) != 0) | (np.diff(along[order]) > 6.5))[0] + 1
    for part in np.split(order, cuts):
        if len(part) < 60 or np.median(points[part, 3]) < 32:
            continue
        # Roof edges and walls hug a building or separate light from dark.
        contrast, clearance = np.median(points[part, 4:6], axis=0)
        if contrast > 75 or clearance < 2.2 or (clearance <= 4 and contrast > 50):
            continue
        s, d = along[part], np.abs(offset[part])
        start, end = np.percentile(s, [1, 99])
        near, far = np.percentile(d, [5, 95])
        angled = crosswise[part].mean() > 0.4 and far - near > 2.5
        # Lines further out are usually walls and roofs.
        if end - start < 3.5 or (not angled and np.median(d) > 7):
            continue
        axis = np.array(roads[road[part[0]]])
        steps = np.hypot(*np.diff(axis, axis=0).T)
        at = np.r_[0, np.cumsum(steps)]
        stops = np.linspace(start, end, max(2, round((end - start) / 10) + 1))
        centre = np.column_stack([np.interp(stops, at, axis[:, k]) for k in (0, 1)])
        tangent = np.column_stack(
            [np.interp(stops + 1, at, axis[:, k]) - np.interp(stops - 1, at, axis[:, k]) for k in (0, 1)]
        )
        tangent /= np.hypot(*tangent.T)[:, None]
        normal = np.column_stack([-tangent[:, 1], tangent[:, 0]]) * np.sign(offset[part[0]])
        line = centre + normal * (near + far) / 2
        yield {
            "name": names[road[part[0]]],
            "line": [[float(v) for v in wgs84(*p)] for p in line],
            # Kerbside bays are about 5.5 m long. Angled ones are about 2.5 m wide.
            "n": max(1, round((end - start) / (2.5 if angled else 5.5))),
        }


def main():
    within = lugano_area()
    lines = lambda f: (
        [f["geometry"]["coordinates"]]
        if f["geometry"]["type"] == "LineString"
        else f["geometry"]["coordinates"]
    )
    project = lambda line: [lv95(*p[:2]) for p in line]
    named = [
        (f["properties"]["nome_asse"], project(line))
        for f in ticino("streets")
        if f["properties"]["classe"] == "Strada carrabile"
        for line in lines(f)
        if within(*line[len(line) // 2][:2])
    ]
    cantonal = [
        project(line)
        for f in ticino("roads")
        if f["properties"]["proprietario"] == "Cantone"
        and f["properties"]["livello_verticale"] == "Livello 0"
        for line in lines(f)
        if within(*line[len(line) // 2][:2])
    ]
    roads = [line for _, line in named] + cantonal
    buildings = [project(f["geometry"]["coordinates"][0]) for f in ticino("buildings")]

    def by_tile(shapes):
        tiles = {}
        for shape in shapes:
            for tile in {f"{int(x // 1000)}-{int(y // 1000)}" for x, y in shape}:
                tiles.setdefault(tile, []).append(shape)
        return tiles

    roads, buildings, available = by_tile(roads), by_tile(buildings), photos()
    jobs = [
        (tile, photo, roads[tile], buildings.get(tile, []))
        for tile in sorted(roads)
        for photo in available.get(tile, [])
    ]
    print(len(jobs), "photos", flush=True)
    CACHE.mkdir(exist_ok=True)
    # Each worker needs over 1 GB for its photo.
    with ProcessPoolExecutor(3) as pool:
        results = list(pool.map(scan, jobs))
    points = np.concatenate([p for _, p in results])
    names = [name if name != "Unbekannt" else None for name, _ in named] + [None] * len(cantonal)
    found = list(strips(points, [line for _, line in named] + cantonal, names))
    Path("data").mkdir(exist_ok=True)
    Path("data/lugano-blue.json").write_text(
        json.dumps(
            {"photos": sorted({year for year, _ in results}), "strips": found},
            ensure_ascii=False,
            separators=(",", ":"),
        )
    )
    print(len(found), "strips", sum(s["n"] for s in found), "spaces")


if __name__ == "__main__":
    main()
