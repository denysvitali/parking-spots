import React, { useEffect, useRef, useState, useMemo } from "react";
import maplibregl from "maplibre-gl";
import Supercluster from "supercluster";
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, LocateFixed, Maximize } from "lucide-react";

export const mobile = matchMedia(
  "(max-width: 680px) and (orientation: portrait), (max-width: 559px)",
);

function padding() {
  return mobile.matches
    ? { top: 116, bottom: 158, left: 0, right: 0 }
    : { left: 400, right: 0, top: 0, bottom: 0 };
}

export default function ParkingMap({
  rows,
  onView,
  select,
  selected,
  mapRef,
  onDismiss,
  full,
  city,
}) {
  const container = useRef();
  const locationMarker = useRef();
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
      center: city.center,
      zoom: 13.65,
      minZoom: 10,
      maxZoom: 21,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: true,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    function dismiss() {
      if (mobile.matches) onDismiss();
    }
    map.on("dragstart", dismiss);
    map.on("pitchstart", dismiss);
    map.on("click", (e) => {
      if (e.originalEvent.target.closest(".marker")) return;
      if (
        map.getLayer("strips") &&
        map.queryRenderedFeatures(e.point, { layers: ["strips"] }).length
      )
        return;
      dismiss();
    });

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
    const layout = () =>
      map.setPadding(
        full ? { top: 0, bottom: 0, left: 0, right: 0 } : padding(),
      );
    layout();
    map.on("resize", layout);
    return () => map.off("resize", layout);
  }, [full]);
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
      // Removing the map mid-animation ends the move after unmounting.
      if (!container.current) return;
      const bounds = map.getBounds();
      const center = map.getCenter();
      // A tilted viewport is a trapezoid on the ground. Check screen coordinates.
      const pad = map.getPadding();
      const right = container.current.clientWidth - pad.right;
      const bottom = container.current.clientHeight - pad.bottom;
      const visible = rows.filter((p) => {
        if (!bounds.contains([p.x, p.y])) return false;
        const { x, y } = map.project([p.x, p.y]);
        return x >= pad.left && x <= right && y >= pad.top && y <= bottom;
      });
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
          ? p.blues + " blue · " + (p.n - p.blues) + " other"
          : p.name;
        if (!p.cluster && p.total !== undefined && map.getZoom() >= 18) {
          const price = p.total ? "CHF " + p.total.toFixed(2) : "Free";
          el.title += " · " + price;
          if (map.getZoom() >= 19) el.dataset.price = price;
        }
        el.setAttribute("aria-label", el.title);
        el.onclick = () => {
          if (p.cluster && mobile.matches) onDismiss();
          return p.cluster
            ? map.easeTo({
                center: coords,
                zoom: Math.max(
                  map.getZoom() + 1,
                  index.getClusterExpansionZoom(p.cluster_id),
                ),
              })
            : select(p);
        };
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
    if (mobile.matches) onDismiss();
    setMessage("Finding your location…");
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => {
        setMessage("");
        if (
          !new maplibregl.LngLatBounds(city.bounds).contains([
            coords.longitude,
            coords.latitude,
          ])
        )
          return setMessage("Outside " + city.name);
        locationMarker.current?.remove();
        const dot = document.createElement("div");
        dot.className = "location-dot";
        dot.title = "Your location";
        locationMarker.current = new maplibregl.Marker({ element: dot })
          .setLngLat([coords.longitude, coords.latitude])
          .addTo(mapRef.current);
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
      <div className={full ? "controls full" : "controls"}>
        {message && <button onClick={() => setMessage("")}>{message} ×</button>}
        <button title="My location" onClick={locate}>
          <LocateFixed />
        </button>
        <button
          title={"Show all " + city.name}
          onClick={() => {
            if (mobile.matches) onDismiss();
            mapRef.current.fitBounds(city.bounds, { padding: 30 });
          }}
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
