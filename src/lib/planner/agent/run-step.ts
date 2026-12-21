/**
 * Runs one unit of work as a durable step. On Inngest it is step.run: the result
 * is stored, and a replay of the function returns the stored result instead of
 * running the work again. In-process (no Inngest) it just runs the work.
 *
 * Results must be plain JSON. Step ids must be the same on every replay.
 */
export type RunStep = <T>(id: string, fn: () => Promise<T>) => Promise<T>;

export const runInline: RunStep = (_id, fn) => fn();
