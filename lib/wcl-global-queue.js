const { AsyncLocalStorage } = require('async_hooks');

const queueStorage = new AsyncLocalStorage();
let chain = Promise.resolve();
let lastFinishedAt = 0;

const DEFAULT_MIN_GAP_MS = 650;

function runWithWclGlobalQueue(fn, { minGapMs = DEFAULT_MIN_GAP_MS } = {}) {
  return queueStorage.run({ minGapMs }, fn);
}

function isWclGlobalQueueActive() {
  return Boolean(queueStorage.getStore());
}

function enqueueWclTask(task) {
  const ctx = queueStorage.getStore();
  const minGapMs = ctx?.minGapMs ?? DEFAULT_MIN_GAP_MS;
  const run = async () => {
    const wait = Math.max(0, minGapMs - (Date.now() - lastFinishedAt));
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      return await task();
    } finally {
      lastFinishedAt = Date.now();
    }
  };
  const job = chain.then(run, run);
  chain = job.catch(() => {});
  return job;
}

module.exports = {
  DEFAULT_MIN_GAP_MS,
  runWithWclGlobalQueue,
  isWclGlobalQueueActive,
  enqueueWclTask
};