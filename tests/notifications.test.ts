import { describe, expect, it } from 'vitest';
import {
  resolveTargetChannelId,
  shouldAnnounce,
  type CultivationNotificationKind,
} from '../src/modules/cultivation/notifications.js';

const allOn = {
  notifyStageUp: true,
  notifyStageUpMinLevel: 0,
  notifyBottleneck: true,
  notifyBreakthroughSuccess: true,
  notifyBreakthroughFail: true,
  notifyTribulation: true,
};

const ALL_KINDS: readonly CultivationNotificationKind[] = [
  'stageUp',
  'bottleneck',
  'breakthroughSuccess',
  'breakthroughFail',
  'tribulation',
];

describe('shouldAnnounce — per-event toggles', () => {
  it('allows every kind when all toggles are on', () => {
    for (const kind of ALL_KINDS) {
      expect(shouldAnnounce({ kind, level: 10, config: allOn })).toBe(true);
    }
  });

  it('blocks each kind independently when its toggle is off', () => {
    const cases: Array<[CultivationNotificationKind, Partial<typeof allOn>]> = [
      ['stageUp', { notifyStageUp: false }],
      ['bottleneck', { notifyBottleneck: false }],
      ['breakthroughSuccess', { notifyBreakthroughSuccess: false }],
      ['breakthroughFail', { notifyBreakthroughFail: false }],
      ['tribulation', { notifyTribulation: false }],
    ];

    for (const [kind, patch] of cases) {
      expect(shouldAnnounce({ kind, level: 10, config: { ...allOn, ...patch } })).toBe(false);
      // Other kinds remain unaffected by that single toggle.
      for (const other of ALL_KINDS.filter((k) => k !== kind)) {
        expect(shouldAnnounce({ kind: other, level: 10, config: { ...allOn, ...patch } })).toBe(
          true,
        );
      }
    }
  });
});

describe('shouldAnnounce — stage-up minimum level filter', () => {
  const config = { ...allOn, notifyStageUpMinLevel: 10 };

  it('suppresses stage-ups below the threshold', () => {
    expect(shouldAnnounce({ kind: 'stageUp', level: 9, config })).toBe(false);
    expect(shouldAnnounce({ kind: 'stageUp', level: 0, config })).toBe(false);
  });

  it('allows stage-ups at or above the threshold', () => {
    expect(shouldAnnounce({ kind: 'stageUp', level: 10, config })).toBe(true);
    expect(shouldAnnounce({ kind: 'stageUp', level: 50, config })).toBe(true);
  });

  it('ignores the threshold for other kinds', () => {
    expect(shouldAnnounce({ kind: 'bottleneck', level: 1, config })).toBe(true);
    expect(shouldAnnounce({ kind: 'breakthroughSuccess', level: 1, config })).toBe(true);
  });

  it('treats a zero or negative threshold as no filter', () => {
    expect(
      shouldAnnounce({ kind: 'stageUp', level: 1, config: { ...allOn, notifyStageUpMinLevel: 0 } }),
    ).toBe(true);
    expect(
      shouldAnnounce({ kind: 'stageUp', level: 1, config: { ...allOn, notifyStageUpMinLevel: -5 } }),
    ).toBe(true);
  });

  it('defaults a missing level to 0 and respects the threshold', () => {
    expect(shouldAnnounce({ kind: 'stageUp', config })).toBe(false);
  });
});

describe('resolveTargetChannelId — channel routing', () => {
  it('routes breakthrough kinds to the dedicated channel when set', () => {
    const cfg = { levelUpChannelId: 'dao-channel', breakthroughChannelId: 'bt-channel' };
    expect(resolveTargetChannelId('breakthroughSuccess', cfg)).toBe('bt-channel');
    expect(resolveTargetChannelId('breakthroughFail', cfg)).toBe('bt-channel');
    expect(resolveTargetChannelId('tribulation', cfg)).toBe('bt-channel');
  });

  it('keeps progression kinds on the Heavenly Dao channel', () => {
    const cfg = { levelUpChannelId: 'dao-channel', breakthroughChannelId: 'bt-channel' };
    expect(resolveTargetChannelId('stageUp', cfg)).toBe('dao-channel');
    expect(resolveTargetChannelId('bottleneck', cfg)).toBe('dao-channel');
  });

  it('falls back to the Heavenly Dao channel when no dedicated channel is set', () => {
    const cfg = { levelUpChannelId: 'dao-channel', breakthroughChannelId: null };
    for (const kind of ALL_KINDS) {
      expect(resolveTargetChannelId(kind, cfg)).toBe('dao-channel');
    }
  });

  it('returns null when no channel is configured at all', () => {
    const cfg = { levelUpChannelId: null, breakthroughChannelId: null };
    expect(resolveTargetChannelId('stageUp', cfg)).toBeNull();
    expect(resolveTargetChannelId('tribulation', cfg)).toBeNull();
  });
});
