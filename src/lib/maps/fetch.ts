/** Longest wait for one map request. A stalled one must not use up the plan job's few minutes. */
export const MAP_TIMEOUT_MS = 12_000;

/** fetch for map providers, which gives up after MAP_TIMEOUT_MS instead of hanging. */
export const mapFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(MAP_TIMEOUT_MS) });
