import { z } from "zod";

const text = z.string().trim().min(1);
const percentage = z.number().min(0).max(100);

export const coachingSchema = z.object({
  tone: text,
  secondaryTone: text.nullish(),
  score: percentage,
  emotionalClarity: percentage,
  strengths: z.array(text),
  areasToImprove: z.array(text),
  coachingInsight: text,
  exampleResponses: z.array(text),
  whyItMatters: text.nullish(),
  bodyLanguageTip: text.nullish(),
});

export const practiceFeedbackSchema = coachingSchema.extend({
  xpEarned: z.number().int().nonnegative(),
  wordsPerMinute: z.number().nonnegative(),
  audioDuration: z.number().nonnegative(),
});
