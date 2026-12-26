import type { DiaryRecoveryMode } from "../src/shared/models";
import type { DataRoot } from "./dataRoot";
import {
  cancelRecovery, prepareRecovery, checkPreview, confirmRecovery, verifyRecovery, hasRecovery,
  changeVaultPassword, dropSession, initializeDiary, isPrivateVault, lockVault,
  refreshIdleTimers, setIdleMinutesProvider, touchAllVaults, unlockVault,
} from "./privateVault";

// The renderer can never select a password target.
export class DiaryAccess {
  constructor(private root: DataRoot, private path: string) {}

  private target(initializing=false) {
    this.root.check();
    this.root.resolve("Diary/.vault-meta/private.json");
    if (isPrivateVault(this.path) === initializing)
      throw Error(initializing ? "DIARY_ALREADY_PRIVATE" : "DIARY_VAULT_NOT_PRIVATE");
    return this.path;
  }

  private password(value:string) {
    if (typeof value!=="string" || !value) throw Error("INVALID_PASSWORD");
    return value;
  }

  private newPassword(value: string) {
    if (this.password(value).length < 4) throw Error("INVALID_PASSWORD");
    return value;
  }

  recoveryEnabled() {
    try { return hasRecovery(this.target()); } catch { return undefined; }
  }

  verify(code: string) { verifyRecovery(this.target(), this.password(code)); }

  prepare(mode: DiaryRecoveryMode, credential: string, next: string) {
    if (!["create", "enable", "reset"].includes(mode)) throw Error("INVALID_MODE");
    if (mode !== "create") this.password(credential);
    if (mode !== "enable") this.newPassword(next);
    return prepareRecovery(this.target(mode === "create"), mode, credential, next);
  }

  validatePreview(code: string) {
    const creating = checkPreview(this.path, this.password(code)).marker === null;
    return this.target(creating);
  }

  cancel(code: string) { cancelRecovery(this.password(code)); }

  confirm(code: string) { confirmRecovery(this.validatePreview(code), code); }

  async initialize(password:string) {
    await initializeDiary(this.target(true),this.newPassword(password));
    await dropSession(this.path);
  }
  unlock(password:string) { return unlockVault(this.target(),this.password(password)); }
  lock() { return lockVault(this.target()); }
  changePassword(current:string,next:string) {
    return changeVaultPassword(this.target(),this.password(current),this.newPassword(next));
  }
  touch() { touchAllVaults(); }
  refreshTimers() { refreshIdleTimers(); }
  setIdleMinutes(provider:()=>number) { setIdleMinutesProvider(provider); }
}
