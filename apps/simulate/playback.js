export function createPlayback(player, render, onFinished, clock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id)
}) {
  let playing = false;
  let disposed = false;
  let startedAt = null;
  let timer = null;

  const tick = () => {
    timer = null;
    if (!playing || disposed) return;
    const elapsed = Math.max(0, (clock.now() - startedAt) / 1000);
    const frame = Math.min(player.playback.duration, Math.floor(elapsed * player.playback.fps));
    if (frame > player.playback.frame) player.requestSeek(frame);
    timer = clock.request(tick);
  };

  const onRender = async () => {
    await render();
    if (!disposed && playing && (player.playback.finished ||
        (player.playback.duration > 0 && player.playback.frame >= player.playback.duration))) {
      playing = false;
      if (timer !== null) clock.cancel(timer);
      timer = null;
      player.deactivate();
      onFinished();
    } else if (!disposed && playing && startedAt === null) {
      startedAt = clock.now();
      timer = clock.request(tick);
    }
  };

  player.toggleLoop(false);
  player.onRender.subscribe(onRender);
  return {
    start() {
      if (disposed || playing) return;
      playing = true;
      startedAt = null;
      player.togglePlayback(false);
      player.requestSeek(0);
      player.activate();
    },
    dispose() {
      disposed = true;
      playing = false;
      if (timer !== null) clock.cancel(timer);
      timer = null;
      player.onRender.unsubscribe(onRender);
      player.deactivate();
    }
  };
}
