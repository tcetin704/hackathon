import {usePanelTranslation} from './PanelLanguage';
import React from 'react';

export default function VerificationDecision({ report }) {
  const panelT=usePanelTranslation();
  const c = report.costComparison;

  const money = (value) =>
    typeof value === 'number'
      ? `${value.toLocaleString('en-US')} ${report.currency}`
      : 'Unknown';

  return (
    <section className="panel">
      <h2>{panelT("V3 — Verification decision")}</h2>

      <p className="notice">{panelT("Illustrative modeled costs, not actual market prices.")}</p>

      {panelT(report.question && (
        <div className="panel">
          <h3>{panelT("Evidence ")}{panelT(report.question.evidenceId)}</h3>
          <p>{panelT(report.question.question)}</p>
        </div>
      ))}

      <div className="decision-table-wrap">
        <table className="decision-table">
          <thead>
            <tr>
              <th>{panelT("Decision")}</th>
              <th>{panelT("Verification")}</th>
              <th>{panelT("Delay cost")}</th>
              <th>{panelT("Total cost")}</th>
            </tr>
          </thead>

          <tbody>
            <tr>
              <td>{panelT("Immediate delay")}</td>
              <td>{panelT(money(0))}</td>
              <td>{panelT(money(report.immediatePlan.delayCost))}</td>
              <td>{panelT(money(c.immediateDelayCost))}</td>
            </tr>

            {panelT(report.outcomes.map((outcome) => (
              <tr key={outcome.answer}>
                <td>{panelT("Verify: ")}{panelT(outcome.answer.toUpperCase())}
                  <p>{panelT(outcome.scenarioIds.join(', '))}</p>
                </td>
                <td>{panelT(money(outcome.verificationCost))}</td>
                <td>{panelT(money(outcome.plan.delayCost))}</td>
                <td>{panelT(money(outcome.totalCost))}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>

      {panelT(report.outcomes.map((outcome) => (
        <div className="panel" key={outcome.answer}>
          <h3>{panelT("Conditional outcome: ")}{panelT(outcome.answer)}</h3>
          <p>{panelT("Plan state: ")}{panelT(outcome.plan.state)}</p>

          {panelT(outcome.plan.shift && (
            <>
              <p>{panelT("Job: ")}{panelT(outcome.plan.shift.jobId)}</p>
              <p>{panelT("Delay: ")}{panelT(outcome.plan.shift.delayMin)}{panelT(" min")}</p>
              <p>{panelT("Start: ")}{panelT(outcome.plan.shift.oldStartMin)}
                {panelT(' → ')}
                {panelT(outcome.plan.shift.newStartMin)}
              </p>
            </>
          ))}

          <p>{panelT("Savings vs immediate delay:")}{panelT(' ')}{panelT(money(outcome.savingsVsImmediate))}
          </p>
        </div>
      )))}

      <div className="panel">
        <h3>{panelT("Cost comparison")}</h3>
        <p>{panelT("Relation: ")}{panelT(c.relation)}</p>
        <p>{panelT("Best-case savings: ")}{panelT(money(c.bestCaseSavings))}</p>
        <p>{panelT("Worst-case savings: ")}{panelT(money(c.worstCaseSavings))}</p>

        {panelT(c.breakEven && (
          <>
            <h3>{panelT("Break-even sensitivity")}</h3>
            <p>{panelT("Lower-cost answer: ")}{panelT(c.breakEven.lowerCostAnswer)}</p>
            <p>{panelT("Threshold:")}{panelT(' ')}
              {panelT((c.breakEven.requiredProbability * 100).toFixed(1))}%
            </p>
            <p>{panelT("Comparison: ")}{panelT(c.breakEven.comparison)}</p>
            <p className="notice">
              {panelT(c.breakEven.assumption)}
            </p>
          </>
        ))}
      </div>

      {panelT(report.warnings.map((warning, index) => (
        <p className="warning" key={index}>{panelT(warning)}</p>
      )))}
    </section>
  );
}
