import QuickJiraActions from './QuickJiraActions';
import BenchmarkSummary from './BenchmarkSummary';
import RiskWorkspace from './RiskWorkspace';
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
    <main className="dashboard">
      <header className="rw-header">
        <div className="rw-brand"><span className="rw-logo" aria-hidden="true"><i/><i/><i/></span><div><h1>CutWitness <span>+ RouteGuard</span></h1><p>{lang==='tr'?'Ağ bakım planlama':'Network maintenance planning'}</p></div></div>
        <div className="rw-language" role="group" aria-label="Language"><button type="button" aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button><button type="button" aria-pressed={lang==='tr'} onClick={()=>setLang('tr')}>TR</button></div>
      </header>
      <nav className="rw-nav" aria-label={lang==='tr'?'Çalışma alanı':'Workspace'}>
        {[
          ['overview',lang==='tr'?'Risk özeti':'Risk overview'],
          ['planner',lang==='tr'?'Planlayıcı':'Planner'],
          ['actions',lang==='tr'?'Jira işlemleri':'Jira actions'],
          ['technical',lang==='tr'?'Teknik detaylar':'Technical details'],
          ['validation',lang==='tr'?'Test sonuçları':'Validation']
        ].map(([id,title])=><button key={id} type="button" aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{title}</button>)}
      </nav>
      <div hidden={tab!=='overview'}>
        <RiskWorkspace siteMode={siteMode} lang={lang} revisionSignal={workspaceRevision} onNavigateActions={()=>setTab('actions')}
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
      <p className="notice">
        Jira analysis uses demo issues and synthetic topology. The planner uses sample data
        or a manual NetBox JSON import without automatic sync. SAFE_IN_MODEL does
        not guarantee live network safety or approve maintenance.
      </p>
      <div className="analysis-actions">
        <button onClick={() => runAnalysis('v1')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>
          V1 — Route analysis
        </button>

        <button onClick={() => runAnalysis('v2')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>
          V2 — Graph analysis
        </button>

        <button onClick={() => runAnalysis('v3')} disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}>
          V3 — Verification decision
        </button>

        <button
          onClick={() => runAnalysis('v4')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}
        >
          V4 — Schedule optimization
        </button>

        {siteMode==='LEGACY_DEMO' && <button
          onClick={() => runAnalysis('jira')}
          disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving}
        >
          Analyze Jira maintenance
        </button>}
        {siteMode==='CONFIGURED' && <p className="notice">Use Site setup for configured analysis and confirmed trial actions.</p>}
        {siteMode==='SETUP_REQUIRED' && <p className="notice">Configure this demo site's bindings before using Jira maintenance analysis.</p>}
        {siteMode==='UNAVAILABLE' && <p className="warning">Site identity unavailable. Site-specific integrations cannot be selected. <button onClick={refreshSiteMode}>Retry</button></p>}
      </div>

{loading && <p>Analyzing...</p>}

      {error && <p className="warning" role="alert">{error}</p>}

      {response?.ok === false && (
        <p className="warning" role="alert">
          {response.error.code}: {response.error.message}
        </p>
      )}
      {response?.ok && response.result && response.input && (
        <GraphTopology
          graph={graphDemoInput}
          input={response.input}
        />
      )}
      {response?.ok && response.report && (
        <VerificationDecision report={response.report} />
      )}
      {response?.ok && response.optimized && (
        <ScheduleOptimization
          initial={response.initial}
          optimized={response.optimized}
        />
      )}
      {siteMode==='LEGACY_DEMO' && response?.ok && response.source === 'JIRA_DEMO' && (
        <section className="panel">
          <h2>Jira maintenance analysis</h2>

          <p className="schedule-success">
            <strong>Live Jira maintenance data</strong>
          </p>

          <p>Horizon: {response.horizonStart}</p>

          <div className="decision-table-wrap">
            <table className="decision-table">
              <thead>
                <tr>
                  <th>Jira issue</th>
                  <th>Job</th>
                  <th>Start</th>
                  <th>Duration</th>
                  <th>Resources</th>
                </tr>
              </thead>

              <tbody>
                {response.jiraJobs.map((job) => (
                  <tr key={job.id}>
                    <td>{job.issueKey}</td>
                    <td>{job.id}</td>
                    <td>{job.startMin} min</td>
                    <td>{job.durationMin} min</td>
                    <td>{job.affectedResourceIds.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="notice">
            Maintenance records are read from Jira.
            Network topology and evidence are synthetic.
            No production safety guarantee.
          </p>
        </section>
      )}
      {result && (
        <>
          <section className="panel">
            <h2>Analysis result</h2>
            <strong>{result.status}</strong>
          </section>

          {result.scenarioResults.map((scenario) => (
            <section className="panel" key={scenario.scenarioId}>
              <h2>{scenario.scenarioId}</h2>
              <p className="metric">{scenario.outageMin} min outage</p>

              {scenario.outages.map((outage, index) => (
                <div className="outage" key={index}>
                  <strong>
                    Minute {outage.startMin} – {outage.endMin}
                  </strong>
                  <p>Minimum witness: {outage.witnessJobIds.join(', ')}</p>
                  <p>Failed paths: {outage.failedPathIds.join(', ')}</p>
                </div>
              ))}
            </section>
          ))}

          {result.shift && (
            <section className="panel">
              <h2>Recommended maintenance change</h2>
              <p>Job: {result.shift.jobId}</p>
              <p>
                Start: {result.shift.oldStartMin} → {result.shift.newStartMin}
              </p>
              <p>Delay: {result.shift.delayMin} minutes</p>
              <p>Modeled cost: {result.shift.delayCost ?? 'Unknown'}</p>
            </section>
          )}

          {result.question && (
            <section className="panel">
              <h2>Evidence: {result.question.evidenceId}</h2>
              <p>{result.question.question}</p>
              <p>Verification cost: {result.question.verificationCost ?? 'Unknown'}</p>
            </section>
          )}

          {result.warnings.map((warning, index) => (
            <p className="warning" key={index}>{warning}</p>
          ))}
        </>
      )}
      {response?.ok &&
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
      )}
      {response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <SaveAnalysisComment
            key={'comment-' + response.analysisFingerprint}
            analysis={response}
          />
      )}
      {scheduleUpdate && (
        <section className="panel">
          <h2>Maintenance schedule updated</h2>

          <p className="schedule-success" role="status">
            Maintenance dates updated successfully in
            {' '}{scheduleUpdate.issueKey}.
          </p>

          <p>
            Run the analysis again to evaluate the new schedule.
          </p>
        </section>
      )}
      {response?.ok &&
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
      )}

      {linkUpdate && (
        <section className="panel">
          <h2>Maintenance issues linked</h2>

          <p className="schedule-success" role="status">
            {linkUpdate.alreadyLinked
              ? 'These issues are already linked.'
              : 'Jira issue link created successfully.'}
          </p>

          <p>
            {linkUpdate.issueKey} relates to{' '}
            {linkUpdate.targetIssueKey}
          </p>

          <p>Link ID: {linkUpdate.linkId}</p>

          <p>
            Run the analysis again before creating another link.
          </p>
        </section>
      )}
      {response?.ok &&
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
      )}

      {verificationUpdate && (
        <section className="panel">
          <h2>Evidence verification request</h2>

          <p className="schedule-success" role="status">
            {verificationUpdate.alreadyExists
              ? 'Existing verification request reused.'
              : 'Verification request created successfully.'}
          </p>

          <p>
            Request: {verificationUpdate.requestKey}
          </p>

          <p>
            Evidence: {verificationUpdate.evidenceId}
          </p>

          <p>
            Source issue: {verificationUpdate.issueKey}
          </p>

          <p>
            Jira link: {verificationUpdate.linked
              ? 'Verified'
              : 'Not verified'}
          </p>

          {!verificationUpdate.linked && (
            <p className="warning">
              The request exists, but its Jira link could
              not be verified. Run analysis again to retry
              linking the existing request.
            </p>
          )}

          <p>Run the analysis again to continue.</p>
        </section>
      )}
      {response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <PublishConfluenceReport
            key={`report-${response.analysisFingerprint}`}
            analysis={response}
            disabled={scheduleSaving || linkSaving || verificationSaving}
            onBusyChange={setReportSaving}
          />
      )}
      {response?.ok &&
        siteMode==='LEGACY_DEMO' && response.source === 'JIRA_DEMO' &&
        response.analysisFingerprint && (
          <CheckAssetsInventory
            key={response.analysisFingerprint}
            analysis={response}
          />
        )}
      {siteMode==='LEGACY_DEMO' && <AnalysisHistory analysis={response} />}
      <AdvancedAnalysis view="technical" disabled={loading || scheduleSaving || linkSaving || verificationSaving || reportSaving} />
      </div>
    </main>
  );
}

export default App;

