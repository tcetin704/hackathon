import {usePanelTranslation} from './PanelLanguage';

import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function CreateVerificationRequest({
  analysis,
  disabled = false,
  onBusyChange,
  onCreated
}) {
  const panelT=usePanelTranslation();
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
      <h2>{panelT("Request evidence verification")}</h2>

      <p>{panelT("Evidence: ")}{panelT(question.evidenceId)}</p>
      <p>{panelT("Source issue: ")}{panelT(analysis.issueKey)}</p>

      <p>{panelT(question.question)}</p>

      <p>{panelT("Verification cost:")}{panelT(' ')}
        {panelT(question.verificationCost ?? 'Unknown')} TRY
      </p>

      <p>{panelT("Alternative delay cost:")}{panelT(' ')}
        {panelT(question.alternativeDelayCost ?? 'Unknown')} TRY
      </p>

      <p className="warning">{panelT("This action creates or reuses a Jira Service Management verification request. It does not approve maintenance.")}</p>

      <label>
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy || disabled}
          onChange={(event) =>
            setConfirmed(event.target.checked)
          }
        />
        {panelT(' ')}{panelT("I confirm requesting evidence verification.")}</label>

      <p>
        <button
          type="button"
          disabled={!confirmed || busy || disabled}
          onClick={createRequest}
        >
          {panelT(busy
            ? 'Processing request...'
            : 'Create verification request')}
        </button>
      </p>

      {panelT(error && (
        <p className="warning" role="alert">
          {panelT(error)}
        </p>
      ))}
    </section>
  );
}

