import {readFileSync} from 'node:fs';
import {evaluateEvidenceCosts} from './evidence-cost.ts';
import {analyzeMaintenance,validateInput} from './index.ts';
import {evaluateVerificationDecision} from './decision.ts';
const input=JSON.parse(readFileSync(new URL('../shared/fixtures/demo-input.json',import.meta.url),'utf8'));
const profile=JSON.parse(readFileSync(new URL('./fixtures/evidence-cost-demo-profile.json',import.meta.url),'utf8'));
const report=evaluateEvidenceCosts(input,profile,'synthetic-plan-1',analyzeMaintenance,evaluateVerificationDecision,validateInput);
console.log(JSON.stringify({synthetic:true,report},null,2));
