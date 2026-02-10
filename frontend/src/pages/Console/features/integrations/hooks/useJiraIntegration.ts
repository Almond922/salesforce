import { useState, useEffect, useCallback } from 'react';
import { 
  JiraTask,
  JiraSubtask,
  TrackedJiraTask,
  FilterMessage 
} from '../types';
import { 
  fetchTrackedJiraTasks,
  fetchSelectedJiraTasks,
  fetchSubtasksForJiraTask,
  removeTrackedTask,
  syncProgressToJira,
  processFilterCommand,
  applyFiltersAndSelect
} from '../api';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

interface UseJiraIntegrationProps {
  session: any;
}

export const useJiraIntegration = ({ session }: UseJiraIntegrationProps) => {
  // Connection & Loading States
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Data States
  const [tasksByProject, setTasksByProject] = useState<any>({});
  const [trackedTasks, setTrackedTasks] = useState<TrackedJiraTask[]>([]);
  
  // Selection States
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<string[]>([]);
  const [expandedTaskKeys, setExpandedTaskKeys] = useState<Set<string>>(new Set());
  
  // Subtasks States
  const [taskSubtasks, setTaskSubtasks] = useState<Record<string, JiraSubtask[]>>({});
  const [loadingSubtasks, setLoadingSubtasks] = useState<Record<string, boolean>>({});
  
  // Filter States
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  
  // AI Filter Chatbot States
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<FilterMessage[]>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);
  
  // Task Creation States
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('Medium');
  const [newTaskProjectKey, setNewTaskProjectKey] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  
  // Sync States
  const [syncing, setSyncing] = useState(false);

