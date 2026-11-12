// DEV-ONLY (reshaped in Phases 2 and 3): the hand-entered values a device needs to join a
// room while there are no accounts and no pairing. Shared by the camera and the dashboard.
import { type FormEvent, useState } from "react";

import { type JoinSettings, parseJoinFragment, validateJoinSettings } from "../lib/joinSettings";
import { MIN_PASSPHRASE_LENGTH } from "../media/devKeys";

const EMPTY_SETTINGS: JoinSettings = { room: "", identity: "", accessToken: "", passphrase: "" };

/** Reads settings from the URL fragment once, then removes them from the address bar. */
export function takeJoinSettingsFromUrl(): JoinSettings {
  const fromUrl = parseJoinFragment(window.location.hash);
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return { ...EMPTY_SETTINGS, ...fromUrl };
}

interface JoinFormProps {
  /** Label for the identity field: a camera's name or a viewer's. */
  identityLabel: string;
  submitLabel: string;
  /** Called with settings that passed validation. */
  onJoin: (settings: JoinSettings) => void;
}

export function JoinForm({ identityLabel, submitLabel, onJoin }: JoinFormProps) {
  const [settings, setSettings] = useState<JoinSettings>(takeJoinSettingsFromUrl);
  const [problems, setProblems] = useState<string[]>([]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validateJoinSettings(settings, MIN_PASSPHRASE_LENGTH, identityLabel);
    setProblems(found);
    if (found.length === 0) onJoin(settings);
  };

  const field = (name: keyof JoinSettings, label: string, type: "text" | "password") => (
    <label style={{ display: "grid", gap: 4 }}>
      <span>{label}</span>
      <input
        name={name}
        type={type}
        value={settings[name]}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setSettings({ ...settings, [name]: event.target.value })}
        style={{ font: "inherit", padding: 8 }}
      />
    </label>
  );

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 480 }}>
      {field("room", "Room", "text")}
      {field("identity", identityLabel, "text")}
      {field("accessToken", "Access token", "password")}
      {field("passphrase", "Encryption passphrase", "password")}
      {problems.length > 0 && (
        <ul role="alert" style={{ color: "#b00020", margin: 0, paddingLeft: 20 }}>
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <button type="submit" style={{ font: "inherit", padding: 12 }}>
        {submitLabel}
      </button>
    </form>
  );
}
