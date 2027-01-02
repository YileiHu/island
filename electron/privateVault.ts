import type { DiaryRecoveryMode } from "../src/shared/models";
// Diary encryption with password-wrapped keys and idle session locking.
// On-disk file format (all multi-byte fields big-endian-free, fixed order):
//   "PVD1" | version(1) | nonce(12) | tag(16) | ciphertext
// Filenames remain plaintext.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { pathKey } from "./paths";
import { privateMarkerPath } from "./sidecar";

const MAGIC = Buffer.from("PVD1", "ascii");
const FORMAT_VERSION = 1;
const NONCE_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
const SALT_LEN = 16;
const HEADER_LEN = MAGIC.length + 1 + NONCE_LEN + TAG_LEN;
const KDF = { name: "scrypt" as const, N: 32768, r: 8, p: 1 };
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
const CACHE_LIMIT_BYTES = 96 * 1024 * 1024;

const scryptAsync = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

export interface VaultMetaWrap {
  type: "password" | "recovery";
  nonce: string;
  tag: string;
  ct: string;
}

export interface VaultMeta {
  version: 1;
  kdf: { name: "scrypt"; N: number; r: number; p: number; salt: string };
  wraps: VaultMetaWrap[];
}

interface VaultSession {
  marker: string;
  dek: Buffer;
  ops: number;
  lastActive: number;
  timer: ReturnType<typeof setTimeout> | null;
  locking: boolean;
}

interface AssetCacheEntry {
  mtimeMs: number;
  data: Buffer;
}


const sessions = new Map<string, VaultSession>();
const assetCache = new Map<string, AssetCacheEntry>();
let assetCacheBytes = 0;
let idleMinutesProvider: () => number = () => 10;
let lockListener: (vaultPath: string) => void = () => {};
let unlockListener: (vaultPath: string) => void = () => {};

export function normalizeVaultPath(vaultPath: string): string {
  return pathKey(vaultPath);
}

function markerPath(vaultPath: string): string {
  return privateMarkerPath(vaultPath);
}

export function isPrivateVault(vaultPath: string): boolean {
  try {
    return fs.statSync(markerPath(vaultPath)).isFile();
  } catch {
    return false;
  }
}

export function setIdleMinutesProvider(fn: () => number): void {
  idleMinutesProvider = fn;
}

export function setLockListener(fn: (vaultPath: string) => void): void {
  lockListener = fn;
}

export function setUnlockListener(fn: (vaultPath: string) => void): void {
  unlockListener = fn;
}

// ---- Meta / key wrapping ----

function readMetaRaw(vaultPath: string): VaultMeta {
  const meta = JSON.parse(fs.readFileSync(markerPath(vaultPath), "utf-8")) as VaultMeta;
  if (!meta || meta.version !== 1 || !meta.kdf || !Array.isArray(meta.wraps)) {
    throw new Error("CRYPTO_INVALID");
  }
  return meta;
}

