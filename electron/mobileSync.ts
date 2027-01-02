import https from "node:https";
import { randomBytes, timingSafeEqual, X509Certificate } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import type { MobileSyncIssue, MobileSyncPairing, MobileSyncStatus, MobileTaskInput, MobileTaskMutation, MobileTaskReceipt } from "../src/shared/models";
import { dateKey, parseDateKey } from "../src/lib/dates";
import { DiarySync, digest, SYNC_PHOTO_LIMIT } from "./diarySync";
import type { MobileGrowthSync } from "./mobileGrowth";

const PORT = 46437;
const CERT_HOST = "island-sync.invalid";
const PAIR_LIFETIME = 5 * 60_000;
const tokenFormat = /^[a-f0-9]{64}$/;
const operationFormat = /^[a-f0-9-]{36}$/;
const requireFromMain = createRequire(__filename);

interface Identity { private: string; cert: string }
interface Options {
  diary: DiarySync;
  growth: MobileGrowthSync;
  sameSubnetOnly: () => boolean;
  addTask: (operation: string, input: MobileTaskInput, completed: boolean) => MobileTaskReceipt | null;
  changeTask: (input: MobileTaskMutation) => { applied: boolean; task: MobileTaskReceipt | null };
  readIdentity: () => Identity | null;
  saveIdentity: (identity: Identity) => void;
  readDevice: () => { digest: string } | null;
  saveDevice: (device: { digest: string } | null) => void;
}

function hosts() {
  return Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries ?? []).filter(entry => entry.family === "IPv4" && !entry.internal)
      .map(({ address, netmask }) => ({ name, address, netmask })));
}

function ipv4(ip: string): number {
  return ip.split(".").reduce((value, part) => (value << 8) | Number(part), 0);
}

function isPrivateIpv4(ip: string): boolean {
  const [first, second] = ip.split(".").map(Number);
  return first === 10 || first === 172 && second >= 16 && second <= 31 || first === 192 && second === 168;
}

function isLocal(request: IncomingMessage, sameSubnetOnly: boolean): boolean {
  const { remoteAddress, localAddress } = request.socket;
  if (!remoteAddress || !localAddress || !isIPv4(remoteAddress) || !isIPv4(localAddress)) return false;
  const host = hosts().find(({ address }) => address === localAddress);
  if (!host) return false;
  const mask = ipv4(host.netmask);
  return (ipv4(localAddress) & mask) === (ipv4(remoteAddress) & mask)
    || !sameSubnetOnly && isPrivateIpv4(localAddress) && isPrivateIpv4(remoteAddress);
}

function syncIssue(route: string, status: number): MobileSyncIssue | null {
  // A locked diary is already covered by the live vault state in settings.
  if (status < 400 || status === 401 || status === 423) return null;
  if (status === 409 && (route === "/v1/tasks" || route === "/v1/task-mutations")) return "taskConflict";
  if (status === 409 && route.startsWith("/v2/diary/")) return "diaryConflict";
  if (status === 404 && (route.includes("/photos/") || route.startsWith("/v1/growth/media/"))) return "missingImage";
  return status === 413 ? "tooLarge" : "requestFailed";
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > limit) throw new Error("TOO_LARGE");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function readJson(request: IncomingMessage, limit: number): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse((await readBody(request, limit)).toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("BAD_REQUEST");
  return value as Record<string, unknown>;
}

function validTaskDate(value: unknown): value is string | null {
  return value === null || typeof value === "string" && Boolean(parseDateKey(value));
}

