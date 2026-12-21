import {usePanelTranslation} from './PanelLanguage';
import React from 'react';

export default function ScheduleOptimization({
  initial,
  optimized
}) {
  const panelT=usePanelTranslation();
  const plan = optimized.plan;
  const currency = optimized.currency;

  const formatCost = (value) =>
    value == null ? 'Unavailable' : `${value} ${currency}`;

  return (
    <section className="panel">
      <h2>{panelT("V4 — Maintenance schedule optimization")}</h2>

      <p>{panelT("Search status: ")}{panelT(optimized.searchStatus)}</p>
      <p>{panelT("Objective: ")}{panelT(optimized.objective)}</p>

      <div className="schedule-metrics">
        <div className="schedule-metric">
          <span>{panelT("Candidates checked")}</span>
          <strong>{panelT(optimized.candidatesChecked)}</strong>
        </div>

        <div className="schedule-metric">
          <span>{panelT("Search budget")}</span>
          <strong>{panelT(optimized.candidateBudget)}</strong>
        </div>
      </div>

      <h3>{panelT("Outage comparison")}</h3>

      {panelT(initial.scenarioResults.map((scenario) => {
        const verified =
          optimized.searchStatus === 'FEASIBLE_PLAN' &&
          plan?.modelVerified &&
          plan.verifiedScenarioIds.includes(scenario.scenarioId);

        return (
          <div className="panel" key={scenario.scenarioId}>
            <h3>{panelT(scenario.scenarioId)}</h3>

            <div className="schedule-metrics">
              <div className="schedule-metric">
                <span>{panelT("Before optimization")}</span>
                <strong className="schedule-danger">
                  {panelT(scenario.outageMin)}{panelT(" min")}</strong>
              </div>

              <div className="schedule-metric">
                <span>{panelT("After optimization")}</span>
                <strong className={
                  verified ? 'schedule-success' : ''
                }>
                  {panelT(verified ? '0 min' : 'Not established')}
                </strong>
              </div>
            </div>

            {panelT(scenario.outages.map((outage, index) => (
              <div className="outage" key={index}>
                <strong>{panelT("Minute ")}{panelT(outage.startMin)} – {panelT(outage.endMin)}
                </strong>
                <p>{panelT("Minimum witness: ")}{panelT(outage.witnessJobIds.join(', '))}
                </p>
              </div>
            )))}
          </div>
        );
      }))}

      {panelT(!initial.shift && (
        <p className="notice">{panelT("No feasible single-job delay was found.")}</p>
      ))}

      {panelT(plan ? (
        <>
          <h3>{panelT("Recommended schedule changes")}</h3>

          <div className="decision-table-wrap">
            <table className="decision-table">
              <thead>
                <tr>
                  <th>{panelT("Job")}</th>
                  <th>{panelT("Current start")}</th>
                  <th>{panelT("Proposed start")}</th>
                  <th>{panelT("Delay")}</th>
                  <th>{panelT("Cost")}</th>
                </tr>
              </thead>

              <tbody>
                {panelT(plan.moves.map((move) => (
                  <tr key={move.jobId}>
                    <td>{panelT(move.jobId)}</td>
                    <td>{panelT(move.oldStartMin)}{panelT(" min")}</td>
                    <td>{panelT(move.newStartMin)}{panelT(" min")}</td>
                    <td>+{panelT(move.delayMin)}{panelT(" min")}</td>
                    <td>{panelT(formatCost(move.delayCost))}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <p>{panelT("Moved jobs: ")}{panelT(plan.movedJobCount)}</p>
            <p>{panelT("Total delay: ")}{panelT(plan.totalDelayMin)}{panelT(" min")}</p>
            <p>{panelT("Maximum individual delay:")}{panelT(' ')}{panelT(plan.maxIndividualDelayMin)}{panelT(" min")}</p>
            <p>{panelT("Total modeled cost:")}{panelT(' ')}{panelT(formatCost(plan.totalDelayCost))}
            </p>
            <p>{panelT("Model verified: ")}{panelT(plan.modelVerified ? 'Yes' : 'No')}
            </p>
            <p>{panelT("Verified scenarios:")}{panelT(' ')}{panelT(plan.verifiedScenarioIds.join(', '))}
            </p>
          </div>
        </>
      ) : (
        <p className="notice">{panelT("No feasible plan was returned by the search.")}</p>
      ))}

      <p>{panelT("Complete modeled coverage:")}{panelT(' ')}{panelT(optimized.coverageComplete ? 'Yes' : 'No')}
      </p>

      <p>{panelT("Optimal within modeled search space:")}{panelT(' ')}{panelT(optimized.optimalWithinModeledSearchSpace
          ? 'Yes'
          : 'Not established')}
      </p>

      {panelT(optimized.warnings.map((warning, index) => (
        <p className="notice" key={index}>
          {panelT(warning)}
        </p>
      )))}
    </section>
  );
}
