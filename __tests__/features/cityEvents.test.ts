import { describe, expect, it } from "vitest";
import { instant, localTime } from "../../app/events/model";

describe("event times in Amsterdam", () => {
  it.each([
    ["2027-01-02T09:30", "2027-01-02T08:30:00.000Z"],
    ["2027-07-02T09:30", "2027-07-02T07:30:00.000Z"],
  ])("round trips %s independently of the server timezone", (local, utc) => {
    expect(instant(local)).toBe(utc);
    expect(localTime(utc)).toBe(local);
  });

  it.each(["2027-03-28T02:30", "2027-10-31T02:30", "2027-02-29T12:00"])(
    "rejects a missing, repeated or invalid minute %s",
    (value) => expect(() => instant(value)).toThrow(),
  );
});
