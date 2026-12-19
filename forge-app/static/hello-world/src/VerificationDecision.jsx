import React from 'react';

export default function VerificationDecision({ report }) {
  const c = report.costComparison;

  const money = (value) =>
    typeof value === 'number'
      ? `${value.toLocaleString('en-US')} ${report.currency}`
      : 'Unknown';

  return (
    <section className="panel">
      <h2>V3 — Verification decision</h2>

      <p className="notice">
        Illustrative modeled costs, not actual market prices.
      </p>

      {report.question && (
        <div className="panel">
          <h3>Evidence {report.question.evidenceId}</h3>
          <p>{report.question.question}</p>
        </div>
      )}

      <div className="decision-table-wrap">
        <table className="decision-table">
          <thead>
            <tr>
              <th>Decision</th>
              <th>Verification</th>
              <th>Delay cost</th>
              <th>Total cost</th>
            </tr>
          </thead>

          <tbody>
            <tr>
              <td>Immediate delay</td>
              <td>{money(0)}</td>
              <td>{money(report.immediatePlan.delayCost)}</td>
              <td>{money(c.immediateDelayCost)}</td>
            </tr>

            {report.outcomes.map((outcome) => (
              <tr key={outcome.answer}>
                <td>
                  Verify: {outcome.answer.toUpperCase()}
                  <p>{outcome.scenarioIds.join(', ')}</p>
                </td>
                <td>{money(outcome.verificationCost)}</td>
                <td>{money(outcome.plan.delayCost)}</td>
                <td>{money(outcome.totalCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {report.outcomes.map((outcome) => (
        <div className="panel" key={outcome.answer}>
          <h3>Conditional outcome: {outcome.answer}</h3>
          <p>Plan state: {outcome.plan.state}</p>

          {outcome.plan.shift && (
            <>
              <p>Job: {outcome.plan.shift.jobId}</p>
              <p>
                Delay: {outcome.plan.shift.delayMin} min
              </p>
              <p>
                Start: {outcome.plan.shift.oldStartMin}
                {' → '}
                {outcome.plan.shift.newStartMin}
              </p>
            </>
          )}

          <p>
            Savings vs immediate delay:
            {' '}{money(outcome.savingsVsImmediate)}
          </p>
        </div>
      ))}

      <div className="panel">
        <h3>Cost comparison</h3>
        <p>Relation: {c.relation}</p>
        <p>Best-case savings: {money(c.bestCaseSavings)}</p>
        <p>Worst-case savings: {money(c.worstCaseSavings)}</p>

        {c.breakEven && (
          <>
            <h3>Break-even sensitivity</h3>
            <p>Lower-cost answer: {c.breakEven.lowerCostAnswer}</p>
            <p>
              Threshold:
              {' '}
              {(c.breakEven.requiredProbability * 100).toFixed(1)}%
            </p>
            <p>Comparison: {c.breakEven.comparison}</p>
            <p className="notice">
              {c.breakEven.assumption}
            </p>
          </>
        )}
      </div>

      {report.warnings.map((warning, index) => (
        <p className="warning" key={index}>{warning}</p>
      ))}
    </section>
  );
}