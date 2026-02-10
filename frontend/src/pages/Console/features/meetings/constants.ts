import { SentimentData } from "./types";

export const MEDPIC_CATEGORIES: Record<string, string> = {
  metrics: "Metrics",
  economic_buyer: "Economic Buyer",
  decision_criteria: "Decision Criteria",
  decision_process: "Decision Process",
  identify_pain: "Pain Points",
  champion: "Champion",
};

export const SALES_FRAMEWORKS = {
  MEDPIC: {
    name: "MEDPIC",
    description: "Metrics, Economic Buyer, Decision Criteria, Decision Process, Identify Pain, Champion",
    prompt: (dealName: string) => `Analyze this meeting transcript for MEDPIC sales qualification criteria related to the deal "${dealName}".`
  },
  MEDDPICC: {
    name: "MEDDPICC",
    description: "MEDPIC + Paper Process + Competition",
    prompt: (dealName: string) => `Analyze this meeting transcript for MEDDPICC...` 
  },
  BANT: {
    name: "BANT",
    description: "Budget, Authority, Need, Timeline",
    prompt: (dealName: string) => `Analyze this meeting transcript for BANT...`
  },
  CHAMP: {
    name: "CHAMP",
    description: "Challenges, Authority, Money, Prioritization",
    prompt: (dealName: string) => `Analyze this meeting transcript for CHAMP...`
  },
  SPICED: {
    name: "SPICED",
    description: "Situation, Pain, Impact, Critical Event, Decision",
    prompt: (dealName: string) => `Analyze this meeting transcript for SPICED...`
  },
  GPCTBACI: {
    name: "GPCTBA/C&I",
    description: "Goals, Plans, Challenges, Timeline, Budget, Authority, Consequences & Implications",
    prompt: (dealName: string) => `Analyze this meeting transcript for GPCTBA/C&I...`
  }
};

export const INITIAL_SENTIMENT_DATA: SentimentData = {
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
  transcript: [],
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
    metrics: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    economic_buyer: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    decision_criteria: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    decision_process: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    identify_pain: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    champion: { discussed: false, percentage_of_meeting: 0, total_discussion_seconds: 0, qna_list: [], current_qna_index: 0, total_qna_count: 0 },
    total_meeting_duration: 0,
    most_discussed_category: "",
    least_discussed_category: "",
  },
  last_updated: "",
  custom_goals_progress: [],
  tracked_tasks_progress: [],
};