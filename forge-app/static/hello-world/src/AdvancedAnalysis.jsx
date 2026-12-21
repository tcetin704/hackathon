import {usePanelTranslation,PanelLanguageContext} from './PanelLanguage';
import PlanningLab from './PlanningLab';
import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import './AdvancedAnalysis.css';

const num = value => value == null ? 'Unknown' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
const label = value => String(value ?? 'Unknown').replace(/_/g, ' ');
function Metric({ name, value }) {
  const panelT=usePanelTranslation();
  return <div className="cw-metric"><span>{panelT(name)}</span><strong>{panelT(value)}</strong></div>;
}
function Warnings({ items }) {
  const panelT=usePanelTranslation();
  return items?.length ? <details className="cw-warnings"><summary>{panelT("Assumptions and limitations")}</summary><ul>{panelT(items.map((w, i) => <li key={i}>{panelT(w)}</li>))}</ul></details> : null;
}
function DataTable({ headers, rows }) {
  const panelT=usePanelTranslation();
  return <div className="cw-table-wrap"><table><thead><tr>{panelT(headers.map(h => <th key={h}>{panelT(h)}</th>))}</tr></thead><tbody>{panelT(rows.map((r,i) => <tr key={i}>{panelT(r.map((v,j) => <td key={j}>{panelT(v)}</td>))}</tr>))}</tbody></table></div>;
}
function Topology({ graph, scenario, interval }) {
  const panelT=usePanelTranslation();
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
    <svg className="cw-network" viewBox="0 0 600 300" role="img" aria-label={panelT("Service topology showing links on surviving routes in the selected scenario and time interval")}>
      {panelT(graph.links.map(l => {
        const [x1,y1]=positions.get(l.from), [x2,y2]=positions.get(l.to);
        const parallels=graph.links.filter(e=>(e.from===l.from&&e.to===l.to)||(e.from===l.to&&e.to===l.from));
        const offset=(parallels.indexOf(l)-(parallels.length-1)/2)*100;
        const curve='M '+x1+' '+y1+' Q '+((x1+x2)/2)+' '+((y1+y2)/2+offset)+' '+x2+' '+y2;
        return <path key={l.id} d={curve} fill="none" stroke={routeColor(l)} strokeWidth={selected===l.id?7:4} strokeDasharray={surviving.has(l.id)?undefined:'8 5'}><title>{panelT(l.id)}: {panelT(surviving.has(l.id)?'on a surviving route':'not on any surviving route')}</title></path>;
      }))}
      {panelT(graph.nodes.map(n => {const [x,y]=positions.get(n.id);return <g key={n.id}><circle cx={x} cy={y} r="18" fill="#143653" stroke="#c8e3f3" strokeWidth="3"/><circle cx={x} cy={y} r="6" fill="#85e2d0"/><text x={x} y={y+32} textAnchor="middle" fontSize="12" fill="#20374e" fontWeight="600">{panelT(n.name)}</text></g>}))}
    </svg>
    <p className="cw-legend"><span className="cw-green">{panelT("● Surviving route")}</span> <span className="cw-red">{panelT("● Not on surviving route")}</span> <span className="cw-amber">{panelT("● Unknown capacity")}</span></p>
    <label className="cw-select">{panelT("Inspect link ")}<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{panelT("Select a link")}</option>{panelT(graph.links.map(l=><option key={l.id} value={l.id}>{panelT(l.id)}</option>))}</select></label>
    {panelT(current && <p className="cw-info">{panelT(current.id)} · {panelT(current.resourceIds?.join(', ') || 'No additional physical dependency')}{panelT(" · Example max-flow allocation: ")}{panelT(num(flows.get(current.id) ?? 0))}{panelT(" Mbps (not measured traffic).")}</p>)}
  </div>;
}
function CapacityView({ report, graph }) {
  const panelT=usePanelTranslation();
  const [world,setWorld]=useState(0), [time,setTime]=useState(0);
  const scenario=report.scenarios[world] ?? report.scenarios[0];
  const interval=scenario.intervals[time] ?? scenario.intervals[0];
  const demand=interval.demandMbps;
  const available=interval.maxDeliverableMbps;
  const scale=Math.max(demand ?? 0,available ?? 0,1);
  const startLabel = minute => new Date(Date.parse(graph.horizonStart)+minute*60000).toISOString().slice(11,16)+' UTC';
  return <section className="cw-section">
    <h3>{panelT("V6 · Capacity and network topology")}</h3>
    <p className="cw-status">{panelT(label(report.status))}</p>
    <div className="cw-controls">
      <label>{panelT("Modeled world")}<select value={world} onChange={e=>{setWorld(Number(e.target.value));setTime(0)}}>{panelT(report.scenarios.map((s,i)=><option key={s.scenarioId} value={i}>{panelT(s.scenarioId)}</option>))}</select></label>
      <label>{panelT("Time interval")}<select value={time} onChange={e=>setTime(Number(e.target.value))}>{panelT(scenario.intervals.map((v,i)=><option key={i} value={i}>{panelT(startLabel(v.startMin))} – {panelT(startLabel(v.endMin))} / {panelT(label(v.status))}</option>))}</select></label>
    </div>
    <Topology graph={graph} scenario={scenario} interval={interval}/>
    <div className="cw-metrics"><Metric name="Demand" value={num(demand)+' Mbps'}/><Metric name="Maximum deliverable" value={num(available)+' Mbps'}/><Metric name="Shortfall" value={num(interval.shortfallMbps)+' Mbps'}/></div>
    {panelT([[demand,'Demand','#397db8'],[available,'Model capacity','#087f68']].map(([v,title,color])=><div className="cw-bar-row" key={title}><span>{panelT(title)}</span><div className="cw-bar"><div style={{width:((v??0)/scale*100)+'%',background:color}}/></div><span>{panelT(num(v))}</span></div>))}
    <p>{panelT("Active jobs: ")}{panelT(interval.activeJobIds.join(', ') || 'None')}{panelT(". Bottleneck links: ")}{panelT(interval.bottleneckLinkIds.join(', ') || 'None identified')}.</p>
    <DataTable headers={['World','No route (min)','Shortfall (min)','Unknown (min)']} rows={report.scenarios.map(s=>[s.scenarioId,s.noRouteMin,s.shortfallMin,s.insufficientMin])}/>
    <Warnings items={report.warnings}/>
  </section>;
}
function InventoryView({ r }) {
  const panelT=usePanelTranslation();
  const i=r.inventory,s=r.scope;
  return <section className="cw-section"><h3>{panelT("V5 · Inventory and evidence")}</h3>
    <div className="cw-metrics"><Metric name="Inventory nodes" value={num(i.nodes)}/><Metric name="Links" value={num(i.links)}/><Metric name="Coverage" value={i.assessment.coverageComplete?'Complete in fixture':'Incomplete'}/></div>
    <p>{panelT("Snapshot ")}<code>{panelT(i.snapshotId)}</code>{panelT(" · evaluated as of ")}{panelT(i.asOf)}{panelT(" (fixture clock).")}</p>
    {panelT(i.assessment.findings.length ? <DataTable headers={['Finding','Affected item']} rows={i.assessment.findings.map(f=>[label(f.code),f.linkId??f.jobId??f.resourceId??'Inventory'])}/> : <p className="cw-info">{panelT("No snapshot freshness findings for the configured fixture policy. Physical hypotheses may still be unresolved.")}</p>)}
    <p>{panelT("Simulated next snapshot changes: ")}{panelT(i.drift.links.changed.join(', ') || 'None')}{panelT(". Reanalysis required: ")}{panelT(i.drift.requiresReanalysis?'Yes':'No')}.</p>
    {panelT(i.warnings.map((w,ix)=><p className="warning" key={ix}>{panelT(w.code)}: {panelT(w.recordId)}</p>))}
    <h3>{panelT("V8 · Service scoping")}</h3>
    <div className="cw-metrics"><Metric name="Original nodes" value={num(s.originalNodes)}/><Metric name="Relevant nodes" value={num(s.retainedNodes)}/><Metric name="Excluded links" value={num(s.removedLinks)}/></div>
    <div className="cw-bar"><div style={{width:100*s.retainedNodes/s.originalNodes+'%',background:'#087f68'}}/></div>
    <p>{panelT("Retained ")}{panelT(s.retainedLinks)}{panelT(" of ")}{panelT(s.originalLinks)}{panelT(" links. ")}{panelT(s.fitsGraphSizeLimits?'Within bounded graph limits.':'Graph limit exceeded.')}{panelT(" Synthetic spur pruning; a fully relevant large graph can exceed the limits.")}</p>
  </section>;
}
function CostsView({ costs }) {
  const panelT=usePanelTranslation();
  const d=costs.decision,c=d.costComparison;
  const money=v=>v==null?'Unknown':num(v)+' '+costs.currency;
  return <section className="cw-section"><h3>{panelT("V7 · Verification economics")}</h3>
    <div className="cw-metrics"><Metric name="Immediate delay" value={money(c.immediateDelayCost)}/><Metric name="Best verification outcome" value={money(c.minVerificationThenDelayCost)}/><Metric name="Worst verification outcome" value={money(c.maxVerificationThenDelayCost)}/></div>
    <p>{panelT(d.question?.question || 'No unresolved verification question.')}</p>
    <DataTable headers={['Method','Time (min)','Total','Eligibility']} rows={costs.methods.map(m=>[m.name,num(m.elapsedMin),money(m.totalMinor==null?null:m.totalMinor/costs.minorUnitsPerMajor),label(m.eligibility)])}/>
    <p>{panelT("Selected method: ")}{panelT(costs.selectedQuestionMethodId??'None')}. {panelT(label(c.relation))}.</p>
    <DataTable headers={['Evidence answer','Total after verification','Savings vs immediate']} rows={d.outcomes.map(o=>[o.answer,money(o.totalCost),money(o.savingsVsImmediate)])}/>
    {panelT(c.breakEven&&<p>{panelT("Break-even requires probability above ")}{panelT(num(c.breakEven.requiredProbability*100))}{panelT("% for answer “")}{panelT(c.breakEven.lowerCostAnswer)}{panelT("”. This is a threshold, not an estimated probability.")}</p>)}
    <Warnings items={[...costs.warnings,...d.warnings]}/>
  </section>;
}
function Results({ r }) {
  const panelT=usePanelTranslation();
  return <>
    {r.capacity.status!=='FEASIBLE_IN_ALL_MODELED_WORLDS'&&<p className="warning" role="status">{panelT(r.capacity.status==='INSUFFICIENT_EVIDENCE'?'Capacity evidence incomplete. Do not treat connectivity as approval.':'Capacity risk: connectivity alone is not enough. Do not treat this as a safe plan.')}</p>}
    <div className="cw-metrics"><Metric name="Connectivity" value={label(r.connectivity.status)}/><Metric name="Capacity" value={label(r.capacity.status)}/><Metric name="Resolver compute" value={num(r.elapsedMs)+' ms'}/></div>
    <DataTable headers={['World','Outage (min)','Smallest witness example']} rows={r.connectivity.scenarioResults.map(s=>[s.scenarioId,s.outageMin,s.outages[0]?.witnessJobIds.join(', ')??'—'])}/>
    {panelT(r.inventory&&<InventoryView r={r}/>)}
    <CapacityView report={r.capacity} graph={r.graph}/>
    {panelT(r.costs&&<CostsView costs={r.costs}/>)}
    {panelT(r.schedule&&<section className="cw-section"><h3>{panelT("Combined maintenance recommendation")}</h3>
      <p>{panelT(label(r.schedule.searchStatus))} · {panelT(r.schedule.candidatesChecked)}{panelT(" candidates checked.")}</p>
      {panelT(r.schedule.plan&&<DataTable headers={['Job','Old start (min)','New start (min)','Delay (min)']} rows={r.schedule.plan.moves.map(m=>[m.jobId,m.oldStartMin,m.newStartMin,m.delayMin])}/>)}
      <p className="cw-status">{panelT(r.proposal?.modelFeasible?'Proposed schedule passes connectivity and capacity in modeled worlds':r.proposal?'Proposed schedule does not pass both checks':'No model-verified proposal available')}</p>
      {panelT(r.proposal&&<p>{panelT("Rechecked capacity: ")}{panelT(label(r.proposal.capacity.status))}{panelT(". The optimizer checks connectivity and bandwidth in every modeled world; the objective is delay, not monetary cost.")}</p>)}
      <Warnings items={r.schedule.warnings}/>
    </section>)}
    <Warnings items={r.connectivity.warnings}/>
  </>;
}
export default function AdvancedAnalysis({ disabled = false, view = 'all' }) {
  const tr=React.useContext(PanelLanguageContext)==='tr';
  const panelT=usePanelTranslation();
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
    {panelT(view!=='technical'&&<PlanningLab disabled={disabled} Topology={Topology}/>)}
    {panelT(view!=='planner'&&<section className="panel cw-advanced">
    <h2>{panelT("Advanced network analysis · V5–V8")}</h2><div className="pu-presets">{[['unified',tr?'Birleşik bakım riski':'Unified maintenance risk',tr?'Envanter, kapsam, kapasite ve takvim':'Inventory, scope, capacity and scheduling'],['capacity',tr?'Yedek rota darboğazı':'Backup route bottleneck',tr?'Bağlantı var ama kapasite yetersiz':'Connected but capacity-constrained'],['stale',tr?'Eski fiziksel kanıt':'Stale physical evidence',tr?'Eksik veya güncel olmayan bilgi':'Missing or stale evidence']].map(([id,name,desc])=><button key={id} type="button" aria-pressed={mode===id} disabled={busy||disabled} onClick={()=>{setMode(id);clear()}}><b>{name}</b><small>{desc}</small></button>)}</div>
    <p className="notice">{panelT("Read-only synthetic scenarios. Inventory and telemetry are provided fixtures, not live NetBox or network measurements. No maintenance approval or Jira update.")}</p>
    <fieldset disabled={busy||disabled}>
      <div className="cw-controls">
        <label>{panelT("Scenario")}<select value={mode} onChange={e=>{setMode(e.target.value);clear()}}><option value="unified">{panelT("Unified maintenance risk")}</option><option value="capacity">{panelT("Reachable but overloaded backup")}</option><option value="stale">{panelT("Stale physical evidence")}</option></select></label>
        {panelT(mode!=='capacity'&&<label>{panelT("Inventory size")}<select value={nodeCount} onChange={e=>{setNodeCount(Number(e.target.value));clear()}}>{panelT([5,100,500,1000].map(n=><option value={n} key={n}>{panelT(n)}{panelT(" nodes")}</option>))}</select></label>)}
        <label>{panelT("Demand (Mbps)")}<input type="number" min="1" max="100000" step="1" value={demand} onChange={e=>{setDemand(e.target.value);clear()}}/></label>
      </div>
      <button type="button" onClick={analyze} disabled={!valid||busy||disabled}>{panelT(busy?'Analyzing…':'Run advanced analysis')}</button>
    </fieldset>
    {panelT(error&&<p role="alert" className="warning">{panelT(error)}</p>)}
    {panelT(result&&<Results key={mode+nodeCount+demand} r={result}/>)}
  </section>)}</>;
}


