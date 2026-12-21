import React,{useEffect,useMemo,useState} from 'react';
import fixture from '../../../src/engine/fixtures/netbox-inventory-demo.json';
import {createCapacityTwin,optimizeCapacityTwin} from '../../../src/workspace-capacity.mjs';
import './DigitalTwin.css';

const labels={FEASIBLE_IN_MODEL:'Capacity sufficient in model',CAPACITY_SHORTFALL_IN_MODEL:'Capacity shortfall',NO_ROUTE_IN_MODEL:'No end-to-end route',INSUFFICIENT_EVIDENCE:'Insufficient evidence'};
const statuses={FEASIBLE_PLAN:'Verified plan found',NO_CHANGE_NEEDED:'No change needed',BASELINE_INFEASIBLE:'Baseline cannot carry this demand',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'No feasible plan within maintenance and delay limits',SEARCH_LIMIT_REACHED:'Search budget reached — feasibility unknown',INSUFFICIENT_MODEL:'Insufficient evidence',WINDOW_CONSTRAINT_VIOLATION:'Current jobs already exceed the maintenance window'};
const fmt=n=>n==null?'Unknown':n.toLocaleString('en-US');
const worldLabel=id=>id.endsWith('=yes')?'A and C share a physical risk': 'Independent physical routes';
const tone=s=>s==='FEASIBLE_IN_MODEL'?'ok':s==='NO_ROUTE_IN_MODEL'?'down':s==='CAPACITY_SHORTFALL_IN_MODEL'?'warn':'unknown';
const maxRisk=r=>!r.coverageComplete?null:Math.max(...r.scenarios.map(s=>s.outageMin+s.shortfallMin));
function Network({twin,world,interval,jobs,minute}){
  const [selected,setSelected]=useState('');
  const active=jobs.filter(j=>j.startMin<=minute&&minute<j.startMin+j.durationMin);
  const failures=new Set(active.flatMap(j=>j.affectedResourceIds));
  const middle=world.nodes.filter(n=>n.id!==twin.graph.sourceNodeId&&n.id!==twin.graph.targetNodeId);
  const positions=new Map([[twin.graph.sourceNodeId,[90,132]],[twin.graph.targetNodeId,[510,132]],...middle.map((n,i)=>[n.id,[300,42+i*90]])]);
  const linkState=l=>l.resourceIds.some(r=>failures.has(r))?'down':interval.bottleneckLinkIds.includes(l.id)&&interval.status==='CAPACITY_SHORTFALL_IN_MODEL'?'warn':'ok';
  const colors={ok:'#14957b',down:'#ce4651',warn:'#c68a23'};
  const selectedLink=world.links.find(l=>l.id===selected);
  return <div className="dt-network">
    <svg viewBox="0 0 600 282" role="img" aria-label="Synthetic network topology; red cables affected by active maintenance, amber capacity bottlenecks, green unaffected cables">
      {world.links.map(l=>{const [x1,y1]=positions.get(l.from),[x2,y2]=positions.get(l.to),s=linkState(l);
        return <g key={l.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors[s]} strokeWidth={selected===l.id?8:4} strokeLinecap="round" strokeDasharray={s==='down'?'8 5':undefined}/><circle cx={(x1+x2)/2} cy={(y1+y2)/2} r="5" fill={colors[s]}/><title>{l.id}: {s==='down'?'affected':s==='warn'?'bottleneck':'unaffected'}</title></g>})}
      {world.nodes.map(n=>{const [x,y]=positions.get(n.id);return <g key={n.id}><rect x={x-21} y={y-17} width="42" height="34" rx="8" fill="#183b57" stroke="#d1e2ef" strokeWidth="2"/><rect x={x-11} y={y-7} width="22" height="4" rx="2" fill="#87d8c5"/><rect x={x-11} y={y+4} width="14" height="4" rx="2" fill="#b5d3ee"/><text x={x} y={y+32} textAnchor="middle" fontSize="11" fontWeight="600" fill="#243e55">{n.name}</text></g>})}
    </svg>
    <div className="dt-legend"><span><i className="dt-mark ok"/>Unaffected cable</span><span><i className="dt-mark down"/>Affected cable</span><span><i className="dt-mark warn"/>Capacity bottleneck</span></div>
    <div className="dt-link-buttons" role="group" aria-label="Inspect cable">{world.links.map(l=><button key={l.id} type="button" aria-pressed={selected===l.id} className={'dt-link '+linkState(l)} onClick={()=>setSelected(l.id)}>{l.id.replace('nb-cable-','Cable ')}</button>)}</div>
    {selectedLink&&<div className="dt-link-info"><b>{selectedLink.id}</b> · {selectedLink.resourceIds.filter(r=>!r.startsWith('link:')).join(', ')} · Assumed {fmt(twin.perLink)} Mbps
      <div>Active maintenance affecting cable: {active.filter(j=>j.affectedResourceIds.some(r=>selectedLink.resourceIds.includes(r))).map(j=>j.id).join(', ')||'none'}</div></div>}
  </div>
}
export default function DigitalTwin({data,guided=false}){
  const [demand,setDemand]=useState('7000'),[perLink,setPerLink]=useState('10000');
  const [settings,setSettings]=useState({demand:7000,perLink:10000});
  const [search,setSearch]=useState(null),[error,setError]=useState('');
  const [windowEnd,setWindowEnd]=useState(String(data.horizonMin));
  const [worldId,setWorld]=useState('world:E-001=yes'),[view,setView]=useState('current'),[minute,setMinute]=useState(45),[playing,setPlaying]=useState(false);
  const computed=useMemo(()=>{try{return {twin:createCapacityTwin(data,fixture,settings)}}catch(e){return {error:e.message}}},[data,settings]);
  const twin=computed.twin;
  const h=data.horizonMin;
  useEffect(()=>{if(!playing)return;if(minute>=h-1){setPlaying(false);return;}const timer=setTimeout(()=>setMinute(m=>Math.min(h-1,m+5)),300);return()=>clearTimeout(timer)},[playing,minute,h]);
  function apply(){setPlaying(false);setSearch(null);setView('current');setError('');setSettings({demand:Number(demand),perLink:Number(perLink)});}
  function clearSearch(){setPlaying(false);setSearch(null);setView('current');setError('');}
  function preset(value){clearSearch();setDemand(String(value));setPerLink('10000');setSettings({demand:value,perLink:10000});}
  function optimize(){setPlaying(false);setError('');setSearch(null);try{const result=optimizeCapacityTwin(twin,{windowEndMin:Number(windowEnd)});setSearch(result);setView(result.optimized?'optimized':'current')}catch(e){setView('current');setError(e.message)}}
  if(!twin)return <section className="rw-card"><h3>Capacity digital twin</h3><p role="alert">{computed.error}</p><button type="button" onClick={()=>{setDemand('7000');setPerLink('10000');setSettings({demand:7000,perLink:10000})}}>Reset capacity assumptions</button></section>;
  const model=view==='optimized'&&search?.optimized?search.optimized:view==='proposal'&&twin.proposal?twin.proposal:twin.current;
  const world=twin.worlds.find(w=>w.id===worldId)??twin.worlds[0];
  const scenario=model.report.scenarios.find(s=>s.scenarioId===world.id);
  const interval=scenario.intervals.find(i=>i.startMin<=minute&&minute<i.endMin)??scenario.intervals[0];
  const valid=[demand,perLink].every(v=>/^\d+$/.test(v)&&Number(v)>=1&&Number(v)<=1000000);
  const dirty=Number(demand)!==settings.demand||Number(perLink)!==settings.perLink;
  const validWindow=/^\d+$/.test(windowEnd)&&Number(windowEnd)>=1&&Number(windowEnd)<=h;
  const riskBefore=maxRisk(twin.current.report);
  const riskAfter=search?.optimized?maxRisk(search.optimized.report):null;
  return <section className="rw-card dt-card">
    <div className="dt-head"><div><h3>Capacity digital twin</h3><p>5-device synthetic topology · exact maintenance windows above · assumed bandwidth, not measured traffic.</p></div><span className="dt-badge">Read only</span></div>
    {guided&&<div className="dt-presets"><b>Try a bandwidth scenario</b><div role="group" aria-label="Bandwidth presets">{[[7000,'Normal traffic'],[15000,'Heavy traffic'],[40000,'Exceeds baseline capacity']].map(([value,label])=><button className="rw-secondary" key={value} type="button" aria-pressed={settings.demand===value&&settings.perLink===10000&&!dirty} onClick={()=>preset(value)}>{label} · {fmt(value)} Mbps</button>)}</div><small>Each preset applies the same 10,000 Mbps per cable assumption.</small></div>}
    <div className="dt-settings"><label>Demand (Mbps)<input type="number" min="1" max="1000000" value={demand} onChange={e=>{setDemand(e.target.value);clearSearch()}}/></label><label>Per cable (Mbps)<input type="number" min="1" max="1000000" value={perLink} onChange={e=>{setPerLink(e.target.value);clearSearch()}}/></label><button type="button" disabled={!valid||!dirty} onClick={apply}>Apply assumptions</button></div>
    {dirty&&<p className="dt-note">Displaying applied values: {fmt(settings.demand)} Mbps demand / {fmt(settings.perLink)} Mbps per cable.</p>}
    <div className="dt-select"><label>Physical scenario<select value={world.id} onChange={e=>{setWorld(e.target.value);setPlaying(false)}}>{twin.worlds.map(w=><option key={w.id} value={w.id}>{worldLabel(w.id)}</option>)}</select></label><label>Schedule<select value={view} onChange={e=>{setView(e.target.value);setPlaying(false)}}><option value="current">Current schedule</option>{twin.proposal&&<option value="proposal">Connectivity proposal (before window check)</option>}{search?.optimized&&<option value="optimized">Capacity-verified plan</option>}</select></label></div>
    <div className={'dt-status '+tone(interval.status)}><strong>{labels[interval.status]}</strong><span>+{minute} min · {fmt(interval.maxDeliverableMbps)} / {fmt(twin.demand)} Mbps</span></div>
    <Network twin={twin} world={world} interval={interval} jobs={model.jobs} minute={minute}/>
    <div className="dt-capacity"><div><small>Demand (Mbps)</small><strong>{fmt(twin.demand)}</strong></div><div><small>Maximum deliverable (Mbps)</small><strong>{fmt(interval.maxDeliverableMbps)}</strong></div><div><small>Capacity shortfall (Mbps)</small><strong>{interval.maxDeliverableMbps==null?'Unknown':fmt(Math.max(0,twin.demand-interval.maxDeliverableMbps))}</strong></div></div>
    <div className="dt-replay"><strong>Timeline · +{minute} min</strong><div className="dt-intervals">{scenario.intervals.map(i=><button key={i.startMin} type="button" className={tone(i.status)} style={{width:100*(i.endMin-i.startMin)/h+'%'}} title={i.startMin+'–'+i.endMin+' min: '+labels[i.status]} aria-label={i.startMin+' to '+i.endMin+' minutes, '+labels[i.status]} onClick={()=>{setMinute(i.startMin);setPlaying(false)}}/>)}<i style={{left:100*minute/h+'%'}}/></div>
    <div className="dt-player"><button type="button" onClick={()=>{setMinute(0);setPlaying(false)}}>Restart</button><button type="button" onClick={()=>{if(minute>=h-1)setMinute(0);setPlaying(!playing)}}>{playing?'Pause':'Play'}</button><input type="range" aria-label="Simulation minute" min="0" max={h-1} value={minute} onChange={e=>{setMinute(Number(e.target.value));setPlaying(false)}}/></div>
    <p className="dt-note">Active jobs: {interval.activeJobIds.join(', ')||'none'} · No-route: {scenario.outageMin} min · Shortfall: {scenario.shortfallMin} min · Insufficient evidence: {scenario.insufficientMin} min.</p></div>
    <div className="dt-opt"><div><h3>Optimize connectivity + capacity</h3><p>Find up to two permitted job shifts with the least total delay, subject to the common latest finish below.</p></div><button type="button" disabled={dirty||!validWindow} onClick={optimize}>Find verified plan</button></div>
    <div className="dt-window"><label>Common maintenance window end (min from model start)<input type="number" min="1" max={h} value={windowEnd} onChange={e=>{setWindowEnd(e.target.value);clearSearch()}}/></label><span>{validWindow?'All modeled jobs must finish by +'+windowEnd+' min.':'Enter a whole minute from 1 to '+h+'.'}</span><small>Applies to this optimizer only. The original connectivity proposal and Jira actions have not been checked against this new cutoff. Not a saved CAB policy.</small></div>
    {error&&<p role="alert" className="warning">{error}</p>}
    {search&&<div className={'dt-result '+(search.optimized?'ok':'warn')} role="status"><strong>{statuses[search.search.searchStatus]||search.search.searchStatus}</strong><p>Latest finish: +{windowEnd} min · {search.search.candidatesChecked} schedules checked · worst modeled at-risk minutes: {riskBefore==null?'unknown':riskBefore} → {riskAfter==null?'not resolved':riskAfter}</p>{search.search.outsideJobIds?.length>0&&<p>Jobs already outside the window: {search.search.outsideJobIds.join(', ')}. Correct the input schedule or the window.</p>}{search.search.plan?.moves.map(m=><p key={m.jobId}><b>{m.jobId}</b>: +{m.oldStartMin} → +{m.newStartMin} min (delay {m.delayMin} min)</p>)}{search.optimized&&<p>Total delay: {search.search.plan.totalDelayMin} min · modeled delay cost: {search.search.plan.totalDelayCost??'Unknown'} {data.currency}. Preview only; does not authorize a Jira update.</p>}</div>}
    <p className="dt-note">Single-service splittable-flow model. No live telemetry, routing convergence, simultaneous traffic guarantee, or maintenance approval.</p>
  </section>
}
