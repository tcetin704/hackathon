import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function JiraIssueDetails() {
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
      <h2>Jira issue details</h2>

      {loading && <p>Loading Jira issue...</p>}

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}

      {issue && (
        <>
          <p className="schedule-success">
            <strong>Connected to Jira</strong>
          </p>

          <p><strong>Issue:</strong> {issue.key}</p>
          <p><strong>Summary:</strong> {issue.summary ?? 'Unknown'}</p>
          <p><strong>Project:</strong> {issue.projectName ?? 'Unknown'}</p>
          <p><strong>Type:</strong> {issue.issueType ?? 'Unknown'}</p>
          <p><strong>Status:</strong> {issue.status ?? 'Unknown'}</p>

          <p>
            <strong>Labels:</strong>{' '}
            {issue.labels.length
              ? issue.labels.join(', ')
              : 'None'}
          </p>

          <p>
            <strong>Jira due date:</strong>{' '}
            {issue.dueDate ?? 'Not set'}
          </p>

          <p className="notice">
            Jira maintenance analysis uses maintenance records from the
            configured demo project. Other analysis modes use synthetic data
            or manually imported NetBox snapshots.
          </p>
        </>
      )}

      <button
        onClick={() => setReload((value) => value + 1)}
        disabled={loading}
      >
        Refresh issue
      </button>
    </section>
  );
}