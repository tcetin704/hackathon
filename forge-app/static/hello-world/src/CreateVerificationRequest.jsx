
import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function CreateVerificationRequest({
  analysis,
  disabled = false,
  onBusyChange,
  onCreated
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const question = analysis?.result?.question;

  if (
    !question ||
    question.evidenceId !== 'E-001' ||
    analysis.result.status === 'SAFE_IN_MODEL'
  ) {
    return null;
  }

  async function createRequest() {
    if (!confirmed || disabled || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setError('');
    onBusyChange?.(true);

    try {
      const response = await invoke(
        'createEvidenceVerificationRequest',
        {
          confirmed: true,
          analysisFingerprint:
            analysis.analysisFingerprint
        }
      );

      if (!response?.ok) {
        setError(
          response?.error?.message ??
          'Could not create verification request.'
        );
        return;
      }

      onCreated?.(response);
    } catch {
      setError(
        'Verification request failed. Check JSM before retrying.'
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <section className="panel">
      <h2>Request evidence verification</h2>

      <p>Evidence: {question.evidenceId}</p>
      <p>Source issue: {analysis.issueKey}</p>

      <p>{question.question}</p>

      <p>
        Verification cost:{' '}
        {question.verificationCost ?? 'Unknown'} TRY
      </p>

      <p>
        Alternative delay cost:{' '}
        {question.alternativeDelayCost ?? 'Unknown'} TRY
      </p>

      <p className="warning">
        This action creates or reuses a Jira Service
        Management verification request. It does not
        approve maintenance.
      </p>

      <label>
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy || disabled}
          onChange={(event) =>
            setConfirmed(event.target.checked)
          }
        />
        {' '}I confirm requesting evidence verification.
      </label>

      <p>
        <button
          type="button"
          disabled={!confirmed || busy || disabled}
          onClick={createRequest}
        >
          {busy
            ? 'Processing request...'
            : 'Create verification request'}
        </button>
      </p>

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
