import { describe, expect, it } from 'vitest';
import { parseBauCuaFaces, playBauCua } from '../src/modules/games/logic/baucua.js';
import {
  drawDealerHand,
  handValue,
  isNaturalBlackjack,
  resolveBlackjackOutcome,
  type Card,
} from '../src/modules/games/logic/blackjack.js';
import { playCoinflip } from '../src/modules/games/logic/coinflip.js';
import { resolveDuel } from '../src/modules/games/logic/duel.js';
import { playSlots } from '../src/modules/games/logic/slots.js';
import { playTaiXiu } from '../src/modules/games/logic/taixiu.js';
import { createSeededRng } from '../src/utils/random.js';

describe('game RTP simulations (200k rounds each)', () => {
  const TRIALS = 200_000;
  const BET = 100;

  it('coinflip (amduong) RTP stays within 0.94..0.98', () => {
    const rng = createSeededRng(101);
    let payout = 0;
    for (let i = 0; i < TRIALS; i++) {
      payout += playCoinflip(i % 2 === 0 ? 'am' : 'duong', BET, rng).payout;
    }
    const rtp = payout / (TRIALS * BET);
    expect(rtp).toBeGreaterThanOrEqual(0.94);
    expect(rtp).toBeLessThanOrEqual(0.98);
  });

  it('slots (coquan) RTP stays within 0.94..0.98', () => {
    const rng = createSeededRng(202);
    let payout = 0;
    for (let i = 0; i < TRIALS; i++) {
      payout += playSlots(BET, rng).payout;
    }
    const rtp = payout / (TRIALS * BET);
    expect(rtp).toBeGreaterThanOrEqual(0.94);
    expect(rtp).toBeLessThanOrEqual(0.98);
  });

  it('taixiu RTP stays within 0.94..0.98', () => {
    const rng = createSeededRng(303);
    let payout = 0;
    for (let i = 0; i < TRIALS; i++) {
      payout += playTaiXiu(i % 2 === 0 ? 'tai' : 'xiu', BET, rng).payout;
    }
    const rtp = payout / (TRIALS * BET);
    expect(rtp).toBeGreaterThanOrEqual(0.94);
    expect(rtp).toBeLessThanOrEqual(0.98);
  });

  it('baucua RTP stays within 0.94..0.98', () => {
    const rng = createSeededRng(404);
    let totalBet = 0;
    let totalPayout = 0;
    for (let i = 0; i < TRIALS; i++) {
      const res = playBauCua(['bau'], BET, rng);
      totalBet += res.totalBet;
      totalPayout += res.totalPayout;
    }
    const rtp = totalPayout / totalBet;
    expect(rtp).toBeGreaterThanOrEqual(0.94);
    expect(rtp).toBeLessThanOrEqual(0.98);
  });
});

describe('baucua parser & taixiu triple', () => {
  it('parses unique valid faces in English and Vietnamese', () => {
    expect(parseBauCuaFaces('bầu, cua tôm bầu')).toEqual(['bau', 'cua', 'tom']);
    expect(parseBauCuaFaces('invalid')).toBeNull();
    expect(parseBauCuaFaces('')).toBeNull();
  });

  it('taixiu triple always loses for player', () => {
    const res = playTaiXiu('tai', 100, () => 0.99); // rolls 6, 6, 6
    expect(res.isTriple).toBe(true);
    expect(res.won).toBe(false);
    expect(res.payout).toBe(0);
  });
});

describe('blackjack rules', () => {
  const c = (rank: Card['rank'], suit: Card['suit'] = '♠'): Card => ({ rank, suit });

  it('calculates soft/hard aces correctly', () => {
    expect(handValue([c('A'), c('6')])).toEqual({ total: 17, soft: true });
    expect(handValue([c('A'), c('6'), c('9')])).toEqual({ total: 16, soft: false });
    expect(handValue([c('A'), c('A'), c('9')])).toEqual({ total: 21, soft: true });
  });

  it('handles natural blackjack 3:2 payout, push, bust, and dealer stand on 17', () => {
    expect(isNaturalBlackjack([c('A'), c('K')])).toBe(true);
    expect(resolveBlackjackOutcome([c('A'), c('K')], [c('10'), c('8')], 100)).toEqual({
      outcome: 'player_bj',
      payout: 250,
    });
    expect(resolveBlackjackOutcome([c('A'), c('K')], [c('Q'), c('A')], 100)).toEqual({
      outcome: 'push',
      payout: 100,
    });
    expect(resolveBlackjackOutcome([c('10'), c('9'), c('5')], [c('10'), c('7')], 100)).toEqual({
      outcome: 'bust',
      payout: 0,
    });

    const dealer = [c('10'), c('7')];
    const deck = [c('K')];
    drawDealerHand(dealer, deck);
    expect(dealer).toHaveLength(2);
    expect(deck).toHaveLength(1);
  });
});

describe('duel (RPS) with realm pressure', () => {
  it('resolves standard wins', () => {
    expect(resolveDuel('kiem', 'phu', 1, 5).winner).toBe('a');
    expect(resolveDuel('an', 'kiem', 1, 5).winner).toBe('a');
    expect(resolveDuel('phu', 'an', 1, 5).winner).toBe('a');
    expect(resolveDuel('kiem', 'an', 5, 1).winner).toBe('b');
  });

  it('applies capped realm advantage on draw', () => {
    expect(resolveDuel('kiem', 'kiem', 5, 1, () => 0.25)).toEqual({
      winner: 'a',
      realmAdvantageTriggered: true,
    });
    expect(resolveDuel('kiem', 'kiem', 5, 1, () => 0.35)).toEqual({
      winner: 'draw',
      realmAdvantageTriggered: false,
    });
    expect(resolveDuel('kiem', 'kiem', 2, 2, () => 0.0)).toEqual({
      winner: 'draw',
      realmAdvantageTriggered: false,
    });
  });
});
