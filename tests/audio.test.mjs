import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAudio } from "../apps/simulate/simulations/audio/analysis.js";
import { validateAudioFile } from "../apps/simulate/simulations/audio/file.js";

function tone(frequency, amplitude, seconds = 1) {
  const rate = 44100;
  return Float32Array.from({ length: rate * seconds }, (_, index) =>
    amplitude * Math.sin(2 * Math.PI * frequency * index / rate));
}

test("distinguishes low and high frequencies on a consistent level scale", () => {
  const bass = analyzeAudio([tone(60, 0.5)], 44100);
  const treble = analyzeAudio([tone(10000, 0.5, 2)], 44100);
  assert.ok(bass.averages[1] > bass.averages[3] + 20);
  assert.ok(treble.averages[3] > treble.averages[1] + 20);
  assert.ok(treble.averages[3] > treble.averages[2] + 20);
  assert.equal(bass.levels[0].length, treble.levels[0].length);
  assert.ok(Math.abs(bass.averages[0] - treble.averages[0]) < 0.01);
  assert.ok(analyzeAudio([tone(60, 0.05)], 44100).averages[0] < bass.averages[0] - 19);
});

test("retains stereo energy and handles silence", () => {
  const signal = tone(1000, 0.5);
  const opposite = signal.map((value) => -value);
  const mono = analyzeAudio([signal], 44100);
  const stereo = analyzeAudio([signal, opposite], 44100);
  assert.ok(Math.abs(stereo.averages[0] - mono.averages[0]) < 1e-8);
  assert.deepEqual(analyzeAudio([new Float32Array(10)], 44100).averages, [-60, -60, -60, -60]);
  assert.throws(() => analyzeAudio([new Float32Array(0)], 44100), /non-empty/);
});

test("represents changes across the full track", () => {
  const audio = new Float32Array(44100 * 2);
  audio.set(tone(1000, 0.5), 44100);
  const result = analyzeAudio([audio], 44100);
  assert.equal(result.levels[0][0], -60);
  assert.ok(result.levels[0].at(-1) > -15);
  assert.ok(result.averages[2] > result.averages[1] + 20);
  assert.ok(result.averages[2] > result.averages[3] + 20);
});

test("accepts WAV and MP3 signatures and rejects other files", () => {
  const allowed = [".wav", ".mp3"];
  const bytes = (text) => new TextEncoder().encode(text);
  assert.doesNotThrow(() => validateAudioFile("track.WAV", bytes("RIFF1234WAVE"), allowed));
  assert.doesNotThrow(() => validateAudioFile("track.mp3", bytes("ID3"), allowed));
  assert.doesNotThrow(() => validateAudioFile("track.mp3", new Uint8Array([0xff, 0xfb, 0x90]), allowed));
  assert.throws(() => validateAudioFile("track.ogg", bytes("OggS"), allowed), /Choose a/);
  assert.throws(() => validateAudioFile("track.wav", bytes("OggS"), allowed), /not a supported/);
});
