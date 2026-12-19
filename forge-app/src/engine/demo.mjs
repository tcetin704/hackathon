import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyzeMaintenance, AnalysisError } from './index.ts';

const source = process.argv[2]
  ? resolve(process.argv[2])
  : new URL('../shared/fixtures/demo-input.json', import.meta.url);
try {
  const input = JSON.parse(readFileSync(source, 'utf8'));
  console.log(JSON.stringify({ok: true, result: analyzeMaintenance(input)}, null, 2));
} catch (err) {
  const error = err instanceof AnalysisError
    ? {code: err.code, message: err.message}
    : {code: 'INVALID_INPUT', message: 'Could not read or analyze the supplied JSON.'};
  console.error(JSON.stringify({ok: false, error}, null, 2));
  process.exitCode = 1;
}
