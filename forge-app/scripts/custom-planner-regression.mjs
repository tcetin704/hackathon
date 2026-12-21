import assert from 'node:assert/strict';
import {preset,evaluate,optimize,minuteState,removeElement,economicImpact,networkLayout} from '../src/custom-planner.mjs';
let s=preset(), before=JSON.stringify(s),m=evaluate(s),o=optimize(m);
assert.equal(m.report.scenarios[0].outageMin,30);
assert.equal(m.graph.currency,'USD');
assert.equal(o.search.plan.totalDelayCost,150);
assert.deepEqual(economicImpact(m,o,5000),{current:150000,after:0,delay:150,gross:150000,net:149850});
assert.equal(economicImpact(m,null,5000).net,null);
assert.equal(economicImpact(m,o,-1),null);
assert.equal(economicImpact(m,o,0).net,-150);
const layout=networkLayout(s);
assert.ok(layout.positions.get('s')[0]<layout.positions.get('a')[0]);
assert.equal(layout.positions.get('a')[0],layout.positions.get('c')[0]);
assert.ok(layout.positions.get('a')[0]<layout.positions.get('t')[0]);
assert.equal(new Set([...layout.positions.values()].map(x=>x.join(','))).size,5);
assert.equal(o.search.plan.moves[0].delayMin,30);
const costCase=preset();costCase.jobs.forEach(j=>j.cost=7.5);
assert.equal(optimize(evaluate(costCase)).search.plan.totalDelayCost,225);
costCase.jobs.forEach(j=>j.cost=0);
assert.equal(optimize(evaluate(costCase)).search.plan.totalDelayCost,0);
costCase.jobs[0].cost=-1;assert.throws(()=>evaluate(costCase),/JOB/);
assert.equal(o.proposed.report.scenarios[0].outageMin,0);
assert.equal(o.proposed.report.scenarios[0].shortfallMin,0);
assert.equal(JSON.stringify(s),before);
assert.equal(minuteState(s,m,0).links.has('s-c'),true);
assert.equal(minuteState(s,m,0).active.length,1);
assert.equal(minuteState(s,m,45).interval.status,'NO_ROUTE_IN_MODEL');
assert.equal(minuteState(s,m,90).interval.status,'FEASIBLE_IN_MODEL');
s=preset('capacity');m=evaluate(s);assert.ok(m.report.scenarios[0].shortfallMin>0);assert.equal(optimize(m).proposed,null);
s=preset('window');assert.equal(optimize(evaluate(s)).search.searchStatus,'NO_FEASIBLE_PLAN_WITHIN_BOUNDS');
s=preset();s.nodes.push({id:'d',name:'Router D',type:'router'});s.links.push({id:'s-d',from:'s',to:'d',capacity:12000,group:''},{id:'d-t',from:'d',to:'t',capacity:12000,group:''});m=evaluate(s);assert.equal(m.report.scenarios[0].outageMin,0);
s.jobs.push({id:'J104',name:'D maintenance',resource:'node:d',start:45,duration:15,delay:0,cost:10});m=evaluate(s);assert.equal(m.report.scenarios[0].outageMin,15);
s=removeElement(s,'nodes','d');assert.equal(s.links.length,6);assert.equal(s.jobs.length,3);
s.jobs[0].start=239;assert.throws(()=>evaluate(s),/JOB/);
s=preset();s.jobs=Array.from({length:9},(_,i)=>({...s.jobs[0],id:'J'+i}));assert.throws(()=>evaluate(s),/CONCURRENT/);
s=preset();s.cutoff=90;assert.equal(optimize(evaluate(s)).search.searchStatus,'WINDOW_CONSTRAINT_VIOLATION');
console.log('PASS custom planner: shared group, timeline boundaries, capacity, window, node and link addition, node maintenance, removal, invalid windows, concurrency, independent recheck, USD delay cost, modeled economic exposure, layered layout and immutability');
const {demoModel,comparePlans,defaults}=await import('../src/engine/planning.mjs');
const {readFileSync}=await import('node:fs');
const fixture=JSON.parse(readFileSync(new URL('../src/engine/fixtures/netbox-inventory-demo.json',import.meta.url),'utf8'));
const demo=demoModel(fixture);
const readyCases=[
 [{},[[60,0],[45,0],[0,0]]],
 [{demand:15000},[[60,45],[45,60],[0,105]]],
 [{failure:'link:nb-cable-4',failureStart:45,failureDuration:30},[[60,0],[60,0],[30,0]]]
];
for(const [config,expected] of readyCases)assert.deepEqual(comparePlans(demo,{...defaults,...config}).plans.map(p=>[p.maxOutage,p.maxDegraded]),expected);
console.log('PASS three no-import inventory comparison cases');