function writeMetaAtomic(vaultPath: string, meta: VaultMeta): void {
  const file = markerPath(vaultPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(meta, null, 2), { flag:"wx", mode:0o600, flush:true });
    fs.renameSync(temp, file);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

async function deriveKek(password: string, kdf: VaultMeta["kdf"]): Promise<Buffer> {
  return scryptAsync(password, Buffer.from(kdf.salt, "base64"), KEY_LEN, {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    maxmem: SCRYPT_MAXMEM,
  });
}

function wrapKey(kek: Buffer, dek: Buffer): VaultMetaWrap {
  const nonce = crypto.randomBytes(NONCE_LEN);
  const cipher = crypto.createCipheriv("aes-256-gcm", kek, nonce);
  const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
  return {
    type: "password",
    nonce: nonce.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ct: ct.toString("base64"),
  };
}

function unwrapKey(kek: Buffer, wrap: VaultMetaWrap): Buffer {
  const decipher = crypto.createDecipheriv("aes-256-gcm", kek, Buffer.from(wrap.nonce, "base64"));
  decipher.setAuthTag(Buffer.from(wrap.tag, "base64"));
  const dek = Buffer.concat([decipher.update(Buffer.from(wrap.ct, "base64")), decipher.final()]);
  if (dek.length !== KEY_LEN) throw new Error("CRYPTO_INVALID");
  return dek;
}

async function passwordMetadata(password: string, dek: Buffer): Promise<VaultMeta> {
  const kdf = { ...KDF, salt: crypto.randomBytes(SALT_LEN).toString("base64") };
  const kek = await deriveKek(password, kdf);
  try { return { version: 1, kdf, wraps: [wrapKey(kek, dek)] }; }
  finally { kek.fill(0); }
}

function passwordWrap(meta: VaultMeta): VaultMetaWrap {
  const valid = meta.wraps.length === 1 || (meta.wraps.length === 2 && meta.wraps[1]?.type === "recovery");
  if (!valid || meta.wraps[0]?.type !== "password") throw new Error("CRYPTO_INVALID");
  return meta.wraps[0];
}

export function hasRecovery(root: string): boolean {
  const meta = readMetaRaw(root);
  passwordWrap(meta);
  return !!meta.wraps[1];
}

function recoverKey(meta: VaultMeta, code: string) {
  passwordWrap(meta);
  const wrap = meta.wraps[1];
  if (!wrap) throw Error("NO_RECOVERY");
  const hex = code.replace(/[-\s]/g, "");
  if (!/^[a-f0-9]{32}$/i.test(hex)) throw Error("BAD_RECOVERY");
  const key = recoveryKek(Buffer.from(hex, "hex"));
  try { return unwrapKey(key, wrap); }
  catch { throw Error("BAD_RECOVERY"); }
  finally { key.fill(0); }
}

function recoveryKek(secret: Buffer) {
  try { return crypto.createHash("sha256").update("Island diary recovery v1").update(secret).digest(); }
  finally { secret.fill(0); }
}

export function verifyRecovery(root: string, code: string) {
  recoverKey(readMetaRaw(root), code).fill(0);
}

// Stage only wrapped keys. Confirmation must match the exact preview and original marker.
let preview: { root: string; marker: string | null; epoch: number; digest: string; meta: VaultMeta } | undefined;
const digestCode = (code: string) => crypto.createHash("sha256").update(code).digest("hex");

export async function prepareRecovery(root: string, mode: DiaryRecoveryMode, credential: string, next: string) {
  const epoch = lockEpoch;
  const marker = mode === "create" ? null : markerVersion(root);
  const existing = marker ? readMetaRaw(root) : null;
  const dek = !existing ? crypto.randomBytes(KEY_LEN)
    : mode === "reset" ? recoverKey(existing, credential) : await unwrapVaultKey(existing, credential);
  try {
    let meta: VaultMeta;
    if (existing && mode === "enable") {
      meta = { ...existing, wraps: [passwordWrap(existing)] };
    } else {
      meta = await passwordMetadata(next, dek);
    }
    if (epoch !== lockEpoch) throw Error("VAULT_LOCKED");
    const bytes = crypto.randomBytes(16);
    const code = bytes.toString("hex").toUpperCase().match(/.{4}/g)!.join("-");
    const key = recoveryKek(bytes);
    try { meta.wraps.push({ ...wrapKey(key, dek), type: "recovery" }); }
    finally { key.fill(0); }
    preview = { root, marker, meta, epoch, digest: digestCode(code) };
    return code;
  } finally { dek.fill(0); }
}

export function cancelRecovery(code: string) {
  if (preview && preview.digest === digestCode(code)) preview = undefined;
}

export function checkPreview(root: string, code: string) {
  if (!preview || preview.root !== root || preview.epoch !== lockEpoch || preview.digest !== digestCode(code))
    throw Error("PREVIEW_EXPIRED");
  return preview;
}

export function confirmRecovery(root: string, code: string) {
  const { marker, meta } = checkPreview(root, code);
  commitMetadata(root, marker, meta, lockEpoch);
  preview = undefined;
}

function commitMetadata(root: string, marker: string | null, meta: VaultMeta, epoch: number) {
  if (epoch !== lockEpoch) throw Error("VAULT_LOCKED");
  if (marker === null) {
    if (fs.readdirSync(root).length) throw Error("DIARY_KEY_MISSING");
  } else if (markerVersion(root) !== marker) throw Error("DIARY_KEY_CHANGED");
  const session = sessions.get(normalizeVaultPath(root));
  writeMetaAtomic(root, meta);
  if (session && session.marker === marker) session.marker = markerVersion(root);
}

// ---- Session lifecycle ----

function clearAssetCache(): void {
  for (const entry of assetCache.values()) entry.data.fill(0);
  assetCache.clear();
  assetCacheBytes = 0;
}

function armIdleTimer(vaultPath: string, session: VaultSession): void {
  if (session.timer) clearTimeout(session.timer);
  const minutes = Math.max(1, Math.floor(idleMinutesProvider()) || 10);
  session.timer = setTimeout(() => {
    session.timer = null;
    void lockVault(vaultPath);
  }, minutes * 60_000);
}

function markerVersion(vaultPath: string) {
  return crypto.createHash("sha256").update(fs.readFileSync(markerPath(vaultPath))).digest("hex");
}

// A late password prompt must not reopen a diary after a lock or suspend.
let lockEpoch = 0;
export function isUnlocked(vaultPath: string): boolean {
  const session = sessions.get(normalizeVaultPath(vaultPath));
  if (!session || session.locking) return false;
  try { return session.marker === markerVersion(vaultPath); } catch { return false; }
}

async function unwrapVaultKey(meta: VaultMeta, password: string): Promise<Buffer> {
  const wrap = passwordWrap(meta);
  let dek: Buffer;
  try {
    const kek = await deriveKek(password, meta.kdf);
    try {
      dek = unwrapKey(kek, wrap);
    } finally {
      kek.fill(0);
    }
  } catch {
    throw new Error("BAD_PASSWORD");
  }
  return dek;
}

export async function unlockVault(vaultPath: string, password: string): Promise<void> {
  const epoch = lockEpoch;
  const marker = markerVersion(vaultPath);
  const dek = await unwrapVaultKey(readMetaRaw(vaultPath), password);
  try {
    if (epoch !== lockEpoch || marker !== markerVersion(vaultPath)) throw Error("VAULT_LOCKED");
  } catch (error) { dek.fill(0); throw error; }
  const key = normalizeVaultPath(vaultPath);
  const existing = sessions.get(key);
  if (existing?.locking || existing?.ops) {
    dek.fill(0);
    throw Error("VAULT_BUSY");
  }
  if (existing) {
    existing.dek.fill(0);
    if (existing.timer) clearTimeout(existing.timer);
  }
  const session: VaultSession = { marker, dek, ops: 0, lastActive: Date.now(), timer: null, locking: false };
  sessions.set(key, session);
  armIdleTimer(vaultPath, session);
  unlockListener(vaultPath);
}

// Drop a session without notifying the renderer (used when the marker goes
// away, e.g. after making a vault public — the lock event would be noise).
export async function dropSession(vaultPath: string): Promise<void> {
  const key = normalizeVaultPath(vaultPath);
  const session = sessions.get(key);
  if (!session) return;
  session.locking = true;
  while (session.ops > 0) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  if (session.timer) clearTimeout(session.timer);
  session.dek.fill(0);
  sessions.delete(key);
  clearAssetCache();
}

export async function lockVault(vaultPath: string): Promise<void> {
  lockEpoch++;
  preview = undefined;
  if (!sessions.has(normalizeVaultPath(vaultPath))) return;
  await dropSession(vaultPath);
  lockListener(vaultPath);
}

export async function lockAllVaults(): Promise<void> {
  lockEpoch++;
  preview = undefined;
  // Sessions are keyed by normalized path, which is a fine lock-event payload —
  // the renderer matches vault paths case- and separator-insensitively.
  for (const key of Array.from(sessions.keys())) {
    await dropSession(key);
    lockListener(key);
  }
  clearAssetCache();
}

// Run fn with a private copy of the DEK. The copy is wiped afterwards so a
// concurrent lock cannot zero the key mid-operation.
export async function withVaultKey<T>(
  vaultPath: string,
  fn: (dek: Buffer) => Promise<T> | T,
  { touch = true }: { touch?: boolean } = {},
): Promise<T> {
  const session = sessions.get(normalizeVaultPath(vaultPath));
  if (!session || !isUnlocked(vaultPath)) throw new Error("VAULT_LOCKED");
  session.ops += 1;
  // Polling from a paired phone must not keep the desktop session open.
  if (touch) {
    session.lastActive = Date.now();
    armIdleTimer(vaultPath, session);
  }
  const dek = Buffer.from(session.dek);
  try {
    const result = await fn(dek);
    if (!isUnlocked(vaultPath)) throw Error("VAULT_LOCKED");
    return result;
  } finally {
    dek.fill(0);
    session.ops -= 1;
  }
}

// Renderer activity (pointer/key) keeps every unlocked vault alive.
export function touchAllVaults(): void {
  for (const [key, session] of sessions) {
    session.lastActive = Date.now();
    armIdleTimer(key, session);
  }
}

// Call after the idle-minutes setting changes so live sessions pick it up.
export function refreshIdleTimers(): void {
  for (const [key, session] of sessions) armIdleTimer(key, session);
}

// ---- Per-file encryption ----

export function isEncrypted(data: Buffer): boolean {
  return data.length >= HEADER_LEN
    && data.subarray(0, MAGIC.length).equals(MAGIC)
    && data[MAGIC.length] === FORMAT_VERSION;
}

/** Read only the fixed header; used to detect ciphertext whose marker was lost. */
export function isEncryptedFileHeader(filePath: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(HEADER_LEN);
    const read = fs.readSync(fd, header, 0, header.length, 0);
    return isEncrypted(read === header.length ? header : header.subarray(0, read));
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

export function encryptBuffer(dek: Buffer, data: Buffer): Buffer {
  const nonce = crypto.randomBytes(NONCE_LEN);
  const cipher = crypto.createCipheriv("aes-256-gcm", dek, nonce);
  const ct = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([
    MAGIC,
    Buffer.from([FORMAT_VERSION]),
    nonce,
    cipher.getAuthTag(),
    ct,
  ]);
}

export function decryptBuffer(dek: Buffer, data: Buffer): Buffer {
  if (!isEncrypted(data)) throw new Error("INVALID_PRIVATE_FILE");
  const nonce = data.subarray(MAGIC.length + 1, MAGIC.length + 1 + NONCE_LEN);
  const tag = data.subarray(MAGIC.length + 1 + NONCE_LEN, HEADER_LEN);
  const ct = data.subarray(HEADER_LEN);
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", dek, nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new Error("CRYPTO_INVALID");
  }
}

function writeFileAtomicSync(filePath: string, data: Buffer): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temp, data, { flag:"wx", mode:0o600, flush:true });
    fs.renameSync(temp, filePath);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

