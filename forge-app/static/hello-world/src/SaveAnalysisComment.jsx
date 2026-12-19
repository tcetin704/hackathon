import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function SaveAnalysisComment({ analysis }) {
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');

  const attempted = useRef(false);

  async function saveReport() {
    if (!confirmed || attempted.current) return;

    attempted.current = true;
    setSaving(true);
    setError('');

    try {
      const response = await invoke(
        'saveJiraMaintenanceAnalysis',
        {
          confirmed: true,
          analysisFingerprint: analysis.analysisFingerprint
        }
      );

      if (response?.ok) {
        setSaved(response);
      } else {
        setError(
          response?.error?.message ||
          'Could not save analysis.'
        );
      }
    } catch {
      setError(
        'Save outcome unavailable. Check Jira comments before retrying.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel">
      <h2>Save analysis report</h2>

      <p>
        <strong>Target issue:</strong> {analysis.issueKey}
      </p>

      <p>
        <strong>Risk status:</strong> {analysis.result.status}
      </p>

      <p className="notice">
        The report will be added as a Jira comment.
        This does not approve maintenance.
      </p>

      <label>
        <input
          type="checkbox"
          checked={confirmed}
          disabled={saving || !!saved || !!error}
          onChange={(event) =>
            setConfirmed(event.target.checked)
          }
        />
        {' '}
        I confirm saving this analysis to Jira.
      </label>

      <div className="analysis-actions">
        <button
          onClick={saveReport}
          disabled={!confirmed || saving || !!saved || !!error}
        >
          {saving ? 'Saving...' : 'Save analysis to Jira'}
        </button>
      </div>

      {saved && (
        <p className="schedule-success" role="status">
          Analysis saved to {saved.issueKey}.
          {saved.commentId && ` Comment ID: ${saved.commentId}`}
        </p>
      )}

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}