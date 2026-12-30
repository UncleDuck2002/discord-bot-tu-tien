import type { Rng } from '../../../utils/random.js';

export type Suit = '♠' | '♥' | '♦' | '♣';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface Card {
  suit: Suit;
  rank: Rank;
}

const SUITS: readonly Suit[] = ['♠', '♥', '♦', '♣'];
const RANKS: readonly Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function createDeck(rng: Rng = Math.random): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

export function handValue(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === 'A') {
      total += 11;
      aces++;
    } else if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') {
      total += 10;
    } else {
      total += Number.parseInt(card.rank, 10);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export function isNaturalBlackjack(cards: readonly Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21;
}

export function formatHand(cards: readonly Card[], hideSecond: boolean = false): string {
  return cards
    .map((c, idx) => (hideSecond && idx === 1 ? '`[??]`' : `\`${c.rank}${c.suit}\``))
    .join(' ');
}

export type BlackjackOutcome = 'player_bj' | 'player_win' | 'dealer_win' | 'push' | 'bust';

export function resolveBlackjackOutcome(
  playerCards: readonly Card[],
  dealerCards: readonly Card[],
  bet: number,
): { outcome: BlackjackOutcome; payout: number } {
  const playerVal = handValue(playerCards).total;
  const dealerVal = handValue(dealerCards).total;
  const playerBJ = isNaturalBlackjack(playerCards);
  const dealerBJ = isNaturalBlackjack(dealerCards);

  if (playerBJ && dealerBJ) return { outcome: 'push', payout: bet };
  if (playerBJ) return { outcome: 'player_bj', payout: Math.floor(bet * 2.5) };
  if (dealerBJ) return { outcome: 'dealer_win', payout: 0 };

  if (playerVal > 21) return { outcome: 'bust', payout: 0 };
  if (dealerVal > 21) return { outcome: 'player_win', payout: bet * 2 };
  if (playerVal > dealerVal) return { outcome: 'player_win', payout: bet * 2 };
  if (playerVal < dealerVal) return { outcome: 'dealer_win', payout: 0 };
  return { outcome: 'push', payout: bet };
}

export function drawDealerHand(dealerCards: Card[], deck: Card[]): void {
  while (handValue(dealerCards).total < 17 && deck.length > 0) {
    dealerCards.push(deck.pop()!);
  }
}
