import React, { useState, useEffect } from 'react';
import fixture from '../../../src/engine/fixtures/netbox-inventory-demo.json';
import { comparePlans, optimizePlanner, defaults, demoModel, importedModel, readExport } from '../../../src/engine/planning.mjs';
import './PlanningLab.css';

const demo = demoModel(fixture);
const labels = {
  FEASIBLE_IN_MODEL: 'Within capacity', NO_ROUTE_IN_MODEL: 'No route',
  CAPACITY_SHORTFALL_IN_MODEL: 'Overloaded', INSUFFICIENT_EVIDENCE: 'Unknown'
};
const show = v => v == null ? 'Unknown' : v.toLocaleString('en-US');
const money = v => v == null ? 'Unknown' : '₺' + show(v);
const worldLabel = id => id === 'base' ? 'Imported routes' :
  id.endsWith('=yes') ? 'A and C share a duct' : 'Independent routes';
function NumberField({ title, value, change, min = 0, max }) {
  return <label>{title}<input type="number" value={value} min={min} max={max} required
    onChange={e => change(e.target.value === '' ? '' : Number(e.target.value))}/></label>;
}
function Pick({ title, value, options, change, empty }) {
  return <label>{title}<select value={value} onChange={e => change(e.target.value)}>
    {empty && <option value="">{empty}</option>}
    {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
  </select></label>;
}

function Replay({ result, Topology }) {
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
    <h3>Plan comparison</h3>
    <p>Each column shows its highest value across the modeled topologies. Credits are illustrative, in TRY.</p>
    <div className="cw-table-wrap"><table><thead><tr>
      <th>Schedule</th><th>No route (min)</th><th>Overload (min)</th><th>Service credit</th>
    </tr></thead><tbody>{plans.map((p, i) => <tr key={p.title} className={i === planIndex ? 'rg-selected' : ''}>
      <td><button type="button" aria-pressed={i === planIndex} onClick={() => setPlan(i)}>{p.title}</button></td>
      <td>{p.maxOutage}</td><td>{show(p.maxDegraded)}</td><td>{money(p.worstCredit)}</td>
    </tr>)}</tbody></table></div>
    {!result.assessment.coverageComplete && <p role="status" className="warning">
      Incomplete evidence. No-route times describe only the supplied graph. SLA estimates withheld.
      {' '}{[...new Set(result.assessment.findings.map(f => f.code))].join(', ')}</p>}
    <h3>Digital twin replay · {current.title}</h3>
    <div className="cw-controls">
      <Pick title="Physical topology" value={worldIndex} change={v => setWorld(Number(v))}
        options={scenarios.map((s, i) => [i, worldLabel(s.id)])}/>
    </div>
    <div className="rg-legend">{Object.entries(labels).map(([status, name]) =>
      <span key={status}><i className={status}/>{name}</span>)}</div>
    {plans.map((plan, i) => <div className="rg-track" key={plan.title}>
      <strong>{plan.title}</strong><div className="rg-line">
        {plan.worlds[worldIndex].intervals.map(x => {
          const description = plan.title + ' · ' + x.startMin + '–' + x.endMin + ' min · ' + labels[x.status];
          return <button type="button" key={x.startMin} className={x.status} aria-label={description}
            title={description} style={{width: (x.endMin - x.startMin) / 2.4 + '%'}}
            onClick={() => {setPlan(i);setMinute(x.startMin);setRunning(false);}}/>;
        })}
        <span style={{left: minute / 2.4 + '%'}}/>
      </div>
    </div>)}
    <div className="rg-player">
      <button type="button" onClick={() => {if (minute >= 239) setMinute(0);setRunning(!running);}}>
        {running ? 'Pause' : 'Play'}</button>
      <input aria-label="Simulation minute" type="range" min="0" max="239" value={minute}
        onChange={e => {setMinute(Number(e.target.value));setRunning(false);}}/>
      <strong>+{minute} min</strong>
    </div>
    <p className="cw-status">{labels[interval.status]} · {show(interval.maxDeliverableMbps)} Mbps modeled
      {' / '}{show(interval.demandMbps)} Mbps requested</p>
    <p>Active work or fault · {interval.activeJobIds.join(', ') || 'None'} · {interval.survivingPathIds.length} of {paths.length} routes available</p>
    {graph.nodes.length <= 6 && graph.links.length <= 10 &&
      <Topology key={planIndex + ':' + worldIndex} graph={{...graph, scenarios}} scenario={world} interval={interval}/>}
    <details open={graph.nodes.length > 6 || graph.links.length > 10}>
      <summary>Link status and example flow</summary>
      <div className="cw-table-wrap"><table><thead><tr><th>Cable</th><th>Endpoints</th><th>On live route</th><th>Mbps</th></tr></thead>
      <tbody>{graph.links.map(l => <tr key={l.id}><td>{l.id}</td><td>{l.from} ↔ {l.to}</td>
        <td>{surviving.has('link:' + l.id) ? 'Yes' : 'No'}</td><td>{show(flow.get(l.id) ?? 0)}</td></tr>)}</tbody></table></div>
    </details>
    <h3>SLA impact · {worldLabel(world.scenarioId)}</h3>
    <div className="cw-metrics">{[
      ['Customer outage minutes', show(sla?.customerOutageMin)], ['Minutes over allowance', show(sla?.excessMin)],
      ['Modeled service credit', money(sla?.credit)]
    ].map(([name, value]) => <div className="cw-metric" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
    <p>Customer minutes assume every customer loses service during a full outage. Credit is capped and charged once per service.</p>
    <p>Single-service flow simulation. Routing protocols, actual traffic and contractual exclusions are outside this model.</p>
  </div>;
}

export default function PlanningLab({ disabled, Topology }) {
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
  const nodes = inventory.nodes.map(n => [n.id, n.name]);
  const choices = [...inventory.links.map(l => ['link:' + l.id, l.id + ' · ' + l.from + ' ↔ ' + l.to]),
    ...[...new Set(inventory.links.flatMap(l => l.resourceIds))].map(r => [r, 'Shared risk · ' + r])];
  function clear() {setResult(null);setError('');setOptimization(null);}
  function update(key, value) {clear();setSettings({...settings, [key]: value});}
  function choose(key, value) {clear();setSelection({...selection, [key]: value, attested: false});}
  function reset() {clear();setSource(null);setSettings(defaults);}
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
  const field = (key, title, max, min = 0) => <NumberField title={title} value={settings[key]} min={min} max={max}
    change={v => update(key, v)}/>;
  return <section className="panel cw-advanced rg-lab">
    <h2>Maintenance planner</h2>
    <p>Compare three schedules over four hours. Times are minutes from the start of the simulation.</p>
    <form onSubmit={run}><fieldset disabled={disabled || reading}>
      <div className="rg-source">
        <strong>{snapshot ? 'NetBox export' : 'Synthetic demo'} · {inventory.nodes.length} devices · {inventory.links.length} cables</strong>
        {snapshot && <p>Captured {snapshot.capturedAt} · {snapshot.sourceComplete ? 'All records supported' : 'Some records unsupported'}</p>}
        <label>Open local NetBox export<input type="file" accept=".json" onChange={loadFile}/></label>
        <p>Run netbox-export.mjs locally. Files stay in this browser. Never enter an API token here.</p>
      </div>
      {snapshot && <>
        <div className="cw-controls">{['from','to'].map(k => <Pick key={k} title={k === 'from' ? 'Source' : 'Destination'}
          value={selection[k]} options={nodes} change={v => choose(k,v)}/>)}</div>
        <label className="rg-check"><input type="checkbox" checked={selection.attested}
          onChange={e => {clear();setSelection({...selection,attested:e.target.checked});}}/>
          I have reviewed coverage of all routes and shared risks for this service.</label>
      </>}
      <div className="cw-controls">{field('demand','Demand (Mbps)',1000000,1)}
        {field('perLink','Assumed Mbps per cable',1000000,1)}</div>
      <h3>What-if schedules</h3>
      <p>Each job lasts 60 minutes. Choose how long to postpone it in each plan.</p>
      {[0,1,2].map(i => <div className="cw-controls rg-job" key={i}>
        {snapshot ? <Pick title={'J10' + (i+1) + ' · starts +' + [0,30,45][i] + ' min'} options={choices}
          empty={i ? 'Unused' : undefined} value={selection.resources[i]}
          change={v => choose('resources', selection.resources.map((r,j) => i === j ? v : r))}/> :
          <strong>{fixture.plan.jobs[i].id} · {fixture.plan.jobs[i].affectedResourceIds[0]}<small>Starts +{[0,30,45][i]} min</small></strong>}
        {['planA','planB'].map((k,j) => <Pick key={k} title={'Delay ' + (j ? 'B' : 'A')} value={settings[k][i]}
          options={[0,15,30,45,60,75,90].map(n => [n,'+' + n + ' min'])}
          change={v => update(k, settings[k].map((d,idx) => idx === i ? Number(v) : d))}/>)}
      </div>)}
      <div className="cw-controls"><Pick title="Additional fault across all plans" value={settings.failure}
        empty="No additional fault" options={choices} change={v => update('failure', v)}/>
        {settings.failure && <>{field('failureStart','From minute',239)}
          {field('failureDuration','Duration (min)',240 - settings.failureStart,1)}</>}
      </div>
      <details><summary>SLA assumptions · illustrative TRY values</summary>
        <div className="cw-controls">{field('allowance','Remaining allowance (min)',100000)}
          {field('rate','TRY per excess minute',10000000)}{field('cap','Remaining credit cap (TRY)',1000000000)}
          {field('customers','Service customers',10000000,1)}</div>
        <label className="rg-check"><input type="checkbox" checked={settings.countDegraded}
          onChange={e => update('countDegraded',e.target.checked)}/> Count overloaded minutes toward the service credit</label>
      </details>
      <div className="rg-actions"><button type="submit">{reading ? 'Reading…' : 'Compare plans'}</button>
        <button type="button" onClick={optimize}>Find verified Plan B</button>
        <button type="button" onClick={reset}>Reset to demo</button></div>
    </fieldset></form>
    {error && <p role="alert" className="warning">{error}</p>}
     {optimization&&<div role="status" className={optimization.plan?.modelVerified?'cw-status':'warning'}><strong>{({FEASIBLE_PLAN:'Verified Plan B found',NO_CHANGE_NEEDED:'No delay needed',BASELINE_INFEASIBLE:'Baseline cannot carry demand',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'No feasible plan within limits',SEARCH_LIMIT_REACHED:'Search budget reached — feasibility unknown',INSUFFICIENT_MODEL:'Insufficient evidence'})[optimization.searchStatus]||optimization.searchStatus}</strong><p>{optimization.candidatesChecked} schedules checked. {optimization.plan?.modelVerified?'Plan B updated in this simulation only.':'No verified plan displayed.'}</p></div>}
    {result && <Replay result={result} Topology={Topology}/>}
  </section>;
}

