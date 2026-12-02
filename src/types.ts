export interface VaultEntry {
  name: string;
  path: string;
  // Hint only — the authoritative marker lives in <vault>/.vault-meta/private.json.
  private?: boolean;
}
