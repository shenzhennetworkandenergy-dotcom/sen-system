// The WASM instance, model and recognizer never leave this dedicated worker.
/* global importScripts */

let engine;
let model;
const sampleRate = 16000;

async function prepare() {
  importScripts("vosk.js");
  engine = await self.loadVosk();
  engine.SetLogLevel(-1);
  const modelPath = "/english";
  await engine.downloadAndExtract(new URL("english015.tgz", self.location.href).href, modelPath);
  model = new engine.Model(modelPath);
}

// A fresh recognizer keeps speech from one turn out of subsequent turns.
function transcribe(pcm) {
  const recognizer = new engine.Recognizer(model, sampleRate);
  let pointer;
  try {
    recognizer.SetWords(true);
    pointer = engine._malloc(pcm.byteLength);
    if (!pointer) throw Error("Out of memory");
    for (let i = 0; i < pcm.length; i++) engine.HEAPF32[(pointer >> 2) + i] = pcm[i] * 32767;
    recognizer.AcceptWaveform(pointer, pcm.length);
    return JSON.parse(recognizer.FinalResult());
  } finally {
    if (pointer) engine._free(pointer);
    recognizer.delete();
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      await prepare();
      self.postMessage({ type: "ready" });
    } else if (data.type === "audio" && data.pcm instanceof Float32Array && data.pcm.length <= 10 * sampleRate) {
      const { text, result } = transcribe(data.pcm);
      self.postMessage({ type: "transcript", id: data.id, text, words: result || [] });
    }
  } catch {
    self.postMessage({ type: "error" });
  }
};
