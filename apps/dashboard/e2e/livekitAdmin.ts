// Asks the LiveKit server what it sees, independently of the page under test.
import { createHmac, randomUUID } from "node:crypto";
import { request } from "node:https";

const domain = process.env.CAMDASH_DOMAIN ?? "localhost";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} to the running stack's value before running e2e tests.`);
  return value;
}

export const stack = {
  accessToken: () => requireEnv("CAMDASH_DEV_ACCESS_TOKEN"),
  apiKey: () => requireEnv("LIVEKIT_API_KEY"),
  apiSecret: () => requireEnv("LIVEKIT_API_SECRET"),
};

const base64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

/** A short-lived admin token for one room, signed with the stack's API secret. */
function adminToken(room: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: stack.apiKey(),
      sub: `e2e-admin-${randomUUID()}`,
      nbf: now - 5,
      exp: now + 60,
      video: { roomAdmin: true, room },
    }),
  );
  const signature = createHmac("sha256", stack.apiSecret()).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

/**
 * POSTs JSON to the stack's LiveKit host. Connects to 127.0.0.1 and names the host through
 * SNI and the Host header, because Node does not resolve `*.localhost` on every platform.
 * The stack's test CA is not verified; this helper is for the local test stack only.
 */
function postToLiveKit(path: string, token: string, body: unknown): Promise<{ status: number; text: string }> {
  const host = `livekit.${domain}`;
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: "127.0.0.1",
        port: 443,
        servername: host,
        rejectUnauthorized: false,
        method: "POST",
        path,
        headers: {
          Host: host,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
        timeout: 10_000,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    outgoing.on("timeout", () => outgoing.destroy(new Error("LiveKit admin request timed out")));
    outgoing.on("error", reject);
    outgoing.end(payload);
  });
}

// LiveKit's Twirp API answers with the protobuf field names, in snake_case.
export interface TrackInfo {
  type: string;
  source: string;
  encryption?: string;
  simulcast?: boolean;
  width?: number;
  height?: number;
  mime_type?: string;
  layers?: { quality: string; width: number; height: number; bitrate: number }[];
}

export interface ParticipantInfo {
  identity: string;
  state?: string;
  tracks?: TrackInfo[];
  permission?: {
    can_publish?: boolean;
    can_subscribe?: boolean;
    can_publish_data?: boolean;
    can_publish_sources?: string[];
    can_update_metadata?: boolean;
  };
}

export async function listParticipants(room: string): Promise<ParticipantInfo[]> {
  const response = await postToLiveKit("/twirp/livekit.RoomService/ListParticipants", adminToken(room), { room });
  if (response.status !== 200) {
    throw new Error(`ListParticipants failed: HTTP ${response.status} ${response.text}`);
  }
  const body = JSON.parse(response.text) as { participants?: ParticipantInfo[] };
  return body.participants ?? [];
}
