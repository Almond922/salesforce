// Integration API Functions and Helpers
import type {
  JiraTask,
  JiraSubtask,
  JiraSyncResult,
  HubSpotDeal,
  HubSpotTask,
  HubSpotSyncResult,
  ParsedTask,
  TrackedJiraTask,
  TrackedHubSpotDeal,
  FilterCriteria,
  FilterMessage,
} from './types';

// ========================================
// CONSTANTS
// ========================================

const service_url_recall =
  import.meta.env.VITE_RECALL_API_URL ||
  import.meta.env.VITE_API_URL ||
  "https://recall-backend-production-409019309412.us-central1.run.app";

// ========================================
// HUBSPOT API FUNCTIONS
// ========================================

/**
 * Fetch tracked HubSpot tasks
 */
export const fetchTrackedHubSpotTasks = async (
  accessToken: string
): Promise<HubSpotTask[]> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/tasks/tracked`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (response.ok) {
      const data = await response.json();
      console.log(`✓ Fetched ${data.tasks?.length || 0} tracked HubSpot tasks`);
      return data.tasks || [];
    }
    return [];
  } catch (error) {
    console.error('Error fetching tracked HubSpot tasks:', error);
    return [];
  }
};

/**
 * Track a HubSpot task
 */
export const trackHubSpotTask = async (
  task: any,
  accessToken: string
): Promise<boolean> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/tasks/select`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(task),
      }
    );

    return response.ok;
  } catch (error) {
    console.error('Error tracking task:', error);
    return false;
  }
};

/**
 * Fetch tracked HubSpot deals
 */
export const fetchTrackedHubSpotDeals = async (
  accessToken: string
): Promise<TrackedHubSpotDeal[]> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/deals/tracked`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (response.ok) {
      const data = await response.json();
      const formattedDeals = (data.deals || []).map((deal: any) => ({
        id: deal.deal_id,
        title: deal.deal_name,
        status: deal.stage,
        type: 'hubspot' as const,
        icon: '💼',
        owner_name: deal.owner_name || 'Unassigned',
        metadata: {
          amount: deal.amount,
          pipeline: deal.pipeline,
          close_date: deal.close_date,
          owner_name: deal.owner_name || 'Unassigned',
        },
      }));
      console.log(`✓ Fetched ${formattedDeals.length} tracked HubSpot deals`);
      return formattedDeals;
    }
    return [];
  } catch (error) {
    console.error('Error fetching tracked HubSpot deals:', error);
    return [];
  }
};

/**
 * Remove a tracked HubSpot deal
 */
export const removeTrackedDeal = async (
  dealId: string,
  accessToken: string
): Promise<boolean> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/deals/${dealId}/untrack`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return response.ok;
  } catch (error) {
    console.error('Error removing deal:', error);
    return false;
  }
};

/**
 * Fetch tasks for a specific HubSpot deal
 */
export const fetchDealTasks = async (
  dealId: string,
  accessToken: string
): Promise<any[]> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/deals/${dealId}/tasks`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.tasks || [];
    }
    return [];
  } catch (error) {
    console.error('Error fetching deal tasks:', error);
    return [];
  }
};

/**
 * Create tasks in HubSpot for a specific deal
 */
export const createTasksInHubSpot = async (
  dealId: string,
  tasks: ParsedTask[],
  accessToken: string
): Promise<{ success_count: number; failure_count: number }> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/deals/${dealId}/tasks/create-batch`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tasks: tasks.map((t) => ({
            title: t.title,
            description: t.description,
            priority: t.priority,
            due_date: t.due_date,
          })),
        }),
      }
    );

    if (!response.ok) {
      throw new Error('Failed to create tasks');
    }

    const data = await response.json();
    return {
      success_count: data.success_count || 0,
      failure_count: data.failure_count || 0,
    };
  } catch (error) {
    console.error('Error creating tasks:', error);
    throw error;
  }
};

/**
 * Sync progress to HubSpot
 */
