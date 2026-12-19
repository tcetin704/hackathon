import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateVerificationDecision } from './decision.ts';
import { analyzeMaintenance, AnalysisError } from './index.ts';
import { buildGraphAnalysisInput, GraphBuildError } from './graph.ts';

const file = process.argv[2] ? resolve(process.argv[2]) : new URL('./fixtures/graph-demo-input.json', import.meta.url);
try {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const input = Object.hasOwn(raw,'nodes') ? buildGraphAnalysisInput(raw) : raw;
  const report = evaluateVerificationDecision(input, analyzeMaintenance);
  console.log(JSON.stringify({ok:true,report},null,2));
} catch (err) {
  const known = err instanceof AnalysisError || err instanceof GraphBuildError;
  console.error(JSON.stringify({ok:false,error:{code:known?err.code:'INVALID_INPUT',message:known?err.message:'Could not evaluate supplied JSON.'}},null,2));
  process.exitCode = 1;
}
