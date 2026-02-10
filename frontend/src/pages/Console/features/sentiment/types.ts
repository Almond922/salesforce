// Sentiment Feature Types
// Extracted from SpikedAI_recall__12_.tsx

// ============================================================================
// CRITICAL ALERTS
// ============================================================================

export interface CriticalAlert {
  id: string;
  timestamp: string;
  phrase: string;
  severity: "negative_high" | "negative_medium" | "positive_low";
  alert_type: "negative" | "positive";
  context: string;
  speaker: string;
  acknowledged: boolean;
  suggestion: string;
}

// ============================================================================
// BUYING SIGNALS
// ============================================================================

export interface BuyingSignal {
  phrase: string;
  timestamp: string;
  speaker: string;
  signal_type: string;
  points: number;
  confidence: number;
}

export interface BuyingSignalsData {
  total_score: number;
  signals_by_type: Record<string, number>;
  trend: "increasing" | "decreasing" | "stable" | "neutral";
  recent_signals: BuyingSignal[];
  signal_count: number;
  llm_summary?: string;
  analysis_method?: "llm_enhanced" | "pattern_based";
}

// ============================================================================
// PARTICIPANT CARDS
// ============================================================================

export interface ParticipantCard {
  speaker: string;
  role: string;
  status: string;
  status_color: string;
  speaking_percentage: number;
  total_words: number;
  buying_signals_count: number;
  concerns_count: number;
  concerns_list: string[];
  action_needed: string;
  last_activity: string;
}

export interface ParticipantEngagement {
  speaker: string;
  speaking_time_seconds: number;
  speaking_percentage: number;
  total_words: number;
  segment_count: number;
}

// ============================================================================
// CONVERSATION HEALTH
// ============================================================================

export interface ConversationHealth {
  overall_score: number;
  health_status: "healthy" | "concerning" | "neutral";
  risk_factors: string[];
  positive_indicators: string[];
  recommendation: string;
  trend: "improving" | "declining" | "stable";
}

// ============================================================================
// MEDPIC / SALES FRAMEWORKS
// ============================================================================

export interface MedpicQnA {
  question: string;
  answer: string;
  timestamp: string;
  speakers: string[];
  duration_seconds: number;
  segment_start: number;
  segment_end: number;
}

export type MedpicCategoryKey =
  | "metrics"
  | "economic_buyer"
  | "decision_criteria"
  | "decision_process"
  | "identify_pain"
  | "champion"
  | "paper_process"
  | "competition"
  | "budget"
  | "authority"
  | "need"
  | "timeline"
  | "challenges"
  | "money"
  | "prioritization"
  | "situation"
  | "pain"
  | "impact"
  | "critical_event"
  | "decision"
  | "goals"
  | "plans"
  | "consequences";

export interface MedpicCategory {
  discussed: boolean;
  percentage_of_meeting: number;
  total_discussion_seconds: number;
  qna_list: MedpicQnA[];
  current_qna_index: number;
  total_qna_count: number;
}

export interface MedpicProgress {
  metrics: MedpicCategory;
  economic_buyer: MedpicCategory;
  decision_criteria: MedpicCategory;
  decision_process: MedpicCategory;
  identify_pain: MedpicCategory;
  champion: MedpicCategory;
  total_meeting_duration: number;
  most_discussed_category: string;
  least_discussed_category: string;
}

export interface MedpicCategorySummary {
  summary: string;
  discussed: boolean;
  analyzed_at?: string;
}

export interface MedpicSummaries {
  [key: string]: MedpicCategorySummary;
}

// ============================================================================
// CUSTOM GOALS
// ============================================================================

export interface CustomGoal {
  id: string;
  goal_description: string;
  evaluation_criteria?: string;
  emoji_icon?: string;
}

export interface CustomGoalProgress {
  goal: CustomGoal;
  is_achieved: boolean;
  evidences: Array<{
    text: string;
    timestamp: string;
    primary_speaker: string;
    match_score: number;
    segment_index: number;
  }>;
  current_evidence_index: number;
  total_evidence_count: number;
  achievement_percentage: number;
  confidence_score?: number;
}

export interface CustomGoalSummary {
  summary: string;
  is_achieved: boolean;
  analyzed_at?: string;
}

export interface CustomGoalSummaries {
  [key: string]: CustomGoalSummary;
}