export const syncProgressToHubSpot = async (
  dealsToSync: any[],
  tasksToSync: any[],
  accessToken: string
): Promise<HubSpotSyncResult> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/hubspot/sync-progress`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          deals: dealsToSync,
          tasks: tasksToSync,
        }),
      }
    );

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || 'Sync failed');
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error syncing to HubSpot:', error);
    throw error;
  }
};

// ========================================
// JIRA API FUNCTIONS
// ========================================

/**
 * Fetch tracked Jira tasks
 */
export const fetchTrackedJiraTasks = async (
  accessToken: string
): Promise<TrackedJiraTask[]> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/tasks/tracked`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (response.ok) {
      const data = await response.json();
      const formattedTasks = (data.tasks || []).map((task: any) => ({
        id: task.task_key,
        title: task.title,
        status: task.status,
        type: 'jira' as const,
        icon: '📋',
        metadata: {
          project: task.project_name,
          due_date: task.due_date,
          assignee: task.assignee,
          project_key: task.project_key,
        },
      }));
      console.log(`✓ Fetched ${formattedTasks.length} tracked Jira tasks`);
      return formattedTasks;
    }
    return [];
  } catch (error) {
    console.error('Error fetching tracked Jira tasks:', error);
    return [];
  }
};

/**
 * Fetch selected Jira tasks summary
 */
export const fetchSelectedJiraTasks = async (
  accessToken: string
): Promise<{ tasks: any[]; selected_count: number }> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/selected-tasks-summary`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (response.ok) {
      const data = await response.json();
      return {
        tasks: data.tasks || [],
        selected_count: data.selected_count || 0,
      };
    }
    return { tasks: [], selected_count: 0 };
  } catch (error) {
    console.error('Error fetching selected Jira tasks:', error);
    return { tasks: [], selected_count: 0 };
  }
};

/**
 * Remove a tracked Jira task
 */
export const removeTrackedTask = async (
  taskKey: string,
  accessToken: string
): Promise<boolean> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/tasks/${taskKey}/untrack`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return response.ok;
  } catch (error) {
    console.error('Error removing task:', error);
    return false;
  }
};

/**
 * Sync progress to Jira
 */
export const syncProgressToJira = async (
  tasksToSync: any[],
  accessToken: string
): Promise<JiraSyncResult> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/sync-progress`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tasks: tasksToSync }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || 'Sync failed');
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error syncing to Jira:', error);
    throw error;
  }
};

/**
 * Sync a single Jira task
 */
export const syncSingleJiraTask = async (
  taskKey: string,
  accessToken: string
): Promise<{ achievement: string; evidence_count: number }> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/tasks/${taskKey}/sync`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || 'Failed to sync task');
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error syncing Jira task:', error);
    throw error;
  }
};

/**
 * Fetch subtasks for a Jira task
 */
export const fetchSubtasksForJiraTask = async (
  taskKey: string,
  accessToken: string
): Promise<any[]> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/tasks/${taskKey}/subtasks`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.subtasks || [];
    }
    return [];
  } catch (error) {
    console.error('Error fetching Jira subtasks:', error);
    return [];
  }
};

/**
 * Create tasks (subtasks) in Jira
 */
export const createTasksInJira = async (
  projectKey: string,
  tasks: JiraSubtask[],
  accessToken: string
): Promise<{ success_count: number; failure_count: number }> => {
  try {
    const response = await fetch(
      `${service_url_recall}/integrations/jira/projects/${projectKey}/tasks/create-batch`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tasks: tasks.map((t) => ({
            title: t.title,
            description: t.description,
            priority: t.priority,
          })),
        }),
      }
    );

    if (!response.ok) {
      throw new Error('Failed to create tasks');
    }

    const data = await response.json();
    return {
      success_count: data.success_count || 0,
      failure_count: data.failure_count || 0,
    };
  } catch (error) {
    console.error('Error creating JIRA tasks:', error);
    throw error;
  }
};

// ========================================
// ANALYSIS FUNCTIONS
// ========================================

/**
 * Analyze a HubSpot deal
 */
export const analyzeDeal = async (
  dealId: string,
  dealName: string,
  transcript: any[],
  accessToken: string
): Promise<string> => {
  try {
    const transcriptText = transcript
      .map((t: any) => `[${Math.floor(t.start)}s] ${t.speaker}: ${t.text}`)
      .join('\n');

    const prompt = `Analyze this meeting transcript regarding the deal "${dealName}" and generate a report following the structure below.

