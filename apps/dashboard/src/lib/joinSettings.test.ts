import { describe, expect, it } from "vitest";

import { type JoinSettings, buildJoinFragment, parseJoinFragment, validateJoinSettings } from "./joinSettings";

const VALID: JoinSettings = {
  room: "field-1",
  identity: "cam-07",
  accessToken: "a".repeat(40),
  passphrase: "p".repeat(16),
};

describe("join fragment", () => {
  it("round-trips every setting", () => {
    expect(parseJoinFragment(buildJoinFragment(VALID))).toEqual(VALID);
  });

  it("survives characters that need escaping", () => {
    const tricky = { ...VALID, passphrase: "a b&c=d#e+f/é 16chars" };
    expect(parseJoinFragment(buildJoinFragment(tricky))).toEqual(tricky);
  });

  it("returns only the settings present", () => {
    expect(parseJoinFragment("#room=field-1&id=cam-07")).toEqual({ room: "field-1", identity: "cam-07" });
    expect(parseJoinFragment("")).toEqual({});
  });

  it("ignores unknown keys", () => {
    expect(parseJoinFragment("#room=field-1&admin=1")).toEqual({ room: "field-1" });
  });
});

describe("validateJoinSettings", () => {
  it("accepts valid settings", () => {
    expect(validateJoinSettings(VALID, 16)).toEqual([]);
  });

  it.each([
    ["room", "has space"],
    ["room", ""],
    ["identity", "x".repeat(65)],
    ["identity", "../admin"],
    ["accessToken", ""],
    ["passphrase", "too-short"],
  ] as const)("reports a bad %s", (field, value) => {
    expect(validateJoinSettings({ ...VALID, [field]: value }, 16)).toHaveLength(1);
  });

  it("names the identity field the way the page labels it", () => {
    const bad = { ...VALID, identity: "has space" };
    expect(validateJoinSettings(bad, 16)[0]).toMatch(/^Camera name:/);
    expect(validateJoinSettings(bad, 16, "Your name")[0]).toMatch(/^Your name:/);
  });

  it("reports every problem at once", () => {
    const empty = { room: "", identity: "", accessToken: "", passphrase: "" };
    expect(validateJoinSettings(empty, 16)).toHaveLength(4);
  });
});
