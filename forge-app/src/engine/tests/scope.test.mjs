import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scopeServiceGraph,ScopeError} from '../scope.ts';
import {buildGraphAnalysisInput,GraphBuildError} from '../graph.ts';
import {analyzeMaintenance} from '../index.ts';
import {prepareInventoryAnalysis} from '../inventory.ts';
import {reference,expandedGraph,inventoryFromGraph} from '../fixtures/scale-fixtures.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const gbase=()=>reference();
const addLink=(g,id,from,to,direction='BIDIRECTIONAL',resourceIds=[])=>g.links.push({id,from,to,direction,resourceIds});
const addNode=(g,id)=>g.nodes.push({id,name:id});
const checkSame=(g)=>{
 const original=buildGraphAnalysisInput(g),s=scopeServiceGraph(g),scoped=buildGraphAnalysisInput(s.graph);
 assert.deepEqual(scoped,original);
 assert.deepEqual(analyzeMaintenance(scoped),analyzeMaintenance(original));
 return s;
};
test('5,000-node normalized inventory scopes to 5-node service core with exact reference result',()=>{
 const g=expandedGraph(5000),snapshot=inventoryFromGraph(g);
 const {nodes,links,...plan}=g;
 const p=prepareInventoryAnalysis(snapshot,{...plan,inventorySnapshotId:snapshot.snapshotId},
  {asOf:'2026-12-19T12:10:00Z',maxSnapshotAgeMin:60,maxPhysicalAgeMin:1440});
 const s=scopeServiceGraph(p.graph);
 assert.equal(s.report.originalNodes,5000);assert.equal(s.report.retainedNodes,5);assert.equal(s.report.retainedLinks,6);
 assert.equal(s.report.fitsGraphSizeLimits,true);
 const a=analyzeMaintenance(buildGraphAnalysisInput(s.graph));
 assert.deepEqual(a.scenarioResults.map(r=>r.outageMin),[60,15]);assert.equal(a.shift.delayMin,75);
});
test('dead directed branch and isolated component removed; exact paths and result retained',()=>{
 const g=gbase();for(const n of ['D','E','F'])addNode(g,n);
 addLink(g,'dead','A','D','DIRECTED');addLink(g,'isolated','E','F');
 const s=checkSame(g);assert.deepEqual(s.report.removedNodeIds,['D','E','F']);
});
test('recursive bidirectional leaf pruning works even with parallel links',()=>{
 const g=gbase();addNode(g,'D');addNode(g,'E');
 addLink(g,'ad','A','D');addLink(g,'ad2','A','D');addLink(g,'de','D','E');
 const s=checkSame(g);assert.deepEqual(s.report.removedNodeIds,['D','E']);
});
test('service terminal leaves are preserved',()=>{
 const g=gbase();addNode(g,'newS');addNode(g,'newT');
 addLink(g,'ns','newS','S');addLink(g,'nt','T','newT');
 g.sourceNodeId='newS';g.targetNodeId='newT';
 const s=checkSame(g);assert.equal(s.report.retainedNodes,7);
});
test('hypothesis overrides for irrelevant elements pruned while world identity and shared resources kept',()=>{
 const g=gbase();addNode(g,'D');addLink(g,'spur','A','D','BIDIRECTIONAL',['R-A']);
 g.hypotheses[0].yes.linkResourceOverrides.spur=['R-X'];g.hypotheses[0].yes.nodeResourceOverrides={D:['R-D']};
 g.hypotheses[0].no.disabledLinkIds=['spur'];
 const s=checkSame(g);assert.deepEqual(s.report.removedLinkIds,['spur']);
 assert.equal(s.graph.hypotheses[0].yes.linkResourceOverrides.spur,undefined);
 assert.deepEqual(s.graph.hypotheses[0].no.disabledLinkIds,[]);
});
test('maintenance jobs affecting omitted elements are kept with identical analysis',()=>{
 const g=gbase();addNode(g,'D');addLink(g,'spur','A','D');
 g.jobs.push({...g.jobs[0],id:'J999',affectedResourceIds:['link:spur']});
 const s=checkSame(g);assert.equal(s.graph.jobs.length,4);
});
test('incomplete input cannot become complete; unknown job resource downgrades coverage',()=>{
 const g=gbase();g.hypothesisCoverageComplete=false;
 assert.equal(scopeServiceGraph(g).graph.hypothesisCoverageComplete,false);
 g.hypothesisCoverageComplete=true;g.jobs[0].affectedResourceIds=['unknown'];
 const s=scopeServiceGraph(g);assert.equal(s.graph.hypothesisCoverageComplete,false);
 assert.deepEqual(s.report.unmappedJobResourceIds,['unknown']);
});
test('oversized relevant chain remains oversized and is rejected by downstream engine',()=>{
 const g=gbase();g.nodes=[{id:'S',name:'S'},{id:'T',name:'T'}];g.links=[];g.hypotheses=[];g.evidence=[];g.jobs=[];
 let previous='S';
 for(let i=0;i<40;i++){const n='N'+i;addNode(g,n);addLink(g,'L'+i,previous,n);previous=n;}
 addLink(g,'last',previous,'T');
 const s=scopeServiceGraph(g);assert.equal(s.report.fitsGraphSizeLimits,false);assert.equal(s.report.retainedNodes,42);
 assert.throws(()=>buildGraphAnalysisInput(s.graph),e=>e instanceof GraphBuildError&&e.code==='LIMIT_EXCEEDED');
});
test('baseline disconnection and input sizes rejected explicitly',()=>{
 const g=gbase();g.links=[];assert.throws(()=>scopeServiceGraph(g),e=>e instanceof ScopeError&&e.code==='INVALID_INPUT');
 assert.throws(()=>scopeServiceGraph(expandedGraph(5001)),e=>e instanceof ScopeError&&e.code==='LIMIT_EXCEEDED');
});
test('invalid unreachable endpoints, duplicate IDs and pruned override references cannot disappear silently',()=>{
 const a=gbase();addLink(a,'bad','X','Y');assert.throws(()=>scopeServiceGraph(a),ScopeError);
 const b=gbase();b.nodes.push(b.nodes[0]);assert.throws(()=>scopeServiceGraph(b),ScopeError);
 const c=gbase();c.hypotheses[0].no.disabledLinkIds=['ghost'];assert.throws(()=>scopeServiceGraph(c),ScopeError);
 const d=gbase();d.hypotheses[0].no.nodeResourceOverrides={ghost:['R']};assert.throws(()=>scopeServiceGraph(d),ScopeError);
});
test('conflicting independent hypotheses on a pruned link are rejected conservatively',()=>{
 const g=gbase();addNode(g,'D');addLink(g,'spur','A','D');
 g.hypotheses[0].yes.linkResourceOverrides.spur=['x'];
 g.evidence.push({...g.evidence[0],id:'OTHER'});
 g.hypotheses.push({evidenceId:'OTHER',yes:{linkResourceOverrides:{spur:['y']}},no:{}});
 assert.throws(()=>scopeServiceGraph(g),ScopeError);
});
test('result deterministic and input unchanged',()=>{
 const g=expandedGraph(20),before=JSON.stringify(g);const a=scopeServiceGraph(g);
 assert.equal(JSON.stringify(g),before);g.nodes.reverse();g.links.reverse();
 const b=scopeServiceGraph(g);assert.deepEqual(a,b);
});
test('random small directed and undirected graphs preserve every exact route and analysis',()=>{
 let state=37;const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%1000;};
 for(let k=0;k<100;k++){
  const g=gbase();g.hypotheses=[];g.evidence=[];g.jobs=[];g.links=[];
  addLink(g,'base','S','T','DIRECTED');
  const ids=g.nodes.map(n=>n.id);
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
   if(rnd()%3===0)continue;
   const [a,b]=rnd()%2?[ids[j],ids[i]]:[ids[i],ids[j]];
   addLink(g,'L'+i+j,a,b,rnd()%2?'DIRECTED':'BIDIRECTIONAL');
  }
  checkSame(g);
 }
});
