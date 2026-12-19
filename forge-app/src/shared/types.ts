export type EvidenceStatus = 'VERIFIED' | 'STALE' | 'MISSING' | 'CONFLICTING';
export type RiskStatus = 'SAFE_IN_MODEL' | 'POTENTIAL_OUTAGE' |
  'CONFIRMED_OUTAGE' | 'INSUFFICIENT_EVIDENCE';

export interface Evidence {
  id: string;
  title: string;
  sourceRef: string;     // Jira key, Confluence page URL/id veya synthetic:...
  observedAt: string | null;
  lastTopologyChangeAt: string | null;
  status: EvidenceStatus;
  question?: string;
  answerScenarioIds?: { yes: string[]; no: string[] };
  verificationCost?: number; // currency cinsinden varsayımsal değer
}
export interface NetworkPath {
  id: string;
  name: string;
  resourceIds: string[]; // cihaz, fiziksel segment, kanal, bina girişi/SRLG
}
export interface TopologyScenario {
  id: string;
  name: string;
  paths: NetworkPath[];
  evidenceIds: string[];
}
export interface MaintenanceJob {
  id: string;           // stabil internal ID
  issueKey: string;     // ör. CHG-101
  startMin: number;     // horizonStart'tan itibaren tam dakika
  durationMin: number;  // pozitif
  affectedResourceIds: string[];
  maxDelayMin: number;  // izinli ek gecikme, negatif olamaz
  delayCostPerMin?: number;
  sourceVersion: string;
}
export interface AnalyzeInput {
  contractVersion: '1';
  serviceId: string;
  horizonStart: string; // ISO 8601, UTC offset veya Z
  horizonMin: number;
  stepMin: number;      // demo 15; zaman önerisinin adımı
  currency: string;
  coverageComplete: boolean;
  scenarios: TopologyScenario[];
  evidence: Evidence[];
  jobs: MaintenanceJob[];
}
export interface OutageInterval {
  startMin: number;
  endMin: number;
  activeJobIds: string[];
  failedPathIds: string[];
  survivingPathIds: string[];
  witnessJobIds: string[];  // minimum kardinaliteli neden kümesi
}
export interface ScenarioResult {
  scenarioId: string;
  outageMin: number;
  outages: OutageInterval[];
}
export interface ShiftProposal {
  jobId: string;
  oldStartMin: number;
  newStartMin: number;
  delayMin: number;
  delayCost: number | null;
  verifiedScenarioIds: string[];
  modelVerified: boolean;
}
export interface VerificationQuestion {
  evidenceId: string;
  question: string;
  affectedScenarioIds: string[];
  verificationCost: number | null;
  alternativeDelayCost: number | null;
}
export interface AnalyzeResult {
  contractVersion: '1';
  status: RiskStatus;
  scenarioResults: ScenarioResult[];
  shift: ShiftProposal | null;
  question: VerificationQuestion | null;
  warnings: string[];
}
export interface AnalyzeError {
  code: 'INVALID_INPUT' | 'LIMIT_EXCEEDED' | 'UNAUTHORIZED' |
    'STALE_INPUT' | 'INTEGRATION_ERROR';
  message: string;
}

export type AnalyzeResponse =
  | { ok: true; result: AnalyzeResult }
  | { ok: false; error: AnalyzeError };
