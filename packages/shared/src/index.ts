import { z } from 'zod';

export const AppInfoSchema = z.object({
  name: z.string().trim().min(1),
  version: z.string().trim().min(1),
});

export type AppInfo = z.infer<typeof AppInfoSchema>;

export * from './licensing/index.ts';
