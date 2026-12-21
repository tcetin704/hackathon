import {usePanelTranslation} from './PanelLanguage';
import React, { useEffect, useRef, useState } from 'react';
import { invoke, view } from '@forge/bridge';

const formatDate = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul' });

export default function TeamworkGraphContext() {
  const panelT=usePanelTranslation();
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

  if (!issueKey) return error ? <p className="warning">{panelT(error)}</p> : null;

  return (
    <section className="panel">
      <h2>{panelT("Teamwork Graph — coordination context")}</h2>
      <p>{panelT("Compare maintenance and evidence-request relationships in Teamwork Graph with current Jira links.")}</p>
      <button onClick={loadContext} disabled={busy}>
        {panelT(busy ? 'Checking relationships...' : 'Check Teamwork Graph')}
      </button>
      {panelT(error && <p role="alert" className="warning">{panelT(error)}</p>)}
      {panelT(result && (
        <>
          <p role="status" className={result.graphStatus === 'MATCHED' ? 'schedule-success' : 'notice'}>
            <strong>{panelT("Graph status:")}</strong> {panelT(result.graphStatus)}
          </p>
          <p>{panelT(result.graphMessage)}</p>
          {panelT(result.verificationStatus && <p>{panelT("Configured revision ")}{panelT(result.revision)}{panelT(" · Verification request: ")}{panelT(result.verificationStatus)}</p>)}
          {panelT(result.graphStatus !== 'UNAVAILABLE' && (
            <p>{panelT("Source: live Atlassian Teamwork Graph API. ")}{panelT(result.matchedCount)} / {panelT(result.jiraLinks.length)}{panelT(" Jira links matched.")}</p>
          ))}
          <h3>{panelT("Live Jira links")}</h3>
          <p>{panelT("Graph compares work item identities across hierarchy relationships, not individual link types.")}</p>
          {panelT(!result.jiraLinks.length && <p>{panelT("No eligible maintenance or evidence-request links returned by Jira.")}</p>)}
          {panelT(result.jiraLinks.map(link => {
            const hasMatch = result.graphLinks.some(node => node.issueKey === link.issueKey && (result.source==='CONFIGURED_TEAMWORK_GRAPH' || node.ari === link.ari));
            return (
              <div className="panel" key={link.ari ?? link.issueKey}>
                <p><strong>{panelT(link.issueKey)}</strong> — {panelT(link.category === 'EVIDENCE_REQUEST' ? 'Evidence verification request' : 'Maintenance task')}</p>
                {panelT(link.summary && <p>{link.summary}</p>)}
                <p>{panelT("Jira relationship: ")}{panelT(link.relations.join(', '))}</p>
                <p>{panelT("Graph: ")}{panelT(result.graphStatus === 'UNAVAILABLE' ? 'Not checked' : hasMatch ? 'Visible in graph' : 'Not returned')}</p>
              </div>
            );
          }))}
          {panelT(result.graphOnlyLinks.length > 0 && (
            <>
              <h3>{panelT("Graph-only relationships")}</h3>
              {panelT(result.graphOnlyLinks.map(link => <p key={link.ari ?? link.issueKey}>{panelT(link.issueKey)}{panelT(" — not confirmed by live Jira links.")}</p>))}
            </>
          ))}
          <p>{panelT("Checked: ")}{panelT(formatDate(result.checkedAt))} (Europe/Istanbul)</p>
          <p className="notice">{panelT(result.disclaimer)}</p>
        </>
      ))}
    </section>
  );
}



