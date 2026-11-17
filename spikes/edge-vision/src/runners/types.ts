export type Frame = HTMLVideoElement | HTMLCanvasElement;

export interface Runner {
  load(): Promise<void>;
  /** Runs one inference to completion, including reading the result back. */
  infer(frame: Frame, timestampMs: number): Promise<void>;
  dispose(): void;
}

export interface Candidate {
  id: string;
  label: string;
  backend: string;
  /** Checked by default on the page. */
  preselect: boolean;
  create(): Runner;
}
