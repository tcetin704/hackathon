import {usePanelTranslation} from './PanelLanguage';
import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function SaveAnalysisComment({ analysis }) {
  const panelT=usePanelTranslation();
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
      <h2>{panelT("Save analysis report")}</h2>

      <p>
        <strong>{panelT("Target issue:")}</strong> {panelT(analysis.issueKey)}
      </p>

      <p>
        <strong>{panelT("Risk status:")}</strong> {panelT(analysis.result.status)}
      </p>

      <p className="notice">{panelT("The report will be added as a Jira comment. This does not approve maintenance.")}</p>

      <label>
        <input
          type="checkbox"
          checked={confirmed}
          disabled={saving || !!saved || !!error}
          onChange={(event) =>
            setConfirmed(event.target.checked)
          }
        />
        {panelT(' ')}{panelT("I confirm saving this analysis to Jira.")}</label>

      <div className="analysis-actions">
        <button
          onClick={saveReport}
          disabled={!confirmed || saving || !!saved || !!error}
        >
          {panelT(saving ? 'Saving...' : 'Save analysis to Jira')}
        </button>
      </div>

      {panelT(saved && (
        <p className="schedule-success" role="status">{panelT("Analysis saved to ")}{panelT(saved.issueKey)}.
          {panelT(saved.commentId && ` Comment ID: ${saved.commentId}`)}
        </p>
      ))}

      {panelT(error && (
        <p className="warning" role="alert">
          {panelT(error)}
        </p>
      ))}
    </section>
  );
}
