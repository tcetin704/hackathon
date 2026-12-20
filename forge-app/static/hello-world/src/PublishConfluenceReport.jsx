
import React, { useRef, useState } from 'react';
import { invoke, router } from '@forge/bridge';

export default function PublishConfluenceReport({
  analysis,
  disabled = false,
  onBusyChange
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  const inFlight = useRef(false);

  async function publishReport() {
    if (!confirmed || disabled || inFlight.current || report) {
      return;
    }

    inFlight.current = true;
    setPublishing(true);
    setError('');
    onBusyChange?.(true);

    try {
      const response = await invoke(
        'publishConfluenceRiskReport',
        {
          confirmed: true,
          analysisFingerprint: analysis.analysisFingerprint
        }
      );

      if (!response?.ok) {
        setError(
          response?.error?.message ??
          'Could not publish the Confluence report.'
        );
        return;
      }

      setReport(response);
    } catch {
      setError(
        'Publication outcome unavailable. Check Confluence before retrying.'
      );
    } finally {
      inFlight.current = false;
      setPublishing(false);
      onBusyChange?.(false);
    }
  }

  async function openReport() {
    try {
      await router.open(report.pageUrl);
    } catch {
      setError('Could not open the report page.');
    }
  }

  return (
    <section className="panel">
      <h2>Publish risk report to Confluence</h2>

      <p>
        Source issue: {analysis.issueKey}
      </p>

      <p>
        Risk status: {analysis.result.status}
      </p>

      <p>
        Destination: CutWitness Risk Reports (CWRISK)
      </p>

      {!report && (
        <>
          <p className="notice">
            A risk report will be generated automatically
            from the current analysis. Publication does not
            approve maintenance.
          </p>

          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={publishing || disabled}
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
            />
            {' '}I confirm publishing this report to Confluence.
          </label>

          <p>
            <button
              type="button"
              disabled={!confirmed || publishing || disabled}
              onClick={publishReport}
            >
              {publishing
                ? 'Publishing report...'
                : 'Publish Confluence report'}
            </button>
          </p>
        </>
      )}

      {report && (
        <>
          <p className="schedule-success" role="status">
            {report.alreadyExists
              ? 'Existing Confluence report reused.'
              : 'Confluence report published successfully.'}
          </p>

          <p>Page ID: {report.pageId}</p>

          <button
            type="button"
            onClick={openReport}
          >
            Open Confluence report
          </button>

          <p>
            Run analysis again to publish another snapshot.
          </p>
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