export interface MeetingGoalUpdate {
  goal_description?: string;
  evaluation_strictness?: string;
  emoji_icon?: string;
}

// ============================================================================
// TRACKED TASKS (JIRA)
// ============================================================================

export interface JiraTask {
  task_key: string;
  title: string;
  description: string;
  status: string;
  project_key: string;
  project_name: string;
  due_date?: string;
  assignee: string;
}

export interface TrackedTaskProgress {
  medpic_score: number;
  deal: any;
  task: JiraTask;
  is_achieved: boolean;
  evidences: Array<{
    text: string;
    timestamp: string;
    primary_speaker: string;
    relevance_score: number;
    segment_id: number;
  }>;
  current_evidence_index: number;
  total_evidence_count: number;
  achievement_percentage: number;
}

// ============================================================================
// MAIN SENTIMENT DATA INTERFACE
// ============================================================================

export interface SentimentData {
  transcript: any[];
  critical_alerts: CriticalAlert[];
  buying_signals: BuyingSignalsData;
  participant_cards: ParticipantCard[];
  conversation_health: ConversationHealth;
  engagement_scores: ParticipantEngagement[];
  medpic_progress: MedpicProgress;
  last_updated: string;
  custom_goals_progress: CustomGoalProgress[];
  tracked_tasks_progress: TrackedTaskProgress[];
}

// ============================================================================
// SALES FRAMEWORKS CONFIGURATION
// ============================================================================

export interface SalesFramework {
  name: string;
  description: string;
  categories: Record<string, string>;
  prompt: (dealName: string) => string;
}

