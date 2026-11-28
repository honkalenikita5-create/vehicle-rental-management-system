export interface DebouncedFunction<TArgs extends unknown[]> {
  (...args: TArgs): void;
  cancel: () => void;
  flush: () => void;
  pending: () => boolean;
}

export function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs = 250,
): DebouncedFunction<TArgs> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: TArgs | null = null;

  const invoke = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (lastArgs !== null) {
      const argsToRun = lastArgs;
      lastArgs = null;
      fn(...argsToRun);
    }
  };

  const debounced = ((...args: TArgs) => {
    lastArgs = args;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (delayMs <= 0) {
      invoke();
      return;
    }
    timer = setTimeout(invoke, delayMs);
  }) as DebouncedFunction<TArgs>;

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    lastArgs = null;
  };

  debounced.flush = () => {
    if (timer !== null || lastArgs !== null) {
      invoke();
    }
  };

  debounced.pending = () => timer !== null;

  return debounced;
}
