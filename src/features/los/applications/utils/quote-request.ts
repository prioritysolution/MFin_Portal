/** Runs one cancellable request; neither success nor failure may commit after cancellation. */
export function startQuoteRequest<T>(request: (signal: AbortSignal) => Promise<T>, onSuccess: (value: T) => void, onError: (error: unknown) => void, delay = 300): () => void {
  const controller = new AbortController();
  let active = true;
  const timer = setTimeout(() => {
    void request(controller.signal).then((value) => {
      if (active && !controller.signal.aborted) onSuccess(value);
    }).catch((error: unknown) => {
      if (active && !controller.signal.aborted) onError(error);
    });
  }, delay);
  return () => { active = false; clearTimeout(timer); controller.abort(); };
}
