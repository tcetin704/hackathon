import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function CreateConflictLink({
  analysis,
  onCreated,
  onBusyChange,
  disabled
}) {
  const proposals = analysis.conflictLinkProposals ?? [];

  const [selectedKey, setSelectedKey] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const attempted = useRef(false);

  const selected = proposals.find(
    item => item.targetIssueKey === selectedKey
  );

  async function createLink() {
    if (
      !selected ||
      !confirmed ||
      disabled ||
      attempted.current
    ) {
      return;
    }

    attempted.current = true;
    setSaving(true);
    onBusyChange(true);

    let response;

    try {
      response = await invoke(
        'createMaintenanceConflictLink',
        {
          confirmed: true,
          analysisFingerprint: analysis.analysisFingerprint,
          targetIssueKey: selected.targetIssueKey
        }
      );
    } catch {
      setError(
        'Link outcome unavailable. Check Jira before retrying.'
      );
    } finally {
      setSaving(false);
      onBusyChange(false);
    }

    if (response?.ok) {
      onCreated(response);
    } else if (response) {
      setError(
        response.error?.message ||
        'Could not create maintenance link.'
      );
    }
  }

  return (
    <section className="panel">
      <h2>Related maintenance conflicts</h2>

      <p>
        Current issue: <strong>{analysis.issueKey}</strong>
      </p>

      {proposals.length === 0 ? (
        <p>
          No related outage witnesses in the current model.
        </p>
      ) : (
        <>
          <p>
            Select a maintenance issue that appears in an
            outage witness together with this issue.
          </p>

          <label>
            Related issue
            <select
              value={selectedKey}
              disabled={disabled || saving || !!error}
              onChange={event => {
                setSelectedKey(event.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">
                Select maintenance issue
              </option>

              {proposals.map(item => (
                <option
                  key={item.targetIssueKey}
                  value={item.targetIssueKey}
                >
                  {item.targetIssueKey} / {item.targetJobId}
                </option>
              ))}
            </select>
          </label>

          {selected && (
            <div className="panel">
              <h3>Outage witness evidence</h3>

              {selected.witnesses.map((witness, index) => (
                <div key={index}>
                  <p>
                    <strong>Scenario:</strong>{' '}
                    {witness.scenarioId}
                  </p>

                  <p>
                    Minute {witness.startMin}–
                    {witness.endMin}
                  </p>

                  <p>
                    Witness: {witness.witnessJobIds.join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}

          <p className="notice">
            This creates a Jira "relates to" link.
            It does not prove that two jobs alone cause
            an outage or approve maintenance.
          </p>

          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={
                !selected || disabled || saving || !!error
              }
              onChange={event =>
                setConfirmed(event.target.checked)
              }
            />
            {' '}I confirm creating this Jira issue link.
          </label>

          <div className="analysis-actions">
            <button
              onClick={createLink}
              disabled={
                !selected ||
                !confirmed ||
                disabled ||
                saving ||
                !!error
              }
            >
              {saving
                ? 'Creating Jira link...'
                : 'Link maintenance issues'}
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