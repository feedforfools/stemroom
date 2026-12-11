import { hashPassword } from '../src/server/password.ts';

const pw = process.argv[2];
if (!pw) {
  console.error('usage: pnpm --filter @stemroom/web hash-password <password>');
  process.exit(1);
}
console.log(await hashPassword(pw));
