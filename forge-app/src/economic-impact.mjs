// Economic exposure of the worst modeled full-outage scenario; not actual savings.
export function worstCaseEconomicImpact(current, proposed, plan, rate) {
  if(typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>1000000||!current?.coverageComplete||!current.scenarios?.length)return null;
  const worst=report=>Math.max(...report.scenarios.map(s=>s.outageMin));
  const baseline=worst(current)*rate;
  if(proposed?.status!=='FEASIBLE_IN_ALL_MODELED_WORLDS'||!proposed.coverageComplete||!plan?.modelVerified||!Number.isFinite(plan.totalDelayCost))return {current:baseline,after:null,delay:null,net:null};
  const after=worst(proposed)*rate,delay=plan.totalDelayCost;
  return {current:baseline,after,delay,net:baseline-after-delay};
}