Transcript:
${transcriptText}

Output Format:

**Participants**
List all unique speakers identified in the transcript as a numbered list.
1. [Name]
2. [Name]



**Summary of Discussion**
Create sub-headings for key topics discussed (e.g., Introduction, Technical Discussion, Pricing, Deal Update, Product Discussion).
DO NOT include "Next Steps" as a sub-heading here - action items belong in the "New Tasks" section.
* **[Topic Name]**: [Brief summary of the discussion]
* **[Topic Name]**: [Brief summary of the discussion]

**Decisions Made**
List specific decisions or agreements reached during the call.
* [Decision 1]
* [Decision 2]

**New Tasks**
IMPORTANT: List each actionable item on a separate line, each starting with an asterisk (*).
Each line must follow the EXACT format: "* Name - Action"
Do NOT add additional text, headings, or explanations in this section.

Example format:
* Dhruv Dhankher - Schedule a meeting with the government of Delhi
* Dhruv Dhankher - Schedule a meeting with Amit

Format each new task as:
* [Person Name] - [Specific Next Step]
* [Person Name] - [Specific Next Step]

**Follow-up questions**
List 3 strategic questions that should be asked based on this discussion.
1. [Question 1]
2. [Question 2]
3. [Question 3]

Keep the tone professional, concise, and factual.`;

    const response = await fetch(
      `${service_url_recall}/api/process-template`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt: prompt }),
      }
    );

    if (!response.ok) throw new Error('Deal analysis failed');

    const data = await response.json();
    return data.response as string;
  } catch (error) {
    console.error('Error analyzing deal:', error);
    throw error;
  }
};

/**
 * Analyze a Jira task
 */
export const analyzeJiraTask = async (
  taskKey: string,
  taskTitle: string,
  transcript: any[],
  accessToken: string
): Promise<string> => {
  try {
    // Filter transcript to focus on task-relevant segments
    const taskKeywords = [
      taskTitle.toLowerCase(),
      taskKey.toLowerCase(),
      ...taskTitle.toLowerCase().split(' ').filter((w: string) => w.length > 3),
    ];

    const relevantSegments = transcript.filter((seg: any) => {
      const text = seg.text.toLowerCase();
      return taskKeywords.some((keyword) => text.includes(keyword));
    });

    // If no relevant segments found, include a small context window (last 20 segments)
    const segmentsToAnalyze =
      relevantSegments.length > 0 ? relevantSegments : transcript.slice(-20);

    const transcriptText = segmentsToAnalyze
      .map((seg: any) => `[${Math.floor(seg.start)}s] ${seg.speaker}: ${seg.text}`)
      .join('\n');

    const prompt = `Based on the transcript excerpts below, analyze progress ONLY on this specific Jira task:

Task: ${taskTitle} (${taskKey})

CRITICAL INSTRUCTIONS:
- Focus ONLY on this specific task: "${taskTitle}"
- Ignore all mentions of other tasks or projects
- If this task was not discussed, clearly state "Not Mentioned"
- Do NOT include information about other tasks

Your output MUST follow this format:
**Status:** [Discussed/In Progress/Not Mentioned]
**Analysis:** [Concise analysis in 150 words max]

Analyze if and how THIS SPECIFIC TASK was discussed in the meeting. Include:
- Was THIS task mentioned or discussed?
- Key points or decisions made about THIS task
- Any blockers or concerns raised for THIS task
- Next steps or action items for THIS task

