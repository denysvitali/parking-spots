import { Temporal } from "@js-temporal/polyfill";
import { gregorianEaster } from "date-easter";

const zone = "Europe/Zurich";
const minute = 60000;

export function suggestedTimes() {
  const now = Temporal.Now.zonedDateTimeISO(zone).round({
    smallestUnit: "minute",
    roundingMode: "ceil",
  });
  return [now, now.add({ hours: 1 })].map((t) =>
    t.toPlainDateTime().toString({ smallestUnit: "minute" }),
  );
}

function holiday(day, city) {
  if (city.holidays.includes(day.toString().slice(5))) return true;
  const easter = Temporal.PlainDate.from(gregorianEaster(day.year));
  return city.easter.includes(easter.until(day).days);
}

export function stay(start, end, city) {
  let from, to;
  try {
    [from, to] = [start, end].map((s) =>
      Temporal.PlainDateTime.from(s).toZonedDateTime(zone, {
        disambiguation: "reject",
      }),
    );
  } catch {
    throw new Error(
      "Choose unambiguous local times outside the clock change.",
    );
  }
  if (to.epochMilliseconds <= from.epochMilliseconds)
    throw new Error("Departure must be after arrival.");
  const days = [];
  // No supported rule permits a continuous stay over a week.
  if (from.until(to).total("hours") <= 168) {
    for (
      let date = from.toPlainDate();
      Temporal.PlainDate.compare(date, to.toPlainDate()) <= 0;
      date = date.add({ days: 1 })
    ) {
      const midnight = date.toZonedDateTime(zone).epochMilliseconds;
      const next = date
        .add({ days: 1 })
        .toZonedDateTime(zone).epochMilliseconds;
      const at = (h) =>
        h === 24
          ? next
          : date.toZonedDateTime({ timeZone: zone, plainTime: { hour: h } })
              .epochMilliseconds;
      days.push({
        at,
        closed: date.dayOfWeek === 7 || holiday(date, city),
        start: Math.max(midnight, from.epochMilliseconds),
        end: Math.min(next, to.epochMilliseconds),
      });
    }
  }
  return { start, end, days };
}

function blueFits(days, daily) {
  for (const day of days) {
    if (!daily && day.closed) continue;
    const { at, start, end } = day;
    if (end <= at(8) || start >= at(18)) continue;
    let limit;
    if (start < at(8)) limit = at(9);
    else if (start >= at(11) + 30 * minute && start < at(13) + 30 * minute)
      limit = at(14) + 30 * minute;
    else limit = (Math.floor(start / (30 * minute)) + 3) * 30 * minute;
    if (Math.min(end, at(18)) > limit) return false;
  }
  return true;
}

// HOCH and NIEDER are Zürich's rates in half-franc increments, including the
// control fee (city law 551.330). Other cities charge a flat hourly rate, whose
// billing increment is unknown, so the total is prorated.
function estimate(p, days, daily) {
  if (!days.length) return null;
  if (p.blue) return blueFits(days, daily) ? 0 : null;
  const schedule =
    /^(?:(HOCH|NIEDER) [\d.]+h|CHF ([\d.]+)\/h) Mo-(Sa|So) (\d\d):00-(\d\d):00$/.exec(
      p.rate,
    );
  if (!schedule || !p.minutes) return null;
  const [, rate, hourly, until, open, close] = schedule;
  // The maximum stay can apply for only part of the paid hours.
  const [limitOpen, limitClose] = (p.limit ?? open + "-" + close).split("-");
  let mins = 0;
  let limited = 0;
  for (const { at, start, end, closed } of days) {
    if (closed && until === "Sa") continue;
    const within = (a, b) =>
      Math.max(0, Math.min(end, at(+b)) - Math.max(start, at(+a))) / minute;
    mins += within(open, close);
    limited += within(limitOpen, limitClose);
  }
  if (limited > p.minutes) return null;
  if (hourly) return Math.ceil(((mins * hourly) / 6).toFixed(6)) / 10;
  if (rate === "NIEDER") return Math.ceil(mins / 60) * 0.5;
  const surcharge =
    Math.ceil(Math.max(0, Math.min(120, mins) - 30) / 10) +
    Math.ceil(Math.max(0, mins - 120) / 60);
  return (Math.ceil(mins / 20) + surcharge) * 0.5;
}

export function matchingRows(rows, period, city) {
  if (!period) return rows;
  const cache = new Map();
  const matches = [];
  for (const p of rows) {
    const daily = !!(p.blue && city.daily?.test(p.name));
    const key = [p.blue, daily, p.rate, p.minutes, p.limit].join("|");
    if (!cache.has(key)) cache.set(key, estimate(p, period.days, daily));
    const total = cache.get(key);
    if (total !== null) matches.push({ ...p, total });
  }
  return matches;
}

export function afterMinutes(start, minutes) {
  return Temporal.PlainDateTime.from(start)
    .toZonedDateTime(zone)
    .add({ minutes })
    .toPlainDateTime()
    .toString({ smallestUnit: "minute" });
}
