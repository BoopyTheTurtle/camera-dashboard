// Public surface of @camdash/protocol. Types come from the generated files; edit the
// JSON Schemas in ../schemas and run `npm run generate -w packages/protocol` instead.
export type { ControlEnvelope } from "./generated/v1/control-envelope";
export type { SignedMessage } from "./generated/v1/signed-message";

export const PROTOCOL_VERSION = 1;
