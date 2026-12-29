import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { logger } from '../../logger.js';
import type { BreakthroughEvent } from './breakthrough.js';

const eventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  type: z.enum(['positive', 'negative']),
  rateModifier: z.number().min(-0.5).max(0.5),
  xpRewardPct: z.number().min(0).max(2).optional(),
  forceSevere: z.boolean().optional(),
});

const eventsArraySchema = z.array(eventSchema);

let cachedEvents: BreakthroughEvent[] | null = null;

export function loadBreakthroughEvents(): BreakthroughEvent[] {
  if (cachedEvents) return cachedEvents;
  const filePath = path.resolve(process.cwd(), 'data', 'breakthroughEvents.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = eventsArraySchema.parse(JSON.parse(raw));
    cachedEvents = parsed;
    return parsed;
  } catch (err) {
    logger.error({ err, filePath }, 'Failed to load breakthrough events JSON — using empty list');
    cachedEvents = [];
    return cachedEvents;
  }
}
