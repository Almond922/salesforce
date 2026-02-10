// ========================================
// SENTIMENT MODULE - BARREL EXPORTS
// ========================================
// Single import point for all sentiment functionality

// Re-export all types
export type {
  // Alert Types
  CriticalAlert,
  
  // Buying Signal Types
  BuyingSignal,
  BuyingSignalsData,
  
  // Participant Types
  ParticipantCard,
  ParticipantEngagement,
  
  // Conversation Health
  ConversationHealth,
  
  // MEDPIC/Framework Types
  MedpicQnA,
  MedpicCategory,
  MedpicCategoryKey,
  MedpicProgress,
  MedpicCategorySummary,
  MedpicSummaries,
  SalesFramework,
  
  // Custom Goals
  CustomGoal,
  CustomGoalProgress,
  CustomGoalSummary,
  CustomGoalSummaries,
  MeetingGoalUpdate,
  
  // Tracked Tasks
  JiraTask,
  TrackedTaskProgress,
  
  // Main Data Interface
  SentimentData,
  
  // Utility Types
  TranscriptSegment,
  SentimentTranscriptSegment
} from './types';

// Re-export constants
export {
  INITIAL_SENTIMENT_DATA,
  INITIAL_MEDPIC_CATEGORY,
  SENTIMENT_POLLING_INTERVALS,
  SENTIMENT_COMPONENT_PRIORITIES,
  HEALTH_STATUS_COLORS,
  ALERT_SEVERITY_COLORS,
  BUYING_SIGNAL_TYPES,
  MEDPIC_CATEGORY_LABELS,
  TREND_INDICATORS
} from './constants';

// Re-export all API functions
export {
  // Comprehensive Analysis
  fetchSentimentAnalysis,
  fetchSentimentComponent,
  
  // Critical Alerts
  fetchCriticalAlerts,
  acknowledgeCriticalAlert,
  
  // Participant Cards
  fetchParticipantCards,
  fetchParticipantDetails,
  
  // Buying Signals
  fetchBuyingSignals,
  
  // Conversation Health
  fetchConversationHealth,
  
  // MEDPIC/Sales Framework
  analyzeMedpicCategory,
  navigateMedpicQnA,
  
  // Tracked Tasks
  fetchTrackedTasks,
  
  // Transcript Streaming
  sendTranscriptToSentimentBackend,
  
  // Staggered Fetching
  fetchSentimentDataStaggered
} from './api';

// Re-export hooks
export { useSentimentAnalysis } from './hooks/useSentimentAnalysis';

// Re-export main component
export { default as SentimentFeature } from './SentimentFeature';

// Re-export SALES_FRAMEWORKS from types
export { SALES_FRAMEWORKS } from './types';
