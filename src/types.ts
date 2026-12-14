export interface VaultEntry {
  name: string;
  path: string;
  /** Optional preset id shared with collection icons. */
  icon?: string;
  // Hint only — the authoritative marker lives in <vault>/.vault-meta/private.json.
  private?: boolean;
}
