import path from "node:path";
import { Worker } from "node:worker_threads";
import type { GlobalFileHit } from "../src/shared/models";
let databasePath: { file: string; root: string } | undefined;
const workers = new Set<Worker>();

export function configureFileSearch(file: string, root: string) {
  databasePath = { file, root };
}

export async function closeFileSearch() {
  databasePath = undefined;
  clearTimeout(idle);
  worker = undefined;
  running?.resolve([]);
  running = undefined;
  for (const job of pending) job.resolve([]);
  pending = [];
  await Promise.all([...workers].map(instance => instance.terminate()));
}

export interface FileQuery {
  roots: string[];
  whiteboards?: string;
  excluded: string[];
  query: string;
  content: boolean;
  titleOnly: boolean;
  limit: number;
}

interface Job {
  request: FileQuery;
  resolve: (hits: GlobalFileHit[]) => void;
  reject: (error: Error) => void;
}

let worker: Worker | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let running: Job | undefined;
let pending: Job[] = [];

function pump() {
  if (running) return;
  clearTimeout(idle);
  running = pending.shift();
  if (!running) {
    idle = setTimeout(() => {
      const old = worker;
      worker = undefined;
      void old?.terminate();
    }, 15000);
    return;
  }
  try {
    if (!worker) {
      const instance = new Worker(path.join(__dirname, "searchWorker.js"), {
        workerData: databasePath,
      });
      workers.add(instance);
      instance.once("exit", () => workers.delete(instance));
      worker = instance;
      instance.unref();
      instance.on("message", (hits: GlobalFileHit[] | null) => {
        if (worker !== instance) return;
        if (hits) running?.resolve(hits);
        else running?.reject(new Error("FILE_SEARCH_FAILED"));
        running = undefined;
        pump();
      });
      const fail = (error: Error) => {
        if (worker !== instance) return;
        worker = undefined;
        running?.reject(error);
        running = undefined;
        pump();
      };
      instance.on("error", fail);
      instance.on("exit", () => fail(new Error("FILE_SEARCH_EXIT")));
    }
    worker.postMessage(running.request);
  } catch (error) {
    running.reject(error as Error);
    running = undefined;
    pump();
  }
}

export function runFileSearch(request: FileQuery) {
  if (!databasePath) return Promise.resolve([]);
  return new Promise<GlobalFileHit[]>((resolve, reject) => {
    // Preserve a pending title pass only for the same query's later body pass.
    pending = pending.filter(job => {
      if (request.content && !job.request.content && job.request.query === request.query) return true;
      job.resolve([]);
      return false;
    });
    pending.push({ request, resolve, reject });
    pump();
  });
}
