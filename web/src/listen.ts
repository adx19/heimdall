// Runs YAMNet on the device's microphone. Audio stays in this page: only scores come out.
import { AudioClassifier } from "@mediapipe/tasks-audio";
import wasmLoaderPath from "@mediapipe/tasks-audio/audio_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-audio/audio_wasm_internal.wasm?url";
import { DETECTION, soundScores, type Frame } from "@heimdall/shared";

const SAMPLE_RATE = 16_000;
const WINDOW = 15_600; // YAMNet's 0.975 s input window at 16 kHz
const HOP = (SAMPLE_RATE * DETECTION.frameMs) / 1000;

// Copies microphone samples out of the audio thread.
const workletSource = `
registerProcessor("heimdall-capture", class extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
});`;

export type Listener = { stop: () => Promise<void> };

/** The model's strongest classes for a frame, for tuning (for example "Steam 0.62"). */
export type TopClasses = string[];

/** How loud the window is, from 0 (silence, -60 dBFS or less) to 1 (full scale). */
function levelOf(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const rms = Math.sqrt(sum / samples.length);
  const db = 20 * Math.log10(Math.max(rms, 1e-6));
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

export async function startListening(
  onFrame: (frame: Frame, top: TopClasses, level: number) => void,
): Promise<Listener> {
  const classifier = await AudioClassifier.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    { baseOptions: { modelAssetPath: "/models/yamnet.tflite" }, maxResults: -1, scoreThreshold: 0 },
  );
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: "text/javascript" }));
  await context.audioWorklet.addModule(moduleUrl);
  URL.revokeObjectURL(moduleUrl);

  const source = context.createMediaStreamSource(stream);
  const capture = new AudioWorkletNode(context, "heimdall-capture");
  const window = new Float32Array(WINDOW);
  let filled = 0;
  let sinceLast = 0;
  let samplesSeen = 0;

  capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
    const chunk = event.data;
    // Slide the window left and append the new samples.
    if (chunk.length >= WINDOW) window.set(chunk.subarray(chunk.length - WINDOW));
    else {
      window.copyWithin(0, chunk.length);
      window.set(chunk, WINDOW - chunk.length);
    }
    filled = Math.min(WINDOW, filled + chunk.length);
    samplesSeen += chunk.length;
    sinceLast += chunk.length;
    if (filled < WINDOW || sinceLast < HOP) return;
    sinceLast -= HOP;
    const [result] = classifier.classify(window, SAMPLE_RATE);
    const categories = result?.classifications[0]?.categories ?? [];
    const top = [...categories]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((c) => `${c.categoryName} ${c.score.toFixed(2)}`);
    onFrame(
      { t: Math.round((samplesSeen / SAMPLE_RATE) * 1000), scores: soundScores(categories) },
      top,
      levelOf(window),
    );
  };
  source.connect(capture);

  return {
    async stop() {
      source.disconnect();
      capture.disconnect();
      for (const track of stream.getTracks()) track.stop();
      await context.close();
      classifier.close();
    },
  };
}
