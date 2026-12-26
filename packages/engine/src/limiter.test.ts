import { expect, it } from 'vitest';
import { limiter } from './engine.ts';

it('NFR-3: never runs more jobs than the limit, also after a failed one', async () => {
  const run = limiter(2);
  let active = 0;
  let max = 0;
  const jobs = Array.from({ length: 7 }, (_, i) =>
    run(async () => {
      max = Math.max(max, ++active);
      await new Promise((r) => setTimeout(r, 1));
      active--;
      if (i === 1) throw new Error('bad file');
      return i;
    }),
  );
  const done = await Promise.allSettled(jobs);
  expect(max).toBe(2);
  expect(done.filter((d) => d.status === 'fulfilled')).toHaveLength(6);
});
