export class CooldownManager {
  private readonly store = new Map<string, number>();

  /** Returns remaining cooldown in milliseconds, or 0 if ready (and records the new expiry). */
  checkAndSet(key: string, cooldownSec: number, now: number = Date.now()): number {
    if (cooldownSec <= 0) return 0;
    const expiresAt = this.store.get(key) ?? 0;
    if (expiresAt > now) {
      return expiresAt - now;
    }
    this.store.set(key, now + cooldownSec * 1000);
    return 0;
  }

  cleanup(now: number = Date.now()): void {
    for (const [key, expiresAt] of this.store.entries()) {
      if (expiresAt <= now) {
        this.store.delete(key);
      }
    }
  }
}
