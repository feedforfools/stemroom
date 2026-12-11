import { z } from 'zod';

const firstAtZero = (xs: { tick: number }[]) => xs.length > 0 && xs[0]?.tick === 0;

export const TempoMap = z
  .object({
    v: z.literal(1),
    ppq: z.number().int().positive(),
    tempos: z.array(z.object({ tick: z.number().int().min(0), bpm: z.number().positive() })),
    timeSignatures: z.array(
      z.object({ tick: z.number().int().min(0), num: z.number().int().min(1), den: z.number().int().min(1) }),
    ),
    markers: z.array(z.object({ tick: z.number().int().min(0), name: z.string() })),
    endTick: z.number().int().min(0),
  })
  .refine((m) => firstAtZero(m.tempos), { message: 'tempos must be non-empty and start at tick 0', path: ['tempos'] })
  .refine((m) => firstAtZero(m.timeSignatures), {
    message: 'timeSignatures must be non-empty and start at tick 0',
    path: ['timeSignatures'],
  });
export type TempoMap = z.infer<typeof TempoMap>;
