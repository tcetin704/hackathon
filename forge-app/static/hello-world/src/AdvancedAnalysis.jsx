import PlanningLab from './PlanningLab';
import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import './AdvancedAnalysis.css';

const num = value => value == null ? 'Unknown' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
const label = value => String(value ?? 'Unknown').replace(/_/g, ' ');
function Metric({ name, value }) {
  return <div className="cw-metric"><span>{name}</span><strong>{value}</strong></div>;
}
function Warnings({ items }) {
  return items?.length ? <details className="cw-warnings"><summary>Assumptions and limitations</summary><ul>{items.map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null;
}
function DataTable({ headers, rows }) {
  return <div className="cw-table-wrap"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i) => <tr key={i}>{r.map((v,j) => <td key={j}>{v}</td>)}</tr>)}</tbody></table></div>;
}
function Topology({ graph, scenario, interval }) {
  const middle = graph.nodes.filter(n => n.id !== graph.sourceNodeId && n.id !== graph.targetNodeId);
  const positions = new Map([[graph.sourceNodeId, [92,150]], [graph.targetNodeId, [508,150]],
    ...middle.map((n,i) => [n.id,[300, (i+1)*300/(middle.length+1)]])]);
  const world = graph.scenarios.find(s=>s.id===scenario.scenarioId);
  const surviving = new Set(world?.paths.filter(p=>interval.survivingPathIds.includes(p.id)).flatMap(p=>p.resourceIds.filter(r=>r.startsWith('link:')).map(r=>r.slice(5))) ?? []);
  const flows = new Map(interval.exampleFlows.map(f=>[f.linkId,f.flowMbps]));
  const [selected,setSelected] = useState('');
  const current = graph.links.find(l=>l.id===selected);
  const routeColor = l => !surviving.has(l.id) ? '#b42318' : interval.missingLinkIds.includes(l.id) ? '#b7791f' : '#087f68';
  return <div>
    <svg className="cw-network" viewBox="0 0 600 300" role="img" aria-label="Service topology showing links on surviving routes in the selected scenario and time interval">
      {graph.links.map(l => {
        const [x1,y1]=positions.get(l.from), [x2,y2]=positions.get(l.to);
        const parallels=graph.links.filter(e=>(e.from===l.from&&e.to===l.to)||(e.from===l.to&&e.to===l.from));
        const offset=(parallels.indexOf(l)-(parallels.length-1)/2)*100;
        const curve='M '+x1+' '+y1+' Q '+((x1+x2)/2)+' '+((y1+y2)/2+offset)+' '+x2+' '+y2;
        return <path key={l.id} d={curve} fill="none" stroke={routeColor(l)} strokeWidth={selected===l.id?7:4} strokeDasharray={surviving.has(l.id)?undefined:'8 5'}><title>{l.id}: {surviving.has(l.id)?'on a surviving route':'not on any surviving route'}</title></path>;
      })}
      {graph.nodes.map(n => {const [x,y]=positions.get(n.id);return <g key={n.id}><circle cx={x} cy={y} r="18" fill="#143653" stroke="#c8e3f3" strokeWidth="3"/><circle cx={x} cy={y} r="6" fill="#85e2d0"/><text x={x} y={y+32} textAnchor="middle" fontSize="12" fill="#20374e" fontWeight="600">{n.name}</text></g>})}
    </svg>
    <p className="cw-legend"><span className="cw-green">● Surviving route</span> <span className="cw-red">● Not on surviving route</span> <span className="cw-amber">● Unknown capacity</span></p>
    <label className="cw-select">Inspect link <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select a link</option>{graph.links.map(l=><option key={l.id} value={l.id}>{l.id}</option>)}</select></label>
    {current && <p className="cw-info">{current.id} · {current.resourceIds?.join(', ') || 'No additional physical dependency'} · Example max-flow allocation: {num(flows.get(current.id) ?? 0)} Mbps (not measured traffic).</p>}
  </div>;
}
function CapacityView({ report, graph }) {
  const [world,setWorld]=useState(0), [time,setTime]=useState(0);
  const scenario=report.scenarios[world] ?? report.scenarios[0];
  const interval=scenario.intervals[time] ?? scenario.intervals[0];
  const demand=interval.demandMbps;
  const available=interval.maxDeliverableMbps;
  const scale=Math.max(demand ?? 0,available ?? 0,1);
  const startLabel = minute => new Date(Date.parse(graph.horizonStart)+minute*60000).toISOString().slice(11,16)+' UTC';
  return <section className="cw-section">
    <h3>V6 · Capacity and network topology</h3>
    <p className="cw-status">{label(report.status)}</p>
    <div className="cw-controls">
      <label>Modeled world<select value={world} onChange={e=>{setWorld(Number(e.target.value));setTime(0)}}>{report.scenarios.map((s,i)=><option key={s.scenarioId} value={i}>{s.scenarioId}</option>)}</select></label>
      <label>Time interval<select value={time} onChange={e=>setTime(Number(e.target.value))}>{scenario.intervals.map((v,i)=><option key={i} value={i}>{startLabel(v.startMin)} – {startLabel(v.endMin)} / {label(v.status)}</option>)}</select></label>
    </div>
    <Topology graph={graph} scenario={scenario} interval={interval}/>
    <div className="cw-metrics"><Metric name="Demand" value={num(demand)+' Mbps'}/><Metric name="Maximum deliverable" value={num(available)+' Mbps'}/><Metric name="Shortfall" value={num(interval.shortfallMbps)+' Mbps'}/></div>
    {[[demand,'Demand','#397db8'],[available,'Model capacity','#087f68']].map(([v,title,color])=><div className="cw-bar-row" key={title}><span>{title}</span><div className="cw-bar"><div style={{width:((v??0)/scale*100)+'%',background:color}}/></div><span>{num(v)}</span></div>)}
    <p>Active jobs: {interval.activeJobIds.join(', ') || 'None'}. Bottleneck links: {interval.bottleneckLinkIds.join(', ') || 'None identified'}.</p>
    <DataTable headers={['World','No route (min)','Shortfall (min)','Unknown (min)']} rows={report.scenarios.map(s=>[s.scenarioId,s.noRouteMin,s.shortfallMin,s.insufficientMin])}/>
    <Warnings items={report.warnings}/>
  </section>;
}
function InventoryView({ r }) {
  const i=r.inventory,s=r.scope;
  return <section className="cw-section"><h3>V5 · Inventory and evidence</h3>
    <div className="cw-metrics"><Metric name="Inventory nodes" value={num(i.nodes)}/><Metric name="Links" value={num(i.links)}/><Metric name="Coverage" value={i.assessment.coverageComplete?'Complete in fixture':'Incomplete'}/></div>
    <p>Snapshot <code>{i.snapshotId}</code> · evaluated as of {i.asOf} (fixture clock).</p>
    {i.assessment.findings.length ? <DataTable headers={['Finding','Affected item']} rows={i.assessment.findings.map(f=>[label(f.code),f.linkId??f.jobId??f.resourceId??'Inventory'])}/> : <p className="cw-info">No snapshot freshness findings for the configured fixture policy. Physical hypotheses may still be unresolved.</p>}
    <p>Simulated next snapshot changes: {i.drift.links.changed.join(', ') || 'None'}. Reanalysis required: {i.drift.requiresReanalysis?'Yes':'No'}.</p>
    {i.warnings.map((w,ix)=><p className="warning" key={ix}>{w.code}: {w.recordId}</p>)}
    <h3>V8 · Service scoping</h3>
    <div className="cw-metrics"><Metric name="Original nodes" value={num(s.originalNodes)}/><Metric name="Relevant nodes" value={num(s.retainedNodes)}/><Metric name="Excluded links" value={num(s.removedLinks)}/></div>
    <div className="cw-bar"><div style={{width:100*s.retainedNodes/s.originalNodes+'%',background:'#087f68'}}/></div>
    <p>Retained {s.retainedLinks} of {s.originalLinks} links. {s.fitsGraphSizeLimits?'Within bounded graph limits.':'Graph limit exceeded.'} Synthetic spur pruning; a fully relevant large graph can exceed the limits.</p>
  </section>;
}
function CostsView({ costs }) {
  const d=costs.decision,c=d.costComparison;
  const money=v=>v==null?'Unknown':num(v)+' '+costs.currency;
  return <section className="cw-section"><h3>V7 · Verification economics</h3>
    <div className="cw-metrics"><Metric name="Immediate delay" value={money(c.immediateDelayCost)}/><Metric name="Best verification outcome" value={money(c.minVerificationThenDelayCost)}/><Metric name="Worst verification outcome" value={money(c.maxVerificationThenDelayCost)}/></div>
    <p>{d.question?.question || 'No unresolved verification question.'}</p>
    <DataTable headers={['Method','Time (min)','Total','Eligibility']} rows={costs.methods.map(m=>[m.name,num(m.elapsedMin),money(m.totalMinor==null?null:m.totalMinor/costs.minorUnitsPerMajor),label(m.eligibility)])}/>
    <p>Selected method: {costs.selectedQuestionMethodId??'None'}. {label(c.relation)}.</p>
    <DataTable headers={['Evidence answer','Total after verification','Savings vs immediate']} rows={d.outcomes.map(o=>[o.answer,money(o.totalCost),money(o.savingsVsImmediate)])}/>
    {c.breakEven&&<p>Break-even requires probability above {num(c.breakEven.requiredProbability*100)}% for answer “{c.breakEven.lowerCostAnswer}”. This is a threshold, not an estimated probability.</p>}
    <Warnings items={[...costs.warnings,...d.warnings]}/>
  </section>;
}
function Results({ r }) {
  return <>
    <div className="cw-metrics"><Metric name="Connectivity" value={label(r.connectivity.status)}/><Metric name="Capacity" value={label(r.capacity.status)}/><Metric name="Resolver compute" value={num(r.elapsedMs)+' ms'}/></div>
    <DataTable headers={['World','Outage (min)','Smallest witness example']} rows={r.connectivity.scenarioResults.map(s=>[s.scenarioId,s.outageMin,s.outages[0]?.witnessJobIds.join(', ')??'—'])}/>
    {r.inventory&&<InventoryView r={r}/>}
    <CapacityView report={r.capacity} graph={r.graph}/>
    {r.costs&&<CostsView costs={r.costs}/>}
    {r.schedule&&<section className="cw-section"><h3>Combined maintenance recommendation</h3>
      <p>{label(r.schedule.searchStatus)} · {r.schedule.candidatesChecked} candidates checked.</p>
      {r.schedule.plan&&<DataTable headers={['Job','Old start (min)','New start (min)','Delay (min)']} rows={r.schedule.plan.moves.map(m=>[m.jobId,m.oldStartMin,m.newStartMin,m.delayMin])}/>}
      <p className="cw-status">{r.proposal?.modelFeasible?'Proposed schedule passes connectivity and capacity in modeled worlds':r.proposal?'Proposed schedule does not pass both checks':'No model-verified proposal available'}</p>
      {r.proposal&&<p>Rechecked capacity: {label(r.proposal.capacity.status)}. The optimizer checks connectivity and bandwidth in every modeled world; the objective is delay, not monetary cost.</p>}
      <Warnings items={r.schedule.warnings}/>
    </section>}
    <Warnings items={r.connectivity.warnings}/>
  </>;
}
export default function AdvancedAnalysis({ disabled = false, view = 'all' }) {
  const [mode,setMode]=useState('unified'),[nodeCount,setNodeCount]=useState(5),[demand,setDemand]=useState('7000');
  const [busy,setBusy]=useState(false),[result,setResult]=useState(null),[error,setError]=useState('');
  const valid=/^\d+$/.test(demand)&&Number(demand)>=1&&Number(demand)<=100000;
  function clear(){setResult(null);setError('')}
  async function analyze(){
    setBusy(true);clear();
    try {
      const response=await invoke('analyzeAdvancedDemo',{mode,nodeCount,demandMbps:Number(demand)});
      if(response?.ok===true&&response.synthetic===true)setResult(response);
      else setError(response?.error?.message||'Invalid analysis response.');
    } catch {setError('Advanced analysis unavailable. Please retry.');}
    finally {setBusy(false)}
  }
  return <>
    {view!=='technical'&&<PlanningLab disabled={disabled} Topology={Topology}/>}
    {view!=='planner'&&<section className="panel cw-advanced">
    <h2>Advanced network analysis · V5–V8</h2>
    <p className="notice">Read-only synthetic scenarios. Inventory and telemetry are provided fixtures, not live NetBox or network measurements. No maintenance approval or Jira update.</p>
    <fieldset disabled={busy||disabled}>
      <div className="cw-controls">
        <label>Scenario<select value={mode} onChange={e=>{setMode(e.target.value);clear()}}><option value="unified">Unified maintenance risk</option><option value="capacity">Reachable but overloaded backup</option><option value="stale">Stale physical evidence</option></select></label>
        {mode!=='capacity'&&<label>Inventory size<select value={nodeCount} onChange={e=>{setNodeCount(Number(e.target.value));clear()}}>{[5,100,500,1000].map(n=><option value={n} key={n}>{n} nodes</option>)}</select></label>}
        <label>Demand (Mbps)<input type="number" min="1" max="100000" step="1" value={demand} onChange={e=>{setDemand(e.target.value);clear()}}/></label>
      </div>
      <button type="button" onClick={analyze} disabled={!valid||busy||disabled}>{busy?'Analyzing…':'Run advanced analysis'}</button>
    </fieldset>
    {error&&<p role="alert" className="warning">{error}</p>}
    {result&&<Results key={mode+nodeCount+demand} r={result}/>}
  </section>}</>;
}