let managedFileGuard: (file: string) => void;

export function guardManagedPrivateFiles(check: (file: string) => void) {
  managedFileGuard = check;
}

export async function readEncryptedFile(filePath: string, dek: Buffer): Promise<Buffer> {
  managedFileGuard(filePath);
  const bytes = await fs.promises.readFile(filePath);
  managedFileGuard(filePath);
  return decryptBuffer(dek, bytes);
}

export async function readEncryptedText(filePath: string, dek: Buffer): Promise<string> {
  return (await readEncryptedFile(filePath, dek)).toString("utf-8");
}

export async function writeEncryptedFile(
  filePath: string,
  dek: Buffer,
  data: Buffer | string,
): Promise<{ modified_at: string; mtimeMs: number }> {
  managedFileGuard(filePath);
  const plain = typeof data === "string" ? Buffer.from(data, "utf-8") : data;
  writeFileAtomicSync(filePath, encryptBuffer(dek, plain));
  const stat = await fs.promises.stat(filePath);
  return { modified_at: stat.mtime.toISOString(), mtimeMs: stat.mtimeMs };
}

// ---- Attachment cache ----

function cacheGet(filePath: string, mtimeMs: number): Buffer | null {
  const entry = assetCache.get(normalizeVaultPath(filePath));
  if (!entry || entry.mtimeMs !== mtimeMs) return null;
  return entry.data;
}

