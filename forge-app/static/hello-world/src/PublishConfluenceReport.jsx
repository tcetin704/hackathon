import {usePanelTranslation} from './PanelLanguage';

import React, { useRef, useState } from 'react';
import { invoke, router } from '@forge/bridge';

export default function PublishConfluenceReport({
  analysis,
  disabled = false,
  onBusyChange
}) {
  const panelT=usePanelTranslation();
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
      <h2>{panelT("Publish risk report to Confluence")}</h2>

      <p>{panelT("Source issue: ")}{panelT(analysis.issueKey)}
      </p>

      <p>{panelT("Risk status: ")}{panelT(analysis.result.status)}
      </p>

      <p>{panelT("Destination: CutWitness Risk Reports (CWRISK)")}</p>

      {panelT(!report && (
        <>
          <p className="notice">{panelT("A risk report will be generated automatically from the current analysis. Publication does not approve maintenance.")}</p>

          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={publishing || disabled}
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
            />
            {panelT(' ')}{panelT("I confirm publishing this report to Confluence.")}</label>

          <p>
            <button
              type="button"
              disabled={!confirmed || publishing || disabled}
              onClick={publishReport}
            >
              {panelT(publishing
                ? 'Publishing report...'
                : 'Publish Confluence report')}
            </button>
          </p>
        </>
      ))}

      {panelT(report && (
        <>
          <p className="schedule-success" role="status">
            {panelT(report.alreadyExists
              ? 'Existing Confluence report reused.'
              : 'Confluence report published successfully.')}
          </p>

          <p>{panelT("Page ID: ")}{panelT(report.pageId)}</p>

          <button
            type="button"
            onClick={openReport}
          >{panelT("Open Confluence report")}</button>

          <p>{panelT("Run analysis again to publish another snapshot.")}</p>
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

