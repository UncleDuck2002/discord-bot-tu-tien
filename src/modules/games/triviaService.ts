import fs from 'node:fs';
import path from 'node:path';
import type { TriviaQuestion } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { logger } from '../../logger.js';
import { randomInt } from '../../utils/random.js';

const triviaSeedSchema = z.array(
  z.object({
    question: z.string().min(1),
    optionA: z.string().min(1),
    optionB: z.string().min(1),
    optionC: z.string().min(1),
    optionD: z.string().min(1),
    correctIndex: z.number().int().min(0).max(3),
    category: z.string().min(1).default('Chung'),
  }),
);

let seededChecked = false;

export async function ensureTriviaSeeded(): Promise<void> {
  if (seededChecked) return;
  const count = await prisma.triviaQuestion.count();
  if (count > 0) {
    seededChecked = true;
    return;
  }

  const filePath = path.resolve(process.cwd(), 'data', 'trivia.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const items = triviaSeedSchema.parse(JSON.parse(raw));
    if (items.length > 0) {
      await prisma.triviaQuestion.createMany({
        data: items.map((q) => ({ ...q, createdBy: 'seed' })),
      });
      logger.info({ count: items.length }, 'Seeded Vietnamese trivia questions into database');
    }
    seededChecked = true;
  } catch (err) {
    logger.error({ err, filePath }, 'Failed to seed trivia questions from data/trivia.json');
  }
}

export async function getRandomTriviaQuestion(): Promise<TriviaQuestion | null> {
  await ensureTriviaSeeded();
  const count = await prisma.triviaQuestion.count();
  if (count === 0) return null;
  const skip = randomInt(0, count - 1);
  return await prisma.triviaQuestion.findFirst({ skip });
}
