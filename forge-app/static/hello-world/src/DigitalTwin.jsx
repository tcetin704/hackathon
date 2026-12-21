import {usePanelTranslation} from './PanelLanguage';
import React,{useEffect,useMemo,useState} from 'react';
import fixture from '../../../src/engine/fixtures/netbox-inventory-demo.json';
import {createCapacityTwin,optimizeCapacityTwin} from '../../../src/workspace-capacity.mjs';
import './DigitalTwin.css';
import {maintenanceLabel,formatNumber,linkMaintenanceEffect,effectDescription} from './demo-labels.mjs';

const labels={FEASIBLE_IN_MODEL:'Capacity sufficient in model',CAPACITY_SHORTFALL_IN_MODEL:'Capacity shortfall',NO_ROUTE_IN_MODEL:'No end-to-end route',INSUFFICIENT_EVIDENCE:'Insufficient evidence'};
const statuses={FEASIBLE_PLAN:'Verified plan found',NO_CHANGE_NEEDED:'No change needed',BASELINE_INFEASIBLE:'Baseline cannot carry this demand',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'No feasible plan within maintenance and delay limits',SEARCH_LIMIT_REACHED:'Search budget reached — feasibility unknown',INSUFFICIENT_MODEL:'Insufficient evidence',WINDOW_CONSTRAINT_VIOLATION:'Current jobs already exceed the maintenance window'};
const fmt=(n,lang)=>n==null?'Unknown':formatNumber(n,lang);
const worldLabel=id=>id.endsWith('=yes')?'A and C share a physical risk': 'Independent physical routes';
const tone=s=>s==='FEASIBLE_IN_MODEL'?'ok':s==='NO_ROUTE_IN_MODEL'?'down':s==='CAPACITY_SHORTFALL_IN_MODEL'?'warn':'unknown';
const maxRisk=r=>!r.coverageComplete?null:Math.max(...r.scenarios.map(s=>s.outageMin+s.shortfallMin));
function Network({twin,world,interval,jobs,minute,lang}){
  const panelT=usePanelTranslation();
  const [selected,setSelected]=useState('');
  const active=jobs.filter(j=>j.startMin<=minute&&minute<j.startMin+j.durationMin);
  const tr=lang==='tr',t=(en,tt)=>tr?tt:en;
  const effect=l=>linkMaintenanceEffect(twin.graph.links,l,active);
  const shared=world.links.some(l=>effect(l).shared);
  const middle=world.nodes.filter(n=>n.id!==twin.graph.sourceNodeId&&n.id!==twin.graph.targetNodeId);
  const positions=new Map([[twin.graph.sourceNodeId,[90,132]],[twin.graph.targetNodeId,[510,132]],...middle.map((n,i)=>[n.id,[300,42+i*90]])]);
  const linkState=l=>{const e=effect(l);return e.state!=='ok'?e.state:interval.bottleneckLinkIds.includes(l.id)&&interval.status==='CAPACITY_SHORTFALL_IN_MODEL'?'warn':'ok'};
  const colors={ok:'#14957b',direct:'#ce4651',indirect:'#8055a8',warn:'#c68a23'};
  const selectedLink=world.links.find(l=>l.id===selected);
  return <div className="dt-network"><p className="dt-shared-context">{shared?t("Hypothesis: A and C share a physical segment (not verified)","Varsayım: A ve C ortak fiziksel bağlantı kullanıyor (doğrulanmadı)"):t("Independent physical routes","Bağımsız fiziksel rotalar")} · {minute} {t("min","dk")}</p>
    <svg viewBox="0 0 600 282" role="img" aria-label={t("Synthetic network topology; red direct maintenance, purple shared dependency impact, amber capacity bottlenecks, green available","Sentetik ağ; kırmızı doğrudan bakım, mor ortak bağlantı etkisi, sarı kapasite darboğazı, yeşil kullanılabilir")}>
      {panelT(world.links.map(l=>{const [x1,y1]=positions.get(l.from),[x2,y2]=positions.get(l.to),s=linkState(l),e=effect(l),mx=(x1+x2)/2,my=(y1+y2)/2;
        return <g key={l.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors[s]} strokeWidth={selected===l.id?8:4} strokeLinecap="round" strokeDasharray={s==='direct'?'8 5':s==='indirect'?'2 5':undefined}/><circle cx={mx} cy={my} r="5" fill={colors[s]}/>{e.shared&&<g><rect x={mx-17} y={my-10} width="34" height="20" rx="4" fill="#faf5ff" stroke="#8055a8"/><text x={mx} y={my+4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#62408a">{e.sharedTag||"S"}</text></g>}<title>{panelT(l.id)}: {effectDescription(e,lang)}</title></g>}))}
      {panelT(world.nodes.map(n=>{const [x,y]=positions.get(n.id);return <g key={n.id}><rect x={x-21} y={y-17} width="42" height="34" rx="8" fill="#183b57" stroke="#d1e2ef" strokeWidth="2"/><rect x={x-11} y={y-7} width="22" height="4" rx="2" fill="#87d8c5"/><rect x={x-11} y={y+4} width="14" height="4" rx="2" fill="#b5d3ee"/><text x={x} y={y+32} textAnchor="middle" fontSize="11" fontWeight="600" fill="#243e55">{lang==='tr'?({'Service edge':'Hizmet giriş cihazı','Core gateway':'Çekirdek ağ geçidi','Aggregation A':'A toplama cihazı','Aggregation B':'B toplama cihazı','Aggregation C':'C toplama cihazı'}[n.name]??n.name):n.name}</text></g>}))}
    </svg>
    <div className="dt-legend"><span><i className="dt-mark ok"/>{panelT("Unaffected cable")}</span><span><i className="dt-mark direct"/>{t("Direct maintenance","Doğrudan bakım")}</span><span><i className="dt-mark indirect"/>{t("Shared dependency impact","Ortak bağlantı etkisi")}</span>{shared&&<span><i className="dt-shared-mark">A/C</i>{t("Hypothesized shared segment","Varsayılan ortak segment")}</span>}<span><i className="dt-mark warn"/>{panelT("Capacity bottleneck")}</span></div>
    <div className="dt-link-buttons" role="group" aria-label={panelT("Inspect cable")}>{panelT(world.links.map(l=><button key={l.id} type="button" aria-pressed={selected===l.id} className={'dt-link '+linkState(l)} onClick={()=>setSelected(l.id)}>{panelT(l.id.replace('nb-cable-','Cable '))}</button>))}</div>
    {panelT(selectedLink&&<div className="dt-link-info"><b>{panelT(selectedLink.id)}</b> · {panelT(selectedLink.resourceIds.filter(r=>!r.startsWith('link:')).join(', '))}{panelT(" · Assumed ")}{panelT(fmt(twin.perLink,lang))} Mbps
      <div>{effectDescription(effect(selectedLink),lang)}</div></div>)}
  </div>
}
export default function DigitalTwin({data,guided=false,lang="en"}){
  const panelT=usePanelTranslation();
  const num=n=>fmt(n,lang);
  const jobName=id=>maintenanceLabel(data.jobs.find(j=>j.id===id)??id,lang);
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
  if(!twin)return <section className="rw-card"><h3>{panelT("Capacity digital twin")}</h3><p role="alert">{panelT(computed.error)}</p><button type="button" onClick={()=>{setDemand('7000');setPerLink('10000');setSettings({demand:7000,perLink:10000})}}>{panelT("Reset capacity assumptions")}</button></section>;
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
    <div className="dt-head"><div><h3>{panelT("Capacity digital twin")}</h3><p>{panelT("5-device synthetic topology · exact maintenance windows above · assumed bandwidth, not measured traffic.")}</p></div><span className="dt-badge">{panelT("Read only")}</span></div>
    {panelT(guided&&<div className="dt-presets"><b>{panelT("Try a bandwidth scenario")}</b><div role="group" aria-label={panelT("Bandwidth presets")}>{panelT([[7000,'Normal traffic'],[15000,'Heavy traffic'],[40000,'Exceeds baseline capacity']].map(([value,label])=><button className="rw-secondary" key={value} type="button" aria-pressed={settings.demand===value&&settings.perLink===10000&&!dirty} onClick={()=>preset(value)}>{panelT(label)} · {panelT(num(value))} Mbps</button>))}</div><small>{panelT("Each preset applies the same 10,000 Mbps per cable assumption.")}</small></div>)}
    <details className="dt-advanced"><summary>{lang==='tr'?'Gelişmiş bant genişliği ayarları':'Advanced bandwidth settings'}</summary><div className="dt-settings"><label>{panelT("Demand (Mbps)")}<input type="number" min="1" max="1000000" value={demand} onChange={e=>{setDemand(e.target.value);clearSearch()}}/></label><label>{panelT("Per cable (Mbps)")}<input type="number" min="1" max="1000000" value={perLink} onChange={e=>{setPerLink(e.target.value);clearSearch()}}/></label><button type="button" disabled={!valid||!dirty} onClick={apply}>{panelT("Apply assumptions")}</button></div>
    </details>{panelT(dirty&&<p className="dt-note">{panelT("Displaying applied values: ")}{panelT(num(settings.demand))}{panelT(" Mbps demand / ")}{panelT(num(settings.perLink))}{panelT(" Mbps per cable.")}</p>)}
    <div className="dt-select"><label>{panelT("Physical scenario")}<select value={world.id} onChange={e=>{setWorld(e.target.value);setPlaying(false)}}>{panelT(twin.worlds.map(w=><option key={w.id} value={w.id}>{panelT(worldLabel(w.id))}</option>))}</select></label><label>{panelT("Schedule")}<select value={view} onChange={e=>{setView(e.target.value);setPlaying(false)}}><option value="current">{panelT("Current schedule")}</option>{panelT(twin.proposal&&<option value="proposal">{panelT("Connectivity proposal (before window check)")}</option>)}{panelT(search?.optimized&&<option value="optimized">{panelT("Capacity-verified plan")}</option>)}</select></label></div>
    <div className={'dt-status '+tone(interval.status)}><strong>{panelT(labels[interval.status])}</strong><span>+{panelT(minute)}{panelT(" min · ")}{panelT(num(interval.maxDeliverableMbps))} / {panelT(num(twin.demand))} Mbps</span></div>
    <Network twin={twin} world={world} interval={interval} jobs={model.jobs} minute={minute} lang={lang}/>
    <div className="dt-capacity"><div><small>{panelT("Demand (Mbps)")}</small><strong>{panelT(num(twin.demand))}</strong></div><div><small>{panelT("Maximum deliverable (Mbps)")}</small><strong>{panelT(num(interval.maxDeliverableMbps))}</strong></div><div><small>{panelT("Capacity shortfall (Mbps)")}</small><strong>{panelT(interval.maxDeliverableMbps==null?'Unknown':num(Math.max(0,twin.demand-interval.maxDeliverableMbps)))}</strong></div></div>
    <div className="dt-replay"><strong>{panelT("Timeline · +")}{panelT(minute)}{panelT(" min")}</strong><div className="dt-intervals">{panelT(scenario.intervals.map(i=><button key={i.startMin} type="button" className={tone(i.status)} style={{width:100*(i.endMin-i.startMin)/h+'%'}} title={panelT(i.startMin+'–'+i.endMin+' min: '+labels[i.status])} aria-label={lang==='tr'?i.startMin+'–'+i.endMin+' dk: '+panelT(labels[i.status]):i.startMin+' to '+i.endMin+' minutes, '+labels[i.status]} onClick={()=>{setMinute(i.startMin);setPlaying(false)}}/>))}<i style={{left:100*minute/h+'%'}}/></div>
    <div className="dt-player"><button type="button" onClick={()=>{setMinute(0);setPlaying(false)}}>{panelT("Restart")}</button><button type="button" onClick={()=>{if(minute>=h-1)setMinute(0);setPlaying(!playing)}}>{panelT(playing?'Pause':'Play')}</button><input type="range" aria-label={panelT("Simulation minute")} min="0" max={h-1} value={minute} onChange={e=>{setMinute(Number(e.target.value));setPlaying(false)}}/></div>
    <p className="dt-note">{panelT("Active jobs: ")}{panelT(interval.activeJobIds.map(jobName).join(', ')||'none')}{panelT(" · No-route: ")}{panelT(scenario.outageMin)}{panelT(" min · Shortfall: ")}{panelT(scenario.shortfallMin)}{panelT(" min · Insufficient evidence: ")}{panelT(scenario.intervals.filter(i=>i.status==='INSUFFICIENT_EVIDENCE').reduce((n,i)=>n+i.endMin-i.startMin,0))}{panelT(" min.")}</p></div>
    <div className="dt-opt"><div><h3>{panelT("Optimize connectivity + capacity")}</h3><p>{panelT("Find up to two permitted job shifts with the least total delay, subject to the common latest finish below.")}</p></div><button type="button" disabled={dirty||!validWindow} onClick={optimize}>{panelT("Find verified plan")}</button></div>
    <div className="dt-window"><label>{panelT("Common maintenance window end (min from model start)")}<input type="number" min="1" max={h} value={windowEnd} onChange={e=>{setWindowEnd(e.target.value);clearSearch()}}/></label><span>{panelT(validWindow?'All modeled jobs must finish by +'+windowEnd+' min.':'Enter a whole minute from 1 to '+h+'.')}</span><small>{panelT("Applies to this optimizer only. The original connectivity proposal and Jira actions have not been checked against this new cutoff. Not a saved CAB policy.")}</small></div>
    {panelT(error&&<p role="alert" className="warning">{panelT(error)}</p>)}
    {panelT(search&&<div className={'dt-result '+(search.optimized?'ok':'warn')} role="status"><strong>{panelT(statuses[search.search.searchStatus]||search.search.searchStatus)}</strong><p>{panelT("Latest finish: +")}{panelT(windowEnd)}{panelT(" min · ")}{panelT(search.search.candidatesChecked)}{panelT(" schedules checked · worst modeled at-risk minutes: ")}{panelT(riskBefore==null?'unknown':riskBefore)} → {panelT(riskAfter==null?'not resolved':riskAfter)}</p>{panelT(search.search.outsideJobIds?.length>0&&<p>{panelT("Jobs already outside the window: ")}{panelT(search.search.outsideJobIds.map(jobName).join(', '))}{panelT(". Correct the input schedule or the window.")}</p>)}{panelT(search.search.plan?.moves.map(m=><p key={m.jobId}><b>{jobName(m.jobId)}</b>: +{panelT(m.oldStartMin)} → +{panelT(m.newStartMin)}{panelT(" min (delay ")}{panelT(m.delayMin)}{panelT(" min)")}</p>))}{panelT(search.optimized&&<p>{panelT("Total delay: ")}{panelT(search.search.plan.totalDelayMin)}{panelT(" min · modeled delay cost: ")}{panelT(search.search.plan.totalDelayCost??'Unknown')} {lang==='tr'&&data.currency==='TRY'?'TL':data.currency}{panelT(". Preview only; does not authorize a Jira update.")}</p>)}</div>)}
    <p className="dt-note">{panelT("Single-service splittable-flow model. No live telemetry, routing convergence, simultaneous traffic guarantee, or maintenance approval.")}</p>
  </section>
}