// Initiate OAuth Connection
  const initiateConnection = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`${BASE_URL}/integrations/jira/auth/initiate`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to initiate Jira OAuth');
      }

      const data = await response.json();
      window.location.href = data.auth_url;
    } catch (error) {
      console.error('Error initiating OAuth:', error);
      setError('Failed to connect to Jira. Please try again.');
      setLoading(false);
    }
  }, [session]);

  // Check Connection
  const checkConnection = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`${BASE_URL}/integrations/jira/connection`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to check connection status');
      }

      const data = await response.json();
      setConnected(data.connected);

      if (data.connected) {
        await fetchTasks();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error('Error checking connection:', error);
      setError('Failed to check Jira connection. Please refresh the page.');
      setLoading(false);
    }
  }, [session]);

  // Fetch Tasks
  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`${BASE_URL}/integrations/jira/tasks?all=true`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to fetch Jira tasks');
      }

      const data = await response.json();
      setTasksByProject(data);
    } catch (error) {
      console.error('Error fetching tasks:', error);
      setError('Failed to fetch tasks from Jira. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  // Fetch Tracked Tasks
  const fetchTracked = useCallback(async () => {
    if (!session?.access_token) return;
    
    try {
      const tasks = await fetchTrackedJiraTasks(session.access_token);
      setTrackedTasks(tasks);
    } catch (error) {
      console.error('Error fetching tracked tasks:', error);
    }
  }, [session]);

  // Toggle Task Expansion
  const toggleTaskExpansion = useCallback(async (taskKey: string) => {
    setExpandedTaskKeys(prev => {
      const newSet = new Set(prev);
      if (newSet.has(taskKey)) {
        newSet.delete(taskKey);
      } else {
        newSet.add(taskKey);
        if (!taskSubtasks[taskKey]) {
          fetchSubtasks(taskKey);
        }
      }
      return newSet;
    });
  }, [taskSubtasks]);

  // Fetch Subtasks
  const fetchSubtasks = useCallback(async (taskKey: string) => {
    if (taskSubtasks[taskKey] || !session?.access_token) return;

    setLoadingSubtasks(prev => ({ ...prev, [taskKey]: true }));

    try {
      const subtasks = await fetchSubtasksForJiraTask(taskKey, session.access_token);
      setTaskSubtasks(prev => ({ ...prev, [taskKey]: subtasks }));
    } catch (error) {
      console.error("Error fetching subtasks", error);
    } finally {
      setLoadingSubtasks(prev => ({ ...prev, [taskKey]: false }));
    }
  }, [taskSubtasks, session]);

  // Track Selected Tasks
  const trackSelectedTasks = useCallback(async () => {
    if (syncing || selectedTaskKeys.length === 0) {
      if (selectedTaskKeys.length === 0) {
        alert('Please select at least one task to track');
      }
      return;
    }

    setSyncing(true);
    setError(null);

    try {
      const response = await fetch(`${BASE_URL}/integrations/jira/tasks/select`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ task_keys: selectedTaskKeys })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to track tasks: ${errorText}`);
      }

      alert(`✓ Successfully tracked ${selectedTaskKeys.length} task(s)!`);
      setSelectedTaskKeys([]);
      await fetchTasks();
      await fetchTracked();

    } catch (error) {
      console.error('Tracking error:', error);
      setError(error instanceof Error ? error.message : 'Failed to track selection');
      alert(`Error: ${error instanceof Error ? error.message : 'Failed to track selection'}`);
    } finally {
      setSyncing(false);
    }
  }, [syncing, selectedTaskKeys, session, fetchTasks, fetchTracked]);

  // Sync Progress
  const syncProgress = useCallback(async () => {
    if (!session?.access_token) return;
    
    setSyncing(true);
    try {
      const tasksToSync = trackedTasks.map(t => ({ task_key: t.id }));
      await syncProgressToJira(tasksToSync, session.access_token);
      
      alert('✓ Successfully synced progress to Jira!');
      await fetchTracked();
    } catch (error) {
      console.error('Sync error:', error);
      alert('Failed to sync progress');
    } finally {
      setSyncing(false);
    }
  }, [session, trackedTasks, fetchTracked]);

  // Create Task
  const createTask = useCallback(async () => {
    if (!session?.access_token || !newTaskTitle.trim() || !newTaskProjectKey.trim()) {
      alert('Please fill in all required fields');
      return;
    }

    setCreatingTask(true);
    try {
      const response = await fetch(`${BASE_URL}/integrations/jira/tasks/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          project_key: newTaskProjectKey,
          title: newTaskTitle,
          description: newTaskDescription,
          priority: newTaskPriority
        })
      });

      if (!response.ok) {
        throw new Error('Failed to create task');
      }

      alert('✓ Task created successfully!');
      setShowCreateTaskModal(false);
      setNewTaskTitle('');
      setNewTaskDescription('');
      setNewTaskPriority('Medium');
      setNewTaskProjectKey('');
      
      await fetchTasks();
    } catch (error) {
      console.error('Error creating task:', error);
      alert('Failed to create task');
    } finally {
      setCreatingTask(false);
    }
  }, [session, newTaskTitle, newTaskDescription, newTaskPriority, newTaskProjectKey, fetchTasks]);

  // AI Filter Processing
  const processAIFilter = useCallback(async (command: string) => {
    if (!session?.access_token) return;
    
    setIsFilterProcessing(true);
    setFilterChatMessages(prev => [...prev, { role: 'user', content: command }]);

    try {
      const result = await processFilterCommand(command, session.access_token);
      
      if (result.action === 'none') {
        setFilterChatMessages(prev => [...prev, { 
          role: 'assistant', 
          content: result.message || 'I could not understand your filter request.' 
        }]);
        return;
      }

      const filterResult = applyFiltersAndSelect(
        result.filters || {},
        result.entity_type || 'tasks',
        [],
        []
      );

      setFilterChatMessages(prev => [...prev, { 
        role: 'assistant', 
        content: `✓ Selected ${filterResult.message}` 
      }]);

    } catch (error) {
      console.error('Filter processing error:', error);
      setFilterChatMessages(prev => [...prev, { 
        role: 'assistant', 
        content: 'Sorry, I encountered an error processing your filter.' 
      }]);
    } finally {
      setIsFilterProcessing(false);
      setFilterChatInput('');
    }
  }, [session]);

  // Initialize
  useEffect(() => {
    if (session?.access_token) {
      checkConnection();
      fetchTracked();
    }
  }, [session, checkConnection, fetchTracked]);

  return {
    // Connection
    connected,
    loading,
    error,
    
    // Data
    tasksByProject,
    trackedTasks,
    taskSubtasks,
    loadingSubtasks,
    
    // Selection
    selectedTaskKeys,
    setSelectedTaskKeys,
    expandedTaskKeys,
    
    // Filters
    selectedStatuses,
    setSelectedStatuses,
    selectedPriorities,
    setSelectedPriorities,
    selectedProjects,
    setSelectedProjects,
    showFilters,
    setShowFilters,
    viewMode,
    setViewMode,
    
    // AI Filter Chatbot
    showFilterChatbot,
    setShowFilterChatbot,
    filterChatMessages,
    filterChatInput,
    setFilterChatInput,
    isFilterProcessing,
    
    // Task Creation
    showCreateTaskModal,
    setShowCreateTaskModal,
    newTaskTitle,
    setNewTaskTitle,
    newTaskDescription,
    setNewTaskDescription,
    newTaskPriority,
    setNewTaskPriority,
    newTaskProjectKey,
    setNewTaskProjectKey,
    creatingTask,
    
    // Sync
    syncing,
    
    // Actions
    initiateConnection,
    checkConnection,
    fetchTasks,
    fetchTracked,
    toggleTaskExpansion,
    trackSelectedTasks,
    syncProgress,
    createTask,
    processAIFilter
  };
};
