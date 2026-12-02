/* Runs Monte Carlo analysis off the main thread. */
importScripts('engine.js');

self.onmessage = (e) => {
  const { id, type, state, opts } = e.data;
  try {
    const result = type === 'seeOrBlind' ? TP.analyzeSeeOrBlind(state, opts) : TP.analyze(state, opts);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
