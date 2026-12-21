import {usePanelTranslation} from './PanelLanguage';
import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function JiraIssueDetails() {
  const panelT=usePanelTranslation();
  const [issue, setIssue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadIssue() {
      setLoading(true);
      setIssue(null);
      setError('');

      try {
        const response = await invoke('getCurrentJiraIssue');

        if (!active) return;

        if (response?.ok && response.issue) {
          setIssue(response.issue);
        } else {
          setError(
            response?.error?.message ||
            'Could not read Jira issue.'
          );
        }
      } catch {
        if (active) {
          setError('Jira connection unavailable.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadIssue();

    return () => {
      active = false;
    };
  }, [reload]);

  return (
    <section className="panel">
      <h2>{panelT("Jira issue details")}</h2>

      {panelT(loading && <p>{panelT("Loading Jira issue...")}</p>)}

      {panelT(error && (
        <p className="warning" role="alert">
          {panelT(error)}
        </p>
      ))}

      {panelT(issue && (
        <>
          <p className="schedule-success">
            <strong>{panelT("Connected to Jira")}</strong>
          </p>

          <p><strong>{panelT("Issue:")}</strong> {issue.key}</p>
          <p><strong>{panelT("Summary:")}</strong> {issue.summary ?? panelT("Unknown")}</p>
          <p><strong>{panelT("Project:")}</strong> {issue.projectName ?? panelT("Unknown")}</p>
          <p><strong>{panelT("Type:")}</strong> {issue.issueType ?? panelT("Unknown")}</p>
          <p><strong>{panelT("Status:")}</strong> {issue.status ?? panelT("Unknown")}</p>

          <p>
            <strong>{panelT("Labels:")}</strong>{panelT(' ')}
            {issue.labels.length
              ? issue.labels.join(', ')
              : 'None'}
          </p>

          <p>
            <strong>{panelT("Jira due date:")}</strong>{panelT(' ')}
            {issue.dueDate ?? panelT("Not set")}
          </p>

          <p className="notice">{panelT("Jira maintenance analysis uses maintenance records from the configured demo project. Other analysis modes use synthetic data or manually imported NetBox snapshots.")}</p>
        </>
      ))}

      <button
        onClick={() => setReload((value) => value + 1)}
        disabled={loading}
      >{panelT("Refresh issue")}</button>
    </section>
  );
}
