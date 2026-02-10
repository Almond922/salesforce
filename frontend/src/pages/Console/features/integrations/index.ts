// ========================================
// INTEGRATIONS MODULE - BARREL EXPORTS
// ========================================
// Single import point for all integration functionality

// Re-export all types
export type {
  // Jira Types
  JiraTask,
  JiraSubtask,
  JiraSyncResult,
  JiraTaskProgress,
  
  // HubSpot Types
  HubSpotDeal,
  HubSpotTask,
  HubSpotSyncResult,
  HubSpotDealProgress,
  ParsedTask,
  
  // Tracked Items
  TrackedJiraTask,
  TrackedHubSpotDeal,
  
  // Filter Types
  FilterCriteria,
  FilterResult,
  FilterMessage,
  
  // State Type
  IntegrationState
} from './types';

// Re-export all API functions
export {
  // HubSpot API
  fetchTrackedHubSpotTasks,
  trackHubSpotTask,
  fetchTrackedHubSpotDeals,
  removeTrackedDeal,
  fetchDealTasks,
  createTasksInHubSpot,
  syncProgressToHubSpot,
  
  // Jira API
  fetchTrackedJiraTasks,
  fetchSelectedJiraTasks,
  removeTrackedTask,
  syncProgressToJira,
  syncSingleJiraTask,
  fetchSubtasksForJiraTask,
  createTasksInJira,
  
  // Analysis Functions
  analyzeDeal,
  analyzeJiraTask,
  analyzeTrackedTask,
  analyzeMEDPIC,
  
  // Helper Functions
  formatHubSpotSummary,
  parseNextStepsFromAnalysis,
  parseNextStepsFromJiraAnalysis,
  
  // Filter Functions
  processFilterCommand,
  applyFiltersAndSelect
} from './api';

// Re-export all components
export { default as FilterChatbot } from './Components/FilterChatbot';
export { default as HubSpotDealCard } from './Components/HubSpotDealCard';
export { default as HubSpotTaskModal } from './Components/HubSpotTaskModal';
export { default as JiraTaskCard } from './Components/JiraTaskCard';
export { default as JiraTaskModal } from './Components/JiraTaskModal';

// Re-export hooks
export { useHubSpotIntegration } from './hooks/useHubSpotIntegration';
export { useJiraIntegration } from './hooks/useJiraIntegration';

// Re-export main component
export { default as IntegrationsFeature } from './IntegrationsFeature';