----
RELEVANT TRANSCRIPT EXCERPTS:
${transcriptText}`;

    const response = await fetch(
      `${service_url_recall}/api/process-template`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt: prompt }),
      }
    );

    if (!response.ok) throw new Error('Jira task analysis failed');

    const data = await response.json();
    return data.response as string;
  } catch (error) {
    console.error('Error analyzing Jira task:', error);
    throw error;
  }
};

/**
 * Analyze a tracked HubSpot task
 */
export const analyzeTrackedTask = async (
  taskKey: string,
  task: any,
  transcript: any[],
  accessToken: string
): Promise<string> => {
  try {
    // Filter transcript to only include relevant segments for THIS specific task
    const taskKeywords = [
      task.title.toLowerCase(),
      taskKey.toLowerCase(),
      ...task.title.toLowerCase().split(' ').filter((w: string) => w.length > 3),
    ];

    const relevantSegments = transcript.filter((seg) => {
      const text = seg.text.toLowerCase();
      return taskKeywords.some((keyword) => text.includes(keyword));
    });

    // If no relevant segments found, include a small context window (last 20 segments)
    const segmentsToAnalyze =
      relevantSegments.length > 0 ? relevantSegments : transcript.slice(-20);

    const transcriptText = segmentsToAnalyze
      .map(
        (seg) =>
          `[${Math.floor(seg.start)}s] ${seg.speaker || 'Unknown'}: ${seg.text}`
      )
      .join('\n');

    const prompt = `Based on the transcript excerpts below, analyze progress ONLY on this specific task:

Task: ${task.title} (${taskKey})
${task.description ? `Description: ${task.description}` : ''}
Status: ${task.status}
Project: ${task.project_name}

CRITICAL INSTRUCTIONS:
- Focus ONLY on this specific task: "${task.title}"
- Ignore all mentions of other tasks or projects
- If this task was not discussed, clearly state "Not Mentioned"
- Do NOT include information about other tasks

Your output MUST follow this format:
**Status:** [Discussed/In Progress/Not Mentioned]
**Analysis:** [Concise analysis in 150 words max]

Analyze if and how THIS SPECIFIC TASK was discussed in the meeting. Include:
- Was THIS task mentioned or discussed?
- Key points or decisions made about THIS task
- Any blockers or concerns raised for THIS task
- Next steps or action items for THIS task

---
RELEVANT TRANSCRIPT EXCERPTS:
${transcriptText}`;

    const response = await fetch(
      `${service_url_recall}/api/process-template`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt }),
      }
    );

    if (!response.ok) throw new Error('Task analysis failed');

    const data = await response.json();
    return data.response as string;
  } catch (error) {
    console.error('Error analyzing task:', error);
    throw error;
  }
};

/**
 * Analyze MEDPIC for a tracked HubSpot deal
 */
export const analyzeMEDPIC = async (
  dealId: string,
  dealName: string,
  transcript: any[],
  frameworkPrompt: string,
  accessToken: string
): Promise<string> => {
  try {
    const transcriptText = transcript
      .map((t: any) => `${t.speaker}: ${t.text}`)
      .join('\n');

    const prompt = `${frameworkPrompt}

Transcript:
${transcriptText}

Provide a structured analysis with:
1. Score for each criterion (0-100%)
2. Key evidence/quotes for each criterion
3. Overall qualification status
4. Next steps to improve qualification

Format as readable text with **bold** headers.`;

    const response = await fetch(
      `${service_url_recall}/api/process-template`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt: prompt }),
      }
    );

    if (!response.ok) throw new Error('MEDPIC analysis failed');

    const data = await response.json();
    return data.response as string;
  } catch (error) {
    console.error('Error analyzing MEDPIC:', error);
    throw error;
  }
};

// ========================================
// HELPER FUNCTIONS
// ========================================

/**
 * Format HubSpot summary for notes
 */
export const formatHubSpotSummary = (
  rawSummary: string,
  itemName: string
): string => {
  if (!rawSummary || rawSummary === 'No summary generated.') {
    return rawSummary;
  }

  // Get current date and time in nice format
  const now = new Date();
  const dateStr = now
    .toLocaleDateString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    .replace(/\//g, '-');
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Clean up the summary - remove common redundant prefixes
  let cleanedSummary = rawSummary
    .replace(/^(Here is|Here's|This is|The following is)\s+(a|an|the)\s+summary.*?:/i, '')
    .replace(/^Summary:?\s*/i, '')
    .replace(/^Analysis:?\s*/i, '')
    .trim();

  // Format with header and timestamp
  const formattedNote = `✨ SpikedAI Latest Update

