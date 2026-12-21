import CustomPlanner from './CustomPlanner';
import './ProductUpgrade.css';
import {PanelLanguageContext,translatePanelText} from './PanelLanguage';
import QuickJiraActions from './QuickJiraActions';
import BenchmarkSummary from './BenchmarkSummary';
import DemoWorkspace from './DemoWorkspace';
import SiteConfigDraft from './SiteConfigDraft';
import AdvancedAnalysis from './AdvancedAnalysis';
import React, { useEffect, useState } from 'react';
import AnalysisHistory from './AnalysisHistory';
import SaveAnalysisComment from './SaveAnalysisComment';
import TeamworkGraphContext from './TeamworkGraphContext';
import ApplyScheduleProposal from './ApplyScheduleProposal';
import graphDemoInput from '../../../src/engine/fixtures/graph-demo-input.json';
import CheckAssetsInventory from './CheckAssetsInventory';
import CreateConflictLink from './CreateConflictLink';
import CreateVerificationRequest from './CreateVerificationRequest';
import PublishConfluenceReport from './PublishConfluenceReport';
import JiraIssueDetails from './JiraIssueDetails';
import ScheduleOptimization from './ScheduleOptimization';
import VerificationDecision from './VerificationDecision';
import GraphTopology from './GraphTopology';
import * as forgeBridge from '@forge/bridge';
const {invoke}=forgeBridge;
import demoInput from '../../../src/shared/fixtures/demo-input.json';
import './App.css';

