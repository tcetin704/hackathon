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
import { invoke } from '@forge/bridge';
import demoInput from '../../../src/shared/fixtures/demo-input.json';
import './App.css';

function App() {
  const [tab,setTab]=useState('overview');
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
        <DemoWorkspace siteMode={siteMode} lang={lang} revisionSignal={workspaceRevision} onNavigateActions={()=>setTab('actions')} onNavigateValidation={()=>setTab('validation')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}/>
      </div>
      <div hidden={tab!=='planner'}>
        <AdvancedAnalysis view="planner" disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}/>
      </div>
      <div hidden={tab!=='actions'}>
        <QuickJiraActions siteMode={siteMode} onAction={invalidateWorkspace} revisionSignal={workspaceRevision}/>
        <JiraIssueDetails />
        <SiteConfigDraft onSaved={refreshSiteMode} onAction={invalidateWorkspace} siteMode={siteMode} />
        <TeamworkGraphContext />
      </div>
      <div hidden={tab!=='validation'}><BenchmarkSummary lang={lang}/></div>
      <div hidden={tab!=='technical'}>
      <p className="notice">{panelT("Jira analysis uses demo issues and synthetic topology. The planner uses sample data or a manual NetBox JSON import without automatic sync. SAFE_IN_MODEL does not guarantee live network safety or approve maintenance.")}</p>
      <div className="analysis-actions">
        <button onClick={() => runAnalysis('v1')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>{panelT("V1 — Route analysis")}</button>

        <button onClick={() => runAnalysis('v2')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>{panelT("V2 — Graph analysis")}</button>

        <button onClick={() => runAnalysis('v3')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>{panelT("V3 — Verification decision")}</button>

        <button
          onClick={() => runAnalysis('v4')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}
        >{panelT("V4 — Schedule optimization")}</button>

        {panelT(siteMode==='LEGACY_DEMO' && <button
          onClick={() => runAnalysis('jira')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}
        >{panelT("Analyze Jira maintenance")}</button>)}
        {panelT(siteMode==='CONFIGURED' && <p className="notice">{panelT("Use Site setup for configured analysis and confirmed trial actions.")}</p>)}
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
              <p>{panelT("Modeled cost: ")}{panelT(result.shift.delayCost ?? 'Unknown')}</p>
            </section>
          ))}

          {panelT(result.question && (
            <section className="panel">
              <h2>{panelT("Evidence: ")}{panelT(result.question.evidenceId)}</h2>
              <p>{panelT(result.question.question)}</p>
              <p>{panelT("Verification cost: ")}{panelT(result.question.verificationCost ?? 'Unknown')}</p>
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
      <AdvancedAnalysis view="technical" disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving} />
      </div>
    </main></PanelLanguageContext.Provider>
  );
}

export default App;


