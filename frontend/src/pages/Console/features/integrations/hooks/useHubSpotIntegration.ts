import { useState, useEffect, useCallback } from 'react';
import { 
  HubSpotDeal, 
  HubSpotTask,
  TrackedHubSpotDeal,
  FilterMessage,
  FilterCriteria 
} from '../types';
import { 
  fetchTrackedHubSpotDeals,
  fetchTrackedHubSpotTasks,
  fetchDealTasks,
  removeTrackedDeal,
  syncProgressToHubSpot,
  processFilterCommand,
  applyFiltersAndSelect
} from '../api';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

interface UseHubSpotIntegrationProps {
  session: any;
}

export const useHubSpotIntegration = ({ session }: UseHubSpotIntegrationProps) => {
  // Connection & Loading States
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Data States
  const [dealsByPipeline, setDealsByPipeline] = useState<any>({});
  const [trackedDeals, setTrackedDeals] = useState<TrackedHubSpotDeal[]>([]);
  const [trackedTasks, setTrackedTasks] = useState<HubSpotTask[]>([]);
  
  // Selection States
  const [selectedDealIds, setSelectedDealIds] = useState<string[]>([]);
  const [expandedDealIds, setExpandedDealIds] = useState<Set<string>>(new Set());
  const [selectedTaskMap, setSelectedTaskMap] = useState<Record<string, HubSpotTask>>({});
  const [allTasksSelectedPerDeal, setAllTasksSelectedPerDeal] = useState<Record<string, boolean>>({});
  
  // Task States
  const [dealTasks, setDealTasks] = useState<Record<string, HubSpotTask[]>>({});
  const [loadingTasks, setLoadingTasks] = useState<Record<string, boolean>>({});
  
  // Filter States
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [taskFilters, setTaskFilters] = useState({
    priority: 'all',
    assignee: '',
    dueDate: ''
  });
  
  // AI Filter Chatbot States
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<FilterMessage[]>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);
  
  // Sync States
  const [syncing, setSyncing] = useState(false);

  // Initiate OAuth Connection
  const initiateConnection = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`${BASE_URL}/integrations/hubspot/auth/initiate`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to initiate HubSpot OAuth');
      }

      const data = await response.json();
      window.location.href = data.auth_url;
    } catch (error) {
      console.error('Error initiating OAuth:', error);
      setError('Failed to connect to HubSpot. Please try again.');
      setLoading(false);
    }
  }, [session]);

  // Check Connection
  const checkConnection = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`${BASE_URL}/integrations/hubspot/connection`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to check connection status');
      }

      const data = await response.json();
      setConnected(data.connected);
      
      if (data.connected) {
        await fetchDeals();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error('Error checking connection:', error);
      setError('Failed to check HubSpot connection. Please refresh the page.');
      setLoading(false);
    }
  }, [session]);

  // Fetch Deals
  const fetchDeals = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`${BASE_URL}/integrations/hubspot/deals?all=true`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to fetch HubSpot deals');
      }

      const data = await response.json();
      setDealsByPipeline(data);
    } catch (error) {
      console.error('Error fetching deals:', error);
      setError('Failed to fetch deals from HubSpot. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  // Fetch Tracked Items
  const fetchTrackedItems = useCallback(async () => {
    if (!session?.access_token) return;
    
    try {
      const [deals, tasks] = await Promise.all([
        fetchTrackedHubSpotDeals(session.access_token),
        fetchTrackedHubSpotTasks(session.access_token)
      ]);
      
      setTrackedDeals(deals);
      setTrackedTasks(tasks);
    } catch (error) {
      console.error('Error fetching tracked items:', error);
    }
  }, [session]);

  // Toggle Deal Expansion
  const toggleDealTasks = useCallback(async (dealId: string) => {
    setExpandedDealIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(dealId)) {
        newSet.delete(dealId);
      } else {
        newSet.add(dealId);
        if (!dealTasks[dealId]) {
          fetchTasksForDeal(dealId);
        }
      }
      return newSet;
    });
  }, [dealTasks]);

  // Fetch Tasks for Deal
  const fetchTasksForDeal = useCallback(async (dealId: string) => {
    if (dealTasks[dealId] || !session?.access_token) return;

    setLoadingTasks(prev => ({ ...prev, [dealId]: true }));

    try {
      const tasks = await fetchDealTasks(dealId, session.access_token);
      setDealTasks(prev => ({ ...prev, [dealId]: tasks }));
    } catch (error) {
      console.error("Error fetching tasks", error);
    } finally {
      setLoadingTasks(prev => ({ ...prev, [dealId]: false }));
    }
  }, [dealTasks, session]);

  // Task Selection
  const toggleTaskSelection = useCallback((task: HubSpotTask) => {
    setSelectedTaskMap(prev => {
      const newMap = { ...prev };
      if (newMap[task.task_id]) {
        delete newMap[task.task_id];
      } else {
        newMap[task.task_id] = task;
      }
      return newMap;
    });
  }, []);

  // Select All Tasks for Deal
  const handleSelectAllTasks = useCallback((dealId: string, tasks: HubSpotTask[]) => {
    const filteredTasks = getFilteredTasks(tasks);
    const dealTaskIds = new Set(filteredTasks.map(t => t.task_id));
    const allSelected = allTasksSelectedPerDeal[dealId] || false;

    setSelectedTaskMap(prev => {
      const newMap = { ...prev };
      
      if (allSelected) {
        dealTaskIds.forEach(taskId => delete newMap[taskId]);
      } else {
        filteredTasks.forEach(task => {
          newMap[task.task_id] = task;
        });
      }
      
      return newMap;
    });

    setAllTasksSelectedPerDeal(prev => ({
      ...prev,
      [dealId]: !allSelected
    }));
  }, [allTasksSelectedPerDeal, taskFilters]);

  // Filter Tasks
  const getFilteredTasks = useCallback((tasks: HubSpotTask[]) => {
    return tasks.filter(task => {
      const matchPriority = taskFilters.priority === 'all' || (task.priority || 'LOW').toUpperCase() === taskFilters.priority;
      const matchAssignee = !taskFilters.assignee || (task.assignee_name === taskFilters.assignee);
      
      let matchDate = true;
      if (taskFilters.dueDate && task.due_date) {
        const filterDate = new Date(taskFilters.dueDate).getTime();
        const taskDate = new Date(task.due_date).getTime();
        matchDate = taskDate <= filterDate; 
      }

      return matchPriority && matchAssignee && matchDate;
    });
  }, [taskFilters]);

  // Get Unique Assignees
  const getUniqueAssignees = useCallback((tasks: HubSpotTask[]) => {
    if (!tasks) return [];
    const names = new Set<string>();
    tasks.forEach(t => {
      if (t.assignee_name) names.add(t.assignee_name);
    });
    return Array.from(names).sort();
  }, []);

  // Track Selected Deals
  const trackSelectedDeals = useCallback(async () => {
    if (syncing || selectedDealIds.length === 0) {
      if (selectedDealIds.length === 0) {
        alert('Please select at least one deal to track');
      }
      return;
    }

    setSyncing(true);
    setError(null);

    try {
      const response = await fetch(`${BASE_URL}/integrations/hubspot/deals/select`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ deal_ids: selectedDealIds })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to track deals: ${errorText}`);
      }

      alert(`✓ Successfully tracked ${selectedDealIds.length} deal(s)!`);
      setSelectedDealIds([]);
      await fetchDeals();
      await fetchTrackedItems();

    } catch (error) {
      console.error('Tracking error:', error);
      setError(error instanceof Error ? error.message : 'Failed to track selection');
      alert(`Error: ${error instanceof Error ? error.message : 'Failed to track selection'}`);
    } finally {
      setSyncing(false);
    }
  }, [syncing, selectedDealIds, session, fetchDeals, fetchTrackedItems]);

  // Sync Progress
  const syncProgress = useCallback(async () => {
    if (!session?.access_token) return;
    
    setSyncing(true);
    try {
      const dealsToSync = trackedDeals.map(d => ({ deal_id: d.id }));
      const tasksToSync = Object.values(selectedTaskMap);
      
      await syncProgressToHubSpot(dealsToSync, tasksToSync, session.access_token);
      alert('✓ Successfully synced progress to HubSpot!');
      
      await fetchTrackedItems();
    } catch (error) {
      console.error('Sync error:', error);
      alert('Failed to sync progress');
    } finally {
      setSyncing(false);
    }
  }, [session, trackedDeals, selectedTaskMap, fetchTrackedItems]);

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
        result.entity_type || 'both',
        trackedTasks,
        trackedDeals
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
  }, [session, trackedTasks, trackedDeals]);

  // Initialize
  useEffect(() => {
    if (session?.access_token) {
      checkConnection();
      fetchTrackedItems();
    }
  }, [session, checkConnection, fetchTrackedItems]);

  return {
    // Connection
    connected,
    loading,
    error,
    
    // Data
    dealsByPipeline,
    trackedDeals,
    trackedTasks,
    dealTasks,
    loadingTasks,
    
    // Selection
    selectedDealIds,
    setSelectedDealIds,
    expandedDealIds,
    selectedTaskMap,
    allTasksSelectedPerDeal,
    
    // Filters
    selectedStages,
    setSelectedStages,
    selectedPriorities,
    setSelectedPriorities,
    showFilters,
    setShowFilters,
    viewMode,
    setViewMode,
    taskFilters,
    setTaskFilters,
    
    // AI Filter Chatbot
    showFilterChatbot,
    setShowFilterChatbot,
    filterChatMessages,
    filterChatInput,
    setFilterChatInput,
    isFilterProcessing,
    
    // Sync
    syncing,
    
    // Actions
    initiateConnection,
    checkConnection,
    fetchDeals,
    fetchTrackedItems,
    toggleDealTasks,
    toggleTaskSelection,
    handleSelectAllTasks,
    getFilteredTasks,
    getUniqueAssignees,
    trackSelectedDeals,
    syncProgress,
    processAIFilter
  };
};
