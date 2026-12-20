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
      <h2>Apply recommended schedule</h2>

      <p>
        <strong>Target issue:</strong> {proposal.issueKey}
      </p>

      <p>
        <strong>Maintenance job:</strong> {proposal.jobId}
      </p>

      <p>All times shown in Europe/Istanbul.</p>

      <div className="panel">
        <h3>Current schedule</h3>
        <p>Start: {formatDate(proposal.oldStart)}</p>
        <p>End: {formatDate(proposal.oldEnd)}</p>
      </div>

      <div className="panel">
        <h3>Recommended schedule</h3>

        <p className="schedule-success">
          Start: {formatDate(proposal.newStart)}
        </p>

        <p className="schedule-success">
          End: {formatDate(proposal.newEnd)}
        </p>

        <p>Delay: {proposal.delayMin} minutes</p>

        <p>
          Modeled cost: {proposal.delayCost ?? 'Unknown'} TRY
        </p>
      </div>

      <p className="notice">
        Model-verified proposal only.
        Updating dates does not approve maintenance.
      </p>

      {!canApply && (
        <p className="warning">
          Open {proposal.issueKey} and run the analysis
          there to apply this change.
        </p>
      )}

      {canApply && (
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
            {' '}
            I confirm updating these maintenance dates in Jira.
          </label>

          <div className="analysis-actions">
            <button
              onClick={applyProposal}
              disabled={!confirmed || applying || !!error || disabled}
            >
              {applying
                ? 'Updating Jira...'
                : 'Apply recommended schedule'}
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}