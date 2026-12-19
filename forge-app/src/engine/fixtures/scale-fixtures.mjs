import { readFileSync } from 'node:fs';
export const reference=()=>JSON.parse(readFileSync(new URL('./graph-demo-input.json',import.meta.url),'utf8'));
/** An inventory containing an irrelevant bidirectional spur off a service core. */
export function expandedGraph(count){
 const g=reference();
 if(!Number.isInteger(count)||count<g.nodes.length)throw Error('Invalid node count');
 let previous='A';
 for(let i=g.nodes.length;i<count;i++){
  const id='spur-'+i;
  g.nodes.push({id,name:id});
  g.links.push({id:'spur-link-'+i,from:previous,to:id,direction:'BIDIRECTIONAL',resourceIds:['duct-'+i]});
  previous=id;
 }
 return g;
}
export function inventoryFromGraph(g){
 return {source:'JSON',scopeId:g.serviceId,snapshotId:'synthetic-large-1',capturedAt:'2026-12-19T12:00:00Z',
  sourceComplete:true,coverageAttested:true,nodes:g.nodes.map(n=>({...n})),links:g.links.map(l=>({...l,
    lastChangedAt:'2026-12-19T09:00:00Z',physicalVerifiedAt:'2026-12-19T10:00:00Z'}))};
}
export function highPathInput(){
 const g=reference();
 return {contractVersion:'1',serviceId:'SYNTHETIC-64PATHS',currency:'TRY',horizonStart:g.horizonStart,
  horizonMin:240,stepMin:15,coverageComplete:true,evidence:[],
  scenarios:Array.from({length:8},(_,s)=>({id:'world-'+s,name:'World '+s,evidenceIds:[],
    paths:Array.from({length:64},(_,i)=>({id:'P'+i,name:'Path '+i,resourceIds:['R'+(i%8)]}))})),
  jobs:Array.from({length:24},(_,i)=>({id:'J'+String(i).padStart(2,'0'),issueKey:'CHG-'+i,
    startMin:Math.floor(i/8)*60,durationMin:15,affectedResourceIds:['R'+(i%8)],maxDelayMin:30,sourceVersion:'demo'}))};
}
