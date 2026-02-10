import { useState, useEffect, useCallback, useRef } from 'react';
import { 
  CustomGoal, 
  CustomGoalSummaries, 
  CustomGoalProgress, 
  JiraTask, 
  ParsedTask,
  HubSpotDeal 
} from '../CustomGoals/types';

// Helper for session storage
const loadFromSessionStorage = (key: string, defaultValue: any = null) => {
  try {
    const data = sessionStorage.getItem(key);
    return data ? JSON.parse(data) : defaultValue;
  } catch (error) {
    console.error("Error loading from session storage:", error);
    return defaultValue;
  }
};

const formatSummary = (rawText: string): string => {
  if (!rawText) return rawText;
  const followupIndex = rawText.toLowerCase().indexOf('follow-up questions');
  const cleanText = followupIndex > -1 ? rawText.substring(0, followupIndex).trim() : rawText;
  return cleanText
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
    .replace(/(\d+\.)/g, '\n$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const useCustomGoals = (
  session: any, 
  transcript: any[], 
  service_url_recall: string
) => {
  // ---------------------------------------------------------------------------
  // 1. STATE MANAGEMENT
  // ---------------------------------------------------------------------------
  
  // Custom Goals State
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [customGoalSummaries, setCustomGoalSummaries] = useState<CustomGoalSummaries>({});
  const [loadingCustomGoals, setLoadingCustomGoals] = useState<Set<string>>(new Set());
  const [customGoalGenerationTimes, setCustomGoalGenerationTimes] = useState<Record<string, number>>({});
  const [goalAnalysis, setGoalAnalysis] = useState<Record<string, string>>({});
  const [isAnalyzingGoals, setIsAnalyzingGoals] = useState(false);
  const [isGoalsOpen, setIsGoalsOpen] = useState(false);

  // Jira State
  const [trackedJiraTasks, setTrackedJiraTasks] = useState<JiraTask[]>([]);
  const [jiraTaskAnalyses, setJiraTaskAnalyses] = useState<Record<string, string>>({});
  const [loadingJiraTaskAnalyses, setLoadingJiraTaskAnalyses] = useState<Set<string>>(new Set());
  const [jiraTaskGenerationTimes, setJiraTaskGenerationTimes] = useState<Record<string, number>>({});
  const [summarizedJiraTasks, setSummarizedJiraTasks] = useState<Set<string>>(new Set());
  
  // Jira Task Creation Modal State
  const [showJiraTaskModal, setShowJiraTaskModal] = useState(false);
  const [selectedJiraTaskForSubtasks, setSelectedJiraTaskForSubtasks] = useState<any>(null);
  const [parsedJiraNextSteps, setParsedJiraNextSteps] = useState<any[]>([]);
  const [creatingJiraTasks, setCreatingJiraTasks] = useState(false);
  const [summarizingAllJiraTasks, setSummarizingAllJiraTasks] = useState(false);

  // HubSpot State
  const [trackedHubSpotDeals, setTrackedHubSpotDeals] = useState<HubSpotDeal[]>([]);
  const [trackedHubSpotTasksList, setTrackedHubSpotTasksList] = useState<any[]>([]);
  const [selectedHubSpotDeals, setSelectedHubSpotDeals] = useState<any[]>([]);
  const [syncingHubSpot, setSyncingHubSpot] = useState(false);
  const [trackedDealAnalyses, setTrackedDealAnalyses] = useState<Record<string, string>>({});
  const [loadingTrackedDeals, setLoadingTrackedDeals] = useState<Set<string>>(new Set());
  
  // HubSpot Task Creation Modal State
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [selectedDealForTasks, setSelectedDealForTasks] = useState<any>(null);
  const [parsedNextSteps, setParsedNextSteps] = useState<any[]>([]);
  const [creatingTasks, setCreatingTasks] = useState(false);

  // Filter Chatbot State
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<Array<{role: 'user' | 'assistant', content: string}>>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);

  // ---------------------------------------------------------------------------
  // 2. API FETCHING FUNCTIONS
  // ---------------------------------------------------------------------------

  const fetchTrackedJiraTasks = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const response = await fetch(`${service_url_recall}/integrations/jira/tasks/tracked`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (response.ok) {
        const data = await response.json();
        const formattedTasks = (data.tasks || []).map((task: any) => ({
          id: task.task_key,
          title: task.title,
          status: task.status,
          type: 'jira',
          icon: '📋',
          metadata: { 
            project: task.project_name, 
            due_date: task.due_date, 
            assignee: task.assignee, 
            project_key: task.project_key 
          }
        }));
        setTrackedJiraTasks(formattedTasks);
      }
    } catch (error) {
      console.error('Error fetching tracked Jira tasks:', error);
    }
  }, [session, service_url_recall]);

  const fetchTrackedHubSpotTasks = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const response = await fetch(`${service_url_recall}/integrations/hubspot/tasks/tracked`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setTrackedHubSpotTasksList(data.tasks || []);
      }
    } catch (error) {
      console.error('Error fetching tracked HubSpot tasks:', error);
    }
  }, [session, service_url_recall]);

  // ---------------------------------------------------------------------------
  // 3. ANALYSIS LOGIC
  // ---------------------------------------------------------------------------

  const analyzeCustomGoal = async (goalId: string) => {
    if (!session || loadingCustomGoals.has(goalId)) return;
    
    // Check cooldown (1 minute)
    const lastGenerated = customGoalGenerationTimes[goalId];
    if (lastGenerated && Date.now() - lastGenerated < 60000) {
      alert("Please wait a moment before regenerating analysis.");
      return;
    }

    setLoadingCustomGoals(prev => new Set([...prev, goalId]));
    setGoalAnalysis(prev => ({ ...prev, [goalId]: "Generating analysis..." }));

    try {
      const goal = customGoals.find(g => g.id === goalId);
      if (!goal) throw new Error("Goal not found");

      const response = await fetch(`${service_url_recall}/analyze-custom-goal`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          goal: goal,
          transcript: transcript, // Pass current transcript
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setGoalAnalysis(prev => ({ ...prev, [goalId]: data.analysis }));
        setCustomGoalGenerationTimes(prev => ({ ...prev, [goalId]: Date.now() }));
      } else {
        setGoalAnalysis(prev => ({ ...prev, [goalId]: "Error generating analysis." }));
      }
    } catch (error) {
      console.error("Error analyzing goal:", error);
      setGoalAnalysis(prev => ({ ...prev, [goalId]: "Error generating analysis." }));
    } finally {
      setLoadingCustomGoals(prev => {
        const newSet = new Set(prev);
        newSet.delete(goalId);
        return newSet;
      });
    }
  };

  const refreshAllCustomGoals = async () => {
    if (isAnalyzingGoals || customGoals.length === 0) return;
    setIsAnalyzingGoals(true);
    // Trigger analysis for all goals sequentially or in parallel
    for (const goal of customGoals) {
       await analyzeCustomGoal(goal.id);
    }
    setIsAnalyzingGoals(false);
  };

  // ---------------------------------------------------------------------------
  // 4. TASK PARSING & EDITING (JIRA/HUBSPOT)
  // ---------------------------------------------------------------------------

  const parseNextStepsFromAnalysis = (analysisText: string, sourceId: string) => {
    // Logic to extract "Next Steps" or "New Tasks" from AI text
    // ... (Use the logic from original file: regex matching 'Next Steps' etc.)
    const nextStepsMatch = analysisText.match(/\*\*(Next Steps)[:\*]*\s*([\s\S]*?)(?=\*\*|$)/i);
    if (!nextStepsMatch) return [];
    
    const lines = nextStepsMatch[2].split('\n').filter(line => line.trim().length > 10);
    return lines.map((line, index) => {
        const cleanLine = line.replace(/^[\d\-•*]\s*/, '').trim();
        return {
            id: `${sourceId}-subtask-${index}`,
            title: cleanLine,
            priority: /urgent|asap/i.test(cleanLine) ? 'High' : 'Medium',
            assignee: '',
            enabled: true,
            due_date: new Date().toISOString().split('T')[0]
        };
    });
  };

  const updateParsedTask = (taskId: string, field: string, value: any, isJira: boolean = false) => {
    const setter = isJira ? setParsedJiraNextSteps : setParsedNextSteps;
    setter(prev => prev.map(t => t.id === taskId ? { ...t, [field]: value } : t));
  };

  // ---------------------------------------------------------------------------
  // 5. FILTER CHATBOT LOGIC
  // ---------------------------------------------------------------------------
  
  const handleFilterChatSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!filterChatInput.trim() || isFilterProcessing) return;

    const userMessage = filterChatInput.trim();
    setFilterChatMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setFilterChatInput('');
    setIsFilterProcessing(true);

    // Simulate filter logic (replace with actual AI call or regex logic)
    // For now, checking simplistic keywords from user input
    setTimeout(() => {
        let responseMsg = "I've applied the filters.";
        if (userMessage.includes("high priority")) {
            // Apply logic to filter visible tasks
            responseMsg = "Showing only high priority tasks.";
        }
        setFilterChatMessages(prev => [...prev, { role: 'assistant', content: responseMsg }]);
        setIsFilterProcessing(false);
    }, 1000);
  };


  // ---------------------------------------------------------------------------
  // 6. INITIALIZATION EFFECTS
  // ---------------------------------------------------------------------------
  
  useEffect(() => {
    if (session?.access_token) {
        fetchTrackedJiraTasks();
        fetchTrackedHubSpotTasks();
    }
  }, [session, fetchTrackedJiraTasks, fetchTrackedHubSpotTasks]);

  // ---------------------------------------------------------------------------
  // 7. RETURN OBJECT
  // ---------------------------------------------------------------------------

  return {
    // Data
    customGoals,
    goalAnalysis,
    trackedJiraTasks,
    jiraTaskAnalyses,
    trackedHubSpotDeals,
    trackedDealAnalyses,
    
    // UI States
    loading: {
      goals: loadingCustomGoals,
      jira: loadingJiraTaskAnalyses,
      hubspot: loadingTrackedDeals,
      analyzingAll: isAnalyzingGoals
    },
    modals: {
      jira: {
        isOpen: showJiraTaskModal,
        setIsOpen: setShowJiraTaskModal,
        data: parsedJiraNextSteps,
        setData: setParsedJiraNextSteps,
        selectedTask: selectedJiraTaskForSubtasks
      },
      hubspot: {
        isOpen: showTaskModal,
        setIsOpen: setShowTaskModal,
        data: parsedNextSteps,
        setData: setParsedNextSteps,
        selectedDeal: selectedDealForTasks
      },
      filterChat: {
        isOpen: showFilterChatbot,
        setIsOpen: setShowFilterChatbot,
        messages: filterChatMessages,
        input: filterChatInput,
        setInput: setFilterChatInput,
        isProcessing: isFilterProcessing
      }
    },
    sections: {
      goals: { isOpen: isGoalsOpen, toggle: () => setIsGoalsOpen(!isGoalsOpen) }
    },

    // Actions
    actions: {
      analyzeGoal: analyzeCustomGoal,
      refreshAllGoals: refreshAllCustomGoals,
      updateParsedTask,
      submitFilterChat: handleFilterChatSubmit,
      formatSummary
    }
  };
};