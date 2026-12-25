import React, { useEffect, useMemo, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Expand,
  SlidersHorizontal,
  Info,
  X,
  Clock3,
  ChevronRight,
  MapPin,
  Navigation,
  ChevronDown,
  ArrowLeft,
} from "lucide-react";
import "@fontsource-variable/inter";
import ParkingMap, { mobile } from "./Map";
import "./style.css";
import Sheet from "./Sheet";
import StayForm from "./StayForm";
import { matchingRows } from "./stay";
import { cities } from "./cities";

const clean = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
function price(p) {
  if (p.total !== undefined)
    return p.total ? "CHF " + p.total.toFixed(2) : "Free";
  if (p.rate === "") return "Check sign";
  if (!p.rate) return "Free";
  const hourly = /^CHF ([\d.]+)\/h /.exec(p.rate);
  if (hourly) return "CHF " + (+hourly[1]).toFixed(2) + "/h";
  if (p.rate.startsWith("NIEDER")) return "CHF 0.50/h";
  if (p.rate.startsWith("HOCH"))
    return p.minutes === 30 ? "CHF 0.50 / 20 min" : "CHF 3 / 1 h";
  return "Check meter";
}
function duration(p) {
  if (p.blue) return "1 h";
  if (!p.minutes) return "See sign";
  if (p.minutes % 1440 === 0) return p.minutes / 1440 + " d";
  return p.minutes < 60 ? p.minutes + " min" : p.minutes / 60 + " h";
}
function Details({ p }) {
  const high = p.rate?.startsWith("HOCH");
  const standard = high || /^(NIEDER|CHF [\d.]+\/h) /.test(p.rate ?? "");
  return (
    <section>
      <h2>{p.name}</h2>
      <p>
        <i className={p.blue ? "blue" : "white"} />{" "}
        {p.blue ? "Blue zone" : p.blue === null ? "Marking unknown" : "White zone"}{" "}
        ·{" "}
        {p.line || p.approx
          ? "Approx. " + p.n + (p.n === 1 ? " space" : " spaces")
          : p.n > 1
            ? p.n + " spaces"
            : "Individual bay"}
      </p>
      <strong>{price(p)}</strong>
      {p.total !== undefined ? " estimated total" : ""} · {duration(p)}{" "}
      {p.minutes || p.blue ? "maximum" : ""}
      {standard && (
        <p>
          {p.rate
            .split(" ")
            .slice(2)
            .join(" ")
            .replace("Mo-Sa", "Mon–Sat")
            .replace("Mo-So", "Mon–Sun")}
        </p>
      )}
      {high && p.minutes >= 120 && <p>2 hours cost CHF 7.50.</p>}
      {p.street && <p>These spaces are spread along this street.</p>}
      {p.limit && <p>The maximum stay applies {p.limit.replace("-", "–")} h.</p>}
      {p.rate == null && p.blue !== null && (
        <p>
          Display your parking disc.{" "}
          {p.blue
            ? "Standard blue zone rules apply unless otherwise signed."
            : ""}
        </p>
      )}
      {p.rate && !standard && (
        <p>
          {p.rate.includes("Zoo")
            ? "Zoo Sunday and public holiday rates start at CHF 0.50 for 30 min, CHF 2 for 1 h and CHF 5 for 2 h."
            : p.rate}{" "}
          · Check posted rates and hours.
        </p>
      )}
      <p>Always follow local signs. Street names may be approximate.</p>
      <a
        className="navigate"
        href={
          "https://www.google.com/maps/dir/?api=1&destination=" +
          p.y +
          "," +
          p.x
        }
        target="_blank"
        rel="noreferrer"
      >
        <Navigation size={17} /> Get directions
      </a>
    </section>
  );
}
function CitySelect({ city, className }) {
  return (
    <select
      aria-label="City"
      className={className}
      value={city.id}
      onChange={(e) => (location.hash = e.target.value)}
    >
      {cities.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
function App({ data, city }) {
  const map = useRef();
  const [zone, setZone] = useState("All");
  const [query, setQuery] = useState("");
  const [fee, setFee] = useState("Any");
  const [panel, setPanel] = useState("");
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState({ visible: [], center: { lng: 0, lat: 0 } });
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState(null);
  const timed = useMemo(() => matchingRows(data.rows, period, city), [data, period]);
  const rows = useMemo(
    () =>
      timed.filter(
        (p) =>
          (zone === "All" || p.blue === (zone === "Blue")) &&
          (fee === "Any" ||
            (fee === "Paid"
              ? period
                ? p.total > 0
                : !!p.rate
              : period
                ? p.total === 0
                : p.rate == null)),
      ),
    [zone, fee, timed, period],
  );
  const searching = !!query.trim();
  const results = useMemo(() => {
    const { lng, lat } = view.center;
    const groups = new Map();
    const term = clean(query.trim());
    for (const p of searching ? rows : view.visible) {
      const position = searching ? clean(p.name).indexOf(term) : 0;
      if (position < 0) continue;
      const key = [p.name, p.blue, p.minutes, p.rate].join("|");
      const d = Math.hypot((lng - p.x) * 75000, (lat - p.y) * 111000);
      const g = groups.get(key);
      groups.set(key, {
        key,
        position,
        p: !g || d < g.d ? p : g.p,
        d: Math.min(d, g?.d ?? Infinity),
        count: (g?.count || 0) + p.n,
      });
    }
    return [...groups.values()].sort(
      (a, b) => a.position - b.position || a.d - b.d,
    );
  }, [query, rows, view]);
  function collapse() {
    document.activeElement?.blur();
    reset();
  }
  function reset() {
    setEditing(false);
    setPanel("");
    setSelected(null);
    setOpen(false);
  }
  function select(p) {
    if (!p) return;
    document.activeElement?.blur();
    setEditing(false);
    setFull(false);
    setSelected(p);
    setPanel("details");
    setOpen(true);
    map.current.flyTo({
      center: [p.x, p.y],
      offset: [0, mobile.matches ? -Math.min(110, innerHeight * 0.15) : 0],
      zoom: Math.max(
        mobile.matches && !p.line ? 19 : 18,
        map.current.getZoom(),
      ),
      duration: 700,
    });
  }
  function toggle(name) {
    reset();
    setPanel(panel === name ? "" : name);
    setOpen(panel !== name);
  }
  return (
    <>
      <ParkingMap
        city={city}
        full={full}
        onDismiss={collapse}
        rows={rows}
        mapRef={map}
        onView={setView}
        selected={selected}
        select={select}
      />
      <button
        className="map-mode"
        aria-pressed={full}
        title={full ? "Show filters" : "Full map"}
        onClick={() => {
          collapse();
          setFull(!full);
        }}
      >
        {full ? (
          <>
            <SlidersHorizontal /> Show filters
          </>
        ) : (
          <Expand />
        )}
      </button>
      <main
        hidden={full}
        className={(open ? "expanded " : "") + (editing ? "editing" : "")}
      >
        <div className="toolbar">
          <header>
            <b>P</b>
            <h1>
              <CitySelect city={city} /> Parking
            </h1>
            <button title="About the data" onClick={() => toggle("info")}>
              <Info />
            </button>
          </header>
          <div className="search">
            <label>
              <b className="mobile">P</b>
              <Search />
              <input
                aria-label={"Search streets in " + city.name}
                enterKeyHint="search"
                autoComplete="off"
                onKeyDownCapture={(e) => {
                  if (e.key === "Escape") collapse();
                }}
                placeholder={"Search streets in " + city.name}
                value={query}
                onFocus={() => {
                  reset();
                  setEditing(true);
                  setOpen(true);
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    select(results[0]?.p);
                    e.target.blur();
                  }
                }}
              />
              {query && (
                <button
                  title="Clear search"
                  onClick={() => {
                    setQuery("");
                    reset();
                  }}
                >
                  <X />
                </button>
              )}
            </label>
            <button
              aria-label="Filters"
              className={panel === "filters" || fee !== "Any" ? "on" : ""}
              title="Filters"
              onClick={() => toggle("filters")}
            >
              <SlidersHorizontal />
            </button>
          </div>
          <nav>
            <CitySelect city={city} className="mobile" />
            {["All", "Blue", "White"].map((z) => (
              <button
                key={z}
                aria-pressed={zone === z}
                onClick={() => {
                  reset();
                  setZone(z);
                  if (z === "Blue" && fee === "Paid") setFee("Any");
                }}
              >
                {z !== "All" && <i className={z.toLowerCase()} />}
                {z === "All" ? "All spots" : z}
              </button>
            ))}
          </nav>
        </div>
        <Sheet
          open={open}
          panel={panel}
          collapse={collapse}
          expand={() => setOpen(true)}
        >
          <div className="timebar">
            <button
              onClick={() => toggle("stay")}
              aria-expanded={panel === "stay"}
            >
              <Clock3 />
              {period
                ? [period.start, period.end]
                    .map(
                      (t) =>
                        t.slice(8, 10) +
                        "." +
                        t.slice(5, 7) +
                        " " +
                        t.slice(11),
                    )
                    .join(" → ")
                : "Set arrival & departure"}
              <ChevronDown />
            </button>
            {!period && (
              <button
                className="mobile"
                title="Parking information"
                onClick={() => toggle("info")}
              >
                <Info />
              </button>
            )}
            {period && (
              <button
                title="Clear parking times"
                onClick={() => {
                  setPeriod(null);
                  reset();
                }}
              >
                <X />
              </button>
            )}
          </div>
          {panel === "stay" ? (
            <StayForm
              city={city}
              period={period}
              apply={(value) => {
                reset();
                setPeriod(value);
              }}
            />
          ) : (
            <>
              {panel === "filters" && (
                <div className="filters">
                  Payment
                  <nav>
                    {["Any", "Free", "Paid"].map((f) => (
                      <button
                        key={f}
                        aria-pressed={fee === f}
                        onClick={() => {
                          setFee(f);
                          reset();
                          if (f === "Paid" && zone === "Blue") setZone("All");
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </nav>
                </div>
              )}
              {["details", "info"].includes(panel) ? (
                <div className="content">
                  <button
                    className="back"
                    onClick={() => {
                      reset();
                      setOpen(true);
                    }}
                  >
                    <ArrowLeft /> Back to results
                  </button>
                  {selected ? (
                    <Details p={selected} />
                  ) : (
                    <section>
                      <h2>About the map</h2>
                      <p>
                        Public car parking in {city.name} from{" "}
                        <a href={city.source[1]}>{city.source[0]}</a>, dated{" "}
                        {data.date}. {city.note}
                      </p>
                      <p>
                        Numbers show capacity, partly estimated. Mixed clusters
                        use the majority colour. Zoom in for details.
                      </p>
                      <p>
                        Availability is not live. Check local signs and meters
                        for restrictions and current prices.
                      </p>
                    </section>
                  )}
                </div>
              ) : (
                <>
                  <button
                    className="heading"
                    aria-expanded={open}
                    onClick={() => (open ? collapse() : setOpen(true))}
                  >
                    <span>
                      {!open && mobile.matches
                        ? "View results"
                        : period
                          ? "Estimated totals"
                          : searching
                            ? "Search results"
                            : "Parking in view"}
                    </span>
                    <small>
                      {fee !== "Any" ? fee + " · " : ""}~
                      {results
                        .reduce((n, g) => n + g.count, 0)
                        .toLocaleString("en-US")}{" "}
                      spots
                    </small>
                    <ChevronDown />
                  </button>
                  <div
                    className="content list"
                    key={query + zone + fee + view.center.lng}
                  >
                    {results.slice(0, 100).map(({ p, key, count }) => (
                      <button
                        className="row"
                        key={key}
                        onClick={() => select(p)}
                      >
                        <b className={p.blue ? "blue" : "white"}>P</b>
                        <div>
                          <strong>{p.name}</strong>
                          <small>
                            <MapPin />
                            {count} {count === 1 ? "spot" : "spots"}
                            <Clock3 />
                            {duration(p)}
                          </small>
                        </div>
                        <span className={price(p) === "Free" ? "free" : ""}>
                          {price(p)}
                        </span>
                        <ChevronRight />
                      </button>
                    ))}
                    {!results.length && (
                      <p>
                        No matching parking. Try another street, time, filter or
                        map area.
                      </p>
                    )}
                  </div>
                  <footer>Estimated capacity · No live availability</footer>
                </>
              )}
            </>
          )}
        </Sheet>
      </main>
    </>
  );
}
function Root() {
  const [id, setId] = useState(location.hash.slice(1));
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(false);
  const city = cities.find((c) => c.id === id) ?? cities[0];
  useEffect(() => {
    const change = () => setId(location.hash.slice(1));
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    document.title = city.name + " Parking";
    fetch("./" + city.id + ".json", { signal: request.signal })
      .then((r) => r.json())
      .then((data) => {
        data.rows.forEach((p, id) => (p.id = id));
        setLoaded({ city, data });
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [city]);
  if (failed) return <p>Parking data unavailable. Reload to retry.</p>;
  return loaded && <App key={loaded.city.id} {...loaded} />;
}
createRoot(document.getElementById("root")).render(<Root />);
