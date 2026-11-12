import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";

import { PROTOCOL_VERSION, type ControlEnvelope, type SignedMessage } from "./index";

// ajv-formats is CommonJS; under ESM its callable export can sit on .default.
const addFormats = (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default
  ?? addFormatsModule;

const schemaDir = join(import.meta.dirname, "..", "schemas", "v1");
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);

const validators = {
  "control-envelope": ajv.compile(readJson(join(schemaDir, "control-envelope.json")) as object),
  "signed-message": ajv.compile(readJson(join(schemaDir, "signed-message.json")) as object),
};

// Fixture names start with the schema they exercise: <schema>.<case>.json or <schema>.json.
function fixtures(kind: "valid" | "invalid") {
  const dir = join(schemaDir, "examples", kind);
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const schema = Object.keys(validators).find((name) => file.startsWith(name));
      if (!schema) throw new Error(`Fixture ${kind}/${file} matches no schema`);
      return [file, schema as keyof typeof validators, readJson(join(dir, file))] as const;
    });
}

describe("protocol v1 schemas", () => {
  it.each(fixtures("valid"))("accepts valid/%s", (_file, schema, data) => {
    const validate = validators[schema];
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each(fixtures("invalid"))("rejects invalid/%s", (_file, schema, data) => {
    expect(validators[schema](data)).toBe(false);
  });

  it("generated types describe the valid fixtures", () => {
    // Compile-time check: a fixture literal must satisfy the generated type.
    const envelope = {
      v: PROTOCOL_VERSION,
      id: "6f1c2a9e-3b4d-4c5e-8f70-9a1b2c3d4e5f",
      session: "3d6f0a1e-8b2c-4f5a-9e7d-1c2b3a4f5e6d",
      seq: 42,
      sentAt: 1794142089000,
      sender: "viewer-pc-01",
      recipient: "cam-07",
      type: "camera.zoom",
      payload: { level: 2.5 },
    } satisfies ControlEnvelope;
    const signed = {
      v: PROTOCOL_VERSION,
      signer: "viewer-pc-01",
      body: "eyJ2IjoxfQ",
      sig: "A".repeat(86),
    } satisfies SignedMessage;

    expect(validators["control-envelope"](envelope)).toBe(true);
    expect(validators["signed-message"](signed)).toBe(true);
  });
});