**${itemName}** - Discussed
${dateStr} ${timeStr}

${cleanedSummary}`;

  return formattedNote;
};

/**
 * Parse next steps from HubSpot deal analysis
 */
export const parseNextStepsFromAnalysis = (
  analysis: string,
  dealId: string
): ParsedTask[] => {
  console.log('=== PARSING NEW TASKS ===');
  console.log('Analysis text (first 500 chars):', analysis.substring(0, 500));

  // Find the New Tasks section (support both "New Tasks" and "Next Steps" for backward compatibility)
  const nextStepsMatch = analysis.match(
    /\*\*(New Tasks|Next Steps)[:\*]*\s*([\s\S]*?)(?=\*\*|$)/i
  );

  if (!nextStepsMatch) {
    console.log('❌ No New Tasks section found in analysis');
    return [];
  }

  const nextStepsText = nextStepsMatch[2];
  console.log('✅ Found Next Steps text:', nextStepsText);

  // Split into lines and filter out empty ones
  const lines = nextStepsText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  console.log('📋 Lines found:', lines);

  const tasks = lines
    .map((line, index) => {
      console.log(`Processing line ${index}:`, line);

      // Remove bullet points or numbers from the start
      let cleanLine = line.replace(/^[\d\-•*]\s*/, '').trim();

      // Skip if line is too short
      if (cleanLine.length < 10) {
        console.log(`  ⏭️ Skipping - too short`);
        return null;
      }

      // If it's "Name - Action" format, extract the parts
      const dashMatch = cleanLine.match(/^([^-]+)\s*-\s*(.+)$/);
      let title = cleanLine;
      let assigneeName = '';

      if (dashMatch) {
        assigneeName = dashMatch[1].trim();
        title = dashMatch[2].trim();
        console.log(`  👤 Assignee: ${assigneeName}, Task: ${title}`);
      } else {
        console.log(`  📝 Plain task: ${title}`);
      }

      // Try to detect priority from keywords
      let priority: 'HIGH' | 'MEDIUM' | 'LOW' = 'MEDIUM';
      if (/urgent|critical|asap|immediately/i.test(title)) {
        priority = 'HIGH';
      } else if (/low priority|optional|consider/i.test(title)) {
        priority = 'LOW';
      }

      return {
        id: `${dealId}-task-${index}`,
        title: title.substring(0, 200),
        description: assigneeName
          ? `Assigned to: ${assigneeName}`
          : `Task created from New Tasks`,
        priority: priority,
        due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split('T')[0],
        assignee: assigneeName,
        enabled: true,
      };
    })
    .filter((task) => task !== null) as ParsedTask[];

  console.log('✅ Final parsed tasks:', tasks);
  return tasks;
};

/**
 * Parse next steps from Jira task analysis
 */
export const parseNextStepsFromJiraAnalysis = (
  analysis: string,
  taskKey: string
): JiraSubtask[] => {
  console.log('=== PARSING JIRA NEXT STEPS ===');
  console.log('Analysis text (first 500 chars):', analysis.substring(0, 500));

  // Find the Next Steps section
  const nextStepsMatch = analysis.match(
    /\*\*(Next Steps)[:\*]*\s*([\s\S]*?)(?=\*\*|$)/i
  );

  if (!nextStepsMatch) {
    console.log('❌ No Next Steps section found in analysis');
    return [];
  }

  const nextStepsText = nextStepsMatch[2];
  console.log('✅ Found Next Steps text:', nextStepsText);

  // Split into lines and filter out empty ones
  const lines = nextStepsText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  console.log('📋 Lines found:', lines);

  const tasks = lines
    .map((line, index) => {
      console.log(`Processing line ${index}:`, line);

      // Remove bullet points or numbers from the start
      let cleanLine = line.replace(/^[\d\-•*]\s*/, '').trim();

      // Skip if line is too short
      if (cleanLine.length < 10) {
        console.log(`  ⏭️ Skipping - too short`);
        return null;
      }

      // If it's "Name - Action" format, extract the parts
      const dashMatch = cleanLine.match(/^([^-]+)\s*-\s*(.+)$/);
      let title = cleanLine;
      let assigneeName = '';

      if (dashMatch) {
        assigneeName = dashMatch[1].trim();
        title = dashMatch[2].trim();
        console.log(`  👤 Assignee: ${assigneeName}, Task: ${title}`);
      } else {
        console.log(`  📝 Plain task: ${title}`);
      }

      // Try to detect priority from keywords
      let priority: 'High' | 'Medium' | 'Low' = 'Medium';
      if (/urgent|critical|asap|immediately/i.test(title)) {
        priority = 'High';
      } else if (/low priority|optional|consider/i.test(title)) {
        priority = 'Low';
      }

      return {
        id: `${taskKey}-subtask-${index}`,
        title: title.substring(0, 200),
        description: assigneeName
          ? `Assigned to: ${assigneeName}`
          : `Subtask created from Next Steps`,
        priority: priority,
        assignee: assigneeName,
        enabled: true,
      };
    })
    .filter((task) => task !== null) as JiraSubtask[];

  console.log('✅ Final parsed JIRA tasks:', tasks);
  return tasks;
};

// ========================================
// FILTER FUNCTIONS
// ========================================

/**
 * Process filter command using AI
 */
export const processFilterCommand = async (
  userCommand: string,
  accessToken: string
): Promise<any> => {
  try {
    const prompt = `You are a filter extraction assistant for a HubSpot integration dashboard. The user wants to filter tasks and/or deals using natural language.

