import assert from 'node:assert/strict';
import fs from 'node:fs';
import {defaultHistoricalInputs,analyzeHistoricalDemo,optimizeHistoricalDemo} from '../src/historical-demo.mjs';
for(const [id,n,l,d] of [['abilene',12,15,132],['geant',22,36,462]]){
 const data=JSON.parse(fs.readFileSync(new URL('../src/historical-data/'+id+'.json',import.meta.url),'utf8')),original=structuredClone(data);
 assert.deepEqual([data.nodes.length,data.links.length,data.demands.length],[n,l,d]);
 const settings=defaultHistoricalInputs(data),model=analyzeHistoricalDemo(data,settings);
 assert.equal(model.current.scenarios[0].outageMin,45);
 assert.equal(model.current.scenarios[0].shortfallMin,0);
 const optimized=optimizeHistoricalDemo(model);
 assert.equal(optimized.search.searchStatus,'FEASIBLE_PLAN');
 assert.equal(optimized.search.plan.totalDelayMin,45);
 assert.ok(optimized.revised.report.scenarios.every(s=>s.outageMin===0&&s.shortfallMin===0));
 assert.equal(optimizeHistoricalDemo(model,90).revised,null);
 assert.equal(optimizeHistoricalDemo(model,60).search.searchStatus,'WINDOW_CONSTRAINT_VIOLATION');
 assert.equal(optimizeHistoricalDemo(analyzeHistoricalDemo(data,{...settings,demandMbps:1000000000})).search.searchStatus,'BASELINE_INFEASIBLE');
 assert.throws(()=>analyzeHistoricalDemo(data,{...settings,links:[settings.links[0],settings.links[0]]}),/different/);
 for(const demand of data.demands){
  if(demand.demandMbps===0)continue;
  const r=analyzeHistoricalDemo(data,defaultHistoricalInputs(data,demand.id));
  assert.ok(r.current.coverageComplete);
 }
 assert.deepEqual(data,original);
 console.log('PASS',data.name,d,'demands, default 45 → 0, cutoff, overload rejection, immutable dataset');
}
