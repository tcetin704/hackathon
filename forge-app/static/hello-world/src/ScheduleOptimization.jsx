import React from 'react';

export default function ScheduleOptimization({
  initial,
  optimized
}) {
  const plan = optimized.plan;
  const currency = optimized.currency;

  const formatCost = (value) =>
    value == null ? 'Unavailable' : `${value} ${currency}`;

  return (
    <section className="panel">
      <h2>V4 — Maintenance schedule optimization</h2>

      <p>Search status: {optimized.searchStatus}</p>
      <p>Objective: {optimized.objective}</p>

      <div className="schedule-metrics">
        <div className="schedule-metric">
          <span>Candidates checked</span>
          <strong>{optimized.candidatesChecked}</strong>
        </div>

        <div className="schedule-metric">
          <span>Search budget</span>
          <strong>{optimized.candidateBudget}</strong>
        </div>
      </div>

      <h3>Outage comparison</h3>

      {initial.scenarioResults.map((scenario) => {
        const verified =
          optimized.searchStatus === 'FEASIBLE_PLAN' &&
          plan?.modelVerified &&
          plan.verifiedScenarioIds.includes(scenario.scenarioId);

        return (
          <div className="panel" key={scenario.scenarioId}>
            <h3>{scenario.scenarioId}</h3>

            <div className="schedule-metrics">
              <div className="schedule-metric">
                <span>Before optimization</span>
                <strong className="schedule-danger">
                  {scenario.outageMin} min
                </strong>
              </div>

              <div className="schedule-metric">
                <span>After optimization</span>
                <strong className={
                  verified ? 'schedule-success' : ''
                }>
                  {verified ? '0 min' : 'Not established'}
                </strong>
              </div>
            </div>

            {scenario.outages.map((outage, index) => (
              <div className="outage" key={index}>
                <strong>
                  Minute {outage.startMin} – {outage.endMin}
                </strong>
                <p>
                  Minimum witness: {outage.witnessJobIds.join(', ')}
                </p>
              </div>
            ))}
          </div>
        );
      })}

      {!initial.shift && (
        <p className="notice">
          No feasible single-job delay was found.
        </p>
      )}

      {plan ? (
        <>
          <h3>Recommended schedule changes</h3>

          <div className="decision-table-wrap">
            <table className="decision-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Current start</th>
                  <th>Proposed start</th>
                  <th>Delay</th>
                  <th>Cost</th>
                </tr>
              </thead>

              <tbody>
                {plan.moves.map((move) => (
                  <tr key={move.jobId}>
                    <td>{move.jobId}</td>
                    <td>{move.oldStartMin} min</td>
                    <td>{move.newStartMin} min</td>
                    <td>+{move.delayMin} min</td>
                    <td>{formatCost(move.delayCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <p>Moved jobs: {plan.movedJobCount}</p>
            <p>Total delay: {plan.totalDelayMin} min</p>
            <p>
              Maximum individual delay:
              {' '}{plan.maxIndividualDelayMin} min
            </p>
            <p>
              Total modeled cost:
              {' '}{formatCost(plan.totalDelayCost)}
            </p>
            <p>
              Model verified: {plan.modelVerified ? 'Yes' : 'No'}
            </p>
            <p>
              Verified scenarios:
              {' '}{plan.verifiedScenarioIds.join(', ')}
            </p>
          </div>
        </>
      ) : (
        <p className="notice">
          No feasible plan was returned by the search.
        </p>
      )}

      <p>
        Complete modeled coverage:
        {' '}{optimized.coverageComplete ? 'Yes' : 'No'}
      </p>

      <p>
        Optimal within modeled search space:
        {' '}{optimized.optimalWithinModeledSearchSpace
          ? 'Yes'
          : 'Not established'}
      </p>

      {optimized.warnings.map((warning, index) => (
        <p className="notice" key={index}>
          {warning}
        </p>
      ))}
    </section>
  );
}