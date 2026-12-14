// Runs a module's per-file function over many files on worker threads, keeping input order.
// Reading and parsing JSONL is CPU-bound; the order-dependent work stays on the caller's thread.
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";

export async function mapFiles(files, module, name, { args, onDone = () => {} } = {}) {
  const results = new Array(files.length);
  let next = 0;
  let done = 0;
  const size = Math.min(availableParallelism(), 8, files.length);

  const run = () =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: { module: String(module), name } });
      const send = () => {
        if (next < files.length) {
          const i = next++;
          worker.postMessage({ i, file: files[i], args });
        } else worker.terminate().then(resolve, reject);
      };
      worker.on("message", ({ i, result }) => {
        results[i] = result;
        onDone(++done);
        send();
      });
      worker.on("error", reject);
      send();
    });

  await Promise.all(Array.from({ length: size }, run));
  return results;
}
