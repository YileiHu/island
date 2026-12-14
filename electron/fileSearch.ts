import { app } from "electron";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { GlobalFileHit } from "../src/shared/models";
import { DB_FILE } from "./userDataProfile";

export interface FileQuery {
  roots: { root: string; canvas: string }[];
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
        workerData: path.join(app.getPath("userData"), DB_FILE),
      });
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
