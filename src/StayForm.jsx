import React, { useState } from "react";
import { stay, suggestedTimes, afterMinutes } from "./stay";

export default function StayForm({ period, apply, city }) {
  const [[start, end], setTimes] = useState(() =>
    period ? [period.start, period.end] : suggestedTimes(),
  );
  const [error, setError] = useState("");
  return (
    <form
      className="stay"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          apply(stay(start, end, city));
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <strong>Parking times · {city.name}</strong>
      <label>
        Arrival
        <input
          type="datetime-local"
          required
          value={start}
          onChange={(e) => setTimes([e.target.value, end])}
        />
      </label>
      <label>
        Departure
        <input
          type="datetime-local"
          required
          value={end}
          onChange={(e) => setTimes([start, e.target.value])}
        />
      </label>
      <div className="presets">
        {[30, 60, 120, 240].map((m) => (
          <button
            type="button"
            key={m}
            disabled={!start}
            onClick={() => {
              setTimes([start, afterMinutes(start, m)]);
              setError("");
            }}
          >
            {m < 60 ? "30 min" : m / 60 + " h"}
          </button>
        ))}
      </div>
      <small>
        Estimated totals include metered hours only. Spaces with unknown limits
        or special rates are excluded.
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="on">Show matching spots</button>
    </form>
  );
}
