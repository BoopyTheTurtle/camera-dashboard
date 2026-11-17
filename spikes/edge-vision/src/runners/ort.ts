import * as ort from "onnxruntime-web/webgpu";

import type { Candidate, Frame, Runner } from "./types";

ort.env.wasm.wasmPaths = "/vendor/ort/";

type Provider = "webgpu" | "wasm";

/**
 * YOLOX exports take a 1x3xSxS float tensor of raw 0-255 pixels. The benchmark
 * times preprocessing plus the forward pass and skips box decoding, which costs
 * microseconds beside either.
 */
function yolox(model: string, size: number, provider: Provider): Runner {
  let session: ort.InferenceSession | undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const input = new Float32Array(3 * size * size);

  return {
    async load() {
      session = await ort.InferenceSession.create(`/models/${model}`, {
        executionProviders: [provider],
      });
    },
    async infer(frame: Frame) {
      if (!session || !context) throw new Error("runner not loaded");
      context.drawImage(frame, 0, 0, size, size);
      const { data } = context.getImageData(0, 0, size, size);
      const plane = size * size;
      for (let i = 0; i < plane; i++) {
        input[i] = data[i * 4] ?? 0;
        input[plane + i] = data[i * 4 + 1] ?? 0;
        input[2 * plane + i] = data[i * 4 + 2] ?? 0;
      }
      const name = session.inputNames[0];
      if (!name) throw new Error("model has no input");
      const tensor = new ort.Tensor("float32", input, [1, 3, size, size]);
      const outputs = await session.run({ [name]: tensor });
      // Pull the result off the GPU, as real post-processing would.
      for (const output of Object.values(outputs)) {
        await output.getData();
        output.dispose();
      }
      tensor.dispose();
    },
    dispose() {
      void session?.release();
    },
  };
}

export const ortCandidates: Candidate[] = [
  {
    id: "ort-yolox-nano-webgpu",
    label: "YOLOX-Nano 416 (ONNX Runtime)",
    backend: "WebGPU",
    preselect: true,
    create: () => yolox("yolox_nano.onnx", 416, "webgpu"),
  },
  {
    id: "ort-yolox-nano-wasm",
    label: "YOLOX-Nano 416 (ONNX Runtime)",
    backend: "WASM",
    preselect: true,
    create: () => yolox("yolox_nano.onnx", 416, "wasm"),
  },
  {
    id: "ort-yolox-tiny-webgpu",
    label: "YOLOX-Tiny 416 (ONNX Runtime)",
    backend: "WebGPU",
    preselect: true,
    create: () => yolox("yolox_tiny.onnx", 416, "webgpu"),
  },
  {
    id: "ort-yolox-tiny-wasm",
    label: "YOLOX-Tiny 416 (ONNX Runtime)",
    backend: "WASM",
    preselect: false,
    create: () => yolox("yolox_tiny.onnx", 416, "wasm"),
  },
];
