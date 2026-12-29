import { describe, expect, it } from 'vitest';
import { CooldownManager } from '../src/core/cooldowns.js';

describe('CooldownManager', () => {
  it('blocks repeated calls inside the cooldown window and resets after expiry', () => {
    const mgr = new CooldownManager();
    expect(mgr.checkAndSet('ping:u1', 5, 1000)).toBe(0);
    expect(mgr.checkAndSet('ping:u1', 5, 3000)).toBe(3000);
    expect(mgr.checkAndSet('ping:u1', 5, 6000)).toBe(0);
  });

  it('cleans up expired entries', () => {
    const mgr = new CooldownManager();
    mgr.checkAndSet('a', 1, 0);
    mgr.cleanup(2000);
    expect(mgr.checkAndSet('a', 1, 2000)).toBe(0);
  });
});
