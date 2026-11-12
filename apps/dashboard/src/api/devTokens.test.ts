import { describe, expect, it, vi } from "vitest";

import { JoinTokenError, requestJoinToken } from "./devTokens";

const PARAMS = { room: "field-1", identity: "cam-07", role: "camera", accessToken: "a".repeat(40) } as const;

function respond(status: number, body: unknown = {}): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("requestJoinToken", () => {
  it("posts the request with the bearer token and maps the response", async () => {
    const fetchMock = respond(200, { token: "jwt", url: "wss://livekit.example.test", expires_in: 600 });

    const result = await requestJoinToken(PARAMS, fetchMock);

    expect(result).toEqual({ token: "jwt", url: "wss://livekit.example.test", expiresIn: 600 });
    const [url, init] = vi.mocked(fetchMock).mock.calls[0] ?? [];
    expect(url).toBe("/api/dev/tokens");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${PARAMS.accessToken}`);
    expect(JSON.parse(String(init?.body))).toEqual({ room: "field-1", identity: "cam-07", role: "camera" });
  });

  it("never puts the access token in the request body", async () => {
    const fetchMock = respond(200, { token: "jwt", url: "wss://x", expires_in: 600 });

    await requestJoinToken(PARAMS, fetchMock);

    const [, init] = vi.mocked(fetchMock).mock.calls[0] ?? [];
    expect(String(init?.body)).not.toContain(PARAMS.accessToken);
  });

  it.each([
    [401, /access token is wrong/],
    [404, /switched off/],
    [422, /rejects/],
    [500, /HTTP 500/],
  ])("turns HTTP %i into a readable error", async (status, message) => {
    const attempt = requestJoinToken(PARAMS, respond(status));

    await expect(attempt).rejects.toThrow(message);
    await expect(attempt).rejects.toBeInstanceOf(JoinTokenError);
    await expect(attempt).rejects.toMatchObject({ status });
  });
});
