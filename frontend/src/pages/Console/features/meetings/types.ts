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

export interface MedpicQnA {
  question: string;
  answer: string;
  timestamp: string;
  speakers: string[];
  duration_seconds: number;
  segment_start: number;
  segment_end: number;
}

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

export interface ConversationHealth {
  overall_score: number;
  health_status: "healthy" | "concerning" | "neutral";
  risk_factors: string[];
  positive_indicators: string[];
  recommendation: string;
  trend: "improving" | "declining" | "stable";
}

export interface SentimentData {
  transcript: TranscriptSegment[];
  critical_alerts: CriticalAlert[];
  buying_signals: BuyingSignalsData;
  participant_cards: ParticipantCard[];
  conversation_health: ConversationHealth;
  engagement_scores: any[];
  medpic_progress: MedpicProgress;
  last_updated: string;
  custom_goals_progress: any[];
  tracked_tasks_progress: any[];
}

export type BotStatus = "idle" | "starting" | "running" | "stopping" | "error";