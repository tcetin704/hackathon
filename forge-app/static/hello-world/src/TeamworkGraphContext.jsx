import React, { useEffect, useRef, useState } from 'react';
import { invoke, view } from '@forge/bridge';

const formatDate = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul' });

export default function TeamworkGraphContext() {
  const [issueKey, setIssueKey] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    view.getContext().then(context => {
      if (mounted.current) setIssueKey(context?.extension?.issue?.key ?? '');
    }).catch(() => {
      if (mounted.current) setError('Could not identify Jira context.');
    });
    return () => { mounted.current = false; };
  }, []);

  async function loadContext() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setResult(null);
    setError('');
    try {
      const response = await invoke('getJiraTeamworkGraphContext');
      if (!mounted.current) return;
      if (!response?.ok || response.issueKey !== issueKey) {
        setError(response?.error?.message ?? 'Could not read coordination context.');
      } else setResult(response);
    } catch {
      if (mounted.current) setError('Coordination context service unavailable. Please retry.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  if (!issueKey) return error ? <p className="warning">{error}</p> : null;

  return (
    <section className="panel">
      <h2>Teamwork Graph — coordination context</h2>
      <p>Compare maintenance and evidence-request relationships in Teamwork Graph with current Jira links.</p>
      <button onClick={loadContext} disabled={busy}>
        {busy ? 'Checking relationships...' : 'Check Teamwork Graph'}
      </button>
      {error && <p role="alert" className="warning">{error}</p>}
      {result && (
        <>
          <p role="status" className={result.graphStatus === 'MATCHED' ? 'schedule-success' : 'notice'}>
            <strong>Graph status:</strong> {result.graphStatus}
          </p>
          <p>{result.graphMessage}</p>
          {result.verificationStatus && <p>Configured revision {result.revision} · Verification request: {result.verificationStatus}</p>}
          {result.graphStatus !== 'UNAVAILABLE' && (
            <p>Source: live Atlassian Teamwork Graph API. {result.matchedCount} / {result.jiraLinks.length} Jira links matched.</p>
          )}
          <h3>Live Jira links</h3>
          <p>Graph compares work item identities across hierarchy relationships, not individual link types.</p>
          {!result.jiraLinks.length && <p>No eligible maintenance or evidence-request links returned by Jira.</p>}
          {result.jiraLinks.map(link => {
            const hasMatch = result.graphLinks.some(node => node.issueKey === link.issueKey && (result.source==='CONFIGURED_TEAMWORK_GRAPH' || node.ari === link.ari));
            return (
              <div className="panel" key={link.ari ?? link.issueKey}>
                <p><strong>{link.issueKey}</strong> — {link.category === 'EVIDENCE_REQUEST' ? 'Evidence verification request' : 'Maintenance task'}</p>
                {link.summary && <p>{link.summary}</p>}
                <p>Jira relationship: {link.relations.join(', ')}</p>
                <p>Graph: {result.graphStatus === 'UNAVAILABLE' ? 'Not checked' : hasMatch ? 'Visible in graph' : 'Not returned'}</p>
              </div>
            );
          })}
          {result.graphOnlyLinks.length > 0 && (
            <>
              <h3>Graph-only relationships</h3>
              {result.graphOnlyLinks.map(link => <p key={link.ari ?? link.issueKey}>{link.issueKey} — not confirmed by live Jira links.</p>)}
            </>
          )}
          <p>Checked: {formatDate(result.checkedAt)} (Europe/Istanbul)</p>
          <p className="notice">{result.disclaimer}</p>
        </>
      )}
    </section>
  );
}


