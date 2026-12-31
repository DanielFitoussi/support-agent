import { z } from 'zod';

export const messageBodySchema = z.object({
  message: z.string().trim().min(1).max(4000),
}).meta({ id: 'MessageBody' });

export const messageAnswerSchema = z.object({
  answer: z.string(),
  requestId: z.string(),
}).meta({ id: 'MessageAnswer' });

export type MessageBody = z.infer<typeof messageBodySchema>;
export type MessageAnswer = z.infer<typeof messageAnswerSchema>;
