// Integration Types and Interfaces

// ========================================
// JIRA TYPES
// ========================================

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

export interface JiraTaskProgress {
  task: {
    task_key: string;
    title: string;
    status: string;
    project_key: string;
  };
  achievement_percentage: number;
  evidences: Array<{
    text: string;
    timestamp: string;
    primary_speaker: string;
    match_score: number;
    segment_index: number;
  }>;
}

export interface JiraSubtask {
  due_date: string | number | readonly string[] | undefined;
  id: string;
  title: string;
  description: string;
  priority: 'High' | 'Medium' | 'Low';
  assignee: string;
  enabled: boolean;
}

export interface JiraSyncResult {
  success_count: number;
  failure_count: number;
  details: Array<{
    task_key: string;
    success: boolean;
    error?: string;
  }>;
}

// ========================================
// HUBSPOT TYPES
// ========================================

export interface HubSpotDeal {
  deal_id: string;
  deal_name: string;
  stage: string;
  amount?: number;
  pipeline?: string;
  close_date?: string;
  owner_name?: string;
}

export interface HubSpotTask {
  task_id: string;
  task_key: string;
  title: string;
  description?: string;
  status: string;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
  due_date?: string;
  assignee?: string;
  owner?: string;
  deal_id?: string;
  deal_name?: string;
}

export interface HubSpotDealProgress {
  deal: HubSpotDeal;
  achievement_percentage: number;
  evidences: Array<{
    text: string;
    timestamp: string;
    primary_speaker: string;
  }>;
}

export interface HubSpotSyncResult {
  synced_items: Array<{
    id: string;
    type: 'deal' | 'task';
    success: boolean;
    error?: string;
  }>;
}

export interface ParsedTask {
  id: string;
  title: string;
  description: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  due_date?: string;
  assignee: string;
  enabled: boolean;
}

// ========================================
// TRACKED ITEMS (UNIFIED)
// ========================================

export interface TrackedJiraTask {
  id: string;
  title: string;
  status: string;
  type: 'jira';
  icon: string;
  metadata: {
    priority: string;
    project: string;
    due_date?: string;
    assignee: string;
    project_key: string;
  };
}

export interface TrackedHubSpotDeal {
  id: string;
  title: string;
  status: string;
  type: 'hubspot';
  icon: string;
  owner_name: string;
  metadata: {
    amount?: number;
    pipeline?: string;
    close_date?: string;
    owner_name: string;
  };
}

// ========================================
// FILTER TYPES
// ========================================

export interface FilterCriteria {
  assignee?: string;
  owner?: string;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
  status?: string;
  deal_id?: string;
}

export interface FilterResult {
  action: 'select' | 'none';
  entity_type?: 'tasks' | 'deals' | 'both';
  filters?: FilterCriteria;
  message?: string;
}

export interface FilterMessage {
  role: 'user' | 'assistant';
  content: string;
}

// ========================================
// STATE TYPES
// ========================================

export interface IntegrationState {
  // Jira States
  jiraTaskAnalyses: Record<string, string>;
  loadingJiraTaskAnalyses: Set<string>;
  jiraTaskGenerationTimes: Record<string, number>;
  summarizedJiraTasks: Set<string>;
  jiraTaskSubtasks: Record<string, any[]>;
  loadingJiraSubtasks: Record<string, boolean>;
  selectedJiraTasks: any[];
  jiraTasksCount: number;
  trackedJiraTasks: TrackedJiraTask[];
  
  // Jira Modal States
  showJiraTaskModal: boolean;
  selectedJiraTaskForSubtasks: any | null;
  parsedJiraNextSteps: JiraSubtask[];
  creatingJiraTasks: boolean;
  summarizingAllJiraTasks: boolean;
  
  // HubSpot States
  trackedHubSpotTasksList: HubSpotTask[];
  selectedHubSpotDeals: HubSpotDeal[];
  selectedHubSpotTasks: HubSpotTask[];
  hubSpotDealsCount: number;
  staticTrackedDeals: HubSpotDeal[];
  syncingHubSpot: boolean;
  hubSpotSyncResults: any | null;
  trackedDealAnalyses: Record<string, string>;
  loadingTrackedDeals: Set<string>;
  trackedDealGenerationTimes: Record<string, number>;
  trackedHubSpotDeals: TrackedHubSpotDeal[];
  
  // HubSpot Modal States
  summarizingAll: boolean;
  summarizedDeals: Set<string>;
  summarizedTasks: Set<string>;
  showTaskModal: boolean;
  selectedDealForTasks: HubSpotDeal | null;
  parsedNextSteps: ParsedTask[];
  creatingTasks: boolean;
  
  // Common States
  staticTrackedTasks: JiraTask[];
  syncing: boolean;
  syncResults: any | null;
  trackedTaskAnalyses: Record<string, string>;
  loadingTrackedTasks: Set<string>;
  trackedTaskGenerationTimes: Record<string, number>;
  
  // Cooldown States
  lastHubSpotSummarizeTime: number;
  lastJiraSummarizeTime: number;
  hubSpotCooldownRemaining: number;
  jiraCooldownRemaining: number;
  
  // Filter Chatbot States
  showFilterChatbot: boolean;
  filterChatMessages: FilterMessage[];
  filterChatInput: string;
  isFilterProcessing: boolean;
  
  // Deal-related States
  dealTasks: Record<string, any[]>;
  loadingDealTasks: Set<string>;
  dealAnalyses: Record<string, string>;
  loadingDealAnalyses: Set<string>;
  dealGenerationTimes: Record<string, number>;
}