function cachePut(filePath: string, mtimeMs: number, data: Buffer): void {
  if (data.length > CACHE_LIMIT_BYTES) return;
  const key = normalizeVaultPath(filePath);
  const old = assetCache.get(key);
  if (old) {
    assetCacheBytes -= old.data.length;
    assetCache.delete(key);
  }
  assetCache.set(key, { mtimeMs, data });
  assetCacheBytes += data.length;
  while (assetCacheBytes > CACHE_LIMIT_BYTES && assetCache.size > 0) {
    const first = assetCache.keys().next().value as string | undefined;
    if (first === undefined) break;
    const evicted = assetCache.get(first);
    if (evicted) assetCacheBytes -= evicted.data.length;
    assetCache.delete(first);
  }
}

export async function readAssetBytes(filePath: string, dek: Buffer): Promise<Buffer> {
  const stat = await fs.promises.stat(filePath);
  const cached = cacheGet(filePath, stat.mtimeMs);
  if (cached) return cached;
  const data = await readEncryptedFile(filePath, dek);
  cachePut(filePath, stat.mtimeMs, data);
  return data;
}

// ---- Filesystem walking / listing ----

function isExcludedRoot(dir: string, excludedRoots: string[]): boolean {
  const target = normalizeVaultPath(dir);
  return excludedRoots.some((root) => normalizeVaultPath(root) === target);
}

