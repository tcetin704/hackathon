import {usePanelTranslation} from './PanelLanguage';
import React, { useState } from 'react';
import { invoke, router } from '@forge/bridge';

const example = {
  version: 1,
  jira: { projectKey: 'LAB', fields: {
    jobId: 'customfield_20001', plannedStart: 'customfield_20002',
    plannedEnd: 'customfield_20003', resources: 'customfield_20004',
    maxDelay: 'customfield_20005', delayCost: 'customfield_20006'
  }, tasks: { J101: 'LAB-1', J102: 'LAB-2', J103: 'LAB-3' } },
  jsm: null, confluence: null, assets: null
};

export default function SiteConfigDraft({onSaved,onAction,siteMode}) {
  const panelT=usePanelTranslation();
  const [draft, setDraft] = useState(null);
  const [setupPlan,setSetupPlan]=useState(null);
  const [setupConfirmed,setSetupConfirmed]=useState(false);
  const [created,setCreated]=useState([]);
  const [text, setText] = useState('');
  const [diagnostics, setDiagnostics] = useState(null);
  const [riskAudit,setRiskAudit] = useState(null);
  const [auditConfirmed,setAuditConfirmed] = useState(false);
  const [operationAudit,setOperationAudit] = useState(null);
  const [history, setHistory] = useState(null);
  const [recordConfirmed, setRecordConfirmed] = useState(false);
  const [preview, setPreview] = useState(null);
  const [actionPlan, setActionPlan] = useState(null);
  const [selectedAction, setSelectedAction] = useState('');
  const [actionConfirmed, setActionConfirmed] = useState(false);
  const [assetChecks, setAssetChecks] = useState(null);
  const [actionMessage, setActionMessage] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(operation) {
    setPreview(null);
    setHistory(null);
    setRiskAudit(null);
    setOperationAudit(null);
    setActionPlan(null);
    setSelectedAction('');
    setActionConfirmed(false);
    setAssetChecks(null);
    setActionMessage('');
    setBusy(true);
    setError('');
    try {
      const data = await operation();
      if (data?.setup) setSetupPlan(data.setup);
      if (data?.created) setCreated(data.created);
      if (data?.auditStatus) setOperationAudit(data.auditStatus);
      if (data?.diagnostics) setDiagnostics(data.diagnostics);
      if (data?.ok !== true) throw new Error(data?.error?.message ?? 'Configuration service unavailable.');
      if (data.source === 'CONFIGURED_RISK_AUDIT') setRiskAudit(data);
      if (data.source === 'CONFIGURED_HISTORY') setHistory(data);
      if (data.actionPlan) setActionPlan(data.actionPlan);
      if (data.preview) setPreview({...data.preview, revision:data.revision});
      if (data.draft) {
        setDraft(data.draft);
        setText(JSON.stringify(data.draft.config ?? example, null, 2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Configuration service unavailable.');
    } finally {
      setBusy(false);
      setConfirmed(false);
      setSetupConfirmed(false);
      setRecordConfirmed(false);
      setAuditConfirmed(false);
    }
  }

  function parse() {
    try { return JSON.parse(text); }
    catch { throw new Error('Enter valid JSON.'); }
  }

  function load() {
    setDraft(null);
    setDiagnostics(null);
    return run(() => invoke('loadSiteConfigDraft'));
  }

  function check() {
    setDiagnostics(null);
    return run(() => invoke('diagnoseSiteConfigDraft', { config: parse() }));
  }

  function runPreview() {
    return run(() => invoke('previewSiteConfigDraft', {expectedRevision:draft.revision}));
  }

  function prepareActions() {
    return run(() => invoke('prepareConfiguredJiraAction',{expectedRevision:draft.revision}));
  }
  function executeAction() {
    const payload={expectedRevision:actionPlan.revision,fingerprint:actionPlan.fingerprint,
      actionId:selectedAction,confirmed:actionConfirmed};
    onAction?.();
    return run(async () => {
      const result=await invoke('executeConfiguredJiraAction',payload);
      if(result?.ok){
        if(result.kind==='ASSETS'){setAssetChecks(result.checks);setActionMessage('Read-only Assets check: '+result.status);}
        else if(result.kind==='JSM')setActionMessage('Verification request '+result.requestKey+(result.linked?' created and linked.':' created; link not verified. Check Jira.')+(result.verificationGraphStatus==='PROVENANCE_UNAVAILABLE'?' Graph provenance could not be stored.':' '));
        else if(result.kind==='CONFLUENCE')setActionMessage('Verified Confluence page ID: '+result.pageId);
        else setActionMessage('Jira action confirmed. Prepare a new plan for further actions.');
      }
      return result;
    });
  }

  function save() {
    setDiagnostics(null);
    return run(async () => {
      const result=await invoke('saveSiteConfigDraft',{config:parse(),expectedRevision:draft.revision,confirmed});
      if(result?.ok)onSaved?.();
      return result;
    });
  }

  const activeAction=actionPlan?.actions.find(a=>a.id===selectedAction);
  return (
    <>
    {(siteMode==='SETUP_REQUIRED'||created.length>0) && <section className="pu-panel">
      <h2>{panelT('Set up a live Jira demo')}</h2>
      <p>{panelT('Open a normal task in a test project. CutWitness creates three clearly labeled synthetic maintenance tasks and connects them automatically. No custom fields, JSON or terminal commands required.')}</p>
      <p className="notice">{panelT('Only administrators can create these demo tasks. Existing issues and project settings are not changed. Maintenance write actions remain restricted; optional products require separate setup.')}</p>
      {siteMode==='SETUP_REQUIRED'&&<>
        <button disabled={busy} onClick={()=>{setSetupPlan(null);return run(()=>invoke('previewPortableDemoSetup'));}}>{panelT('Check this test project')}</button>
        {setupPlan && <div>
          <p><strong>{setupPlan.projectKey}</strong> · {setupPlan.issueTypeName} · {panelT('3 new synthetic tasks')}</p>
          <label><input type="checkbox" checked={setupConfirmed} disabled={busy} onChange={e=>setSetupConfirmed(e.target.checked)}/>{panelT('I confirm this is a test project and authorize creation of these three new demo tasks.')}</label>
          <button disabled={busy||!setupConfirmed} onClick={()=>run(async()=>{
            const result=await invoke('provisionPortableDemoSetup',{projectKey:setupPlan.projectKey,issueTypeId:setupPlan.issueTypeId,confirmed:setupConfirmed});
            if(result?.ok)onSaved?.();
            return result;
          })}>{panelT('Create and connect demo tasks')}</button>
        </div>}
      </>}
      {created.length>0&&<div>
        <h3>{panelT(draft?.revision>0?'Connected maintenance tasks':'Created tasks (check setup status)')}</h3>
        <ul>{created.map(task=><li key={task.key}><button className="rw-secondary" type="button" onClick={()=>router.navigate('/browse/'+task.key)}>{task.jobId} · {task.key} · {panelT('Open issue')}</button></li>)}</ul>
        {draft?.revision>0&&<p>{panelT('Open a created task and choose Analyze current issue in Risk overview. History, audit and read-only agent tools use the saved binding.')}</p>}
      </div>}
      {busy&&<p role="status">{panelT('Checking site configuration…')}</p>}
      {error&&<p role="alert" className="warning">{panelT(error)}</p>}
    </section>}
    <details className="panel">
      <summary>{panelT("Site setup · administrator draft")}</summary>
      <p className="notice">{panelT("Configure an independent demo site. Saving is disabled on the original demo site. The saved draft enables configured previews and separate sandbox-only trial actions. Only Jira administrators may load or save drafts. Never paste credentials or real network data here.")}</p>
      <button disabled={busy} onClick={load}>{panelT(draft ? 'Reload draft' : 'Load configuration draft')}</button>
      {panelT(draft && (
        <>
          <p>{panelT("Revision ")}{panelT(draft.revision)} · {panelT(draft.state)}{panelT(". Example identifiers must be replaced with your own demo IDs.")}</p>
          <label htmlFor="site-config-json">{panelT("Site binding JSON")}</label>
          <textarea
            id="site-config-json" rows={16} value={text} disabled={busy}
            style={{ display:'block', width:'100%', boxSizing:'border-box', fontFamily:'monospace' }}
            onChange={event => {
              setText(event.target.value);
              setPreview(null);
              setHistory(null);
              setRiskAudit(null);
              setAuditConfirmed(false);
              setOperationAudit(null);
              setRecordConfirmed(false);
              setActionPlan(null);
              setSelectedAction('');
              setActionConfirmed(false);
              setAssetChecks(null);
              setActionMessage('');
              setDiagnostics(null);
              setConfirmed(false);
              setError('');
            }}
          />
          <button disabled={busy} onClick={check}>{panelT("Validate configured bindings")}</button>
          {panelT(diagnostics && (
            <section aria-label={panelT("Binding diagnostics")}>
              <p role="status">{panelT("Binding diagnostics: ")}{panelT(diagnostics.bindingsReady ? 'PASS' : 'FAIL')}{panelT(" · Activation not available")}</p>
              <ul>{panelT(diagnostics.checks.map(check => <li key={check.id}>{panelT(check.id)}: {panelT(check.status)}</li>))}</ul>
              <p>{panelT("Optional products: ")}{panelT(Object.entries(diagnostics.optional).map(([name,status]) => name + ': ' + status).join(' · '))}</p>
            </section>
          ))}
          <label>
            <input type="checkbox" checked={confirmed} disabled={busy || diagnostics?.bindingsReady !== true}
              onChange={event => setConfirmed(event.target.checked)} />{panelT("I confirm saving these demo bindings as an inactive draft.")}</label>
          <button disabled={busy || !confirmed || diagnostics?.bindingsReady !== true || !['SETUP_REQUIRED','CONFIGURED'].includes(siteMode)} onClick={save}>{panelT("Save inactive draft")}</button>
          <button disabled={busy || draft.revision < 1} onClick={runPreview}>{panelT("Preview saved draft analysis")}</button>
          <p>{panelT("Preview reads the saved revision, not unsaved edits, from a configured maintenance issue. Synthetic model only; no changes are made to Jira.")}</p>
          <section aria-label={panelT("Configured analysis history")}>
            <h3>{panelT("Model analysis history")}</h3>
            <p>{panelT("Record a fresh analysis of the saved draft in app storage. No Jira records are changed.")}</p>
            <label><input type="checkbox" checked={recordConfirmed}
              disabled={busy || draft.revision < 1} onChange={e=>setRecordConfirmed(e.target.checked)}/>{panelT("I confirm storing this synthetic analysis summary.")}</label>
            <button disabled={busy || draft.revision < 1 || !recordConfirmed}
              onClick={()=>run(()=>invoke('recordConfiguredAnalysis',{expectedRevision:draft.revision,confirmed:recordConfirmed}))}>{panelT("Record fresh analysis")}</button>
            <button disabled={busy || draft.revision < 1}
              onClick={()=>run(()=>invoke('getConfiguredAnalysisHistory',{expectedRevision:draft.revision}))}>{panelT("Load analysis history")}</button>
            {panelT(history && (
              <div>
                <p role="status">{panelT(history.saveStatus)} · {panelT(history.entries.length)} / {panelT(history.limit)}{panelT(" snapshots · Revision ")}{panelT(history.revision)}</p>
                {panelT(history.saveStatus==='LIMIT_REACHED' && <p>{panelT("History is full. Existing snapshots are retained; no new entry was saved.")}</p>)}
                <ul>{panelT(history.entries.map(entry=><li key={entry.slot}>
                  {panelT(entry.recordedAt)} · {panelT(entry.status)} · {panelT(entry.scenarios.map(s=>s.scenarioId+': '+s.outageMin+' min').join(' · '))}
                </li>))}</ul>
                {panelT(history.comparison && <div>
                  <h4>{panelT("Latest two saved snapshots")}</h4>
                  <p>{panelT(history.comparison.fromStatus)} → {panelT(history.comparison.toStatus)}</p>
                  <ul>{panelT(history.comparison.scenarios.map(s=><li key={s.scenarioId}>
                    {panelT(s.scenarioId)}: {panelT(s.previousOutageMin)} → {panelT(s.currentOutageMin)}{panelT(" min (")}{panelT(s.deltaMin>0?'+':'')}{panelT(s.deltaMin)}{panelT(" min)")}</li>))}</ul>
                </div>)}
                <p>{panelT(history.disclaimer)}</p>
              </div>
            ))}
            <h4>{panelT("Background model risk audit")}</h4>
            <label><input type="checkbox" checked={auditConfirmed} disabled={busy || draft.revision < 1}
              onChange={e=>setAuditConfirmed(e.target.checked)}/>{panelT(" Submit the current saved history for background analysis.")}</label>
            <button disabled={busy || draft.revision < 1 || !auditConfirmed} onClick={()=>run(()=>invoke('queueConfiguredRiskAudit',{
              expectedRevision:draft.revision,confirmed:auditConfirmed}))}>{panelT("Queue risk audit")}</button>
            <button disabled={busy || draft.revision < 1} onClick={()=>run(()=>invoke('getConfiguredRiskAudit',{
              expectedRevision:draft.revision}))}>{panelT("Check audit status")}</button>
            {panelT(riskAudit && <div>
              <p role="status">{panelT(riskAudit.status)}{panelT(" · Revision ")}{panelT(riskAudit.revision)}</p>
              <p>{panelT("Only the audit for the current saved history is displayed. A new snapshot requires a new audit.")}</p>
              {panelT(riskAudit.summary && <>
                <p>{panelT(riskAudit.summary.recordCount)}{panelT(" snapshots · Latest: ")}{panelT(riskAudit.summary.latestStatus)}</p>
                <ul>{panelT(riskAudit.summary.scenarios.map(s=><li key={s.scenarioId}>{panelT(s.scenarioId)}{panelT(": latest ")}{panelT(s.latestMin)}{panelT(" min · maximum ")}{panelT(s.maxOutageMin)}{panelT(" min")}{panelT(s.deltaMin!==null?' · latest change '+s.deltaMin+' min':'')}</li>))}</ul>
              </>)}
              <p>{panelT(riskAudit.disclaimer)}</p>
            </div>)}
          </section>
          <button disabled={busy || draft.revision < 1} onClick={prepareActions}>{panelT("Prepare configured actions")}</button>
          {panelT(actionPlan && (
            <section aria-label={panelT("Configured Jira action plan")}>
              <p>{panelT("Revision ")}{panelT(actionPlan.revision)} · {panelT(actionPlan.status)} · {panelT(actionPlan.issueKey)}</p>
              <p>{panelT(actionPlan.writesEnabled ? 'Development sandbox trial only. No maintenance approval.' : 'Writes disabled. Read-only checks remain available.')}</p>
              {panelT(actionPlan.actions.map(action => (
                <label key={action.id} style={{display:'block'}}>
                  <input type="radio" name="configured-action" value={action.id} checked={selectedAction===action.id}
                    disabled={busy || !action.enabled} onChange={()=>{setSelectedAction(action.id);setActionConfirmed(false);}}/>
                  {panelT(action.kind)} · {panelT(action.target)}{panelT(!action.enabled ? " (disabled)" : "")}
                  {panelT(action.kind==='SHIFT' && <span> · {panelT(action.oldStart)} – {panelT(action.oldEnd)} → {panelT(action.newStart)} – {panelT(action.newEnd)}</span>)}
                </label>
              )))}
              <label><input type="checkbox" checked={actionConfirmed}
                disabled={busy || !selectedAction || !activeAction?.enabled} onChange={e=>setActionConfirmed(e.target.checked)}/>{panelT("I confirm this exact action for the configured synthetic records.")}</label>
              <button disabled={busy || !activeAction?.enabled || !selectedAction || !actionConfirmed} onClick={executeAction}>{panelT("Execute confirmed action")}</button>
            </section>
          ))}
          {panelT(operationAudit && <p role="status">{panelT("Action audit: ")}{panelT(operationAudit)}{panelT(". Check the destination if the outcome is uncertain.")}</p>)}
          {panelT(actionMessage && <p role="status">{panelT(actionMessage)}</p>)}
          {panelT(assetChecks && <ul>{panelT(assetChecks.map((c,i)=><li key={i}>{panelT(c.issueKey)} · {panelT(c.resourceId)}: {panelT(c.status)} ({panelT(c.matchCount)})</li>))}</ul>)}
          {panelT(preview && (
            <section aria-label={panelT("Saved draft analysis preview")}>
              <p role="status">{panelT("Revision ")}{panelT(preview.revision)} · {panelT(preview.status)}{panelT(" · Read-only")}</p>
              <ul>{panelT(preview.scenarioResults.map(s => <li key={s.scenarioId}>{panelT(s.scenarioId)}: {panelT(s.outageMin)}{panelT(" modeled outage minutes")}</li>))}</ul>
              <ul>{panelT(preview.warnings.map((warning,i) => <li key={i}>{panelT(warning)}</li>))}</ul>
            </section>
          ))}
        </>
      ))}
      {panelT(busy && <p role="status">{panelT("Checking site configuration…")}</p>)}
      {panelT(error && <p role="alert" className="warning">{panelT(error)}</p>)}
    </details>
    </>
  );
}






