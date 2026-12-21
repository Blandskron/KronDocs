export type ChatExecutionMode = "chat" | "agent" | "code_mode";

export interface AgentCapabilities {
  status: string;
  agents_enabled: boolean;
  code_mode_enabled: boolean;
}

export interface AgentStep {
  index: number;
  tool: string;
  status: string;
  duration_ms: number;
}

export interface AgentPendingApproval {
  approval_id: string;
  action: string;
  summary: string;
}

export interface AgentSource {
  source_index?: number;
  document_id: string;
  chunk_index: number;
  filename?: string;
  quote: string;
}

export interface AgentCodeExecution {
  code: string;
  output: unknown;
  stdout: string;
  duration_ms: number;
  evidence_count: number;
}

export interface AgentRun {
  run_id: string;
  thread_id: string;
  tenant_id: string;
  goal?: string;
  status:
    | "PENDING"
    | "RUNNING"
    | "WAITING_APPROVAL"
    | "SUCCEEDED"
    | "FAILED"
    | "CANCELLED";
  current_step: string;
  error_code?: string | null;
  error_message?: string | null;
  steps: AgentStep[];
  pending_approval: AgentPendingApproval | null;
  sources: AgentSource[];
  code_executions?: AgentCodeExecution[];
  result_markdown: string | null;
  provider: string | null;
  steps_used: number;
  usage_tokens: number;
  studio_handoff?: Record<string, unknown> | null;
}

export interface AgentTemplate {
  template_id: string;
  title: string;
  description: string;
  recommended_mode: "agent" | "code_mode";
  default_save_to_studio: boolean;
}

export interface AgentQuotaSnapshot {
  tenant_id: string;
  runs_used: number;
  runs_limit: number;
  tokens_used: number;
  tokens_limit: number;
}

export interface AgentStreamEvent {
  event: "step" | "approval" | "status" | "message";
  data: unknown;
}

export interface AgentExpirationAlert {
  date: string;
  raw_date: string;
  days_remaining: number;
  urgency: "EXPIRED" | "URGENT_30D" | "UPCOMING_90D" | "FUTURE";
  document_id: string;
  chunk_index: number;
  filename: string;
  source_index: number;
  quote: string;
}

export interface AgentFinding {
  finding_id: string;
  run_id?: string | null;
  tenant_id: string;
  owner_user_id: string;
  document_id: string;
  category: "expiration" | "obligation" | "risk" | "discrepancy";
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  summary: string;
  due_date?: string | null;
  provenance_quote: string;
  provenance_chunk_index: number;
  status: "DETECTED" | "CONFIRMED" | "DISMISSED" | "ACTIONED";
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AgentRunAnalysis {
  run_id: string;
  facts: {
    dates: Array<{ value: string; source_index: number; document_id: string }>;
    amounts: Array<{
      value: string;
      source_index: number;
      document_id: string;
    }>;
  };
  expirations: {
    reference_date: string;
    total_dates: number;
    summary: {
      expired: number;
      urgent_30d: number;
      upcoming_90d: number;
      future: number;
    };
    alerts: AgentExpirationAlert[];
  };
  comparison: {
    documents_compared: number;
    comparison_markdown: string;
  };
  risks?: {
    risk_level: "LOW" | "MEDIUM" | "HIGH";
    risk_score: number;
    findings: Array<{ severity: string; code: string; message: string }>;
  };
}

export interface AgentAuditEvent {
  audit_id: string;
  event_type: string;
  actor_user_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AgentPdfExportResult {
  status: string;
  export_id?: string;
  download_url?: string | null;
  fallback_markdown?: string;
}

export interface StartAgentRunInput {
  mode: "agent" | "code_mode";
  goal: string;
  document_ids: string[];
  template_id?: string;
  enable_code_mode?: boolean;
  save_to_studio?: boolean;
  max_steps?: number;
  max_tokens?: number;
  idempotency_key?: string;
}

export interface ResumeApprovalInput {
  approval_id: string;
  decision: "approve" | "reject";
  comment?: string;
}
