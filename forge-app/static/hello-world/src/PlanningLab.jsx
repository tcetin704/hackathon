import {usePanelTranslation,PanelLanguageContext} from './PanelLanguage';
import React, { useState, useEffect,useContext } from 'react';
import {maintenanceLabel} from './demo-labels.mjs';
import fixture from '../../../src/engine/fixtures/netbox-inventory-demo.json';
import { comparePlans, optimizePlanner, defaults, demoModel, importedModel, readExport } from '../../../src/engine/planning.mjs';
import './PlanningLab.css';

const demo = demoModel(fixture);
const labels = {
  FEASIBLE_IN_MODEL: 'Within capacity', NO_ROUTE_IN_MODEL: 'No route',
  CAPACITY_SHORTFALL_IN_MODEL: 'Overloaded', INSUFFICIENT_EVIDENCE: 'Unknown'
};
const show = v => v == null ? 'Unknown' : v.toLocaleString('en-US');
const money = v => v == null ? 'Unknown' : '$' + show(v);
const worldLabel = id => id === 'base' ? 'Imported routes' :
  id.endsWith('=yes') ? 'A and C share a duct' : 'Independent routes';
function NumberField({ title, value, change, min = 0, max }) {
  const panelT=usePanelTranslation();
  return <label>{panelT(title)}<input type="number" value={value} min={min} max={max} required
    onChange={e => change(e.target.value === '' ? '' : Number(e.target.value))}/></label>;
}
function Pick({ title, value, options, change, empty }) {
  const panelT=usePanelTranslation();
  return <label>{panelT(title)}<select value={value} onChange={e => change(e.target.value)}>
    {panelT(empty && <option value="">{panelT(empty)}</option>)}
    {panelT(options.map(([v, label]) => <option key={v} value={v}>{panelT(label)}</option>))}
  </select></label>;
}

