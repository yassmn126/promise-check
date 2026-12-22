/**
 * Writes one line to `forge logs`. Only IDs, counts and timings are logged,
 * because call notes can hold customer information.
 */
export function logAction(name, details) {
  console.log(`[promise-check] ${name}`, JSON.stringify(details));
}

/** Wraps a resolver so each call logs whether it worked and how long it took. */
export function withLogging(name, resolver) {
  return async (request) => {
    const startedAt = Date.now();
    const log = (details) => logAction(name, { ...details, ms: Date.now() - startedAt });
    try {
      const result = await resolver(request);
      log({ ok: true });
      return result;
    } catch (error) {
      log({ ok: false, error: error.message });
      throw error;
    }
  };
}
