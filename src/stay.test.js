import test from "node:test";
import assert from "node:assert/strict";
import { matchingRows, stay, afterMinutes } from "./stay.js";
import { cities } from "./cities.js";

const city = (id) => cities.find((c) => c.id === id);

const blue = { blue: true, name: "Langstrasse" };
const high = { rate: "HOCH 2h Mo-Sa 09:00-20:00", minutes: 120 };
const low = { ...high, rate: "NIEDER 2h Mo-Sa 09:00-20:00" };
function total(p, start, end, date = "2026-12-17", id = "zurich") {
  const time = (t) => (t.includes("T") ? t : date + "T" + t);
  return matchingRows(
    [p],
    stay(time(start), time(end), city(id)),
    city(id),
  )[0]?.total;
}
test("meter increments, limits and incomplete records", () => {
  assert.equal(total(high, "09:00", "10:00"), 3);
  assert.equal(total(high, "09:00", "11:00"), 7.5);
  assert.equal(total(high, "09:00", "11:01"), undefined);
  assert.equal(total(low, "09:00", "10:01"), 1);
  assert.equal(total({ rate: "Meter" }, "09:00", "09:30"), undefined);
});
test("overnight charging, holidays and all-day schedules", () => {
  assert.equal(total(low, "19:30", "2026-12-18T09:30"), 0.5);
  assert.equal(total(high, "20:00", "2026-12-18T09:00"), 0);
  assert.equal(total(high, "10:00", "12:00", "2026-04-03"), 0);
  assert.equal(
    total(
      { ...low, rate: "NIEDER 2h Mo-So 00:00-24:00" },
      "01:30",
      "03:30",
      "2026-03-29",
    ),
    0.5,
  );
});
test("disc rounding, lunch, evening and Sunday exceptions", () => {
  assert.equal(total(blue, "09:05", "10:30"), 0);
  assert.equal(total(blue, "09:05", "10:31"), undefined);
  assert.equal(total(blue, "11:30", "14:30"), 0);
  assert.equal(total(blue, "18:00", "2026-12-18T09:00"), 0);
  assert.equal(total(blue, "08:00", "15:00", "2026-12-20"), 0);
  assert.equal(
    total({ ...blue, name: "Pilgerweg" }, "08:00", "15:00", "2026-12-20"),
    undefined,
  );
});
test("reject reversed and ambiguous times", () => {
  assert.throws(() => total(high, "11:00", "10:00"));
  assert.throws(() => total(high, "02:30", "03:30", "2026-10-25"));
});
test("duration buttons advance across midnight and clock changes", () => {
  assert.equal(afterMinutes("2026-12-17T23:30", 120), "2026-12-18T01:30");
  assert.equal(afterMinutes("2026-03-29T01:30", 60), "2026-03-29T03:30");
});
test("hourly rates with a daytime limit", () => {
  const p = { rate: "CHF 3/h Mo-So 00:00-24:00", minutes: 60, limit: "07-19" };
  const at = (a, b) => total(p, a, b, "2026-12-17", "lucerne");
  assert.equal(at("10:00", "10:50"), 2.5);
  assert.equal(at("10:00", "11:01"), undefined);
  assert.equal(at("18:00", "22:00"), 12);
});
test("holidays and street exceptions differ by city", () => {
  const p = { rate: "CHF 2/h Mo-Sa 08:00-19:00", minutes: 90 };
  const at = (date, id) => total(p, "10:00", "11:00", date, id);
  assert.equal(at("2026-01-02", "zurich"), 0);
  assert.equal(at("2026-01-02", "basel"), 2);
  assert.equal(at("2026-06-04", "lucerne"), 0);
  const zoo = { ...blue, name: "Pilgerweg" };
  assert.equal(total(zoo, "08:00", "15:00", "2026-12-20", "basel"), 0);
});
test("unknown prices are left out", () => {
  assert.equal(total({ blue: null, rate: "" }, "09:00", "09:30"), undefined);
});