IMPORTANT: Detect what the user wants to filter:
- If they mention "tasks" or "task" → entity_type: "tasks"
- If they mention "deals" or "deal" → entity_type: "deals"
- If they mention both or use "everything"/"all" without specifying → entity_type: "both"
- If unclear, default to "both"

Available filter criteria:
- **assignee/owner**: Name of person assigned/owning (e.g., "Dhruv", "Sarah", "dhruv")
- **priority**: Priority level (HIGH, MEDIUM, LOW)
- **status**: Status (e.g., "completed", "in_progress", "not_started") for tasks, or stage for deals
- **deal_id**: Associated deal ID or name (for tasks)

User command: "${userCommand}"

Extract the filter criteria and respond with ONLY a valid JSON object. No markdown, no code blocks, just the JSON.

Example responses:
{"action": "select", "entity_type": "tasks", "filters": {"assignee": "Dhruv"}}
{"action": "select", "entity_type": "tasks", "filters": {"priority": "HIGH", "assignee": "Dhruv"}}
{"action": "select", "entity_type": "deals", "filters": {"owner": "Sarah"}}
{"action": "select", "entity_type": "both", "filters": {"assignee": "Dhruv"}}
{"action": "select", "entity_type": "tasks", "filters": {"status": "completed"}}

If the command doesn't match any filters, respond:
{"action": "none", "message": "I couldn't understand the filter criteria. Try: 'select all tasks assigned to [name]' or 'select deals owned by [name]'"}

