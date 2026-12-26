import type { DataRoot } from "./dataRoot";
import {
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

  async initialize(password:string) {
    await initializeDiary(this.target(true),this.password(password));
    await dropSession(this.path);
  }
  unlock(password:string) { return unlockVault(this.target(),this.password(password)); }
  lock() { return lockVault(this.target()); }
  changePassword(current:string,next:string) {
    return changeVaultPassword(this.target(),this.password(current),this.password(next));
  }
  touch() { touchAllVaults(); }
  refreshTimers() { refreshIdleTimers(); }
  setIdleMinutes(provider:()=>number) { setIdleMinutesProvider(provider); }
}
