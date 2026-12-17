import React, { useState } from "react";
import { stay, suggestedTimes } from "./stay";

export default function StayForm({ period, apply }) {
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
          apply(stay(start, end));
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <strong>Parking times · Zürich</strong>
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
      <small>
        Estimated totals include metered hours only. Spaces with unknown limits
        or special rates are excluded.
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="on">Show matching spots</button>
    </form>
  );
}
