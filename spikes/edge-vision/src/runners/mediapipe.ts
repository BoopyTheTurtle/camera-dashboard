import { FilesetResolver, ObjectDetector, PoseLandmarker } from "@mediapipe/tasks-vision";

import type { Candidate, Frame, Runner } from "./types";

type Delegate = "GPU" | "CPU";

const fileset = () => FilesetResolver.forVisionTasks("/vendor/mediapipe");

function pose(delegate: Delegate): Runner {
  let task: PoseLandmarker | undefined;
  return {
    async load() {
      task = await PoseLandmarker.createFromOptions(await fileset(), {
        baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task", delegate },
        runningMode: "VIDEO",
        numPoses: 2,
      });
    },
    async infer(frame: Frame, timestampMs: number) {
      task?.detectForVideo(frame, timestampMs);
    },
    dispose() {
      task?.close();
    },
  };
}

function detector(delegate: Delegate): Runner {
  let task: ObjectDetector | undefined;
  return {
    async load() {
      task = await ObjectDetector.createFromOptions(await fileset(), {
        baseOptions: { modelAssetPath: "/models/efficientdet_lite0_int8.tflite", delegate },
        runningMode: "VIDEO",
        scoreThreshold: 0.4,
      });
    },
    async infer(frame: Frame, timestampMs: number) {
      task?.detectForVideo(frame, timestampMs);
    },
    dispose() {
      task?.close();
    },
  };
}

// MediaPipe's GPU delegate runs on WebGL, so it works where WebGPU is disabled.
export const mediapipeCandidates: Candidate[] = [
  {
    id: "mp-pose-lite-gpu",
    label: "BlazePose Lite (MediaPipe)",
    backend: "WebGL",
    preselect: true,
    create: () => pose("GPU"),
  },
  {
    id: "mp-pose-lite-cpu",
    label: "BlazePose Lite (MediaPipe)",
    backend: "WASM",
    preselect: true,
    create: () => pose("CPU"),
  },
  {
    id: "mp-effdet0-gpu",
    label: "EfficientDet-Lite0 int8 (MediaPipe)",
    backend: "WebGL",
    preselect: true,
    create: () => detector("GPU"),
  },
  {
    id: "mp-effdet0-cpu",
    label: "EfficientDet-Lite0 int8 (MediaPipe)",
    backend: "WASM",
    preselect: true,
    create: () => detector("CPU"),
  },
];
