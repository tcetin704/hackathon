import {usePanelTranslation} from './PanelLanguage';
import React, { useEffect, useRef, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import BackgroundRiskAudit from './BackgroundRiskAudit';

const formatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul'
});

export default function AnalysisHistory({ analysis }) {
  const panelT=usePanelTranslation();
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
    return error ? <p className="warning" role="alert">{panelT(error)}</p> : null;
  }

  return (
    <section className="panel">
      <h2>{panelT("Analysis history")}</h2>
      <p>{panelT("Persistent Forge KVS snapshots for ")}{panelT(issueKey)}{panelT(". Historical results are not maintenance approvals.")}</p>

      {panelT(history?.status === 'SAVED' && (
        <p className="schedule-success" role="status">{panelT("Analysis saved to history.")}</p>
      ))}
      {panelT(history?.status === 'ALREADY_SAVED' && (
        <p className="schedule-success" role="status">{panelT("This analysis is already in history. No duplicate created.")}</p>
      ))}
      {panelT(history?.status === 'UNAVAILABLE' && (
        <p className="warning" role="alert">{panelT(history.message)}</p>
      ))}

      <button onClick={loadHistory} disabled={loading}>
        {panelT(loading ? 'Loading history...' : data ? 'Refresh history' : 'Load analysis history')}
      </button>

      {panelT(error && <p className="warning" role="alert">{panelT(error)}</p>)}

      {panelT(data && (
        <>
          <p>{panelT("Showing ")}{panelT(data.entries.length)}{panelT(" of ")}{panelT(data.scannedCount)}{panelT(" scanned snapshots (Europe/Istanbul).")}</p>
          {panelT(data.scanIncomplete && (
            <p className="warning">{panelT("More than 100 snapshots may exist. This bounded view is not guaranteed to contain the latest overall.")}</p>
          ))}
          {panelT(!data.entries.length && <p>{panelT("No saved analyses yet. Run a Jira maintenance analysis first.")}</p>)}

          {panelT(data.entries.map(entry => (
            <div className="panel" key={entry.analysisFingerprint}>
              <p><strong>{panelT(entry.riskStatus)}</strong></p>
              <p>{panelT(formatter.format(new Date(entry.savedAt)))}</p>
              {panelT(entry.scenarios.map(scenario => (
                <p key={scenario.scenarioId}>{panelT(scenario.scenarioId)}: {panelT(scenario.outageMin)}{panelT(" min modeled outage")}</p>
              )))}
              {panelT(entry.recommendation && (
                <p>{panelT("Recommendation: delay ")}{panelT(entry.recommendation.jobId)}{panelT(" by ")}{panelT(entry.recommendation.delayMin)}{panelT(" min; modeled cost ")}{entry.currency==='USD'?panelT(entry.recommendation.delayCost ?? 'Unknown')+' USD':panelT('Legacy amount unavailable (currency not recorded).')}</p>
              ))}
              {panelT(entry.evidenceId && <p>{panelT("Evidence: ")}{panelT(entry.evidenceId)}</p>)}
              <details>
                <summary>{panelT("Snapshot details")}</summary>
                <p>{panelT("Horizon start: ")}{panelT(formatter.format(new Date(entry.horizonStart)))}</p>
                {panelT(entry.jobs.map(job => (
                  <p key={job.jobId}>{panelT(job.issueKey)} / {panelT(job.jobId)}{panelT(": start +")}{panelT(job.startMin)}{panelT(" min, duration ")}{panelT(job.durationMin)}{panelT(" min, resources ")}{panelT(job.affectedResourceIds.join(', '))}</p>
                )))}
                <p style={{ overflowWrap: 'anywhere' }}>{panelT("Fingerprint: ")}{panelT(entry.analysisFingerprint)}</p>
              </details>
            </div>
          )))}
        </>
      ))}
      <BackgroundRiskAudit issueKey={issueKey} historyLoaded={Boolean(data?.entries?.length)} />
    </section>
  );
}

