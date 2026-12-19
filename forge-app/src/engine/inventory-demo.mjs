import { readFileSync } from 'node:fs';
import { importNetBoxRecords, prepareInventoryAnalysis, compareInventorySnapshots } from './inventory.ts';
import { buildGraphAnalysisInput } from './graph.ts';
import { analyzeMaintenance } from './index.ts';
const f=JSON.parse(readFileSync(new URL('./fixtures/netbox-inventory-demo.json',import.meta.url),'utf8'));
const {snapshot,warnings}=importNetBoxRecords(f.records,f.metadata);
const {graph,assessment}=prepareInventoryAnalysis(snapshot,f.plan,f.policy);
const result=analyzeMaintenance(buildGraphAnalysisInput(graph));
const changed=structuredClone(f.records);
changed.cables[0].custom_fields.routeguard_srlg_ids.push('new-physical-duct');
changed.cables[0].last_updated='2026-12-19T12:15:00Z';
const next=importNetBoxRecords(changed,{...f.metadata,snapshotId:'synthetic-netbox-2',capturedAt:'2026-12-19T12:20:00Z'}).snapshot;
console.log(JSON.stringify({synthetic:true,inventory:{snapshotId:snapshot.snapshotId,nodes:snapshot.nodes.length,
  links:snapshot.links.length,warnings},assessment,result,drift:compareInventorySnapshots(snapshot,next)},null,2));
