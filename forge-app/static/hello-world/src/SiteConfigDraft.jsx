import React, { useState } from 'react';
import { invoke } from '@forge/bridge';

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
  const [draft, setDraft] = useState(null);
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
    <details className="panel" open>
      <summary>Site setup · administrator draft</summary>
      <p className="notice">
        Configure an independent demo site. Saving is disabled on the original demo site.
        The saved draft enables configured previews and separate sandbox-only trial actions. Only Jira administrators may load or save drafts.
        Never paste credentials or real network data here.
      </p>
      <button disabled={busy} onClick={load}>{draft ? 'Reload draft' : 'Load configuration draft'}</button>
      {draft && (
        <>
          <p>Revision {draft.revision} · {draft.state}. Example identifiers must be replaced with your own demo IDs.</p>
          <label htmlFor="site-config-json">Site binding JSON</label>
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
          <button disabled={busy} onClick={check}>Validate configured bindings</button>
          {diagnostics && (
            <section aria-label="Binding diagnostics">
              <p role="status">Binding diagnostics: {diagnostics.bindingsReady ? 'PASS' : 'FAIL'} · Activation not available</p>
              <ul>{diagnostics.checks.map(check => <li key={check.id}>{check.id}: {check.status}</li>)}</ul>
              <p>Optional products: {Object.entries(diagnostics.optional).map(([name,status]) => name + ': ' + status).join(' · ')}</p>
            </section>
          )}
          <label>
            <input type="checkbox" checked={confirmed} disabled={busy || diagnostics?.bindingsReady !== true}
              onChange={event => setConfirmed(event.target.checked)} />
            I confirm saving these demo bindings as an inactive draft.
          </label>
          <button disabled={busy || !confirmed || diagnostics?.bindingsReady !== true || !['SETUP_REQUIRED','CONFIGURED'].includes(siteMode)} onClick={save}>Save inactive draft</button>
          <button disabled={busy || draft.revision < 1} onClick={runPreview}>Preview saved draft analysis</button>
          <p>Preview reads the saved revision, not unsaved edits, from a configured maintenance issue. Synthetic model only; no changes are made to Jira.</p>
          <section aria-label="Configured analysis history">
            <h3>Model analysis history</h3>
            <p>Record a fresh analysis of the saved draft in app storage. No Jira records are changed.</p>
            <label><input type="checkbox" checked={recordConfirmed}
              disabled={busy || draft.revision < 1} onChange={e=>setRecordConfirmed(e.target.checked)}/>
              I confirm storing this synthetic analysis summary.
            </label>
            <button disabled={busy || draft.revision < 1 || !recordConfirmed}
              onClick={()=>run(()=>invoke('recordConfiguredAnalysis',{expectedRevision:draft.revision,confirmed:recordConfirmed}))}>Record fresh analysis</button>
            <button disabled={busy || draft.revision < 1}
              onClick={()=>run(()=>invoke('getConfiguredAnalysisHistory',{expectedRevision:draft.revision}))}>Load analysis history</button>
            {history && (
              <div>
                <p role="status">{history.saveStatus} · {history.entries.length} / {history.limit} snapshots · Revision {history.revision}</p>
                {history.saveStatus==='LIMIT_REACHED' && <p>History is full. Existing snapshots are retained; no new entry was saved.</p>}
                <ul>{history.entries.map(entry=><li key={entry.slot}>
                  {entry.recordedAt} · {entry.status} · {entry.scenarios.map(s=>s.scenarioId+': '+s.outageMin+' min').join(' · ')}
                </li>)}</ul>
                {history.comparison && <div>
                  <h4>Latest two saved snapshots</h4>
                  <p>{history.comparison.fromStatus} → {history.comparison.toStatus}</p>
                  <ul>{history.comparison.scenarios.map(s=><li key={s.scenarioId}>
                    {s.scenarioId}: {s.previousOutageMin} → {s.currentOutageMin} min ({s.deltaMin>0?'+':''}{s.deltaMin} min)
                  </li>)}</ul>
                </div>}
                <p>{history.disclaimer}</p>
              </div>
            )}
            <h4>Background model risk audit</h4>
            <label><input type="checkbox" checked={auditConfirmed} disabled={busy || draft.revision < 1}
              onChange={e=>setAuditConfirmed(e.target.checked)}/> Submit the current saved history for background analysis.</label>
            <button disabled={busy || draft.revision < 1 || !auditConfirmed} onClick={()=>run(()=>invoke('queueConfiguredRiskAudit',{
              expectedRevision:draft.revision,confirmed:auditConfirmed}))}>Queue risk audit</button>
            <button disabled={busy || draft.revision < 1} onClick={()=>run(()=>invoke('getConfiguredRiskAudit',{
              expectedRevision:draft.revision}))}>Check audit status</button>
            {riskAudit && <div>
              <p role="status">{riskAudit.status} · Revision {riskAudit.revision}</p>
              <p>Only the audit for the current saved history is displayed. A new snapshot requires a new audit.</p>
              {riskAudit.summary && <>
                <p>{riskAudit.summary.recordCount} snapshots · Latest: {riskAudit.summary.latestStatus}</p>
                <ul>{riskAudit.summary.scenarios.map(s=><li key={s.scenarioId}>{s.scenarioId}: latest {s.latestMin} min · maximum {s.maxOutageMin} min
                  {s.deltaMin!==null?' · latest change '+s.deltaMin+' min':''}</li>)}</ul>
              </>}
              <p>{riskAudit.disclaimer}</p>
            </div>}
          </section>
          <button disabled={busy || draft.revision < 1} onClick={prepareActions}>Prepare configured actions</button>
          {actionPlan && (
            <section aria-label="Configured Jira action plan">
              <p>Revision {actionPlan.revision} · {actionPlan.status} · {actionPlan.issueKey}</p>
              <p>{actionPlan.writesEnabled ? 'Development sandbox trial only. No maintenance approval.' : 'Writes disabled. Read-only checks remain available.'}</p>
              {actionPlan.actions.map(action => (
                <label key={action.id} style={{display:'block'}}>
                  <input type="radio" name="configured-action" value={action.id} checked={selectedAction===action.id}
                    disabled={busy || !action.enabled} onChange={()=>{setSelectedAction(action.id);setActionConfirmed(false);}}/>
                  {action.kind} · {action.target}{!action.enabled ? " (disabled)" : ""}
                  {action.kind==='SHIFT' && <span> · {action.oldStart} – {action.oldEnd} → {action.newStart} – {action.newEnd}</span>}
                </label>
              ))}
              <label><input type="checkbox" checked={actionConfirmed}
                disabled={busy || !selectedAction || !activeAction?.enabled} onChange={e=>setActionConfirmed(e.target.checked)}/>
                I confirm this exact action for the configured synthetic records.
              </label>
              <button disabled={busy || !activeAction?.enabled || !selectedAction || !actionConfirmed} onClick={executeAction}>Execute confirmed action</button>
            </section>
          )}
          {operationAudit && <p role="status">Action audit: {operationAudit}. Check the destination if the outcome is uncertain.</p>}
          {actionMessage && <p role="status">{actionMessage}</p>}
          {assetChecks && <ul>{assetChecks.map((c,i)=><li key={i}>{c.issueKey} · {c.resourceId}: {c.status} ({c.matchCount})</li>)}</ul>}
          {preview && (
            <section aria-label="Saved draft analysis preview">
              <p role="status">Revision {preview.revision} · {preview.status} · Read-only</p>
              <ul>{preview.scenarioResults.map(s => <li key={s.scenarioId}>{s.scenarioId}: {s.outageMin} modeled outage minutes</li>)}</ul>
              <ul>{preview.warnings.map((warning,i) => <li key={i}>{warning}</li>)}</ul>
            </section>
          )}
        </>
      )}
      {busy && <p role="status">Checking site configuration…</p>}
      {error && <p role="alert" className="warning">{error}</p>}
    </details>
  );
}





