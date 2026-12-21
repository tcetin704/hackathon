import {usePanelTranslation} from './PanelLanguage';
import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function CheckAssetsInventory({ analysis }) {
  const panelT=usePanelTranslation();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const inFlight = useRef(false);

  async function checkInventory() {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setChecking(true);
    setError('');
    setResult(null);

    try {
      const response = await invoke(
        'verifyJiraMaintenanceAssets',
        {
          analysisFingerprint: analysis.analysisFingerprint
        }
      );

      if (response?.ok) {
        setResult(response);
      } else {
        setError(
          response?.error?.message ||
          'Assets verification failed.'
        );
      }
    } catch {
      setError('Unable to contact Jira Assets.');
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }

  return (
    <section className="panel">
      <h2>{panelT("Jira Assets inventory verification")}</h2>

      <p>{panelT("Verify maintenance resources against the live Jira Assets inventory.")}</p>

      <div className="analysis-actions">
        <button
          onClick={checkInventory}
          disabled={checking}
        >
          {panelT(checking
            ? 'Checking Jira Assets...'
            : 'Verify Assets inventory')}
        </button>
      </div>

      {panelT(error && (
        <p className="warning" role="alert">
          {panelT(error)}
        </p>
      ))}

      {panelT(result && (
        <>
          <p
            className={
              result.status === 'MATCHED'
                ? 'schedule-success'
                : 'warning'
            }
            role="status"
          >
            {panelT(result.matchedCount)} / {panelT(result.totalCount)}
            {panelT(' ')}{panelT("resource references matched.")}</p>

          {panelT(result.checks.map((check) => (
            <div
              className="panel"
              key={`${check.issueKey}-${check.resourceId}`}
            >
              <strong>{panelT(check.issueKey)}</strong>

              <p>{panelT("Job: ")}{panelT(check.jobId)}</p>
              <p>{panelT("Resource: ")}{panelT(check.resourceId)}</p>

              <p
                className={
                  check.status === 'MATCHED'
                    ? 'schedule-success'
                    : 'warning'
                }
              >{panelT("Status: ")}{panelT(check.status)}
              </p>

              {panelT(check.assets.map((asset) => (
                <p key={asset.objectId}>{panelT("Assets object: ")}{panelT(asset.objectKey)}
                </p>
              )))}
            </div>
          )))}

          <p>{panelT("Checked at:")}{panelT(' ')}
            {panelT(new Date(result.checkedAt).toLocaleString(
              'en-GB',
              { timeZone: 'Europe/Istanbul' }
            ))}
            {panelT(' ')}(Europe/Istanbul)
          </p>

          <p className="notice">{panelT("Inventory verification confirms resource records only. It does not verify physical network diversity or approve maintenance.")}</p>
        </>
      ))}
    </section>
  );
}
