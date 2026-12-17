import test from "node:test";
import assert from "node:assert/strict";
import { matchingRows, stay, afterMinutes } from "./stay.js";

const blue = { blue: true, name: "Langstrasse" };
const high = { rate: "HOCH 2h Mo-Sa 09:00-20:00", minutes: 120 };
const low = { ...high, rate: "NIEDER 2h Mo-Sa 09:00-20:00" };
function total(p, start, end, date = "2026-12-17") {
  const time = (t) => (t.includes("T") ? t : date + "T" + t);
  return matchingRows([p], stay(time(start), time(end)))[0]?.total;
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
