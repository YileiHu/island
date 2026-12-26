// The two storage domains share error categories, never registrations or grants.
export function sourceFailure(error: unknown) {
  const { code, message } = (error ?? {}) as NodeJS.ErrnoException;
  if (message === "ROOT_LINK" || message === "INVALID_SEGMENT" || message === "PRIVATE_LIBRARY") return "unsafe";
  if (code === "SQLITE_BUSY" || code === "SQLITE_LOCKED" || code === "EBUSY") return "locked";
  if (message === "OFFLINE" || code === "ENOENT" || code === "ENODEV" || code === "ENOTDIR") return "offline";
  if (code?.startsWith("SQLITE_CORRUPT") || code === "SQLITE_NOTADB") return "invalid";
  return "access";
}

export function matchesSession(expected: string | undefined, supplied: unknown) {
  return !!expected && expected === supplied;
}
