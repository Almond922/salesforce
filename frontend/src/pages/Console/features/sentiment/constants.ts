// Sentiment Feature Constants
// Initial states and configuration

import { SentimentData, MedpicCategory } from "./types";

// ============================================================================
// INITIAL MEDPIC CATEGORY
// ============================================================================

export const INITIAL_MEDPIC_CATEGORY: MedpicCategory = {
  discussed: false,
  percentage_of_meeting: 0,
  total_discussion_seconds: 0,
  qna_list: [],
  current_qna_index: 0,
  total_qna_count: 0,
};

// ============================================================================
// INITIAL SENTIMENT DATA
// ============================================================================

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
    metrics: { ...INITIAL_MEDPIC_CATEGORY },
    economic_buyer: { ...INITIAL_MEDPIC_CATEGORY },
    decision_criteria: { ...INITIAL_MEDPIC_CATEGORY },
    decision_process: { ...INITIAL_MEDPIC_CATEGORY },
    identify_pain: { ...INITIAL_MEDPIC_CATEGORY },
    champion: { ...INITIAL_MEDPIC_CATEGORY },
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
// POLLING INTERVALS
// ============================================================================

export const SENTIMENT_POLLING_INTERVALS = {
  CRITICAL_ALERTS: 5000,      // 5 seconds - High priority
  PARTICIPANT_CARDS: 8000,    // 8 seconds
  BUYING_SIGNALS: 10000,      // 10 seconds
  CONVERSATION_HEALTH: 12000, // 12 seconds
  MEDPIC: 15000,              // 15 seconds - Lower priority
  TRACKED_TASKS: 15000,       // 15 seconds
  CUSTOM_GOALS: 15000,        // 15 seconds
};

// ============================================================================
// COMPONENT PRIORITIES
// ============================================================================

export const SENTIMENT_COMPONENT_PRIORITIES = [
  'alerts',           // Priority 1: Critical alerts
  'participants',     // Priority 2: Participant cards
  'custom-goals',     // Priority 3: Custom goals
  'buying-signals',   // Priority 4: Buying signals
  'medpic',          // Priority 5: MEDPIC framework
  'tracked-tasks',   // Priority 6: Tracked tasks
] as const;

// ============================================================================
// HEALTH STATUS COLORS
// ============================================================================

export const HEALTH_STATUS_COLORS = {
  healthy: {
    bg: 'bg-green-100 dark:bg-green-900/30',
    text: 'text-green-800 dark:text-green-400',
    border: 'border-green-200 dark:border-green-800',
  },
  concerning: {
    bg: 'bg-red-100 dark:bg-red-900/30',
    text: 'text-red-800 dark:text-red-400',
    border: 'border-red-200 dark:border-red-800',
  },
  neutral: {
    bg: 'bg-gray-100 dark:bg-gray-800',
    text: 'text-gray-600 dark:text-gray-400',
    border: 'border-gray-200 dark:border-gray-700',
  },
};

// ============================================================================
// ALERT SEVERITY COLORS
// ============================================================================

export const ALERT_SEVERITY_COLORS = {
  negative_high: {
    bg: 'bg-red-500',
    text: 'text-white',
    icon: '🚨',
  },
  negative_medium: {
    bg: 'bg-orange-500',
    text: 'text-white',
    icon: '⚠️',
  },
  positive_low: {
    bg: 'bg-green-500',
    text: 'text-white',
    icon: '✅',
  },
};

// ============================================================================
// BUYING SIGNAL TYPES
// ============================================================================

export const BUYING_SIGNAL_TYPES = {
  commitment_language: {
    label: 'Commitment Language',
    color: 'text-blue-600',
    icon: '💬',
  },
  urgency_indicators: {
    label: 'Urgency Indicators',
    color: 'text-red-600',
    icon: '⏰',
  },
  budget_discussion: {
    label: 'Budget Discussion',
    color: 'text-green-600',
    icon: '💰',
  },
  decision_timeline: {
    label: 'Decision Timeline',
    color: 'text-purple-600',
    icon: '📅',
  },
  stakeholder_buy_in: {
    label: 'Stakeholder Buy-in',
    color: 'text-indigo-600',
    icon: '👥',
  },
  positive_sentiment: {
    label: 'Positive Sentiment',
    color: 'text-yellow-600',
    icon: '😊',
  },
};

// ============================================================================
// MEDPIC CATEGORY LABELS
// ============================================================================

export const MEDPIC_CATEGORY_LABELS: Record<string, string> = {
  metrics: "Metrics",
  economic_buyer: "Economic Buyer",
  decision_criteria: "Decision Criteria",
  decision_process: "Decision Process",
  identify_pain: "Pain Points",
  champion: "Champion",
};

// ============================================================================
// SENTIMENT TREND INDICATORS
// ============================================================================

export const TREND_INDICATORS = {
  improving: {
    label: 'Improving',
    icon: '📈',
    color: 'text-green-600',
  },
  declining: {
    label: 'Declining',
    icon: '📉',
    color: 'text-red-600',
  },
  stable: {
    label: 'Stable',
    icon: '➡️',
    color: 'text-gray-600',
  },
};
