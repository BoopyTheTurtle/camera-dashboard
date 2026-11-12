// DEV-ONLY (remove in Phase 2): calls the API's dev token endpoint with the shared access
// token. Phase 2 replaces this hand-written call with the client generated from the API's
// OpenAPI schema (ADR 0007) and with passkey sessions.

export type Role = "camera" | "viewer";

export interface JoinToken {
  token: string;
  /** LiveKit WebSocket URL to connect to. */
  url: string;
  /** Seconds until the token expires. */
  expiresIn: number;
}

export class JoinTokenError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "JoinTokenError";
  }
}

export async function requestJoinToken(
  params: { room: string; identity: string; role: Role; accessToken: string },
  fetchImpl: typeof fetch = fetch,
): Promise<JoinToken> {
  const response = await fetchImpl("/api/dev/tokens", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
    },
    body: JSON.stringify({ room: params.room, identity: params.identity, role: params.role }),
  });

  if (!response.ok) {
    throw new JoinTokenError(describeFailure(response.status), response.status);
  }
  const body = (await response.json()) as { token: string; url: string; expires_in: number };
  return { token: body.token, url: body.url, expiresIn: body.expires_in };
}

function describeFailure(status: number): string {
  switch (status) {
    case 401:
      return "The access token is wrong.";
    case 404:
      return "The token endpoint is switched off on this server.";
    case 422:
      return "The room or identity has characters the server rejects.";
    default:
      return `The server refused to issue a token (HTTP ${status}).`;
  }
}