export function listNoteFiles(
  vaultPath: string,
  excludedRoots: string[] = [],
): { path: string; title: string; modifiedAt: string }[] {
  const notes: { path: string; title: string; modifiedAt: string }[] = [];
  const queue: string[] = [vaultPath];
  while (queue.length > 0) {
    const dir = queue.shift()!;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        if (isExcludedRoot(full, excludedRoots)) continue;
        // A nested private vault may be mid-conversion (marker exists before
        // the configured roots catch up); never walk into it from a parent.
        if (isPrivateVault(full)) continue;
        queue.push(full);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        try {
          const stat = fs.statSync(full);
          notes.push({
            path: full,
            title: entry.name.replace(/\.md$/i, ""),
            modifiedAt: stat.mtime.toISOString(),
          });
        } catch { /* skip unreadable */ }
      }
    }
  }
  notes.sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : a.modifiedAt > b.modifiedAt ? -1 : 0));
  return notes;
}

export async function initializeDiary(vaultPath: string, password: string): Promise<void> {
  if (isPrivateVault(vaultPath)) throw new Error("DIARY_ALREADY_PRIVATE");
  const epoch = lockEpoch;
  const dek = crypto.randomBytes(KEY_LEN);
  try {
    const meta = await passwordMetadata(password, dek);
    commitMetadata(vaultPath, null, meta, epoch);
  } finally { dek.fill(0); }
}

export async function changeVaultPassword(
  vaultPath: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const epoch = lockEpoch;
  const marker = markerVersion(vaultPath);
  const original = readMetaRaw(vaultPath);
  const dek = await unwrapVaultKey(original, currentPassword);
  try {
    const meta = await passwordMetadata(newPassword, dek);
    meta.wraps.push(...original.wraps.slice(1));
    commitMetadata(vaultPath, marker, meta, epoch);
  } finally { dek.fill(0); }
}

export function privacyStatus(vaultPath: string): { private: boolean; locked: boolean } {
  const isPrivate = isPrivateVault(vaultPath);
  return { private: isPrivate, locked: isPrivate && !isUnlocked(vaultPath) };
}
