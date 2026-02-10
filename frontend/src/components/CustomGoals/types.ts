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

export interface Transcript {
  id: number;
  platform: string;
  native_meeting_id: string;
  constructed_meeting_url: string;
  status: string;
  start_time: string;
  end_time: string | null;
  segments: TranscriptSegment[];
}

export interface CustomGoal {
  id: string;
  goal_description: string;
  evaluation_criteria?: string; 
  emoji_icon?: string;
}

export interface CustomGoalSummary {
  summary: string;
  is_achieved: boolean;
  analyzed_at?: string;
}

export interface CustomGoalSummaries {
  [key: string]: CustomGoalSummary;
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

export interface JiraTask {
  task_key: string;
  title: string;
  description: string;
  status: string;
  project_key: string;
  project_name: string;
  due_date?: string;
  assignee: string;
  metadata?: {
      subtasks?: any[];
      [key: string]: any;
  };
}


export interface HubSpotDeal {
  id: string; 
  properties: {
    dealname: string;
    amount?: string;
    dealstage?: string;
    pipeline?: string;
    closedate?: string;
    [key: string]: any; 
  };
  [key: string]: any;
}

export interface HubSpotTask {
  id: string;
  properties: {
    hs_task_subject?: string;
    hs_task_body?: string;
    hs_task_status?: string;
    hs_task_priority?: string;
    hs_timestamp?: string;
    [key: string]: any;
  };
  [key: string]: any;
}

export interface TrackedTaskProgress {
  medpic_score: number; // Often calculated alongside task progress
  deal: HubSpotDeal | null; 
  task: JiraTask | null; 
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

export interface ParsedTask {
  id: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  assignee: string;
  enabled: boolean;
  due_date: string;
  description?: string;
}