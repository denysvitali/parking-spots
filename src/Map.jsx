import React, { useEffect, useRef, useState, useMemo } from "react";
import maplibregl from "maplibre-gl";
import Supercluster from "supercluster";
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, LocateFixed, Maximize } from "lucide-react";

function padding() {
  return innerWidth <= 680
    ? { top: 190, bottom: 65, left: 0, right: 0 }
    : { left: 400, right: 0, top: 0, bottom: 0 };
}

export default function ParkingMap({ rows, onView, select, selected, mapRef }) {
  const container = useRef();
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const index = useMemo(
    () =>
      new Supercluster({
        radius: 65,
        maxZoom: 17,
        map: (p) => ({ n: p.n, blues: p.blue ? p.n : 0 }),
        reduce: (a, b) => {
          a.n += b.n;
          a.blues += b.blues;
        },
      }).load(
        rows.map((p) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.x, p.y] },
          properties: p,
        })),
      ),
    [rows],
  );
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [8.531, 47.3725],
      zoom: 13.65,
      minZoom: 10,
      maxZoom: 21,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.setPadding(padding());
    map.on("resize", () => map.setPadding(padding()));
    map.on("load", () => {
      map.addSource("strips", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "strips",
        type: "line",
        source: "strips",
        minzoom: 16,
        paint: {
          "line-color": ["case", ["get", "blue"], "#1161ff", "#364760"],
          "line-width": 6,
        },
      });
      setReady(true);
    });
    return () => map.remove();
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    map.getSource("strips").setData({
      type: "FeatureCollection",
      features: rows
        .filter((p) => p.line)
        .map((p) => ({
          type: "Feature",
          geometry: { type: "LineString", coordinates: p.line },
          properties: { blue: p.blue, id: p.id },
        })),
    });
    function pick(e) {
      select(rows.find((p) => p.id === e.features[0].properties.id));
    }
    map.on("click", "strips", pick);
    return () => map.off("click", "strips", pick);
  }, [rows, ready]);
  useEffect(() => {
    const map = mapRef.current;
    let markers = [];
    function clear() {
      markers.forEach((m) => m.remove());
      markers = [];
    }
    function update() {
      clear();
      const bounds = map.getBounds();
      const center = map.getCenter();
      const pad = padding();
      const edge = map.unproject([pad.left, pad.top]);
      const visible = rows.filter(
        (p) =>
          bounds.contains([p.x, p.y]) && p.x >= edge.lng && p.y <= edge.lat,
      );
      onView({ visible, center });
      for (const feature of index.getClusters(
        bounds.toArray().flat(),
        Math.floor(map.getZoom()),
      )) {
        const p = feature.properties;
        const coords = feature.geometry.coordinates;
        const blue = p.cluster ? p.blues >= p.n / 2 : p.blue;
        const el = document.createElement("button");
        el.className =
          "marker " +
          (blue ? "blue" : "white") +
          (p.cluster ? " cluster" : "") +
          (selected?.id === p.id && !p.cluster ? " active" : "");
        el.textContent = p.cluster || p.n > 1 ? p.n : "P";
        el.title = p.cluster
          ? p.blues + " blue · " + (p.n - p.blues) + " white"
          : p.name;
        el.onclick = () =>
          p.cluster
            ? map.easeTo({
                center: coords,
                zoom: Math.max(
                  map.getZoom() + 1,
                  index.getClusterExpansionZoom(p.cluster_id),
                ),
              })
            : select(p);
        markers.push(
          new maplibregl.Marker({ element: el }).setLngLat(coords).addTo(map),
        );
      }
    }
    update();
    map.on("moveend", update);
    return () => {
      clear();
      map.off("moveend", update);
    };
  }, [index, selected]);
  function locate() {
    setMessage("Finding your location…");
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => {
        setMessage("");
        if (
          Math.abs(coords.latitude - 47.38) > 0.08 ||
          Math.abs(coords.longitude - 8.54) > 0.11
        )
          return setMessage("Outside Zürich");
        mapRef.current.flyTo({
          center: [coords.longitude, coords.latitude],
          zoom: 16,
        });
      },
      () => setMessage("Location unavailable"),
      { timeout: 10000 },
    );
    if (!navigator.geolocation) setMessage("Location unavailable");
  }
  return (
    <>
      <div id="map" ref={container} />
      <div className="controls">
        {message && <button onClick={() => setMessage("")}>{message} ×</button>}
        <button title="My location" onClick={locate}>
          <LocateFixed />
        </button>
        <button
          title="Show all Zürich"
          onClick={() =>
            mapRef.current.fitBounds(
              [
                [8.46, 47.32],
                [8.61, 47.435],
              ],
              { padding: 30 },
            )
          }
        >
          <Maximize />
        </button>
        <div>
          <button title="Zoom in" onClick={() => mapRef.current.zoomIn()}>
            <Plus />
          </button>
          <button title="Zoom out" onClick={() => mapRef.current.zoomOut()}>
            <Minus />
          </button>
        </div>
      </div>
    </>
  );
}