export const SALES_FRAMEWORKS: Record<string, SalesFramework> = {
  MEDPIC: {
    name: "MEDPIC",
    description: "Metrics, Economic Buyer, Decision Criteria, Decision Process, Identify Pain, Champion",
    categories: {
      "metrics": "Metrics",
      "economic_buyer": "Economic Buyer",
      "decision_criteria": "Decision Criteria",
      "decision_process": "Decision Process",
      "identify_pain": "Pain Points",
      "champion": "Champion"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for MEDPIC sales qualification criteria related to the deal "${dealName}".

MEDPIC Framework:
- **Metrics (M)**: Quantifiable ROI, cost savings, KPIs mentioned (score 0-100%)
- **Economic Buyer (E)**: Decision-maker with budget authority identified (score 0-100%)
- **Decision Criteria (D)**: Must-haves, evaluation criteria discussed (score 0-100%)
- **Decision Process (D)**: Timeline, approval steps, stakeholders involved (score 0-100%)
- **Identify Pain (I)**: Business problems, pain points discussed (score 0-100%)
- **Champion (C)**: Internal advocate supporting the solution (score 0-100%)`
  },
  MEDDPICC: {
    name: "MEDDPICC",
    description: "MEDPIC + Paper Process + Competition",
    categories: {
      "metrics": "Metrics",
      "economic_buyer": "Economic Buyer",
      "decision_criteria": "Decision Criteria",
      "decision_process": "Decision Process",
      "identify_pain": "Pain Points",
      "champion": "Champion",
      "paper_process": "Paper Process",
      "competition": "Competition"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for MEDDPICC sales qualification criteria related to the deal "${dealName}".

MEDDPICC Framework:
- **Metrics (M)**: Quantifiable ROI, cost savings, KPIs mentioned (score 0-100%)
- **Economic Buyer (E)**: Decision-maker with budget authority identified (score 0-100%)
- **Decision Criteria (D)**: Must-haves, evaluation criteria discussed (score 0-100%)
- **Decision Process (D)**: Timeline, approval steps, stakeholders involved (score 0-100%)
- **Paper Process (P)**: Contract, legal, procurement processes (score 0-100%)
- **Identify Pain (I)**: Business problems, pain points discussed (score 0-100%)
- **Champion (C)**: Internal advocate supporting the solution (score 0-100%)
- **Competition (C)**: Competitive landscape, alternatives considered (score 0-100%)`
  },
  BANT: {
    name: "BANT",
    description: "Budget, Authority, Need, Timeline",
    categories: {
      "budget": "Budget",
      "authority": "Authority",
      "need": "Need",
      "timeline": "Timeline"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for BANT sales qualification criteria related to the deal "${dealName}".

BANT Framework:
- **Budget (B)**: Available budget, financial resources discussed (score 0-100%)
- **Authority (A)**: Decision-making authority, key stakeholders identified (score 0-100%)
- **Need (N)**: Business needs, problems to solve, value proposition fit (score 0-100%)
- **Timeline (T)**: Purchase timeline, urgency, implementation schedule (score 0-100%)`
  },
  CHAMP: {
    name: "CHAMP",
    description: "Challenges, Authority, Money, Prioritization",
    categories: {
      "challenges": "Challenges",
      "authority": "Authority",
      "money": "Money",
      "prioritization": "Prioritization"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for CHAMP sales qualification criteria related to the deal "${dealName}".

CHAMP Framework:
- **Challenges (C)**: Business challenges, pain points, problems discussed (score 0-100%)
- **Authority (A)**: Decision-making authority, stakeholder influence (score 0-100%)
- **Money (M)**: Budget availability, financial commitment, ROI expectations (score 0-100%)
- **Prioritization (P)**: Priority level, urgency, competing initiatives (score 0-100%)`
  },
  SPICED: {
    name: "SPICED",
    description: "Situation, Pain, Impact, Critical Event, Decision",
    categories: {
      "situation": "Situation",
      "pain": "Pain",
      "impact": "Impact",
      "critical_event": "Critical Event",
      "decision": "Decision"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for SPICED sales qualification criteria related to the deal "${dealName}".

SPICED Framework:
- **Situation (S)**: Current business situation, context, environment (score 0-100%)
- **Pain (P)**: Pain points, challenges, frustrations (score 0-100%)
- **Impact (I)**: Business impact, consequences of inaction (score 0-100%)
- **Critical Event (C)**: Time-sensitive drivers, catalysts for change (score 0-100%)
- **Decision (D)**: Decision process, criteria, stakeholders (score 0-100%)`
  },
  GPCTBACI: {
    name: "GPCTBA/C&I",
    description: "Goals, Plans, Challenges, Timeline, Budget, Authority, Consequences & Implications",
    categories: {
      "goals": "Goals",
      "plans": "Plans",
      "challenges": "Challenges",
      "timeline": "Timeline",
      "budget": "Budget",
      "authority": "Authority",
      "consequences": "Consequences & Implications"
    },
    prompt: (dealName: string) => `Analyze this meeting transcript for GPCTBA/C&I sales qualification criteria related to the deal "${dealName}".

GPCTBA/C&I Framework:
- **Goals (G)**: Strategic objectives, desired outcomes (score 0-100%)
- **Plans (P)**: Current plans, strategies to achieve goals (score 0-100%)
- **Challenges (C)**: Obstacles, challenges preventing success (score 0-100%)
- **Timeline (T)**: Implementation timeline, urgency (score 0-100%)
- **Budget (B)**: Budget availability, financial resources (score 0-100%)
- **Authority (A)**: Decision-making authority, stakeholders (score 0-100%)
- **Consequences & Implications (C&I)**: Positive and negative outcomes (score 0-100%)`
  }
};

// ============================================================================
// INITIAL STATE
// ============================================================================

export const initialSentimentData: SentimentData = {
  critical_alerts: [],
  buying_signals: {
    total_score: 0,
    signals_by_type: {},
    trend: "neutral",
    recent_signals: [],
    signal_count: 0,
    llm_summary: undefined,
    analysis_method: undefined,
  },
  participant_cards: [],
  conversation_health: {
    overall_score: 50.0,
    health_status: "neutral",
    risk_factors: [],
    positive_indicators: [],
    recommendation: "Start the conversation",
    trend: "stable",
  },
  engagement_scores: [],
  medpic_progress: {
    metrics: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    economic_buyer: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    decision_criteria: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    decision_process: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    identify_pain: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    champion: {
      discussed: false,
      percentage_of_meeting: 0,
      total_discussion_seconds: 0,
      qna_list: [],
      current_qna_index: 0,
      total_qna_count: 0,
    },
    total_meeting_duration: 0,
    most_discussed_category: "",
    least_discussed_category: "",
  },
  last_updated: "",
  custom_goals_progress: [],
  tracked_tasks_progress: [],
  transcript: []
};

// ============================================================================
// UTILITY TYPES
// ============================================================================

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  language: string;
  created_at: string;
  speaker: string | null;
  absolute_start_time: string;
  absolute_end_time: string;
}

export interface SentimentTranscriptSegment {
  text: string;
  speaker: string;
  timestamp: string;
}