function Replay({ result, Topology }) {
  const panelT=usePanelTranslation();
  const [planIndex, setPlan] = useState(0);
  const [worldIndex, setWorld] = useState(0);
  const [minute, setMinute] = useState(45);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    if (minute >= 239) { setRunning(false); return; }
    const timer = setTimeout(() => setMinute(m => Math.min(239, m + 1)), 125);
    return () => clearTimeout(timer);
  }, [running, minute]);
  const { graph, plans, scenarios } = result;
  const current = plans[planIndex];
  const world = current.worlds[worldIndex];
  const interval = world.intervals.find(i => i.startMin <= minute && minute < i.endMin);
  const sla = world.sla;
  const paths = scenarios[worldIndex].paths;
  const flow = new Map(interval.exampleFlows.map(f => [f.linkId, f.flowMbps]));
  const surviving = new Set(paths.filter(path => interval.survivingPathIds.includes(path.id))
    .flatMap(p => p.resourceIds));
  return <div className="cw-section">
    <h3>{panelT("Plan comparison")}</h3>
    <p>{panelT("Each column shows its highest value across the modeled topologies. Credits are illustrative, in USD.")}</p>
    <div className="cw-table-wrap"><table><thead><tr>
      <th>{panelT("Schedule")}</th><th>{panelT("No route (min)")}</th><th>{panelT("Overload (min)")}</th><th>{panelT("Service credit")}</th>
    </tr></thead><tbody>{panelT(plans.map((p, i) => <tr key={p.title} className={i === planIndex ? 'rg-selected' : ''}>
      <td><button type="button" aria-pressed={i === planIndex} onClick={() => setPlan(i)}>{panelT(p.title)}</button></td>
      <td>{panelT(p.maxOutage)}</td><td>{panelT(show(p.maxDegraded))}</td><td>{panelT(money(p.worstCredit))}</td>
    </tr>))}</tbody></table></div>
    {panelT(!result.assessment.coverageComplete && <p role="status" className="warning">{panelT("Incomplete evidence. No-route times describe only the supplied graph. SLA estimates withheld.")}{panelT(' ')}{panelT([...new Set(result.assessment.findings.map(f => f.code))].join(', '))}</p>)}
    <h3>{panelT("Digital twin replay · ")}{panelT(current.title)}</h3>
    <div className="cw-controls">
      <Pick title={panelT("Physical topology")} value={worldIndex} change={v => setWorld(Number(v))}
        options={scenarios.map((s, i) => [i, worldLabel(s.id)])}/>
    </div>
    <div className="rg-legend">{panelT(Object.entries(labels).map(([status, name]) =>
      <span key={status}><i className={status}/>{panelT(name)}</span>))}</div>
    {panelT(plans.map((plan, i) => <div className="rg-track" key={plan.title}>
      <strong>{panelT(plan.title)}</strong><div className="rg-line">
        {panelT(plan.worlds[worldIndex].intervals.map(x => {
          const description = panelT(plan.title) + ' · ' + x.startMin + '–' + x.endMin + panelT(' min') + ' · ' + panelT(labels[x.status]);
          return <button type="button" key={x.startMin} className={x.status} aria-label={description}
            title={description} style={{width: (x.endMin - x.startMin) / 2.4 + '%'}}
            onClick={() => {setPlan(i);setMinute(x.startMin);setRunning(false);}}/>;
        }))}
        <span style={{left: minute / 2.4 + '%'}}/>
      </div>
    </div>))}
    <div className="rg-player">
      <button type="button" onClick={() => {if (minute >= 239) setMinute(0);setRunning(!running);}}>
        {panelT(running ? 'Pause' : 'Play')}</button>
      <input aria-label={panelT("Simulation minute")} type="range" min="0" max="239" value={minute}
        onChange={e => {setMinute(Number(e.target.value));setRunning(false);}}/>
      <strong>+{panelT(minute)}{panelT(" min")}</strong>
    </div>
    <p className="cw-status">{panelT(labels[interval.status])} · {panelT(show(interval.maxDeliverableMbps))}{panelT(" Mbps modeled")}{panelT(' / ')}{panelT(show(interval.demandMbps))}{panelT(" Mbps requested")}</p>
    <p>{panelT("Active work or fault · ")}{(interval.activeJobIds.length?interval.activeJobIds.map(id=>panelT(id)).join(', '):panelT('None'))} · {panelT(interval.survivingPathIds.length)}{panelT(" of ")}{panelT(paths.length)}{panelT(" routes available")}</p>
    {panelT(graph.nodes.length <= 6 && graph.links.length <= 10 &&
      <Topology key={planIndex + ':' + worldIndex} graph={{...graph, scenarios}} scenario={world} interval={interval}/>)}
    <details open={graph.nodes.length > 6 || graph.links.length > 10}>
      <summary>{panelT("Link status and example flow")}</summary>
      <div className="cw-table-wrap"><table><thead><tr><th>{panelT("Cable")}</th><th>{panelT("Endpoints")}</th><th>{panelT("On live route")}</th><th>Mbps</th></tr></thead>
      <tbody>{panelT(graph.links.map(l => <tr key={l.id}><td>{panelT(l.id)}</td><td>{panelT(l.from)} ↔ {panelT(l.to)}</td>
        <td>{panelT(surviving.has('link:' + l.id) ? 'Yes' : 'No')}</td><td>{panelT(show(flow.get(l.id) ?? 0))}</td></tr>))}</tbody></table></div>
    </details>
    <h3>{panelT("SLA impact · ")}{panelT(worldLabel(world.scenarioId))}</h3>
    <div className="cw-metrics">{panelT([
      ['Customer outage minutes', show(sla?.customerOutageMin)], ['Minutes over allowance', show(sla?.excessMin)],
      ['Modeled service credit', money(sla?.credit)]
    ].map(([name, value]) => <div className="cw-metric" key={name}><span>{panelT(name)}</span><strong>{panelT(value)}</strong></div>))}</div>
    <p>{panelT("Customer minutes assume every customer loses service during a full outage. Credit is capped and charged once per service.")}</p>
    <p>{panelT("Single-service flow simulation. Routing protocols, actual traffic and contractual exclusions are outside this model.")}</p>
  </div>;
}

