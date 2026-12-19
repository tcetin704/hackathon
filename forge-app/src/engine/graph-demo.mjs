import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGraphAnalysisInput, GraphBuildError } from './graph.ts';
import { analyzeMaintenance, AnalysisError } from './index.ts';

const source = process.argv[2] ? resolve(process.argv[2]) :
  new URL('./fixtures/graph-demo-input.json', import.meta.url);
try {
  const graph = JSON.parse(readFileSync(source, 'utf8'));
  const input = buildGraphAnalysisInput(graph);
  console.log(JSON.stringify({ok: true, input, result: analyzeMaintenance(input)}, null, 2));
} catch (err) {
  const known = err instanceof GraphBuildError || err instanceof AnalysisError;
  console.error(JSON.stringify({ok: false, error: {
    code: known ? err.code : 'INVALID_INPUT',
    message: known ? err.message : 'Could not read or evaluate the graph input.',
  }}, null, 2));
  process.exitCode = 1;
}
