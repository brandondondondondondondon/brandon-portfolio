import test from "node:test";
import assert from "node:assert/strict";
import { createPlayback } from "../apps/simulate/playback.js";

function fakePlayer() {
  const calls = [];
  let handler;
  return {
    calls,
    playback: { frame: 0, duration: 10, fps: 10, finished: false },
    onRender: {
      subscribe(fn) { handler = fn; },
      unsubscribe(fn) { assert.equal(handler, fn); handler = null; }
    },
    toggleLoop(value) { calls.push(["loop", value]); },
    togglePlayback(value) { calls.push(["play", value]); },
    requestSeek(value) { calls.push(["seek", value]); },
    activate() { calls.push(["activate"]); },
    deactivate() { calls.push(["deactivate"]); },
    async render() { if (handler) await handler(); }
  };
}

function fakeClock() {
  let time = 0;
  let nextId = 0;
  const callbacks = new Map();
  return {
    now: () => time,
    request(fn) { const id = ++nextId; callbacks.set(id, fn); return id; },
    cancel(id) { callbacks.delete(id); },
    advance(milliseconds) {
      time += milliseconds;
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const fn of pending) fn();
    },
    get pending() { return callbacks.size; }
  };
}

test("plays on the wall clock, keeps the final frame, and replays on request", async () => {
  const player = fakePlayer();
  const clock = fakeClock();
  let renders = 0;
  let finished = 0;
  const playback = createPlayback(player, async () => { renders++; }, () => { finished++; }, clock);
  playback.start();
  playback.start();
  assert.deepEqual(player.calls, [["loop", false], ["play", false], ["seek", 0], ["activate"]]);
  await player.render();
  clock.advance(500);
  assert.deepEqual(player.calls.at(-1), ["seek", 5]);
  player.playback.frame = 5;
  await player.render();
  assert.equal(finished, 0);
  clock.advance(1000);
  assert.deepEqual(player.calls.at(-1), ["seek", 10]);
  player.playback.frame = 10;
  await player.render();
  assert.equal(renders, 3);
  assert.equal(finished, 1);
  assert.equal(clock.pending, 0);
  assert.deepEqual(player.calls.at(-1), ["deactivate"]);
  playback.start();
  assert.deepEqual(player.calls.slice(-3), [["play", false], ["seek", 0], ["activate"]]);
  playback.dispose();
  await player.render();
  playback.start();
  assert.equal(finished, 1);
  assert.deepEqual(player.calls.at(-1), ["deactivate"]);
});

test("does not finish an animation removed during rendering", async () => {
  const player = fakePlayer();
  const clock = fakeClock();
  let finishRender;
  let finished = false;
  const playback = createPlayback(player, () => new Promise((resolve) => { finishRender = resolve; }), () => { finished = true; }, clock);
  playback.start();
  player.playback.frame = 10;
  const rendering = player.render();
  playback.dispose();
  finishRender();
  await rendering;
  assert.equal(finished, false);
});
