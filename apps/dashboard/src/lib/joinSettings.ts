// DEV-ONLY (reshaped in Phase 3): the values a device needs to join a room in Phase 1.
// They travel in the URL fragment, which browsers never send to the server. Phase 3's
// pairing QR code carries a pairing token and a one-time secret the same way.

export interface JoinSettings {
  room: string;
  identity: string;
  accessToken: string;
  passphrase: string;
}

const NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const FRAGMENT_KEYS = { room: "room", identity: "id", accessToken: "access", passphrase: "pass" } as const;

/** Reads settings from a fragment such as `#room=field-1&id=cam-07&access=…&pass=…`. */
export function parseJoinFragment(fragment: string): Partial<JoinSettings> {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const settings: Partial<JoinSettings> = {};
  for (const [field, key] of Object.entries(FRAGMENT_KEYS) as [keyof JoinSettings, string][]) {
    const value = params.get(key);
    if (value) settings[field] = value;
  }
  return settings;
}

export function buildJoinFragment(settings: JoinSettings): string {
  const params = new URLSearchParams();
  for (const [field, key] of Object.entries(FRAGMENT_KEYS) as [keyof JoinSettings, string][]) {
    params.set(key, settings[field]);
  }
  return `#${params.toString()}`;
}

/** Returns one message per problem; an empty list means the settings are usable. */
export function validateJoinSettings(
  settings: JoinSettings,
  minPassphraseLength: number,
  identityLabel = "Camera name",
): string[] {
  const problems: string[] = [];
  if (!NAME_PATTERN.test(settings.room)) {
    problems.push("Room: use 1–64 letters, digits, hyphens, or underscores.");
  }
  if (!NAME_PATTERN.test(settings.identity)) {
    problems.push(`${identityLabel}: use 1–64 letters, digits, hyphens, or underscores.`);
  }
  if (settings.accessToken.length === 0) {
    problems.push("Access token: required.");
  }
  if (settings.passphrase.length < minPassphraseLength) {
    problems.push(`Passphrase: at least ${minPassphraseLength} characters.`);
  }
  return problems;
}
