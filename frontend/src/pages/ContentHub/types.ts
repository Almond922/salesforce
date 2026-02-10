export type RecrawlSchedule = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | "ONCE";
export type IngestionStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "SCHEDULED";

export interface Source {
  id: string;
  filename: string;
  url: string;
  created_at: string;
  description: string | null;
  spaces: string[] | null;
  status: IngestionStatus;
  recrawl_schedule: RecrawlSchedule;
}

export interface Chunk {
  id: string;
  source_id: string;
  content: string;
  created_at: string;
}

export interface SettingsModel {
  botName: string;
  selectedPersona: string;
  selectedAnswerStyles: string[];
  customPrompt: string;
  meetingDomains: string[];
  questionPrompt: string;
}

export interface CustomerPersona {
  id: string;
  name: string;
  description: string;
  prompt: string;
}
export interface AnswerStyle {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

// --- KYC V2 INTERFACES ---
export interface ProfileRequestV2 {
  // Seller Fields
  seller_name: string;
  seller_company: string;
  seller_linkedin_url?: string | null;
  seller_website?: string | null;
  seller_job_profile?: string | null;
  seller_target_solution?: string | null;
  seller_brochure?: string | null;

  // Buyer Fields
  buyer_name: string;
  buyer_company: string;
  buyer_linkedin_url?: string | null;
  buyer_website?: string | null;
  buyer_industry?: string | null;
  buyer_job_profile?: string | null;
  buyer_interest?: string | null;

  // Model
  prompt_type: string;
}

export interface JobResponse {
  job_id: string;
  status: string;
}

export interface SectionStatus {
  status: string; // "pending", "running", "completed", "failed", "skipped"
  content: string;
  name?: string;
}

export interface JobProgress {
  [key: string]: string; // "pending", "running", "completed", "failed", "skipped"
}

export interface JobStatusResponseV2 {
  job_id: string;
  status: string; // "running", "completed", "failed"
  progress: JobProgress;
  sections: {
    buyer_persona: SectionStatus;
    seller_persona: SectionStatus;
    seller_knowledge_base: SectionStatus;
    company_mapping: SectionStatus;
    company_mapping_manus: SectionStatus;
    competitor_analysis: SectionStatus;
    customer_challenges: SectionStatus;
    objection_handling: SectionStatus;
    seller_help_company_level: SectionStatus;
    seller_help_solution_level: SectionStatus;
    seller_use_cases: SectionStatus;
    strategy: SectionStatus;
  };
  errors: string[];
  is_summarized?: boolean;
}