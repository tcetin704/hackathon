import {usePanelTranslation} from './PanelLanguage';
import DigitalTwin from './DigitalTwin';
import {maintenanceLabel} from './demo-labels.mjs';
import React, {useEffect,useState,useRef} from 'react';
import {invoke} from '@forge/bridge';
import demoInput from '../../../src/shared/fixtures/demo-input.json';
import {analyzeMaintenance} from '../../../src/engine/index.ts';
import {createRiskWorkspace} from '../../../src/workspace-model.mjs';
import {buildGuidedDemo} from '../../../src/guided-demo.mjs';
import './RiskWorkspace.css';

const locale={
  en:{title:'Maintenance risk overview',subtitle:'Understand the conflict before changing the schedule.',current:'Current Jira schedule',sample:'Sample scenario',analyze:'Analyze current issue',runSample:'Run sample analysis',refresh:'Run again',loading:'Analyzing…',empty:'Select an analysis to see the maintenance conflicts, affected routes and proposed schedule.',source:'Data source',jira:'Jira maintenance records · synthetic network topology',demo:'Synthetic maintenance and topology',readOnly:'Read-only simulation. No changes to Jira. Not maintenance approval or live network safety.',max:'Maximum modeled outage',after:'After proposed change',delay:'Proposed delay',noProposal:'No verified proposal',timeline:'Maintenance timeline',minute:'Inspect minute',world:'Physical scenario',original:'Current schedule',proposed:'Proposed schedule',outage:'Modeled outage',healthy:'Route available',failed:'Route affected',why:'Why is there a risk?',cause:'Minimum set of overlapping jobs causing the outage',active:'Active jobs',none:'None',routes:'Routes at selected time',min:'min',insight:'Decision',newStart:'New start',oldStart:'Original start',cost:'Modeled delay cost',question:'Evidence to verify',verifyCost:'Verification cost',noChange:'No schedule change is required by this connectivity model.',noPlan:'No verified shift was found in the supplied connectivity model.',unknown:'Unknown',notTested:'Not calculated',assumptions:'Evidence and assumptions',safe:'No outage in model',risk:'Outage in all modeled scenarios',potential:'Outage in some modeled scenarios',insufficient:'Insufficient evidence',noOutage:'No modeled outage in this interval.',sourceClock:'Model start',compare:'Compare outage duration',context:'Independent routes',shared:'Routes A and C share a segment',reason:'This route depends on',modelOnly:'Connectivity summary plus capacity simulation below (assumed bandwidth).',setup:'Configure your site in Jira actions before analyzing live records.',revision:'Saved revision',stale:'Stale evidence',evidenceNone:'No unresolved verification question.',first:'Choose scenario',witness:'Minimum witness',status:'Analysis status'},
  tr:{title:'Bakım risk özeti',subtitle:'Takvimi değiştirmeden önce çakışmayı ve nedenini görün.',current:'Jira bakım takvimi',sample:'Örnek senaryo',analyze:'Mevcut bileti analiz et',runSample:'Örnek analizi çalıştır',refresh:'Tekrar analiz et',loading:'Analiz ediliyor…',empty:'Bakım çakışmalarını, etkilenen rotaları ve önerilen takvimi görmek için analiz çalıştırın.',source:'Veri kaynağı',jira:'Jira bakım kayıtları · sentetik ağ topolojisi',demo:'Sentetik bakım kayıtları ve topoloji',readOnly:'Salt okunur simülasyon. Jira değişmez. Bakım onayı veya gerçek ağ güvenliği garantisi değildir.',max:'En yüksek modellenen kesinti',after:'Öneriden sonraki kesinti',delay:'Önerilen gecikme',noProposal:'Doğrulanmış öneri yok',timeline:'Bakım zaman çizelgesi',minute:'İncelenen dakika',world:'Fiziksel ağ senaryosu',original:'Mevcut takvim',proposed:'Önerilen takvim',outage:'Modellenen kesinti',healthy:'Rota kullanılabilir',failed:'Rota etkileniyor',why:'Risk neden oluşuyor?',cause:'Kesintiye neden olan en küçük eş zamanlı iş kümesi',active:'Aktif işler',none:'Yok',routes:'Seçili dakikada rotalar',min:'dk',insight:'Öneri',newStart:'Yeni başlangıç',oldStart:'Eski başlangıç',cost:'Modellenen gecikme maliyeti',question:'Doğrulanacak kanıt',verifyCost:'Doğrulama maliyeti',noChange:'Bu bağlantı modeli takvim değişikliği gerektirmiyor.',noPlan:'Verilen bağlantı modelinde doğrulanmış bir kaydırma bulunmadı.',unknown:'Bilinmiyor',notTested:'Hesaplanmadı',assumptions:'Kanıtlar ve varsayımlar',safe:'Modelde kesinti yok',risk:'Tüm senaryolarda kesinti',potential:'Bazı senaryolarda kesinti',insufficient:'Yetersiz kanıt',noOutage:'Bu zaman aralığında modellenen kesinti yok.',sourceClock:'Model başlangıcı',compare:'Kesinti süresini karşılaştır',context:'Bağımsız rotalar',shared:'A ve C ortak segment kullanıyor',reason:'Rotanın bağımlı olduğu kaynaklar',modelOnly:'Bağlantı özeti ve aşağıda varsayımsal kapasite simülasyonu.',setup:'Gerçek Jira kayıtlarını analiz etmek için Jira işlemlerinden siteyi yapılandırın.',revision:'Kayıtlı revizyon',stale:'Güncel olmayan kanıt',evidenceNone:'Açık doğrulama sorusu yok.',first:'Senaryo seç',witness:'En küçük neden kümesi',status:'Analiz durumu'}
};
const statusTone={SAFE_IN_MODEL:'ok',CONFIRMED_OUTAGE:'danger',POTENTIAL_OUTAGE:'caution',INSUFFICIENT_EVIDENCE:'caution'};
const statusName={SAFE_IN_MODEL:'safe',CONFIRMED_OUTAGE:'risk',POTENTIAL_OUTAGE:'potential',INSUFFICIENT_EVIDENCE:'insufficient'};
const number=(n,lang)=>n==null?'—':Number(n).toLocaleString(lang==='tr'?'tr-TR':'en-US');
const worldName=(id,t)=>id==='independent'?t.context:id==='shared-ac'?t.shared:id;
function maxOutage(r){return Math.max(0,...r.scenarios.map(s=>s.outageMin));}
function Money({value,currency,lang,t}){return value==null?t.unknown:number(value,lang)+' '+(lang==='tr'&&currency==='TRY'?'TL':currency);}
function Timeline({data,world,variant,minute,setMinute,t,lang}){
  const panelT=usePanelTranslation();
  const result=variant==='proposed'?data.proposal:data.current;
  const jobs=variant==='proposed'?data.proposal.jobs:data.jobs;
  const scenario=result.scenarios.find(s=>s.scenarioId===world);
  const h=data.horizonMin;
  const percent=n=>100*n/h+'%';
  return <div className="rw-chart">
    <div className="rw-chart-head"><strong>{panelT(t.timeline)}</strong><span>{panelT(t.sourceClock)}: {panelT(data.horizonStart)}</span></div>
    <div className="rw-time-axis"><span/> <div>{panelT([0,0.25,0.5,0.75,1].map(n=><span key={n}>{panelT(Math.round(n*h))}</span>))}</div></div>
    {panelT(jobs.map(job=><div className="rw-track" key={job.id}>
      <div className="rw-track-label"><b>{maintenanceLabel(job,lang)}</b><small>{panelT(job.issueKey)}</small></div>
      <div className="rw-track-line"><div className={'rw-job '+(variant==='proposed'&&data.proposal.jobId===job.id?'rw-moved':'')} style={{left:percent(job.startMin),width:percent(job.durationMin)}} title={panelT(job.id+' '+job.startMin+'–'+(job.startMin+job.durationMin)+' '+t.min)}>{panelT(job.startMin)}–{panelT(job.startMin+job.durationMin)}</div><i className="rw-cursor" style={{left:percent(minute)}}/></div>
    </div>))}
    <div className="rw-track"><div className="rw-track-label"><b>{panelT(t.outage)}</b></div><div className="rw-track-line rw-risk-line">
      {panelT(scenario.outages.map((o,i)=><button type="button" key={i} title={panelT(o.startMin+'–'+o.endMin+' '+t.min)} aria-label={panelT(t.outage+' '+o.startMin+'–'+o.endMin)} className="rw-outage" style={{left:percent(o.startMin),width:percent(o.endMin-o.startMin)}} onClick={()=>setMinute(o.startMin)}/>))}
      <i className="rw-cursor" style={{left:percent(minute)}}/>
    </div></div>
    <label className="rw-slider">{panelT(t.minute)}: <strong>+{panelT(minute)} {panelT(t.min)}</strong><input type="range" min="0" max={h-1} value={minute} onChange={e=>setMinute(Number(e.target.value))}/></label>
    <div className="rw-legend"><span><i className="rw-dot blue"/>{panelT(t.original)}</span>{panelT(data.proposal&&<span><i className="rw-dot teal"/>{panelT(t.proposed)}</span>)}<span><i className="rw-dot red"/>{panelT(t.outage)}</span></div>
  </div>
}
function Overview({data,source,revision,lang,t,onNavigateActions}){
  const panelT=usePanelTranslation();
  const [world,setWorld]=useState(()=>[...data.current.scenarios].sort((a,b)=>b.outageMin-a.outageMin)[0].scenarioId);
  const [variant,setVariant]=useState('original');
  const [minute,setMinute]=useState(()=>[...data.current.scenarios].sort((a,b)=>b.outageMin-a.outageMin)[0].outages[0]?.startMin??0);
  const displayed=variant==='proposed'?data.proposal:data.current;
  const jobs=variant==='proposed'?data.proposal.jobs:data.jobs;
  const scenario=displayed.scenarios.find(s=>s.scenarioId===world);
  const topology=data.topology.find(s=>s.id===world);
  const active=jobs.filter(j=>j.startMin<=minute&&minute<j.startMin+j.durationMin);
  const failureResources=new Set(active.flatMap(j=>j.affectedResourceIds));
  const outage=scenario.outages.find(o=>o.startMin<=minute&&minute<o.endMin);
  const proposal=data.proposal;
  const shiftJob=data.jobs.find(j=>j.id===proposal?.jobId);
  const jobName=id=>maintenanceLabel(data.jobs.find(j=>j.id===id)??id,lang);
  const before=maxOutage(data.current), after=proposal?maxOutage(proposal):null;
  const status=data.current.status;
  const span=Math.max(1,before,after??0);
  const twinRef=useRef(null);
  function changeWorld(id){setWorld(id);const s=displayed.scenarios.find(w=>w.scenarioId===id);setMinute(s.outages[0]?.startMin??0)}
  return <div className="rw-results">
    <div className="rw-source"><span>{panelT(t.source)}: <b>{panelT(source==='jira'?t.jira:t.demo)}</b>{panelT(revision!=null?' · '+t.revision+' '+revision:'')}</span><span>{panelT(t.modelOnly)}</span></div>
    <div className={'rw-state '+(!data.coverageComplete?'caution':statusTone[status]||'caution')}><span className="rw-state-icon" aria-hidden="true">{panelT(status==='SAFE_IN_MODEL'?'✓':'!')}</span><div><small>{panelT(lang==='tr'?'Mevcut takvimin analiz durumu':'Current schedule analysis status')}</small><strong>{panelT(!data.coverageComplete?'Incomplete topology coverage · risk not fully known':t[statusName[status]]||status)}</strong></div></div>
    <div className="rw-kpis">
      <div><small>{panelT("Worst outage in evaluated scenarios")}</small><strong className={before?'rw-red':'rw-green'}>{panelT(number(before,lang))} <em>{panelT(t.min)}</em></strong></div>
      <div><small>{panelT("After connectivity proposal")}</small><strong className={proposal?'rw-green':''}>{panelT(after==null?'—':number(after,lang))} {panelT(after!=null&&<em>{panelT(t.min)}</em>)}</strong></div>
      <div><small>{panelT(t.delay)}</small><strong>{panelT(proposal?number(proposal.delayMin,lang):'—')} {panelT(proposal&&<em>{panelT(t.min)}</em>)}</strong></div>
    </div>
    <section className="rw-card rw-decision-path">
      <h3>{panelT("What should I do next?")}</h3>
      <p>{panelT(!data.coverageComplete||status==='INSUFFICIENT_EVIDENCE'?'Topology coverage is incomplete. Collect missing evidence before making a decision; a verified change is not available.':status==='SAFE_IN_MODEL'?'No connectivity outage in these simulated scenarios. Check available bandwidth and evidence before proceeding.':proposal?'Overlapping maintenance can disconnect the service. The connectivity model suggests moving '+jobName(proposal.jobId)+' by '+proposal.delayMin+' minutes.':'Overlapping maintenance can disconnect the service; no verified connectivity shift was found.')}</p>
      {panelT(data.question&&<small>{panelT("Evidence to verify: ")}{panelT(data.question.question)}</small>)}
      <div className="rw-next-actions"><button type="button" onClick={()=>twinRef.current?.scrollIntoView({block:'start'})}>{panelT("Check capacity & maintenance window")}</button>{panelT(source==='jira'&&<button className="rw-secondary" type="button" onClick={onNavigateActions}>{panelT("Review Jira actions")}</button>)}</div>
      {panelT(source==='sample'&&<small>{panelT("Practice mode: sample records only. No Jira updates or approvals.")}</small>)}
    </section>
    <section className="rw-card"><h3>{panelT(t.compare)}</h3>{panelT(data.current.scenarios.map(s=>{
      const corrected=proposal?.scenarios.find(w=>w.scenarioId===s.scenarioId);
      return <div className="rw-compare" key={s.scenarioId}><b>{panelT(worldName(s.scenarioId,t))}</b>
        <div className="rw-bar-row"><span>{panelT(t.original)}</span><div className="rw-bar"><i style={{width:100*s.outageMin/span+'%',background:s.outageMin?'#c74445':'#14957b'}}/></div><b>{panelT(s.outageMin)} {panelT(t.min)}</b></div>
        {panelT(corrected&&<div className="rw-bar-row"><span>{panelT(t.proposed)}</span><div className="rw-bar"><i style={{width:100*corrected.outageMin/span+'%',background:'#14957b'}}/></div><b>{panelT(corrected.outageMin)} {panelT(t.min)}</b></div>)}
      </div>}))}</section>
    <div ref={twinRef}><DigitalTwin data={data} guided={source==='sample'} lang={lang}/></div>
    <section className="rw-card">
      <div className="rw-controls"><label>{panelT(t.world)}<select value={world} onChange={e=>changeWorld(e.target.value)}>{panelT(data.topology.map(s=><option value={s.id} key={s.id}>{panelT(worldName(s.id,t))}</option>))}</select></label>
      <div className="rw-toggle" role="group" aria-label={panelT(t.timeline)}><button type="button" aria-pressed={variant==='original'} onClick={()=>setVariant('original')}>{panelT(t.original)}</button><button type="button" disabled={!proposal} aria-pressed={variant==='proposed'} onClick={()=>setVariant('proposed')}>{panelT(t.proposed)}</button></div></div>
      <Timeline data={data} world={world} variant={variant} minute={minute} setMinute={setMinute} t={t} lang={lang}/>
      <div className={'rw-explain '+(outage?'danger':'ok')}><h3>{panelT(t.why)}</h3><p>{panelT(t.active)}: <b>{panelT(active.map(j=>maintenanceLabel(j,lang)).join(', ')||t.none)}</b></p>
        {panelT(outage?<><p>{panelT(t.cause)}: <strong>{panelT(outage.witnessJobIds.map(jobName).join(' + ')||t.unknown)}</strong></p><p>{panelT(t.outage)}: +{panelT(outage.startMin)}–{panelT(outage.endMin)} {panelT(t.min)}</p></>:<p>{panelT(t.noOutage)}</p>)}
      </div>
      <h3>{panelT(t.routes)}</h3><div className="rw-routes">{panelT(topology.paths.map(p=>{const affected=p.resourceIds.filter(r=>failureResources.has(r));return <div key={p.id} className={affected.length?'rw-route bad':'rw-route good'}>
        <span className="rw-route-mark">{panelT(affected.length?'×':'✓')}</span><div><b>{panelT(p.name)}</b><small>{panelT(t.reason)}: {panelT(p.resourceIds.join(', '))}</small></div><strong>{panelT(affected.length?t.failed:t.healthy)}</strong>
      </div>}))}</div>
    </section>
    <section className="rw-card"><h3>{panelT(t.insight)}</h3>
      {panelT(proposal?<div className="rw-recommend"><div><strong>{jobName(proposal.jobId)} · {panelT(shiftJob?.issueKey)}</strong><p>{panelT(t.oldStart)}: +{panelT(proposal.oldStartMin)} {panelT(t.min)} → {panelT(t.newStart)}: +{panelT(proposal.newStartMin)} {panelT(t.min)}</p></div><div><small>{panelT(t.cost)}</small><b><Money value={proposal.delayCost} currency={data.currency} lang={lang} t={t}/></b></div></div>:<p>{panelT(status==='SAFE_IN_MODEL'?t.noChange:t.noPlan)}</p>)}
      {panelT(data.question?<div className="rw-evidence"><h4>{panelT(t.question)}</h4><p>{panelT(lang==='tr'&&data.question.evidenceId==='E-001'?'A ve C rotaları etkilenen fiziksel segmentleri paylaşıyor mu?':data.question.question)}</p><b>{panelT(t.verifyCost)}: <Money value={data.question.verificationCost} currency={data.currency} lang={lang} t={t}/></b></div>:<p>{panelT(t.evidenceNone)}</p>)}
    </section>
    <details className="rw-card rw-assumptions"><summary>{panelT(t.assumptions)}</summary><ul>{panelT(data.evidence.map(e=><li key={e.id}>{panelT(e.title)}: {panelT(lang==='tr'&&e.status==='STALE'?t.stale:e.status)} · {panelT(e.observedAt??t.unknown)}</li>))}{panelT(data.warnings.map((w,i)=><li key={i}>{panelT(w)}</li>))}</ul></details>
    <p className="rw-disclaimer">{panelT(t.readOnly)}</p>
  </div>
}
export default function RiskWorkspace({siteMode,disabled=false,lang='en',revisionSignal=0,onNavigateActions}){
  const panelT=usePanelTranslation();
  const t=locale[lang]??locale.en;
  const [result,setResult]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState(''),[runId,setRunId]=useState(0);
  const request=useRef(0);
  // Refresh the visible result when a configured draft has changed; never apply writes.
  useEffect(()=>{request.current++;setResult(null);setError('');setBusy(false)},[revisionSignal,siteMode]);
  async function run(source,demoCase='conflict'){
    const id=++request.current;
    setBusy(true);setResult(null);setError('');
    try{
      if(source==='jira'){
        const load=await invoke('loadSiteConfigDraft');
        if(!load?.ok||!load.draft?.revision)throw Error(load?.error?.message||t.setup);
        const preview=await invoke('previewSiteConfigDraft',{expectedRevision:load.draft.revision});
        if(!preview?.ok||!preview.preview?.workspace)throw Error(preview?.error?.message||'Detailed preview unavailable. Deploy the matching backend.');
        if(id!==request.current)return;
        setResult({data:preview.preview.workspace,source,revision:preview.revision});
      }else{
        const input=buildGuidedDemo(demoInput,demoCase);
        const initial=analyzeMaintenance(input);
        setResult({data:createRiskWorkspace(input,initial,analyzeMaintenance),source,revision:null,demoCase});
      }
      if(id===request.current)setRunId(v=>v+1);
    }catch(e){if(id===request.current)setError(e instanceof Error?e.message:'Analysis unavailable.');}
    finally{if(id===request.current)setBusy(false);}
  }
  return <section className="rw-workspace">
    <div className="rw-intro"><div><h2>{panelT(t.title)}</h2><p>{panelT(t.subtitle)}</p></div>
      <div className="rw-actions">{panelT(siteMode==='CONFIGURED'&&<button type="button" disabled={busy||disabled} onClick={()=>run('jira')}>{panelT(busy?t.loading:t.analyze)}</button>)}{panelT((result||error||busy)&&<button className={siteMode==='CONFIGURED'?'rw-secondary':''} type="button" disabled={busy||disabled} onClick={()=>run('sample')}>{panelT(result?.source==='sample'?'Restart demo':'Start guided demo')}</button>)}</div></div>
    {panelT(siteMode==='SETUP_REQUIRED'&&<p className="rw-disclaimer">{panelT(t.setup)}</p>)}
    {panelT(busy&&<p role="status" className="rw-empty">{panelT(t.loading)}</p>)}
    {panelT(error&&<p role="alert" className="warning">{panelT(error)}</p>)}
    {panelT(!result&&!busy&&!error&&<div className="rw-demo-welcome">
      <h3>{panelT("Prevent maintenance collisions before they happen")}</h3>
      <p>{panelT("Three maintenance jobs are planned on redundant network routes. See how their overlapping changes can cut the same service, even when each ticket looks harmless on its own.")}</p>
      <ol><li><b>{panelT("Detect")}</b><span>{panelT("Find the outage and the jobs responsible.")}</span></li><li><b>{panelT("Simulate")}</b><span>{panelT("Check bandwidth and a proposed schedule.")}</span></li><li><b>{panelT("Decide")}</b><span>{panelT("Review evidence and maintenance limits.")}</span></li></ol>
      <button type="button" disabled={disabled} onClick={()=>run('sample')}>{panelT("Try the 3-minute demo")}</button>
      <small>{panelT("Bundled sample data · no site setup, custom fields or Jira writes required.")}</small>
    </div>)}
    {panelT(result?.source==='sample'&&<div className="rw-card rw-demo-switch">
      <div><h3>{panelT("Guided demo · practice scenarios")}</h3><small>{panelT("Switch inputs without changing any Jira records.")}</small></div>
      <div className="rw-toggle" role="group" aria-label={panelT("Demo scenario")}><button type="button" aria-pressed={result.demoCase==='conflict'} disabled={busy||disabled} onClick={()=>run('sample','conflict')}>{panelT("Overlapping maintenance")}</button><button type="button" aria-pressed={result.demoCase==='resolved'} disabled={busy||disabled} onClick={()=>run('sample','resolved')}>{panelT("Rescheduled maintenance")}</button><button type="button" aria-pressed={result.demoCase==='unknown'} disabled={busy||disabled} onClick={()=>run('sample','unknown')}>{panelT("Missing evidence")}</button></div>
    </div>)}
    {panelT(result&&<Overview key={runId} {...result} lang={lang} t={t} onNavigateActions={onNavigateActions}/>)}
  </section>;
}

