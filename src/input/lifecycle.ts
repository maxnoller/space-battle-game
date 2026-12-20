let ctrl = new AbortController();

/** addEventListener bound to the current match; all are removed by resetListeners(). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function on(target: EventTarget, type: string, fn: (e: any) => void, opts: AddEventListenerOptions = {}) {
  target.addEventListener(type, fn, { ...opts, signal: ctrl.signal });
}

export function resetListeners() {
  ctrl.abort();
  ctrl = new AbortController();
}
