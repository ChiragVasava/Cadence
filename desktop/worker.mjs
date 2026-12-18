import { parentPort, workerData } from "node:worker_threads";
import { scan } from "./library.mjs";
await scan(workerData.root, workerData.db, (message) =>
  parentPort.postMessage(message),
);