function App() {
  const [tab,setTab]=useState('overview');
  const [plannerMode,setPlannerMode]=useState('custom');
  const [wideError,setWideError]=useState('');
  async function openWidePlanner(){
    try{setWideError('');await new forgeBridge.Modal({resource:'main',size:'max',context:{cutWitnessWidePlanner:true,lang,preset:plannerLaunch.kind}}).open();}
    catch{setWideError(t('Could not open the expanded planner. Continue here.','Geniş planlayıcı açılamadı. Burada devam edebilirsiniz.'));}
  }
  const [plannerLaunch,setPlannerLaunch]=useState({kind:'overlap',revision:0});
  const [technicalMode,setTechnicalMode]=useState('');
  const t=(en,tr)=>lang==='tr'?tr:en;
  const [lang,setLang]=useState('en');
  const panelT=value=>translatePanelText(value,lang);
  const [workspaceRevision,setWorkspaceRevision]=useState(0);
  const invalidateWorkspace=()=>setWorkspaceRevision(n=>n+1);
  const [siteMode,setSiteMode]=useState('LOADING');
  const [modeReload,setModeReload]=useState(0);
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scheduleUpdate, setScheduleUpdate] = useState(null);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [linkUpdate, setLinkUpdate] = useState(null);
  const [linkSaving, setLinkSaving] = useState(false);
  const [verificationSaving, setVerificationSaving] = useState(false);
  const [reportSaving, setReportSaving] = useState(false);
  const [verificationUpdate, setVerificationUpdate] = useState(null);

  useEffect(()=>{
    let active=true;
    setSiteMode('LOADING');
    invoke('getSiteIntegrationMode').then(result=>{
      if(active)setSiteMode(result?.ok?result.mode:'UNAVAILABLE');
    }).catch(()=>{if(active)setSiteMode('UNAVAILABLE');});
    return ()=>{active=false;};
  },[modeReload]);
  function refreshSiteMode(){
    invalidateWorkspace();
    setSiteMode('LOADING');
    setResponse(null);
    setScheduleUpdate(null);setLinkUpdate(null);setVerificationUpdate(null);
    setModeReload(n=>n+1);
  }
  async function runAnalysis(mode) {
    setTechnicalMode(mode);
    setLoading(true);
    setError('');
    setResponse(null);
    setScheduleUpdate(null);
    setLinkUpdate(null);
    setVerificationUpdate(null);

    try {
      let data;

      if (mode === 'v2') {
        data = await invoke('analyzeGraphMaintenance', {
          graph: graphDemoInput
        });
      } else if (mode === 'v3') {
        data = await invoke('evaluateVerificationDecision', {
          input: demoInput
        });
      } else if (mode === 'v4') {
        data = await invoke('optimizeMaintenanceSchedule');
      } else if (mode === 'jira') {
        data = await invoke('analyzeJiraMaintenance');
      } else {
        data = await invoke('analyzeMaintenance', {
          input: demoInput
        });
      }

      if (!data || typeof data.ok !== 'boolean') {
        throw new Error('Invalid response');
      }

      setResponse(data);
    } catch {
      setError('Analysis service unavailable. Please retry.');
    } finally {
      setLoading(false);
    }
  }

  const result = response?.ok ? response.result : null;

  return (
    <PanelLanguageContext.Provider value={lang}><main className="dashboard">
      <header className="rw-header">
        <div className="rw-brand"><span className="rw-logo" aria-hidden="true"><i/><i/><i/></span><div><h1>CutWitness <span>+ RouteGuard</span></h1><p>{panelT(lang==='tr'?'Ağ bakım planlama':'Network maintenance planning')}</p></div></div>
        <div className="rw-language" role="group" aria-label={panelT("Language")}><button type="button" aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button><button type="button" aria-pressed={lang==='tr'} onClick={()=>setLang('tr')}>TR</button></div>
      </header>
      <nav className="rw-nav" aria-label={panelT(lang==='tr'?'Çalışma alanı':'Workspace')}>
        {panelT([
          ['overview',lang==='tr'?'Risk özeti':'Risk overview'],
          ['planner',lang==='tr'?'Planlayıcı':'Planner'],
          ['actions',lang==='tr'?'Jira işlemleri':'Jira actions'],
          ['technical',lang==='tr'?'Teknik detaylar':'Technical details'],
          ['validation',lang==='tr'?'Test sonuçları':'Validation']
        ].map(([id,title])=><button key={id} type="button" aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{panelT(title)}</button>))}
      </nav>
      <div hidden={tab!=='overview'}>
        <DemoWorkspace siteMode={siteMode} lang={lang} revisionSignal={workspaceRevision} onNavigateActions={()=>setTab('actions')} onNavigateValidation={()=>setTab('validation')} onNavigatePlanner={kind=>{setPlannerLaunch(prev=>({kind,revision:prev.revision+1}));setPlannerMode('custom');setTab('planner')}}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}/>
      </div>
      <div hidden={tab!=='planner'}>
        <div className="pu-tab pu-switch"><button type="button" aria-pressed={plannerMode==='custom'} onClick={()=>setPlannerMode('custom')}>{t('Build your network','Kendi ağını oluştur')}</button><button type="button" aria-pressed={plannerMode==='import'} onClick={()=>setPlannerMode('import')}>{t('NetBox & SLA comparison','NetBox ve SLA karşılaştırması')}</button></div>
        <div className="pu-wide-launch"><button type="button" className="rw-secondary" onClick={openWidePlanner}>{t('Open expanded planner ↗','Geniş planlayıcıyı aç ↗')}</button><small>{t('Starts a separate local session from a sample. Your current work stays here.','Örnekten ayrı bir yerel oturum başlatır. Mevcut çalışmanız burada kalır.')}</small>{wideError&&<p role="alert">{wideError}</p>}</div><div hidden={plannerMode!=='custom'}><CustomPlanner key={plannerLaunch.revision} initialPreset={plannerLaunch.kind} lang={lang}/></div>
        <div hidden={plannerMode!=='import'}><AdvancedAnalysis view="planner" disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}/></div>
      </div>
      <div hidden={tab!=='actions'}>
        <section className="pu-hero"><div><h2>{t('From model to team action','Modelden ekip aksiyonuna')}</h2><p>{t('Analyze saved Jira records, review a specific action, then confirm it in the sandbox.','Kayıtlı Jira bakımlarını analiz edin, işlemi inceleyin ve deneme ortamında onaylayın.')}</p></div></section>
        <section className="pu-panel"><div className="pu-flow"><span>Jira · {t('Maintenance','Bakım')}</span> → <span>CutWitness · {t('Risk','Risk')}</span> → <span>JSM · {t('Evidence','Kanıt')}</span> → <span>Confluence · {t('Report','Rapor')}</span></div><p>{t('Rovo/MCP reads risk and evidence; it does not approve maintenance. Teamwork Graph checks linked work identities.','Rovo/MCP risk ve kanıtı okur, bakım onaylamaz. Teamwork Graph bağlı iş kimliklerini kontrol eder.')}</p><button type="button" className="rw-secondary" onClick={()=>setTab('overview')}>{t('Review risk first','Önce riski incele')}</button> <button className="rw-secondary" type="button" onClick={()=>document.getElementById('cw-teamwork-check')?.scrollIntoView({block:'start'})}>{t('Check teamwork links','Ekip bağlantılarını kontrol et')}</button></section>
        <QuickJiraActions siteMode={siteMode} onAction={invalidateWorkspace} revisionSignal={workspaceRevision}/>
        <JiraIssueDetails />
        <SiteConfigDraft onSaved={refreshSiteMode} onAction={invalidateWorkspace} siteMode={siteMode} />
        <div id="cw-teamwork-check"><TeamworkGraphContext /></div>
      </div>
      <div hidden={tab!=='validation'}><BenchmarkSummary lang={lang}/></div>
      <div hidden={tab!=='technical'}>
      <p className="notice">{panelT("Jira analysis uses demo issues and synthetic topology. The planner uses sample data or a manual NetBox JSON import without automatic sync. SAFE_IN_MODEL does not guarantee live network safety or approve maintenance.")}</p>
      <section className="pu-hero"><div><h2>{t('Analysis engine','Analiz motoru')}</h2><p>{t('Inspect how the model explains risk, evidence and scheduling.','Modelin risk, kanıt ve planlama kararını nasıl açıkladığını inceleyin.')}</p></div></section>
      <div className="pu-tech-grid">
        {[
          ['v1','V1',t('Route analysis','Rota analizi'),t('Detect when all routes fail and identify the minimum maintenance cause.','Tüm rotaların ne zaman kesildiğini ve en küçük bakım nedenini bul.'),t('Connectivity','Bağlantı')],
          ['v2','V2',t('Graph analysis','Graf analizi'),t('Model devices, links and shared physical dependencies.','Cihazları, bağlantıları ve ortak fiziksel bağımlılıkları modelle.'),t('Topology','Topoloji')],
          ['v3','V3',t('Evidence decision','Kanıt kararı'),t('Compare evidence verification cost with modeled delay cost.','Kanıt doğrulama maliyetini örnek erteleme maliyetiyle karşılaştır.'),t('Decision support','Karar desteği')],
          ['v4','V4',t('Schedule optimization','Takvim optimizasyonu'),t('Search feasible maintenance shifts within allowed windows.','İzin verilen pencerelerde uygulanabilir bakım kaydırmalarını ara.'),t('Scheduling','Planlama')]
        ].map(([mode,version,name,desc,tag])=><article className="pu-tech-card" key={mode}><small>{version} · {tag}</small><b>{name}</b><p>{desc}</p><button type="button" onClick={()=>runAnalysis(mode)} disabled={loading||scheduleSaving||linkSaving||verificationSaving||reportSaving}>{loading&&technicalMode===mode?t('Analyzing…','Analiz ediliyor…'):t('Run analysis','Analizi çalıştır')}</button></article>)}
      </div>
      <div className="analysis-actions">
        {panelT(siteMode==='LEGACY_DEMO' && <button
          onClick={() => runAnalysis('jira')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}
        >{panelT("Analyze Jira maintenance")}</button>)}
        {panelT(siteMode==='CONFIGURED' && <div className="pu-panel"><p>{panelT("Use Site setup for configured analysis and confirmed trial actions.")}</p><button type="button" onClick={()=>setTab('actions')}>{t('Open Jira actions','Jira işlemlerini aç')}</button></div>)}
        {panelT(siteMode==='SETUP_REQUIRED' && <p className="notice">{panelT("Configure this demo site's bindings before using Jira maintenance analysis.")}</p>)}
        {panelT(siteMode==='UNAVAILABLE' && <p className="warning">{panelT("Site identity unavailable. Site-specific integrations cannot be selected. ")}<button onClick={refreshSiteMode}>{panelT("Retry")}</button></p>)}
      </div>

