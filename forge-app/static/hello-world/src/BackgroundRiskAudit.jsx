import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

const formatDate = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul' });
const formatDelta = value => value == null ? 'Not comparable' : (value > 0 ? '+' : '') + value + ' min';

export default function BackgroundRiskAudit({ issueKey, historyLoaded }) {
  const [audit, setAudit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function call(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    // If a new submission fails ambiguously, the next status check reads the latest request.
    if (action === 'queueJiraRiskAudit') setAudit(null);

    try {
      const response = await invoke(action, action === 'getJiraRiskAudit' && audit?.auditId
        ? { auditId: audit.auditId } : {});
      if (!mounted.current) return;
      if (!response?.ok || response.issueKey !== issueKey) {
        setError(response?.error?.message ?? 'Background audit unavailable.');
        return;
      }
      setAudit(response);
    } catch {
      if (mounted.current) setError('Audit outcome unavailable. Check status before retrying.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const pendingStatus = ['QUEUED', 'SUBMISSION_PENDING', 'SUBMISSION_UNCONFIRMED', 'UNCONFIRMED'].includes(audit?.status);
  const summary = audit?.summary;

  return (
    <section className="panel">
      <h2>Background risk audit</h2>
      <p>Queue a Forge Async Events job to compare up to 10 saved analyses for this issue. The audit does not change the maintenance schedule.</p>
      <div className="analysis-actions">
        <button disabled={busy || !historyLoaded} onClick={() => call('queueJiraRiskAudit')}>
          {busy ? 'Please wait...' : 'Queue risk history audit'}
        </button>
        <button disabled={busy} onClick={() => call('getJiraRiskAudit')}>
          Check audit status
        </button>
      </div>
      {!historyLoaded && <p>Load analysis history with at least one saved record to enable queuing.</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      {audit?.status === 'NO_AUDIT' && <p>No audit has been queued yet.</p>}
      {audit && audit.status !== 'NO_AUDIT' && (
        <>
          <p role="status"><strong>Status:</strong> {audit.status}</p>
          {audit.forgeJobId && <p style={{ overflowWrap: 'anywhere' }}>Forge job ID: {audit.forgeJobId}</p>}
          {audit.createdAt && <p>Requested: {formatDate(audit.createdAt)} (Europe/Istanbul)</p>}
          {pendingStatus && (
            <p className="notice">Processing occurs in the background. Check status again later; an unconfirmed submission may still complete.</p>
          )}
          {audit.status === 'FAILED' && <p className="warning" role="alert">{audit.message}</p>}
          {audit.status === 'COMPLETED' && summary && (
            <>
              <p className="schedule-success">Background audit completed and stored in Forge KVS.</p>
              <p>Compared {summary.recordCount} of {summary.scannedCount} scanned snapshots.</p>
              {summary.scanIncomplete && <p className="warning">The history scan was capped; results cover only the scanned subset.</p>}
              <p>Latest scanned risk: <strong>{summary.latest.riskStatus}</strong></p>
              <p>Previous risk: {summary.previous?.riskStatus ?? 'No earlier snapshot'}</p>
              {summary.previous && !summary.comparable && <p>Different analysis horizons; deltas are unavailable.</p>}
              {summary.riskCounts.map(item => (
                <p key={item.riskStatus}>{item.riskStatus}: {item.count} snapshot(s)</p>
              ))}
              {summary.scenarios.map(scenario => (
                <div className="panel" key={scenario.scenarioId}>
                  <strong>{scenario.scenarioId}</strong>
                  <p>Latest modeled outage: {scenario.latestMin ?? 'Unavailable'} min</p>
                  <p>Previous modeled outage: {scenario.previousMin == null ? 'Unavailable' : scenario.previousMin + ' min'}</p>
                  <p>Change: {formatDelta(scenario.deltaMin)}</p>
                  <p>Maximum observed modeled outage: {scenario.maxOutageMin} min ({scenario.observedRecords} snapshots)</p>
                </div>
              ))}
              <p>Snapshots with evidence questions: {summary.recordsWithEvidenceQuestions}</p>
              <p>Completed: {formatDate(audit.completedAt)} (Europe/Istanbul)</p>
              <p className="notice">Historical model results only, not live measurements or maintenance approvals.</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
