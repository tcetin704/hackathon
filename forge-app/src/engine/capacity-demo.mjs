import { readFileSync } from 'node:fs';
import { analyzeCapacity } from './capacity.ts';
import { buildGraphAnalysisInput } from './graph.ts';
import { validateInput, analyzeMaintenance } from './index.ts';
const f=JSON.parse(readFileSync(new URL('./fixtures/capacity-demo-input.json',import.meta.url),'utf8'));
const topology=analyzeMaintenance(buildGraphAnalysisInput(f.graph));
const capacity=analyzeCapacity(f.graph,f.profile,f.expectedTopologyVersion,buildGraphAnalysisInput,validateInput);
console.log(JSON.stringify({synthetic:true,topologyStatus:topology.status,capacity},null,2));
