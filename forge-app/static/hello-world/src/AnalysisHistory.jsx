import React, { useEffect, useRef, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import BackgroundRiskAudit from './BackgroundRiskAudit';

const formatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul'
});

export default function AnalysisHistory({ analysis }) {
  const [issueKey, setIssueKey] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    mounted.current = true;
    view.getContext().then(context => {
      if (mounted.current) setIssueKey(context?.extension?.issue?.key ?? '');
    }).catch(() => {
      if (mounted.current) setError('Could not identify the current Jira issue.');
    });
    return () => { mounted.current = false; };
  }, []);

  const history = analysis?.issueKey === issueKey ? analysis.history : null;

  async function loadHistory() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setData(null);
    setError('');

    try {
      const response = await invoke('getJiraAnalysisHistory');
      if (!mounted.current) return;
      if (!response?.ok || response.issueKey !== issueKey) {
        setError(response?.error?.message || 'Could not load history.');
        return;
      }
      setData(response);
    } catch {
      if (mounted.current) setError('History service unavailable. Please retry.');
    } finally {
      pending.current = false;
      if (mounted.current) setLoading(false);
    }
  }

  if (!['CWMAINT-1', 'CWMAINT-2', 'CWMAINT-3'].includes(issueKey)) {
    return error ? <p className="warning" role="alert">{error}</p> : null;
  }

  return (
    <section className="panel">
      <h2>Analysis history</h2>
      <p>Persistent Forge KVS snapshots for {issueKey}. Historical results are not maintenance approvals.</p>

      {history?.status === 'SAVED' && (
        <p className="schedule-success" role="status">Analysis saved to history.</p>
      )}
      {history?.status === 'ALREADY_SAVED' && (
        <p className="schedule-success" role="status">This analysis is already in history. No duplicate created.</p>
      )}
      {history?.status === 'UNAVAILABLE' && (
        <p className="warning" role="alert">{history.message}</p>
      )}

      <button onClick={loadHistory} disabled={loading}>
        {loading ? 'Loading history...' : data ? 'Refresh history' : 'Load analysis history'}
      </button>

      {error && <p className="warning" role="alert">{error}</p>}

      {data && (
        <>
          <p>Showing {data.entries.length} of {data.scannedCount} scanned snapshots (Europe/Istanbul).</p>
          {data.scanIncomplete && (
            <p className="warning">More than 100 snapshots may exist. This bounded view is not guaranteed to contain the latest overall.</p>
          )}
          {!data.entries.length && <p>No saved analyses yet. Run a Jira maintenance analysis first.</p>}

          {data.entries.map(entry => (
            <div className="panel" key={entry.analysisFingerprint}>
              <p><strong>{entry.riskStatus}</strong></p>
              <p>{formatter.format(new Date(entry.savedAt))}</p>
              {entry.scenarios.map(scenario => (
                <p key={scenario.scenarioId}>{scenario.scenarioId}: {scenario.outageMin} min modeled outage</p>
              ))}
              {entry.recommendation && (
                <p>Recommendation: delay {entry.recommendation.jobId} by {entry.recommendation.delayMin} min; modeled cost {entry.recommendation.delayCost ?? 'Unknown'} TRY.</p>
              )}
              {entry.evidenceId && <p>Evidence: {entry.evidenceId}</p>}
              <details>
                <summary>Snapshot details</summary>
                <p>Horizon start: {formatter.format(new Date(entry.horizonStart))}</p>
                {entry.jobs.map(job => (
                  <p key={job.jobId}>{job.issueKey} / {job.jobId}: start +{job.startMin} min, duration {job.durationMin} min, resources {job.affectedResourceIds.join(', ')}</p>
                ))}
                <p style={{ overflowWrap: 'anywhere' }}>Fingerprint: {entry.analysisFingerprint}</p>
              </details>
            </div>
          ))}
        </>
      )}
      <BackgroundRiskAudit issueKey={issueKey} historyLoaded={Boolean(data?.entries?.length)} />
    </section>
  );
}
