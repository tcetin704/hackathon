import {usePanelTranslation} from './PanelLanguage';
import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul'
});

export default function ApplyScheduleProposal({
  analysis,
  onApplied,
  onBusyChange,
  disabled = false
}) {
  const panelT=usePanelTranslation();
  const proposal = analysis.scheduleProposal;

  const [confirmed, setConfirmed] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  const attempted = useRef(false);

  const canApply = analysis.issueKey === proposal.issueKey;

  const formatDate = (value) =>
    dateFormatter.format(new Date(value));

  async function applyProposal() {
    if (!confirmed || !canApply || attempted.current || disabled) {
      return;
    }

    attempted.current = true;
    setApplying(true);
    onBusyChange(true);

    let response;

    try {
      response = await invoke(
        'applyJiraMaintenanceShift',
        {
          confirmed: true,
          analysisFingerprint: analysis.analysisFingerprint,
          targetIssueKey: proposal.issueKey
        }
      );
    } catch {
      setError(
        'Update outcome unavailable. Check Jira before retrying.'
      );
    } finally {
      setApplying(false);
      onBusyChange(false);
    }

    if (response?.ok) {
      onApplied(response);
    } else if (response) {
      setError(
        response.error?.message ||
        'Could not update maintenance dates.'
      );
    }
  }

  return (
    <section className="panel">
      <h2>{panelT("Apply recommended schedule")}</h2>

      <p>
        <strong>{panelT("Target issue:")}</strong> {panelT(proposal.issueKey)}
      </p>

      <p>
        <strong>{panelT("Maintenance job:")}</strong> {panelT(proposal.jobId)}
      </p>

      <p>{panelT("All times shown in Europe/Istanbul.")}</p>

      <div className="panel">
        <h3>{panelT("Current schedule")}</h3>
        <p>{panelT("Start: ")}{panelT(formatDate(proposal.oldStart))}</p>
        <p>{panelT("End: ")}{panelT(formatDate(proposal.oldEnd))}</p>
      </div>

      <div className="panel">
        <h3>{panelT("Recommended schedule")}</h3>

        <p className="schedule-success">{panelT("Start: ")}{panelT(formatDate(proposal.newStart))}
        </p>

        <p className="schedule-success">{panelT("End: ")}{panelT(formatDate(proposal.newEnd))}
        </p>

        <p>{panelT("Delay: ")}{panelT(proposal.delayMin)}{panelT(" minutes")}</p>

        <p>{panelT("Modeled cost: ")}{panelT(proposal.delayCost ?? 'Unknown')} USD
        </p>
      </div>

      <p className="notice">{panelT("Model-verified proposal only. Updating dates does not approve maintenance.")}</p>

      {panelT(!canApply && (
        <p className="warning">{panelT("Open ")}{panelT(proposal.issueKey)}{panelT(" and run the analysis there to apply this change.")}</p>
      ))}

      {panelT(canApply && (
        <>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={applying || !!error || disabled}
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
            />
            {panelT(' ')}{panelT("I confirm updating these maintenance dates in Jira.")}</label>

          <div className="analysis-actions">
            <button
              onClick={applyProposal}
              disabled={!confirmed || applying || !!error || disabled}
            >
              {panelT(applying
                ? 'Updating Jira...'
                : 'Apply recommended schedule')}
            </button>
          </div>
        </>
      ))}

      {panelT(error && (
        <p className="warning" role="alert">
          {panelT(error)}
        </p>
      ))}
    </section>
  );
}
