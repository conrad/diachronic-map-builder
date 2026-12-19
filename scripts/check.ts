/** pnpm check: every fast check at once, printing output only for the ones that fail. */
import { spawn } from 'node:child_process';

const checks = ['typecheck', 'lint', 'test', 'validate'];
const results = await Promise.all(
  checks.map(
    (name) =>
      new Promise<boolean>((resolve) => {
        const child = spawn('pnpm', ['run', '--silent', name]);
        let output = '';
        child.stdout.on('data', (chunk) => (output += chunk));
        child.stderr.on('data', (chunk) => (output += chunk));
        child.on('close', (code) => {
          console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name}`);
          if (code !== 0) console.log(output);
          resolve(code === 0);
        });
      }),
  ),
);
process.exitCode = results.every(Boolean) ? 0 : 1;
