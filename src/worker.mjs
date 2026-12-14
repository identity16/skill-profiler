// One worker of mapFiles(): imports the named module and applies its function to each file sent.
import { parentPort, workerData } from "node:worker_threads";

const fn = (await import(workerData.module))[workerData.name];
parentPort.on("message", ({ i, file, args }) => parentPort.postMessage({ i, result: fn(file, args) }));