{panelT(loading && <p>{panelT("Analyzing...")}</p>)}

      {panelT(error && <p className="warning" role="alert">{panelT(error)}</p>)}

      {panelT(response?.ok === false && (
        <p className="warning" role="alert">
          {panelT(response.error.code)}: {panelT(response.error.message)}
        </p>
      ))}
      {panelT(response?.ok && response.result && response.input && (
        <GraphTopology
          graph={graphDemoInput}
          input={response.input}
        />
      ))}
      {panelT(response?.ok && response.report && (
        <VerificationDecision report={response.report} />
      ))}
      {panelT(response?.ok && response.optimized && (
        <ScheduleOptimization
          initial={response.initial}
          optimized={response.optimized}
        />
      ))}
      {panelT(siteMode==='LEGACY_DEMO' && response?.ok && response.source === 'JIRA_DEMO' && (
        <section className="panel">
          <h2>{panelT("Jira maintenance analysis")}</h2>

          <p className="schedule-success">
            <strong>{panelT("Live Jira maintenance data")}</strong>
          </p>

          <p>{panelT("Horizon: ")}{panelT(response.horizonStart)}</p>

          <div className="decision-table-wrap">
            <table className="decision-table">
              <thead>
                <tr>
                  <th>{panelT("Jira issue")}</th>
                  <th>{panelT("Job")}</th>
                  <th>{panelT("Start")}</th>
                  <th>{panelT("Duration")}</th>
                  <th>{panelT("Resources")}</th>
                </tr>
              </thead>

              <tbody>
                {panelT(response.jiraJobs.map((job) => (
                  <tr key={job.id}>
                    <td>{panelT(job.issueKey)}</td>
                    <td>{panelT(job.id)}</td>
                    <td>{panelT(job.startMin)}{panelT(" min")}</td>
                    <td>{panelT(job.durationMin)}{panelT(" min")}</td>
                    <td>{panelT(job.affectedResourceIds.join(', '))}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>

          <p className="notice">{panelT("Maintenance records are read from Jira. Network topology and evidence are synthetic. No production safety guarantee.")}</p>
        </section>
      ))}
      {panelT(result && (
        <>
          <section className="panel">
            <h2>{panelT("Analysis result")}</h2>
            <strong>{panelT(result.status)}</strong>
          </section>

          {panelT(result.scenarioResults.map((scenario) => (
            <section className="panel" key={scenario.scenarioId}>
              <h2>{panelT(scenario.scenarioId)}</h2>
              <p className="metric">{panelT(scenario.outageMin)}{panelT(" min outage")}</p>

              {panelT(scenario.outages.map((outage, index) => (
                <div className="outage" key={index}>
                  <strong>{panelT("Minute ")}{panelT(outage.startMin)} – {panelT(outage.endMin)}
                  </strong>
                  <p>{panelT("Minimum witness: ")}{panelT(outage.witnessJobIds.join(', '))}</p>
                  <p>{panelT("Failed paths: ")}{panelT(outage.failedPathIds.join(', '))}</p>
                </div>
              )))}
            </section>
          )))}

          {panelT(result.shift && (
            <section className="panel">
              <h2>{panelT("Recommended maintenance change")}</h2>
              <p>{panelT("Job: ")}{panelT(result.shift.jobId)}</p>
              <p>{panelT("Start: ")}{panelT(result.shift.oldStartMin)} → {panelT(result.shift.newStartMin)}
              </p>
              <p>{panelT("Delay: ")}{panelT(result.shift.delayMin)}{panelT(" minutes")}</p>
              <p>{panelT("Modeled cost: ")}{panelT(result.shift.delayCost ?? 'Unknown')} USD</p>
            </section>
          ))}

          {panelT(result.question && (
            <section className="panel">
              <h2>{panelT("Evidence: ")}{panelT(result.question.evidenceId)}</h2>
              <p>{panelT(result.question.question)}</p>
              <p>{panelT("Verification cost: ")}{panelT(result.question.verificationCost ?? 'Unknown')} USD</p>
            </section>
          ))}

          {panelT(result.warnings.map((warning, index) => (
            <p className="warning" key={index}>{panelT(warning)}</p>
          )))}
        </>
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.scheduleProposal && (
          <ApplyScheduleProposal
            key={'schedule-' + response.analysisFingerprint}
            analysis={response}
            disabled={linkSaving || verificationSaving || reportSaving}
            onBusyChange={setScheduleSaving}
            onApplied={(data) => {
              setResponse(null);
              setScheduleUpdate(data);
              invalidateWorkspace();
            }}
          />
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <SaveAnalysisComment
            key={'comment-' + response.analysisFingerprint}
            analysis={response}
          />
      ))}
      {panelT(scheduleUpdate && (
        <section className="panel">
          <h2>{panelT("Maintenance schedule updated")}</h2>

          <p className="schedule-success" role="status">{panelT("Maintenance dates updated successfully in")}{panelT(' ')}{panelT(scheduleUpdate.issueKey)}.
          </p>

          <p>{panelT("Run the analysis again to evaluate the new schedule.")}</p>
        </section>
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <CreateConflictLink
            key={'link-' + response.analysisFingerprint}
            analysis={response}
            disabled={scheduleSaving || verificationSaving || reportSaving}
            onBusyChange={setLinkSaving}
            onCreated={(data) => {
              setResponse(null);
              setLinkUpdate(data);
            }}
          />
      ))}

      {panelT(linkUpdate && (
        <section className="panel">
          <h2>{panelT("Maintenance issues linked")}</h2>

          <p className="schedule-success" role="status">
            {panelT(linkUpdate.alreadyLinked
              ? 'These issues are already linked.'
              : 'Jira issue link created successfully.')}
          </p>

          <p>
            {panelT(linkUpdate.issueKey)}{panelT(" relates to")}{panelT(' ')}
            {panelT(linkUpdate.targetIssueKey)}
          </p>

          <p>{panelT("Link ID: ")}{panelT(linkUpdate.linkId)}</p>

          <p>{panelT("Run the analysis again before creating another link.")}</p>
        </section>
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <CreateVerificationRequest
            key={`verification-${response.analysisFingerprint}`}
            analysis={response}
            disabled={scheduleSaving || linkSaving || reportSaving}
            onBusyChange={setVerificationSaving}
            onCreated={(data) => {
              setResponse(null);
              setVerificationUpdate(data);
            }}
          />
      ))}

      {panelT(verificationUpdate && (
        <section className="panel">
          <h2>{panelT("Evidence verification request")}</h2>

          <p className="schedule-success" role="status">
            {panelT(verificationUpdate.alreadyExists
              ? 'Existing verification request reused.'
              : 'Verification request created successfully.')}
          </p>

          <p>{panelT("Request: ")}{panelT(verificationUpdate.requestKey)}
          </p>

          <p>{panelT("Evidence: ")}{panelT(verificationUpdate.evidenceId)}
          </p>

          <p>{panelT("Source issue: ")}{panelT(verificationUpdate.issueKey)}
          </p>

          <p>{panelT("Jira link: ")}{panelT(verificationUpdate.linked
              ? 'Verified'
              : 'Not verified')}
          </p>

          {panelT(!verificationUpdate.linked && (
            <p className="warning">{panelT("The request exists, but its Jira link could not be verified. Run analysis again to retry linking the existing request.")}</p>
          ))}

          <p>{panelT("Run the analysis again to continue.")}</p>
        </section>
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <PublishConfluenceReport
            key={`report-${response.analysisFingerprint}`}
            analysis={response}
            disabled={scheduleSaving || linkSaving || verificationSaving}
            onBusyChange={setReportSaving}
          />
      ))}
      {panelT(response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <CheckAssetsInventory
            key={response.analysisFingerprint}
            analysis={response}
          />
        ))}
      {panelT(siteMode==='LEGACY_DEMO' && <AnalysisHistory analysis={response} />)}
      <section className="pu-panel"><h3>{t('Data flow and permissions','Veri akışı ve yetkiler')}</h3><div className="pu-flow"><span>{t('Custom network / NetBox file','Özel ağ / NetBox dosyası')}</span> → <span>{t('Browser memory','Tarayıcı belleği')}</span> → <span>{t('Local analysis','Yerel analiz')}</span></div><div className="pu-flow"><span>Jira panel</span> → <span>Forge bridge</span> → <span>{t('Configured resolver','Yapılandırılmış resolver')}</span> → <span>Jira / JSM / Confluence / Assets</span></div><p>{t('Local simulations do not send topology to Forge. Configured operations use authorized Atlassian APIs; writes require a fresh action plan and confirmation. Teamwork Graph and Rovo/MCP are read-only in this workflow.','Yerel simülasyonlar topolojiyi Forge’a göndermez. Yapılandırılmış işlemler yetkili Atlassian API’lerini kullanır; yazma işlemleri güncel plan ve onay gerektirir. Teamwork Graph ve Rovo/MCP bu akışta salt okunurdur.')}</p></section>
      <AdvancedAnalysis view="technical" disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving} />
      </div>
    </main></PanelLanguageContext.Provider>
  );
}

export default App;