JSON response:`;

    const response = await fetch(
      `${service_url_recall}/api/process-template`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt }),
      }
    );

    if (!response.ok) throw new Error('Filter processing failed');

    const data = await response.json();
    let aiResponse = data.response as string;

    // Clean up the response - remove markdown code blocks if present
    aiResponse = aiResponse
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();

    // Parse the JSON response
    const filterResult = JSON.parse(aiResponse);
    return filterResult;
  } catch (error) {
    console.error('Error processing filter command:', error);
    throw error;
  }
};

/**
 * Apply filters and select matching tasks/deals
 */
export const applyFiltersAndSelect = (
  filters: FilterCriteria,
  entityType: 'tasks' | 'deals' | 'both',
  trackedHubSpotTasksList: HubSpotTask[],
  trackedHubSpotDeals: TrackedHubSpotDeal[]
): {
  matchingTasks: HubSpotTask[];
  matchingDeals: TrackedHubSpotDeal[];
  message: string;
  taskCount: number;
  dealCount: number;
} => {
  let matchingTasks: HubSpotTask[] = [];
  let matchingDeals: TrackedHubSpotDeal[] = [];

  console.log('🔍 AI Filter Debug:', { filters, entityType });

  // Filter HubSpot tasks (if requested)
  if (entityType === 'tasks' || entityType === 'both') {
    matchingTasks = trackedHubSpotTasksList.filter((task) => {
      let matches = true;

      // Support both 'assignee' and 'owner' keys
      if (filters.assignee || filters.owner) {
        const assigneeLower = (filters.assignee || filters.owner).toLowerCase();
        matches =
          matches &&
          (task.assignee?.toLowerCase().includes(assigneeLower) ||
            task.owner?.toLowerCase().includes(assigneeLower) ||
            task.title?.toLowerCase().includes(assigneeLower));
      }

      if (filters.priority) {
        matches =
          matches &&
          task.priority?.toUpperCase() === filters.priority.toUpperCase();
      }

      if (filters.status) {
        const statusLower = filters.status.toLowerCase();
        matches = matches && task.status?.toLowerCase().includes(statusLower);
      }

      if (filters.deal_id) {
        matches =
          matches &&
          (task.deal_id === filters.deal_id ||
            task.deal_name?.toLowerCase().includes(filters.deal_id.toLowerCase()));
      }

      return matches;
    });

    console.log(`✓ Selected ${matchingTasks.length} tasks`);
  }

  // Filter HubSpot deals (if requested)
  if (entityType === 'deals' || entityType === 'both') {
    matchingDeals = trackedHubSpotDeals.filter((deal) => {
      let matches = true;

      // Support both 'assignee' and 'owner' keys
      if (filters.assignee || filters.owner) {
        const ownerLower = (filters.assignee || filters.owner).toLowerCase();
        matches =
          matches &&
          (deal.owner_name?.toLowerCase().includes(ownerLower) ||
            deal.title?.toLowerCase().includes(ownerLower));
      }

      if (filters.priority) {
        // Note: Deals don't typically have priority, but keeping for compatibility
        matches = matches && false;
      }

      if (filters.status) {
        const statusLower = filters.status.toLowerCase();
        matches = matches && deal.status?.toLowerCase().includes(statusLower);
      }

      return matches;
    });

    console.log(`✓ Selected ${matchingDeals.length} deals`);
  }

  // Build detailed response message
  let message = '';
  const parts: string[] = [];

  if (matchingTasks.length > 0) {
    // Count priority breakdown for tasks
    const highPriority = matchingTasks.filter(
      (t) => t.priority?.toUpperCase() === 'HIGH'
    ).length;
    const mediumPriority = matchingTasks.filter(
      (t) => t.priority?.toUpperCase() === 'MEDIUM'
    ).length;
    const lowPriority = matchingTasks.filter(
      (t) => t.priority?.toUpperCase() === 'LOW'
    ).length;

    let taskMsg = `${matchingTasks.length} task(s)`;
    const priorities: string[] = [];
    if (highPriority > 0) priorities.push(`${highPriority} high`);
    if (mediumPriority > 0) priorities.push(`${mediumPriority} medium`);
    if (lowPriority > 0) priorities.push(`${lowPriority} low`);

    if (priorities.length > 0) {
      taskMsg += ` (${priorities.join(', ')} priority)`;
    }

    if (filters.assignee || filters.owner) {
      taskMsg += ` assigned to ${filters.assignee || filters.owner}`;
    }

    parts.push(taskMsg);
  }

  if (matchingDeals.length > 0) {
    let dealMsg = `${matchingDeals.length} deal(s)`;

    if (filters.assignee || filters.owner) {
      dealMsg += ` owned by ${filters.assignee || filters.owner}`;
    }

    if (filters.status) {
      dealMsg += ` in ${filters.status} stage`;
    }

    parts.push(dealMsg);
  }

  if (parts.length > 0) {
    message = parts.join(' and ');
  } else {
    message = `0 items matching the criteria`;
    if (filters.assignee || filters.owner) {
      message += ` (assignee/owner: ${filters.assignee || filters.owner})`;
    }
    if (filters.priority) {
      message += ` (priority: ${filters.priority})`;
    }
  }

  return {
    matchingTasks,
    matchingDeals,
    message,
    taskCount: matchingTasks.length,
    dealCount: matchingDeals.length,
  };
};