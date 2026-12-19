/**
 * Coalesce keys from many callers into one `run` call: after `delayMs`, or as soon as
 * `max` keys are waiting. Resolves each key to its result (undefined if `run` failed or omitted it).
 */
export function createBatcher<V>(
  run: (keys: string[]) => Promise<Map<string, V>>,
  delayMs = 300,
  max = 500,
) {
  let waiting = new Map<string, Array<(v: V | undefined) => void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const batch = waiting;
    waiting = new Map();
    const settle = (res?: Map<string, V>) => {
      for (const [k, cbs] of batch) cbs.forEach((cb) => cb(res?.get(k)));
    };
    run([...batch.keys()]).then(settle, () => settle());
  }

  return (keys: string[]) =>
    Promise.all(
      keys.map(
        (k) =>
          new Promise<V | undefined>((resolve) => {
            const cbs = waiting.get(k) ?? [];
            cbs.push(resolve);
            waiting.set(k, cbs);
            if (waiting.size >= max) flush();
            else timer ??= setTimeout(flush, delayMs);
          }),
      ),
    );
}
