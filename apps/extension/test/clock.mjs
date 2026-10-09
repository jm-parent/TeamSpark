// Horloge et minuteurs factices : `advance(ms)` déclenche, dans l'ordre, les minuteurs échus (y compris ceux créés par les rappels).
export function fakeClock(start = 1_000_000) {
  let t = start;
  const timers = [];
  return {
    now: () => t,
    setTimer(fn, ms) {
      const handle = { fn, at: t + ms };
      timers.push(handle);
      return handle;
    },
    clearTimer(handle) {
      const i = timers.indexOf(handle);
      if (i >= 0) timers.splice(i, 1);
    },
    advance(ms) {
      const target = t + ms;
      for (;;) {
        const next = timers.filter((x) => x.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1);
        t = Math.max(t, next.at);
        next.fn();
      }
      t = target;
    },
  };
}