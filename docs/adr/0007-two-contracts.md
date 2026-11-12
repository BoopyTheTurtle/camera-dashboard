# 0007. Two contracts: OpenAPI for REST, JSON Schema for control messages

- **Status:** Accepted
- **Date:** 2026-11-12

## Context

The spec asked for contract-first design, and Phase 0 built `packages/protocol`: JSON
Schemas for control messages, with generated TypeScript types and Pydantic models. The
design review found the Python half has no consumer in v1. Control messages travel
between devices over an encrypted data channel, and the server never reads them. Python
and TypeScript meet at the REST API instead, which had no contract.

## Decision

- **REST API:** FastAPI's OpenAPI schema is the contract. A TypeScript client is generated
  from it for the dashboard and the camera, and CI fails when the committed client is
  stale.
- **Control messages:** the JSON Schemas in `packages/protocol` remain the contract, with
  generated TypeScript types.
- **Python protocol models:** they stay generated and CI-checked, because they already
  exist and cost little, but nothing in v1 imports them. The recorder bot is their first
  consumer. Remove them if they start to cost maintenance.

## Consequences

- A change to an API route breaks the TypeScript build, not a field test.
- Nobody hand-writes a request or response type on the client side.
- The protocol package carries a Python toolchain step that v1 does not need.
