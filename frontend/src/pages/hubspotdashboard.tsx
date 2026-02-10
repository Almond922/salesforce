import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle, Loader, AlertCircle, RefreshCw, XCircle, Calendar, DollarSign, Filter, X, Grid3x3, List, TrendingUp, Clock, User, ChevronUp, ChevronDown, MessageCircle, Sparkles, Bot, Send } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useTheme } from '../ThemeContext';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

const HubSpotDashboard = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { session } = useAuth();
  const { isDarkMode } = useTheme();
  
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dealsByPipeline, setDealsByPipeline] = useState<any>({});
  const [selectedDealIds, setSelectedDealIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  
  // Filter states
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  
  // CHANGED: Use a Set to track multiple expanded deals instead of a single string
  const [expandedDealIds, setExpandedDealIds] = useState<Set<string>>(new Set());
  
  const [dealTasks, setDealTasks] = useState<Record<string, HubSpotTask[]>>({});
  const [loadingTasks, setLoadingTasks] = useState<Record<string, boolean>>({});
  const [selectedTaskMap, setSelectedTaskMap] = useState<Record<string, HubSpotTask>>({}); 
  const [allTasksSelectedPerDeal, setAllTasksSelectedPerDeal] = useState<Record<string, boolean>>({});
  const [taskFilters, setTaskFilters] = useState({
    priority: 'all',
    assignee: '', // This will now store the Name, not the ID
    dueDate: ''
  });

  // AI Filter Chatbot States
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<Array<{role: 'user' | 'assistant', content: string}>>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);

  interface HubSpotTask {
    task_id: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    due_date: string | null;
    assignee_id: string | null;
    assignee_name: string | null; // Added field for Name
    deal_id: string;
  }

  useEffect(() => {
    const oauthError = searchParams.get('error');
    if (oauthError) {
      setError(`OAuth failed: ${oauthError}`);
      setLoading(false);
      return;
    }
    checkConnection();
  }, []);

  useEffect(() => {
    if (searchParams.get('connected') === 'true' && connected) {
      fetchDeals();
    }
  }, [searchParams, connected]);

  // CHANGED: Toggle logic to support multiple open deals
  const toggleDealTasks = async (dealId: string) => {
    setExpandedDealIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(dealId)) {
        newSet.delete(dealId);
      } else {
        newSet.add(dealId);
        // Fetch tasks if opening and not already loaded
        if (!dealTasks[dealId]) {
          fetchTasksForDeal(dealId);
        }
      }
      return newSet;
    });
  };

  const fetchTasksForDeal = async (dealId: string) => {
    // If we already have tasks, don't re-fetch immediately (optional optimization)
    if (dealTasks[dealId]) return;

    setLoadingTasks(prev => ({ ...prev, [dealId]: true }));

    try {
      const response = await fetch(`${BASE_URL}/integrations/hubspot/deals/${dealId}/tasks`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      const data = await response.json();
      setDealTasks(prev => ({ ...prev, [dealId]: data.tasks || [] }));
    } catch (error) {
      console.error("Error fetching tasks", error);
    } finally {
      setLoadingTasks(prev => ({ ...prev, [dealId]: false }));
    }
  };

  const toggleTaskSelection = (task: HubSpotTask) => {
    setSelectedTaskMap(prev => {
      const newMap = { ...prev };
      if (newMap[task.task_id]) {
        delete newMap[task.task_id];
      } else {
        newMap[task.task_id] = task;
      }
      return newMap;
    });
  };

  // NEW: Handle select all tasks for a deal
  const handleSelectAllTasks = (dealId: string, tasks: HubSpotTask[]) => {
    const filteredTasks = getFilteredTasks(tasks);
    const dealTaskIds = new Set(filteredTasks.map(t => t.task_id));
    const allSelected = allTasksSelectedPerDeal[dealId] || false;

    setSelectedTaskMap(prev => {
      const newMap = { ...prev };
      
      if (allSelected) {
        // Deselect all tasks for this deal
        dealTaskIds.forEach(taskId => delete newMap[taskId]);
      } else {
        // Select all tasks for this deal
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
  };

  const getFilteredTasks = (tasks: HubSpotTask[]) => {
    return tasks.filter(task => {
      const matchPriority = taskFilters.priority === 'all' || (task.priority || 'LOW').toUpperCase() === taskFilters.priority;
      
      // Filter by Name now, not ID
      const matchAssignee = !taskFilters.assignee || (task.assignee_name === taskFilters.assignee);
      
      let matchDate = true;
      if (taskFilters.dueDate && task.due_date) {
        const filterDate = new Date(taskFilters.dueDate).getTime();
        const taskDate = new Date(task.due_date).getTime();
        matchDate = taskDate <= filterDate; 
      }

      return matchPriority && matchAssignee && matchDate;
    });
  };

  // Helper to get unique assignee names for the current list of tasks
  const getUniqueAssignees = (tasks: HubSpotTask[]) => {
    if (!tasks) return [];
    const names = new Set<string>();
    tasks.forEach(t => {
      if (t.assignee_name) names.add(t.assignee_name);
    });
    return Array.from(names).sort();
  };

  const checkConnection = async () => {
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
        fetchDeals();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error('Error checking connection:', error);
      setError('Failed to check HubSpot connection. Please refresh the page.');
      setLoading(false);
    }
  };

  const fetchDeals = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`${BASE_URL}/integrations/hubspot/deals`, {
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
  };

  const trackSelectedDealsAndTasks = async () => {
    if (syncing) return;
  
    if (selectedDealIds.length === 0 && Object.keys(selectedTaskMap).length === 0) {
      alert('Please select at least one deal or task to track');
      return;
    }
  
    setSyncing(true);
    setError(null);
  
    try {
      let dealsTracked = 0;
      let tasksTracked = 0;
  
      if (selectedDealIds.length > 0) {
        const dealsResponse = await fetch(`${BASE_URL}/integrations/hubspot/deals/select`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ deal_ids: selectedDealIds })
        });
  
        if (!dealsResponse.ok) {
          const errorText = await dealsResponse.text();
          throw new Error(`Failed to track deals: ${errorText}`);
        }
        dealsTracked = selectedDealIds.length;
      }
  
      if (Object.keys(selectedTaskMap).length > 0) {
        const tasksToSave = Object.values(selectedTaskMap);
        const tasksResponse = await fetch(`${BASE_URL}/integrations/hubspot/tasks/select-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ tasks: tasksToSave })
        });
  
        if (!tasksResponse.ok) {
          const errorText = await tasksResponse.text();
          throw new Error(`Failed to track tasks: ${errorText}`);
        }
        tasksTracked = tasksToSave.length;
      }
  
      alert(`✓ Successfully tracked!\n${dealsTracked} deal(s)\n${tasksTracked} task(s)`);
  
      setSelectedDealIds([]);
      setSelectedTaskMap({});
      navigate('/');
      await fetchDeals();
  
    } catch (error) {
      console.error('=== TRACKING ERROR ===', error);
      setError(error instanceof Error ? error.message : 'Failed to track selection');
      alert(`Error: ${error instanceof Error ? error.message : 'Failed to track selection'}`);
    } finally {
      setSyncing(false);
    }
  };
  
  const handleConnect = async () => {
    try {
      const response = await fetch(`${BASE_URL}/integrations/hubspot/auth/initiate`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to initiate OAuth');
      }

      const data = await response.json();
      window.location.href = data.auth_url;
    } catch (error) {
      console.error('Error initiating OAuth:', error);
      setError('Failed to connect to HubSpot. Please try again.');
    }
  };

  const toggleDealSelection = (dealId: string) => {
    setSelectedDealIds(prev =>
      prev.includes(dealId) ? prev.filter(id => id !== dealId) : [...prev, dealId]
    );
  };

  const getUniqueStages = (): string[] => {
    const stages = new Set<string>();
    Object.values(dealsByPipeline).forEach((pipelineData: any) => {
      pipelineData.deals.forEach((deal: any) => {
        if (deal.stage) stages.add(deal.stage);
      });
    });
    return Array.from(stages).sort();
  };

  const getUniquePriorities = (): string[] => {
    const priorities = new Set<string>();
    Object.values(dealsByPipeline).forEach((pipelineData: any) => {
      pipelineData.deals.forEach((deal: any) => {
        if (deal.priority) priorities.add(deal.priority);
      });
    });
    return Array.from(priorities).sort();
  };

  const getFilteredDealsByPipeline = () => {
    if (selectedStages.length === 0 && selectedPriorities.length === 0) {
      return dealsByPipeline;
    }

    const filtered: any = {};
    Object.entries(dealsByPipeline).forEach(([pipelineId, pipelineData]: [string, any]) => {
      const filteredDeals = pipelineData.deals.filter((deal: any) => {
        const stageMatch = selectedStages.length === 0 || selectedStages.includes(deal.stage);
        const priorityMatch = selectedPriorities.length === 0 || selectedPriorities.includes(deal.priority);
        return stageMatch && priorityMatch;
      });

      if (filteredDeals.length > 0) {
        filtered[pipelineId] = {
          ...pipelineData,
          deals: filteredDeals
        };
      }
    });

    return filtered;
  };

  const toggleStageFilter = (stage: string) => {
    setSelectedStages(prev =>
      prev.includes(stage) ? prev.filter(s => s !== stage) : [...prev, stage]
    );
  };

  const togglePriorityFilter = (priority: string) => {
    setSelectedPriorities(prev =>
      prev.includes(priority) ? prev.filter(p => p !== priority) : [...prev, priority]
    );
  };

  const clearFilters = () => {
    setSelectedStages([]);
    setSelectedPriorities([]);
  };

  const formatAmount = (amount: string) => {
    const num = parseFloat(amount);
    if (isNaN(num)) return '$0';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(num);
  };

  const formatCloseDate = (dateStr: string | null) => {
    if (!dateStr) return 'No date';
    const date = new Date(dateStr);
    const today = new Date();
    const diffTime = date.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays < 7) return `${diffDays}d`;
    if (diffDays < 30) return `${Math.ceil(diffDays / 7)}w`;
    return `${Math.ceil(diffDays / 30)}mo`;
  };

  const isOverdue = (dateStr: string | null): boolean => {
    if (!dateStr) return false;
    return new Date(dateStr) < new Date();
  };

  const getStageStyle = (stage: string) => {
    const stageLower = stage.toLowerCase();
    if (stageLower.includes('qualified') || stageLower.includes('appointment')) {
      return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
    }
    if (stageLower.includes('demo') || stageLower.includes('presentation')) {
      return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400';
    }
    if (stageLower.includes('negotiation') || stageLower.includes('proposal')) {
      return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400';
    }
    if (stageLower.includes('closed') || stageLower.includes('won')) {
      return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
    }
    return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'high':
        return 'bg-red-500';
      case 'medium':
        return 'bg-yellow-500';
      case 'low':
        return 'bg-green-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getContactInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // AI Filter Chatbot Functions
  const processFilterCommand = async (userCommand: string) => {
    if (!session || !userCommand.trim()) return;

    setIsFilterProcessing(true);
    setFilterChatMessages(prev => [...prev, { role: 'user', content: userCommand }]);
    setFilterChatInput('');

    try {
      const prompt = `You are a filter extraction assistant for a HubSpot deals dashboard. Extract filter criteria from natural language.

IMPORTANT: Detect what the user wants to filter:
- If they mention "tasks" or "task" → entity_type: "tasks"
- If they mention "deals" or "deal" → entity_type: "deals"
- If they mention both or use "everything"/"all" without specifying → entity_type: "both"
- If unclear, default to "deals"

Available filter criteria:
- **owner/assignee**: Name of person assigned/owning (e.g., "Dhruv", "Sarah", "dhruv")
- **priority**: Priority level (HIGH, MEDIUM, LOW)
- **stage/status**: Deal stage or task status (e.g., "appointment scheduled", "presentation", "negotiation", "completed")

User command: "${userCommand}"

Extract the filter criteria and respond with ONLY a valid JSON object. No markdown, no code blocks, just the JSON.

Example responses:
{"action": "select", "entity_type": "deals", "filters": {"owner": "Dhruv"}}
{"action": "select", "entity_type": "tasks", "filters": {"assignee": "Dhruv", "priority": "HIGH"}}
{"action": "select", "entity_type": "both", "filters": {"assignee": "Sarah"}}
{"action": "select", "entity_type": "deals", "filters": {"stage": "appointment"}}

If the command doesn't match any filters, respond:
{"action": "none", "message": "I couldn't understand the filter criteria. Try: 'select all tasks assigned to [name]' or 'select deals owned by [name]' or 'select high priority tasks'"}

JSON response:`;

      const response = await fetch(`${BASE_URL}/api/process-template`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ prompt })
      });

      if (!response.ok) throw new Error('Filter processing failed');

      const data = await response.json();
      let aiResponse = (data.response as string).replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const filterResult = JSON.parse(aiResponse);

      if (filterResult.action === 'select' && filterResult.filters) {
        const entityType = filterResult.entity_type || 'deals';
        const result = applyFiltersAndSelect(filterResult.filters, entityType);
        setFilterChatMessages(prev => [...prev, {
          role: 'assistant',
          content: `✓ Selected ${result.message}`
        }]);
      } else {
        setFilterChatMessages(prev => [...prev, {
          role: 'assistant',
          content: filterResult.message || "I couldn't understand that command. Try: 'select all tasks assigned to [name]' or 'select deals owned by [name]' or 'select high priority tasks'"
        }]);
      }
    } catch (error) {
      console.error('Error:', error);
      setFilterChatMessages(prev => [...prev, {
        role: 'assistant',
        content: '❌ Error. Try: "select all deals owned by Dhruv"'
      }]);
    } finally {
      setIsFilterProcessing(false);
    }
  };

  const applyFiltersAndSelect = (filters: any, entityType: 'tasks' | 'deals' | 'both' = 'deals'): { message: string, dealCount: number, taskCount: number } => {
    let matchingDeals: any[] = [];
    let matchingTasks: HubSpotTask[] = [];

    console.log('🔍 AI Filter Debug:', { filters, entityType });

    // Filter Deals (if requested)
    if (entityType === 'deals' || entityType === 'both') {
      const allDeals = Object.values(dealsByPipeline).flatMap((pipeline: any) => pipeline.deals || []);

      matchingDeals = allDeals.filter((deal: any) => {
        let matches = true;

        // Support both 'owner' and 'assignee' keys
        if (filters.owner || filters.assignee) {
          const ownerLower = (filters.owner || filters.assignee).toLowerCase();
          const dealOwner = deal.owner_name?.toLowerCase() || '';
          matches = matches && dealOwner.includes(ownerLower);
        }

        if (filters.priority) {
          const priorityUpper = filters.priority.toUpperCase();
          const dealPriority = deal.priority?.toUpperCase() || '';
          matches = matches && dealPriority === priorityUpper;
        }

        if (filters.stage || filters.status) {
          const stageLower = (filters.stage || filters.status).toLowerCase();
          const dealStage = deal.stage?.toLowerCase() || '';
          matches = matches && dealStage.includes(stageLower);
        }

        return matches;
      });

      const matchingIds = matchingDeals.map((d: any) => d.deal_id);
      setSelectedDealIds(matchingIds);
      console.log(`✓ Selected ${matchingDeals.length} deals`);
    }

    // Filter Tasks (if requested)
    if (entityType === 'tasks' || entityType === 'both') {
      // Extract all tasks from dealTasks (flatten the Record)
      const allTasks: HubSpotTask[] = Object.values(dealTasks).flat();

      matchingTasks = allTasks.filter((task: HubSpotTask) => {
        let matches = true;

        // Support both 'assignee' and 'owner' keys
        if (filters.assignee || filters.owner) {
          const assigneeLower = (filters.assignee || filters.owner).toLowerCase();
          const taskAssignee = task.assignee_name?.toLowerCase() || '';
          matches = matches && taskAssignee.includes(assigneeLower);
        }

        if (filters.priority) {
          const priorityUpper = filters.priority.toUpperCase();
          const taskPriority = task.priority?.toUpperCase() || '';
          matches = matches && taskPriority === priorityUpper;
        }

        if (filters.status) {
          const statusLower = filters.status.toLowerCase();
          const taskStatus = task.status?.toLowerCase() || '';
          matches = matches && taskStatus.includes(statusLower);
        }

        return matches;
      });

      // Update selectedTaskMap (it's an object, not an array)
      const newTaskMap: Record<string, HubSpotTask> = {};
      matchingTasks.forEach(task => {
        newTaskMap[task.task_id] = task;
      });
      setSelectedTaskMap(newTaskMap);
      console.log(`✓ Selected ${matchingTasks.length} tasks`);
    }

    // Build detailed response message
    const parts: string[] = [];

    if (matchingDeals.length > 0) {
      const highPriority = matchingDeals.filter(d => d.priority?.toUpperCase() === 'HIGH').length;
      const mediumPriority = matchingDeals.filter(d => d.priority?.toUpperCase() === 'MEDIUM').length;
      const lowPriority = matchingDeals.filter(d => d.priority?.toUpperCase() === 'LOW').length;

      let dealMsg = `${matchingDeals.length} deal(s)`;
      const priorities: string[] = [];
      if (highPriority > 0) priorities.push(`${highPriority} high`);
      if (mediumPriority > 0) priorities.push(`${mediumPriority} medium`);
      if (lowPriority > 0) priorities.push(`${lowPriority} low`);

      if (priorities.length > 0) {
        dealMsg += ` (${priorities.join(', ')} priority)`;
      }

      if (filters.owner || filters.assignee) {
        dealMsg += ` owned by ${filters.owner || filters.assignee}`;
      }

      if (filters.stage || filters.status) {
        dealMsg += ` in ${filters.stage || filters.status} stage`;
      }

      parts.push(dealMsg);
    }

    if (matchingTasks.length > 0) {
      const highPriority = matchingTasks.filter(t => t.priority?.toUpperCase() === 'HIGH').length;
      const mediumPriority = matchingTasks.filter(t => t.priority?.toUpperCase() === 'MEDIUM').length;
      const lowPriority = matchingTasks.filter(t => t.priority?.toUpperCase() === 'LOW').length;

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

    let message = '';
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
      message,
      dealCount: matchingDeals.length,
      taskCount: matchingTasks.length
    };
  };

  const filteredDealsByPipeline = getFilteredDealsByPipeline();
  const activeFilterCount = selectedStages.length + selectedPriorities.length;

  if (loading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
        <div className="text-center">
          <Loader className={`w-12 h-12 animate-spin mx-auto mb-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-500'}`} />
          <p className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Loading HubSpot deals...</p>
        </div>
      </div>
    );
  }

  if (!connected) {
    return (
      <div className={`min-h-screen ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
        <div className="max-w-2xl mx-auto p-8">
          <div className={`text-center p-12 rounded-2xl ${isDarkMode ? 'bg-slate-800' : 'bg-white shadow-lg'}`}>
            <img
              src="https://cdn.worldvectorlogo.com/logos/hubspot.svg"
              alt="HubSpot"
              className="w-20 h-20 mx-auto mb-6"
            />
            <h2 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              Connect HubSpot
            </h2>
            <p className={`mb-8 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
              Track your deals during sales meetings with MEDPIC analysis and sync insights automatically.
            </p>
            <button
              onClick={handleConnect}
              className="px-8 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors font-medium"
            >
              Connect to HubSpot
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
      <div className="max-w-7xl mx-auto p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className={`text-3xl font-bold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              HubSpot Deals
            </h1>
            <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
              Select deals to track with MEDPIC analysis during meetings
            </p>
          </div>
          
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`px-4 py-2 rounded-lg transition-colors flex items-center space-x-2 ${
                showFilters
                  ? 'bg-blue-500 text-white'
                  : isDarkMode
                  ? 'bg-slate-800 text-gray-300 hover:bg-slate-700'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              <Filter className="w-4 h-4" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="px-2 py-0.5 bg-white text-blue-500 rounded-full text-xs font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setShowFilterChatbot(true)}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white transition-colors flex items-center space-x-2 shadow-md"
              title="AI Filter Assistant"
            >
              <MessageCircle className="w-4 h-4" />
              <span>AI Filter</span>
              <Sparkles className="w-3 h-3" />
            </button>

            <div className={`flex rounded-lg border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
              <button
                onClick={() => setViewMode('list')}
                className={`px-3 py-2 rounded-l-lg transition-colors ${
                  viewMode === 'list'
                    ? isDarkMode
                      ? 'bg-slate-700 text-white'
                      : 'bg-gray-100 text-gray-900'
                    : isDarkMode
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <List className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={`px-3 py-2 rounded-r-lg transition-colors ${
                  viewMode === 'grid'
                    ? isDarkMode
                      ? 'bg-slate-700 text-white'
                      : 'bg-gray-100 text-gray-900'
                    : isDarkMode
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Grid3x3 className="w-5 h-5" />
              </button>
            </div>

            <button
              onClick={fetchDeals}
              className={`p-2 rounded-lg transition-colors ${
                isDarkMode
                  ? 'bg-slate-800 text-gray-300 hover:bg-slate-700'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Selection Summary */}
        {(selectedDealIds.length > 0 || Object.keys(selectedTaskMap).length > 0) && (
          <div className={`mb-6 p-5 rounded-xl border-2 ${
            isDarkMode ? 'bg-slate-800 border-blue-500/50' : 'bg-blue-50 border-blue-500/50'
          }`}>
            <div className="flex items-center justify-between">
              <div className="space-y-2">
                {selectedDealIds.length > 0 && (
                  <div className="flex items-center space-x-2">
                    <CheckCircle className="w-5 h-5 text-blue-500" />
                    <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                      {selectedDealIds.length} deal{selectedDealIds.length !== 1 ? 's' : ''} selected
                    </span>
                  </div>
                )}
                {Object.keys(selectedTaskMap).length > 0 && (
                  <div className="flex items-center space-x-2">
                    <CheckCircle className="w-5 h-5 text-green-500" />
                    <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                      {Object.keys(selectedTaskMap).length} task{Object.keys(selectedTaskMap).length !== 1 ? 's' : ''} selected
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDealIds([]);
                    setSelectedTaskMap({});
                  }}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    isDarkMode
                      ? 'bg-slate-700 text-white hover:bg-slate-600'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-300'
                  }`}
                >
                  Clear
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    trackSelectedDealsAndTasks();
                  }}
                  disabled={syncing}
                  className={`px-6 py-2 rounded-lg font-medium transition-all duration-200 flex items-center space-x-2 shadow-lg ${
                    syncing
                      ? 'bg-gray-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-500 to-green-500 hover:from-blue-600 hover:to-green-600 text-white'
                  }`}
                >
                  {syncing ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin pointer-events-none" />
                      <span className="pointer-events-none">Tracking...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4 pointer-events-none" />
                      <span className="pointer-events-none">Track Selection</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        {showFilters && (
          <div className={`mb-6 p-5 rounded-xl border ${
            isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-gray-200 shadow-sm'
          }`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-base font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                Filter Deals
              </h3>
              {activeFilterCount > 0 && (
                <button
                  onClick={clearFilters}
                  className="text-sm text-blue-500 hover:text-blue-600 flex items-center space-x-1 font-medium"
                >
                  <X className="w-4 h-4" />
                  <span>Clear all</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Stage Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Deal Stage
                </label>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-2">
                  {getUniqueStages().map(stage => (
                    <label
                      key={stage}
                      className={`flex items-center space-x-3 p-2 rounded-lg cursor-pointer transition-colors ${
                        isDarkMode ? 'hover:bg-slate-700/50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedStages.includes(stage)}
                        onChange={() => toggleStageFilter(stage)}
                        className="w-4 h-4 text-blue-500 rounded focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${getStageStyle(stage)}`}>
                        {stage}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Priority Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Priority
                </label>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-2">
                  {getUniquePriorities().map(priority => (
                    <label
                      key={priority}
                      className={`flex items-center space-x-3 p-2 rounded-lg cursor-pointer transition-colors ${
                        isDarkMode ? 'hover:bg-slate-700/50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedPriorities.includes(priority)}
                        onChange={() => togglePriorityFilter(priority)}
                        className="w-4 h-4 text-blue-500 rounded focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      />
                      <div className="flex items-center space-x-2">
                        <div className={`w-2.5 h-2.5 rounded-full ${getPriorityColor(priority)}`} />
                        <span className={`text-sm capitalize ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`}>
                          {priority}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg">
            <p className="text-red-500 text-sm">{error}</p>
          </div>
        )}

        {/* Deals */}
        {Object.keys(filteredDealsByPipeline).length === 0 ? (
          <div className={`text-center py-16 rounded-xl ${isDarkMode ? 'bg-slate-800' : 'bg-white'}`}>
            <AlertCircle className={`w-12 h-12 mx-auto mb-3 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`} />
            <p className={`text-lg font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              {activeFilterCount > 0 ? 'No deals match the selected filters' : 'No deals found'}
            </p>
            <p className={`text-sm mt-1 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {activeFilterCount > 0 ? 'Try adjusting your filters' : 'Create deals in HubSpot and refresh'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(filteredDealsByPipeline).map(([pipelineId, pipelineData]: [string, any]) => (
              <div key={pipelineId}>
                <div className="flex items-center justify-between mb-3">
                  <h2 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {pipelineData.pipeline_name}
                  </h2>
                  <span className={`text-sm font-medium px-3 py-1 rounded-full ${
                    isDarkMode ? 'bg-slate-800 text-gray-400' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {pipelineData.deals.length} {pipelineData.deals.length === 1 ? 'deal' : 'deals'}
                  </span>
                </div>
                
                <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3'}>
                  {pipelineData.deals.map((deal: any) => (
                    <div
                      key={deal.deal_id}
                      onClick={() => toggleDealSelection(deal.deal_id)}
                      className={`group relative p-5 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
                        selectedDealIds.includes(deal.deal_id)
                          ? 'border-blue-500 shadow-lg shadow-blue-500/20 scale-[1.02]'
                          : isDarkMode
                          ? 'border-slate-700/50 hover:border-slate-600 hover:shadow-lg bg-slate-800'
                          : 'border-gray-200 hover:border-gray-300 hover:shadow-md bg-white'
                      }`}
                    >
                      {/* Selection Indicator */}
                      {selectedDealIds.includes(deal.deal_id) && (
                        <div className="absolute top-3 right-3">
                          <CheckCircle className="w-6 h-6 text-blue-500 drop-shadow-lg" />
                        </div>
                      )}

                      {/* Stage Badge */}
                      <div className="flex items-center justify-end mb-3">
                        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${getStageStyle(deal.stage)}`}>
                          {deal.stage}
                        </span>
                      </div>
                      
                      {/* Deal Name */}
                      <h3 className={`font-semibold mb-2 line-clamp-2 pr-8 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                        {deal.deal_name}
                      </h3>
                      
                      {/* Amount */}
                      <div className="flex items-center space-x-2 mb-4">
                        <DollarSign className="w-4 h-4 text-green-500" />
                        <span className={`text-lg font-bold ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>
                          {formatAmount(deal.amount)}
                        </span>
                      </div>

                      {/* Deal Metadata */}
                      <div className="space-y-2.5 pt-3 border-t border-gray-200 dark:border-slate-700">
                        {/* Owner */}
                        <div className="flex items-center justify-between">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Owner:</span>
                          <span className={`text-xs font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                            {deal.owner_name || 'Unassigned'}
                          </span>
                        </div>

                        {/* Priority */}
                        <div className="flex items-center justify-between">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Priority:</span>
                          <span className={`text-xs font-medium capitalize ${
                            deal.priority?.toLowerCase() === 'high' ? 'text-red-500 font-bold' : isDarkMode ? 'text-gray-300' : 'text-gray-700'
                          }`}>
                            {deal.priority || 'Low'}
                          </span>
                        </div>

                        {/* Close Date */}
                        <div className="flex items-center justify-between">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Due:</span>
                          <div className="flex items-center space-x-1.5">
                            <Calendar className={`w-3.5 h-3.5 ${isOverdue(deal.close_date) ? 'text-red-500' : 'text-gray-400'}`} />
                            <span className={`text-xs font-medium ${
                              isOverdue(deal.close_date) ? 'text-red-500 font-bold' : isDarkMode ? 'text-gray-400' : 'text-gray-600'
                            }`}>
                              {formatCloseDate(deal.close_date)}
                            </span>
                          </div>
                        </div>

                        {/* Contact */}
                        <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-slate-700">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Contact:</span>
                          <div className="flex items-center space-x-2">
                            <div className={`w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white text-xs font-bold shadow-sm`}>
                              {getContactInitials(deal.contact_name)}
                            </div>
                            <span className={`text-xs font-medium truncate max-w-[120px] ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                              {deal.contact_name}
                            </span>
                          </div>
                        </div>
                      </div>
                      {/* TASKS SECTION FOOTER */}
                      <div onClick={(e) => e.stopPropagation()} className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
                        <button 
                          onClick={() => toggleDealTasks(deal.deal_id)}
                          className={`flex items-center space-x-2 text-sm font-medium transition-colors ${
                            expandedDealIds.has(deal.deal_id) ? 'text-blue-500' : 'text-gray-500 hover:text-gray-700'
                          }`}
                        >
                          {expandedDealIds.has(deal.deal_id) ? <ChevronUp className="w-4 h-4"/> : <ChevronDown className="w-4 h-4"/>}
                          <span>
                             {loadingTasks[deal.deal_id] ? 'Loading Tasks...' : 'Show Tasks'}
                          </span>
                        </button>

                        {/* EXPANDED TASK LIST & FILTERS */}
                        {expandedDealIds.has(deal.deal_id) && (
                          <div className="mt-3 animate-in fade-in slide-in-from-top-2 duration-200 cursor-default">
                            
                            {/* Task Filters + Select All */}
                            <div className={`p-3 mb-3 rounded-lg text-xs space-y-2 ${
                               isDarkMode ? 'bg-slate-800' : 'bg-gray-50'
                            }`}>
                              {/* Select All Tasks Checkbox */}
                              <div className="flex items-center p-2 rounded border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20">
                                <input
                                  type="checkbox"
                                  checked={allTasksSelectedPerDeal[deal.deal_id] || false}
                                  onChange={() => handleSelectAllTasks(deal.deal_id, dealTasks[deal.deal_id] || [])}
                                  className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                                />
                                <label className="ml-2 font-semibold text-blue-700 dark:text-blue-300 cursor-pointer flex-1">
                                  Select All Tasks
                                </label>
                              </div>

                              {/* Filter dropdowns */}
                              <div className="grid grid-cols-3 gap-2">
                                {/* Priority Filter */}
                                <select 
                                  className={`p-1 rounded border bg-transparent ${isDarkMode ? 'border-gray-600 text-gray-200 [&>option]:bg-slate-800' : 'border-gray-300 text-gray-800'}`}
                                  value={taskFilters.priority}
                                  onChange={(e) => setTaskFilters(prev => ({...prev, priority: e.target.value}))}
                                >
                                  <option value="all">Priority</option>
                                  <option value="HIGH">High</option>
                                  <option value="MEDIUM">Medium</option>
                                  <option value="LOW">Low</option>
                                </select>

                                {/* Assignee Filter - NOW A DROPDOWN */}
                                <select 
                                    className={`p-1 rounded border bg-transparent ${isDarkMode ? 'border-gray-600 text-gray-200 [&>option]:bg-slate-800' : 'border-gray-300 text-gray-800'}`}
                                    value={taskFilters.assignee}
                                    onChange={(e) => setTaskFilters(prev => ({...prev, assignee: e.target.value}))}
                                  >
                                    <option value="">All Assignees</option>
                                    {getUniqueAssignees(dealTasks[deal.deal_id]).map(name => (
                                      <option key={name} value={name}>{name}</option>
                                    ))}
                                </select>

                                {/* Due Date Filter */}
                                <div className={`flex items-center border rounded px-1 ${isDarkMode ? 'bg-slate-700 border-gray-600' : 'bg-white border-gray-300'}`}>
                                  <Clock className="w-3 h-3 mr-1 opacity-50"/>
                                  <input 
                                    type="date"
                                    className="w-full bg-transparent outline-none p-1 text-xs"
                                    value={taskFilters.dueDate}
                                    onChange={(e) => setTaskFilters(prev => ({...prev, dueDate: e.target.value}))}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Tasks List */}
                            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                              {dealTasks[deal.deal_id] && dealTasks[deal.deal_id].length > 0 ? (
                                getFilteredTasks(dealTasks[deal.deal_id]).map((task) => (
                                  <div 
                                    key={task.task_id}
                                    onClick={() => toggleTaskSelection(task)}
                                    className={`p-2 rounded border cursor-pointer flex items-center justify-between text-xs transition-colors ${
                                      selectedTaskMap[task.task_id] 
                                        ? 'bg-green-50 border-green-500 dark:bg-green-900/30' 
                                        : 'bg-white border-gray-100 hover:bg-gray-50 dark:bg-slate-700 dark:border-slate-600'
                                    }`}
                                  >


                                  <div className="flex-1">
                                    <p className={`font-medium ${isDarkMode ? 'text-gray-200' : 'text-gray-800'}`}>
                                      {task.title}
                                    </p>
                                    
                                    {/* [UPDATE] Single line for Task Owner, Priority, Due Date */}
                                    <div className="flex items-center space-x-2 mt-1 text-xs text-gray-500">
                                        <span className="flex items-center">
                                            <User className="w-3 h-3 mr-1" />
                                            {task.assignee_name || 'Unassigned'}
                                        </span>
                                        <span>•</span>
                                        <span className={`${
                                            task.priority === 'HIGH' ? 'text-red-600 font-bold' : ''
                                        }`}>
                                            {task.priority || 'Low'}
                                        </span>
                                        <span>•</span>
                                        <span>{task.due_date ? new Date(task.due_date).toLocaleDateString() : 'No date'}</span>
                                    </div>
                                  </div>
                                    
                                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                       selectedTaskMap[task.task_id] ? 'bg-green-500 border-green-500' : 'border-gray-300'
                                    }`}>
                                       {selectedTaskMap[task.task_id] && <CheckCircle className="w-3 h-3 text-white" />}
                                    </div>
                                  </div>
                                ))
                              ) : (
                                <p className="text-xs text-center text-gray-500 py-2">No tasks found matching filters.</p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* AI Filter Chatbot Sidebar */}
        {showFilterChatbot && (
          <>
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40" onClick={() => setShowFilterChatbot(false)} />
            <div className="fixed top-0 right-0 h-full w-96 bg-white dark:bg-gray-800 shadow-2xl z-50 flex flex-col">
              <div className="p-4 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-blue-500 to-purple-500">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-white">
                    <MessageCircle className="w-5 h-5" />
                    <h3 className="font-bold text-lg">AI Filter Assistant</h3>
                  </div>
                  <button onClick={() => setShowFilterChatbot(false)} className="p-1 rounded-lg hover:bg-white/20 transition-colors">
                    <X className="w-5 h-5 text-white" />
                  </button>
                </div>
                <p className="text-xs text-white/90 mt-1">Ask me to filter your HubSpot deals</p>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {filterChatMessages.length === 0 ? (
                  <div className="text-center text-gray-500 dark:text-gray-400 mt-8">
                    <Bot className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-sm font-medium mb-2">No messages yet</p>
                    <div className="text-xs space-y-1">
                      <p>Try commands like:</p>
                      <div className="bg-gray-100 dark:bg-gray-700 rounded p-2 mt-2">
                        <p>"select all deals owned by Dhruv"</p>
                        <p>"show me high priority deals"</p>
                        <p>"select deals in appointment stage"</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  filterChatMessages.map((msg, index) => (
                    <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-lg px-4 py-2 ${msg.role === 'user' ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100'}`}>
                        <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  ))
                )}
                {isFilterProcessing && (
                  <div className="flex justify-start">
                    <div className="bg-gray-100 dark:bg-gray-700 rounded-lg px-4 py-2">
                      <div className="flex items-center space-x-2">
                        <Loader className="w-4 h-4 animate-spin text-blue-500" />
                        <p className="text-sm text-gray-600 dark:text-gray-300">Processing...</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-gray-200 dark:border-gray-700">
                <form onSubmit={(e) => { e.preventDefault(); processFilterCommand(filterChatInput); }} className="flex space-x-2">
                  <input
                    type="text"
                    value={filterChatInput}
                    onChange={(e) => setFilterChatInput(e.target.value)}
                    placeholder="Type your filter command..."
                    disabled={isFilterProcessing}
                    className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50"
                  />
                  <button type="submit" disabled={isFilterProcessing || !filterChatInput.trim()} className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                    <Send className="w-5 h-5" />
                  </button>
                </form>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => setFilterChatInput("select all deals owned by ")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">Owner filter</button>
                  <button onClick={() => setFilterChatInput("select all high priority deals")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">High priority</button>
                  <button onClick={() => setFilterChatInput("select deals in appointment stage")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">Appointment</button>
                  <button onClick={() => { setFilterChatMessages([]); setFilterChatInput(''); }} className="text-xs px-3 py-1 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 rounded-full text-red-700 dark:text-red-300 transition-colors">Clear chat</button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default HubSpotDashboard;