function validLinkId(value: unknown): value is number | null {
  return value === null || typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function validTaskTitle(value: unknown): value is string {
  return typeof value === "string" && Boolean(value.trim()) && value.length <= 500;
}

function validNotes(value: unknown): value is string {
  return typeof value === "string" && value.length <= 100_000;
}

function taskMutation(input: Record<string, unknown>): MobileTaskMutation {
  const { operation, id, kind, title, expectedTitleHash, completed, expectedCompleted, revision } = input;
  if (typeof operation !== "string" || !operationFormat.test(operation)
    || typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) throw new Error("BAD_TASK");
  if (kind === "edit") {
    const { notes, expectedNotesHash, scheduledDate, dueDate, expectedScheduledDate, expectedDueDate } = input;
    const edit: Extract<MobileTaskMutation, { kind: "edit" }> = { operation, id, kind };
    if (title !== undefined) {
      if (!validTaskTitle(title) || typeof expectedTitleHash !== "string" || !tokenFormat.test(expectedTitleHash)) {
        throw new Error("BAD_TASK");
      }
      Object.assign(edit, { title, expectedTitleHash });
    }
    if (notes !== undefined) {
      if (!validNotes(notes) || typeof expectedNotesHash !== "string" || !tokenFormat.test(expectedNotesHash)) {
        throw new Error("BAD_TASK");
      }
      Object.assign(edit, { notes, expectedNotesHash });
    }
    if (scheduledDate !== undefined) {
      if (!validTaskDate(scheduledDate) || !validTaskDate(expectedScheduledDate)) throw new Error("BAD_TASK");
      Object.assign(edit, { scheduledDate, expectedScheduledDate });
    }
    if (dueDate !== undefined) {
      if (!validTaskDate(dueDate) || !validTaskDate(expectedDueDate)) throw new Error("BAD_TASK");
      Object.assign(edit, { dueDate, expectedDueDate });
    }
    if (input.links !== undefined) {
      if (!input.links || typeof input.links !== "object") throw new Error("BAD_TASK");
      const { capabilityId, challengeId, expectedCapabilityId, expectedChallengeId } = input.links as Record<string, unknown>;
      if (!validLinkId(capabilityId) || !validLinkId(challengeId)
        || !validLinkId(expectedCapabilityId) || !validLinkId(expectedChallengeId)) throw new Error("BAD_TASK");
      edit.links = { capabilityId, challengeId, expectedCapabilityId, expectedChallengeId };
    }
    if ([title, notes, scheduledDate, dueDate, edit.links].every(value => value === undefined)) throw new Error("BAD_TASK");
    return edit;
  }
  if (kind === "rename" && validTaskTitle(title)
    && typeof expectedTitleHash === "string" && tokenFormat.test(expectedTitleHash)) {
    return { operation, id, kind, title, expectedTitleHash };
  }
  if (kind === "complete" && typeof completed === "boolean" && typeof expectedCompleted === "boolean") {
    return { operation, id, kind, completed, expectedCompleted };
  }
  if (kind === "delete" && typeof revision === "string" && tokenFormat.test(revision)) {
    return { operation, id, kind, revision };
  }
  throw new Error("BAD_TASK");
}

export class MobileSyncServer {
  private requests = new Set<Promise<void>>();
  private server: https.Server | null = null;
  private identity: Identity | null = null;
  private pairing: { id: number; code: string; expiresAt: number } | null = null;
  private invitationSequence = 0;
  private acceptedInvitation: number | null = null;
  private lastContact: MobileSyncStatus["lastContact"] = null;
  private lifecycle = Promise.resolve();
  private failed = false;

  constructor(private readonly options: Options) {}

  status(): MobileSyncStatus {
    const priority = (address: string) => address === this.lastContact?.address ? 2 : Number(isPrivateIpv4(address));
    const addresses = hosts().map(({ address, name }) => ({ address, name }))
      .sort((a, b) => priority(b.address) - priority(a.address));
    return {
      running: this.server?.listening ?? false,
      paired: this.options.readDevice() !== null,
      failed: this.failed,
      addresses,
      port: PORT,
      lastContact: this.lastContact,
      acceptedInvitation: this.acceptedInvitation,
    };
  }

  private resetSession() {
    this.options.growth.clear();
    this.invitationSequence++;
    this.pairing = null;
    this.acceptedInvitation = null;
    this.lastContact = null;
  }

  enable(enabled: boolean): Promise<void> {
    this.lifecycle = this.lifecycle.catch(() => undefined).then(async () => {
      this.failed = false;
      if (!enabled) {
        this.resetSession();
        const server = this.server;
        this.server = null;
        if (server) {
          server.closeAllConnections();
          await new Promise<void>((resolve) => server.close(() => resolve()));
          await Promise.allSettled([...this.requests]);
        }
        return;
      }
      if (this.server?.listening) return;
      try {
        const existing = this.options.readIdentity();
        const expires = existing ? Date.parse(new X509Certificate(existing.cert).validTo) : 0;
        if (existing && expires > Date.now()) {
          this.identity = existing;
        } else {
          // Node resolves the certificate package directly even in dev watch builds.
          const { generate } = requireFromMain("selfsigned") as typeof import("selfsigned");
          this.identity = await generate([{ name: "commonName", value: CERT_HOST }], {
            algorithm: "sha256",
            keySize: 2048,
            notAfterDate: new Date(Date.now() + 3650 * 86400_000),
            extensions: [
              { name: "basicConstraints", cA: false },
              { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
              { name: "extKeyUsage", serverAuth: true },
              { name: "subjectAltName", altNames: [{ type: 2, value: CERT_HOST }] },
            ],
          });
        }
        if (this.identity !== existing) this.options.saveIdentity(this.identity);
        const server = https.createServer({
          key: this.identity.private, cert: this.identity.cert, minVersion: "TLSv1.2",
          requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 3_000,
        }, (request, response) => {
          const task = this.handle(request, response);
          this.requests.add(task);
          const done = () => this.requests.delete(task);
          task.then(done, done);
        });
        server.maxConnections = 12;
        server.setTimeout(35_000);
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(PORT, "0.0.0.0", resolve);
        });
        this.server = server;
        server.on("error", () => { this.failed = true; });
      } catch {
        this.failed = true;
      }
    });
    return this.lifecycle;
  }

  revoke(): MobileSyncStatus {
    this.options.saveDevice(null);
    this.resetSession();
    return this.status();
  }

  cancelPairing(id: number) {
    // A delayed close from an earlier dialog must not cancel a newer invitation.
    if (this.pairing?.id === id) this.pairing = null;
  }

  async makePairing(address: string): Promise<MobileSyncPairing> {
    if (!this.server?.listening || !this.identity || !hosts().some((host) => host.address === address)) {
      throw new Error("SYNC_NOT_AVAILABLE");
    }
    const code = randomBytes(32).toString("hex");
    const expiresAt = Date.now() + PAIR_LIFETIME;
    const id = ++this.invitationSequence;
    this.pairing = null;
    const payload = JSON.stringify({
      version: 1, address, port: PORT, code, dataset: this.options.growth.dataset(),
      fingerprint: new X509Certificate(this.identity.cert).fingerprint256.replace(/:/g, "").toLowerCase(),
    });
    const { toDataURL } = requireFromMain("qrcode") as typeof import("qrcode");
    const qr = await toDataURL(payload, { width: 288, margin: 4 });
    if (!this.server?.listening || id !== this.invitationSequence) throw new Error("SYNC_NOT_AVAILABLE");
    this.pairing = { id, code, expiresAt };
    return { id, qr, payload, expiresAt };
  }

  private authorized(request: IncomingMessage): boolean {
    const token = request.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const device = this.options.readDevice();
    return Boolean(token && device && tokenFormat.test(device.digest)
      && timingSafeEqual(Buffer.from(digest(token)), Buffer.from(device.digest)));
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!isLocal(request, this.options.sameSubnetOnly()) || request.headers.origin) {
      json(response, 403, { code: "LOCAL_ONLY" });
      return;
    }
    const route = request.url ?? "";
    let contact: MobileSyncStatus["lastContact"] = null;
    try {
      if (request.method === "POST" && route === "/v1/pair") {
        const { code } = await readJson(request, 1024);
        const pairing = this.pairing;
        if (typeof code !== "string" || !tokenFormat.test(code) || !pairing || pairing.expiresAt <= Date.now()
          || !timingSafeEqual(Buffer.from(code), Buffer.from(pairing.code))) {
          json(response, 401, { code: "PAIR_EXPIRED" });
          return;
        }
        const token = randomBytes(32).toString("hex");
        const dataset = this.options.growth.dataset();
        this.options.saveDevice({ digest: digest(token) });
        this.resetSession();
        this.acceptedInvitation = pairing.id;
        json(response, 200, { token, dataset });
        return;
      }
      if (!this.authorized(request)) {
        json(response, 401, { code: "UNPAIRED" });
        return;
      }
      // Hold only the current authenticated round. Late responses from an
      // earlier round or another pairing must not change its successor.
      contact = this.lastContact;
      const send = (data: unknown) => {
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        if (Buffer.isBuffer(data)) {
          response.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" });
          response.end(data);
        } else json(response, 200, data);
      };
      const sendIndex = (index: object) => {
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        const body = JSON.stringify(index);
        const etag = '"' + digest(body) + '"';
        const unchanged = request.headers["if-none-match"] === etag;
        response.writeHead(unchanged ? 304 : 200, {
          "ETag": etag, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
        });
        response.end(unchanged ? undefined : body);
      };
      if (request.method === "GET" && route === "/v1/sync") {
        send({ dataset: this.options.growth.dataset() });
        this.lastContact = { at: Date.now(), address: request.socket.localAddress!, issues: [] };
        return;
      }
      if (request.method === "GET" && route === "/v1/growth") {
        sendIndex(this.options.growth.manifest());
        return;
      }
      const resource = /^\/v1\/growth\/(pages|media)\/([a-f0-9]{64})$/.exec(route);
      if (request.method === "GET" && resource) {
        this.options.growth.dataset();
        send(resource[1] === "pages" ? this.options.growth.page(resource[2]) : await this.options.growth.image(resource[2]));
        return;
      }
      if (request.method === "POST" && route === "/v1/tasks") {
        const { operation, title, completed, scheduledDate, dueDate, notes, capabilityId, challengeId } = await readJson(request, 1024 * 1024);
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        if (typeof operation !== "string" || !operationFormat.test(operation)
          || !validTaskTitle(title) || notes !== undefined && !validNotes(notes)
          || completed !== undefined && typeof completed !== "boolean"
          || scheduledDate !== undefined && !validTaskDate(scheduledDate)
          || dueDate !== undefined && !validTaskDate(dueDate)
          || scheduledDate && dueDate && scheduledDate > dueDate
          || !validLinkId(capabilityId) || !validLinkId(challengeId)) {
          throw new Error("BAD_TASK");
        }
        const task = this.options.addTask(operation, {
          title, scheduledDate, dueDate, notes, capabilityId, challengeId,
        }, completed === true);
        json(response, 200, { ok: true, task });
        return;
      }
      if (request.method === "POST" && route === "/v1/task-mutations") {
        const input = taskMutation(await readJson(request, 1024 * 1024));
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        const result = this.options.changeTask(input);
        json(response, result.applied ? 200 : 409, { task: result.task });
        return;
      }
      if (request.method === "GET" && route === "/v2/diary") {
        const today = await this.options.diary.read(dateKey(new Date()));
        this.options.diary.assertReady();
        sendIndex(today);
        return;
      }
      const dateMatch = /^\/v2\/diary\/(\d{4}-\d{2}-\d{2})$/.exec(route);
      if (request.method === "PUT" && dateMatch) {
        const { vault, revision, blocks, appendOnly, base } = await readJson(request, 1024 * 1024);
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        if (typeof appendOnly !== "boolean") throw new Error("BAD_DIARY");
        const result = await this.options.diary.save(dateMatch[1], vault, revision, blocks, appendOnly, base);
        if (!result.conflict) await this.options.growth.refreshSeasons();
        this.options.diary.assertReady();
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        json(response, result.conflict ? 409 : 200, result.diary);
        return;
      }
      const assetMatch = /^\/v1\/photos\/([a-f0-9]{64})$/.exec(route);
      if (request.method === "PUT" && assetMatch) {
        const bytes = await readBody(request, SYNC_PHOTO_LIMIT);
        if (!this.authorized(request)) throw new Error("UNPAIRED");
        await this.options.diary.putPhoto(assetMatch[1], bytes);
        json(response, 200, { ok: true });
        return;
      }
      const photoMatch = /^\/v2\/diary\/(\d{4}-\d{2}-\d{2})\/photos\/([a-f0-9]{64})$/.exec(route);
      if (request.method === "GET" && photoMatch && photoMatch[1] === dateKey(new Date())) {
        send(await this.options.diary.getPhoto(photoMatch[1], photoMatch[2]));
        return;
      }
      json(response, 404, { code: "NOT_FOUND" });
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      const message = error instanceof Error ? error.message : "";
      if (message === "UNPAIRED") json(response, 401, { code: "UNPAIRED" });
      else if (message === "SNAPSHOT_EXPIRED" || message === "TASK_LINK_CONFLICT") json(response, 409, { code: message });
      else if (/VAULT_LOCKED|DIARY_VAULT_/.test(message)) json(response, 423, { code: "DIARY_UNAVAILABLE" });
      else if (message === "BAD_DIARY_IMAGE") json(response, 422, { code: message });
      else if (/TOO_LARGE/.test(message)) json(response, 413, { code: "TOO_LARGE" });
      else if (/PHOTO_NOT_FOUND|ENOENT/.test(message)) json(response, 404, { code: "NOT_FOUND" });
      else if (/^BAD_|^Unexpected |JSON/.test(message)) json(response, 400, { code: "INVALID_INPUT" });
      else json(response, 500, { code: "SYNC_FAILED" });
    } finally {
      if (contact && contact === this.lastContact && response.headersSent) {
        const issue = syncIssue(route, response.statusCode);
        if (issue && !contact.issues.includes(issue)) contact.issues.push(issue);
      }
    }
  }
}