export default function PlanningLab({ disabled, Topology }) {
  const lang=useContext(PanelLanguageContext);
  const tr=lang==='tr',t=(en,tt)=>tr?tt:en;
  const panelT=usePanelTranslation();
  // React 16 does not batch asynchronous file reads. Publish both fields atomically.
  const [source, setSource] = useState(null);
  const snapshot = source?.snapshot;
  const selection = source?.selection;
  function setSelection(next) { setSource({snapshot, selection:next}); }
  const [settings, setSettings] = useState(defaults);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [optimization,setOptimization]=useState(null);
  const [reading, setReading] = useState(false);
  const inventory = snapshot || demo.snapshot;
  const demoNames={'nb-device-1':'Hizmet giriş noktası','nb-device-2':'A rotası yönlendiricisi','nb-device-3':'B rotası yönlendiricisi','nb-device-4':'C rotası yönlendiricisi','nb-device-5':'Merkez ağ geçidi'};
  const name=id=>!snapshot&&tr&&demoNames[id]?demoNames[id]:inventory.nodes.find(n=>n.id===id)?.name??id;
  const nodes = inventory.nodes.map(n => [n.id, name(n.id)]);
  const choices = [...inventory.links.map((l,i) => ['link:' + l.id, t('Connection ','Bağlantı ')+(i+1)+' · '+name(l.from)+' ↔ '+name(l.to)]),
    ...[...new Set(inventory.links.flatMap(l => l.resourceIds))].map(r => [r,!snapshot&&/^R-[ABC]$/.test(r)?t('Route '+r.slice(2)+' physical resource',r.slice(2)+' rotasının fiziksel kaynağı'):t('Shared physical resource · ','Ortak fiziksel kaynak · ')+r])];
  function clear() {setResult(null);setError('');setOptimization(null);}
  function update(key, value) {clear();setSettings({...settings, [key]: value});}
  function choose(key, value) {clear();setSelection({...selection, [key]: value, attested: false});}
  function reset() {clear();setSource(null);setSettings(defaults);}
  function loadCase(kind){
    const next={...defaults,...(kind==='capacity'?{demand:15000}:kind==='fault'?{failure:'link:nb-cable-4',failureStart:45,failureDuration:30}:{})};
    clear();setSource(null);setSettings(next);
    try {setResult(comparePlans(demo,next));} catch(err){setError(err.message||'Unable to compare plans.');}
  }
  async function loadFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    reset();setReading(true);
    try {
      if (file.size > 512000) throw new Error();
      const next = readExport(await file.text());
      const first = next.links[0];
      setSource({snapshot:next, selection:{
        from:first.from, to:first.to, resources:['link:' + first.id, '', ''], attested:false
      }});
    } catch {setError('Cannot open export. Use a valid .routeguard.json file up to 512 KB. Demo selected.');}
    finally {setReading(false);}
  }
  function run(e) {
    e.preventDefault();clear();
    try {setResult(comparePlans(snapshot ? importedModel(snapshot, selection) : demo, settings));}
    catch (err) {setError(err.message || 'Unable to compare plans.');}
  }
  function optimize(){
    clear();
    try{
      const r=optimizePlanner(snapshot ? importedModel(snapshot, selection) : demo,settings);
      setOptimization(r.search);
      if(r.comparison){setSettings({...settings,planB:r.delays});setResult(r.comparison);}
    }catch(err){setError(err.message||'Unable to optimize.');}
  }
  const field = (key, title, max, min = 0) => <NumberField title={panelT(title)} value={settings[key]} min={min} max={max}
    change={v => update(key, v)}/>;
  return <section className="panel cw-advanced rg-lab">
    <section className="pu-hero"><div><h2>{t('Compare maintenance alternatives','Bakım alternatiflerini karşılaştır')}</h2><p>{t('Try a ready example or optionally load your own inventory.','Hazır bir vakayı deneyin veya isterseniz kendi envanterinizi yükleyin.')}</p></div></section>
    <p>{panelT("Compare three schedules over four hours. Times are minutes from the start of the simulation.")}</p>
    <form onSubmit={run}><fieldset disabled={disabled || reading}>
      <h3>{t('Choose a ready case','Hazır bir vaka seçin')}</h3><div className="pu-presets">{[['overlap',t('Overlapping maintenance','Çakışan bakımlar'),t('Compare original and delayed work','Mevcut plan ve ertelemeleri karşılaştır')],['capacity',t('High traffic','Yüksek trafik'),t('15,000 Mbps demand','15.000 Mbps trafik talebi')],['fault',t('Unexpected cable fault','Beklenmedik kablo arızası'),t('An extra failure during maintenance','Bakım sırasında ek bağlantı arızası')]].map(([id,title,desc])=><button key={id} type="button" onClick={()=>loadCase(id)}><b>{title}</b><small>{desc}</small><small>{t('Load and compare','Yükle ve karşılaştır')}</small></button>)}</div>
      <p>{t('No file or setup is required. Selecting a ready case replaces any currently loaded local inventory.','Dosya veya kurulum gerekmez. Hazır vaka seçmek mevcut yerel envanterin yerine örneği yükler.')}</p>
      <div className="rg-source">
        <strong>{panelT(snapshot ? 'NetBox export' : 'Synthetic demo')} · {panelT(inventory.nodes.length)}{panelT(" devices · ")}{panelT(inventory.links.length)}{panelT(" cables")}</strong>
        {panelT(snapshot && <p>{panelT("Captured ")}{panelT(snapshot.capturedAt)} · {panelT(snapshot.sourceComplete ? 'All records supported' : 'Some records unsupported')}</p>)}
        <details><summary>{t('Optional: load your own NetBox inventory','İsteğe bağlı: kendi NetBox envanterini yükle')}</summary>
        <p>{t('NetBox is a network inventory system. If you have no inventory file, use the ready cases above.','NetBox ağ cihazlarının ve bağlantılarının kayıtlı olduğu bir envanter sistemidir. Dosyanız yoksa yukarıdaki hazır vakaları kullanın.')}</p>
        <label>{panelT("Open local NetBox export")}<input type="file" accept=".json" onChange={loadFile}/></label>
        <p>{panelT("Run netbox-export.mjs locally. Files stay in this browser. Never enter an API token here.")}</p></details>
      </div>
      {panelT(snapshot && <>
        <div className="cw-controls">{panelT(['from','to'].map(k => <Pick key={k} title={panelT(k === 'from' ? 'Source' : 'Destination')}
          value={selection[k]} options={nodes} change={v => choose(k,v)}/>))}</div>
        <label className="rg-check"><input type="checkbox" checked={selection.attested}
          onChange={e => {clear();setSelection({...selection,attested:e.target.checked});}}/>{panelT("I have reviewed coverage of all routes and shared risks for this service.")}</label>
      </>)}
      <h3>{t('Traffic and link bandwidth','Trafik ve bağlantı kapasitesi')}</h3><p>{t('Demand is the amount of traffic that must reach the destination. Link capacity sets the assumed maximum for each cable.','Talep, hedefe ulaşması gereken trafik miktarıdır. Bağlantı kapasitesi, her kablonun varsayılan taşıma sınırıdır.')}</p>
      <div className="cw-controls">{panelT(field('demand','Demand (Mbps)',1000000,1))}
        {panelT(field('perLink','Assumed Mbps per cable',1000000,1))}</div>
      <h3>{panelT("What-if schedules")}</h3><div className="pu-flow"><span>{t('Original: current times','Mevcut: başlangıç saatleri')}</span><span>{t('Plan A: your first alternative','Plan A: ilk alternatif')}</span><span>{t('Plan B: your second alternative or optimized plan','Plan B: ikinci alternatif veya optimizasyon')}</span></div>
      <p>{panelT("Each job lasts 60 minutes. Choose how long to postpone it in each plan.")}</p>
      {panelT([0,1,2].map(i => <div className="cw-controls rg-job" key={i}>
        {panelT(snapshot ? <Pick title={panelT('J10' + (i+1) + ' · starts +' + [0,30,45][i] + ' min')} options={choices}
          empty={i ? 'Unused' : undefined} value={selection.resources[i]}
          change={v => choose('resources', selection.resources.map((r,j) => i === j ? v : r))}/> :
          <strong>{maintenanceLabel(fixture.plan.jobs[i],lang)}<small>{panelT("Starts +")}{panelT([0,30,45][i])}{panelT(" min")}</small></strong>)}
        {panelT(['planA','planB'].map((k,j) => <Pick key={k} title={lang==='tr'?(j?'Alternatif B · erteleme':'Alternatif A · erteleme'):(j?'Plan B · delay':'Plan A · delay')} value={settings[k][i]}
          options={[0,15,30,45,60,75,90].map(n => [n,'+' + n + ' min'])}
          change={v => update(k, settings[k].map((d,idx) => idx === i ? Number(v) : d))}/>))}
      </div>))}
      <details><summary>{t('Optional: simulate an extra connection failure','İsteğe bağlı: ek bağlantı arızasını simüle et')}</summary><p>{t('Choose a cable or physical resource that fails unexpectedly. The same extra fault is used for all three plans.','Beklenmedik şekilde devre dışı kalacak bağlantıyı veya fiziksel kaynağı seçin. Bu ek arıza üç plana da aynı şekilde uygulanır.')}</p><div className="cw-controls"><Pick title={panelT("Additional fault across all plans")} value={settings.failure}
        empty="No additional fault" options={choices} change={v => update('failure', v)}/>
        {panelT(settings.failure && <>{panelT(field('failureStart','From minute',239))}
          {panelT(field('failureDuration','Duration (min)',240 - settings.failureStart,1))}</>)}
      </div>
      </details><details><summary>{t('Optional: service agreement (SLA) compensation','İsteğe bağlı: hizmet sözleşmesi (SLA) tazminatı')}</summary><p>{t('SLA is a service-level agreement. These illustrative USD fields only estimate contractual credits for downtime beyond the allowed minutes, not total incident cost. The customer number is used for customer-minutes; it does not multiply the credit.','SLA, hizmet seviyesi sözleşmesidir. Bu örnek USD alanları izin verilen süreyi aşan kesintiler için sözleşmesel tazminatı tahmin eder; toplam kesinti maliyeti değildir. Müşteri sayısı müşteri-dakika hesabında kullanılır, tazminatı çarpmaz.')}</p>
        <div className="cw-controls">{panelT(field('allowance','Remaining allowance (min)',100000))}
          {panelT(field('rate','USD per excess minute',10000000))}{panelT(field('cap','Remaining credit cap (USD)',1000000000))}
          {panelT(field('customers','Service customers',10000000,1))}</div>
        <label className="rg-check"><input type="checkbox" checked={settings.countDegraded}
          onChange={e => update('countDegraded',e.target.checked)}/>{panelT(" Count overloaded minutes toward the service credit")}</label>
      </details>
      <div className="rg-actions"><button type="submit">{panelT(reading ? 'Reading…' : 'Compare plans')}</button>
        <button type="button" onClick={optimize}>{panelT("Find verified Plan B")}</button>
        <button type="button" onClick={reset}>{panelT("Reset to demo")}</button></div>
    </fieldset></form>
    {panelT(error && <p role="alert" className="warning">{panelT(error)}</p>)}
     {panelT(optimization&&<div role="status" className={optimization.plan?.modelVerified?'cw-status':'warning'}><strong>{panelT(({FEASIBLE_PLAN:'Verified Plan B found',NO_CHANGE_NEEDED:'No delay needed',BASELINE_INFEASIBLE:'Baseline cannot carry demand',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'No feasible plan within limits',SEARCH_LIMIT_REACHED:'Search budget reached — feasibility unknown',INSUFFICIENT_MODEL:'Insufficient evidence'})[optimization.searchStatus]||optimization.searchStatus)}</strong><p>{panelT(optimization.candidatesChecked)}{panelT(" schedules checked. ")}{panelT(optimization.plan?.modelVerified?'Plan B updated in this simulation only.':'No verified plan displayed.')}</p></div>)}
    {panelT(result && <Replay result={result} Topology={Topology}/>)}
  </section>;
}


