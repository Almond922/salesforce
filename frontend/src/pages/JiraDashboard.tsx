import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle, Loader, AlertCircle, RefreshCw, XCircle, Calendar, Filter, X, Grid3x3, List, TrendingUp, Clock, User, ChevronUp, ChevronDown, MessageCircle, Sparkles, Bot, Send, Flag } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useTheme } from '../ThemeContext';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

const JiraDashboard = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { session } = useAuth();
  const { isDarkMode } = useTheme();

  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasksByProject, setTasksByProject] = useState<any>({});
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Filter states
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');

  // Expanded tasks state
  const [expandedTaskKeys, setExpandedTaskKeys] = useState<Set<string>>(new Set());

  // Subtasks state
  const [taskSubtasks, setTaskSubtasks] = useState<Record<string, JiraSubtask[]>>({});
  const [loadingSubtasks, setLoadingSubtasks] = useState<Record<string, boolean>>({});

  // AI Filter Chatbot States
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<Array<{role: 'user' | 'assistant', content: string}>>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);

  // Task Creation States (keep for now - will be moved to main view later)
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('Medium');
  const [newTaskProjectKey, setNewTaskProjectKey] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);

  interface JiraSubtask {
    task_key: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    due_date: string | null;
    assignee: string;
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
      fetchTasks();
    }
  }, [searchParams, connected]);

  const toggleTaskExpansion = async (taskKey: string) => {
    setExpandedTaskKeys(prev => {
      const newSet = new Set(prev);
      if (newSet.has(taskKey)) {
        newSet.delete(taskKey);
      } else {
        newSet.add(taskKey);
        // Fetch subtasks if opening and not already loaded
        if (!taskSubtasks[taskKey]) {
          fetchSubtasksForTask(taskKey);
        }
      }
      return newSet;
    });
  };

  const fetchSubtasksForTask = async (taskKey: string) => {
    if (taskSubtasks[taskKey]) return; // Already loaded

    setLoadingSubtasks(prev => ({ ...prev, [taskKey]: true }));

    try {
      const response = await fetch(`${BASE_URL}/integrations/jira/tasks/${taskKey}/subtasks`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      const data = await response.json();
      setTaskSubtasks(prev => ({ ...prev, [taskKey]: data.subtasks || [] }));
    } catch (error) {
      console.error("Error fetching subtasks", error);
    } finally {
      setLoadingSubtasks(prev => ({ ...prev, [taskKey]: false }));
    }
  };

  const checkConnection = async () => {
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
        fetchTasks();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error('Error checking connection:', error);
      setError('Failed to check Jira connection. Please refresh the page.');
      setLoading(false);
    }
  };

  const fetchTasks = async () => {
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
  };

  const trackSelectedTasks = async () => {
    if (syncing) return;

    if (selectedTaskKeys.length === 0) {
      alert('Please select at least one task to track');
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
      navigate('/');
      await fetchTasks();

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
      const response = await fetch(`${BASE_URL}/integrations/jira/auth/initiate`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });

      if (!response.ok) {
        throw new Error('Failed to initiate OAuth');
      }

      const data = await response.json();
      window.location.href = data.auth_url;
    } catch (error) {
      console.error('Error initiating OAuth:', error);
      setError('Failed to connect to Jira. Please try again.');
    }
  };

  const toggleTaskSelection = (taskKey: string) => {
    setSelectedTaskKeys(prev =>
      prev.includes(taskKey) ? prev.filter(k => k !== taskKey) : [...prev, taskKey]
    );
  };

  const getUniqueStatuses = (): string[] => {
    const statuses = new Set<string>();
    Object.values(tasksByProject).forEach((projectData: any) => {
      projectData.tasks.forEach((task: any) => {
        if (task.status) statuses.add(task.status);
      });
    });
    return Array.from(statuses).sort();
  };

  const getUniquePriorities = (): string[] => {
    const priorities = new Set<string>();
    Object.values(tasksByProject).forEach((projectData: any) => {
      projectData.tasks.forEach((task: any) => {
        if (task.priority) priorities.add(task.priority);
      });
    });
    return Array.from(priorities).sort();
  };

  const getUniqueProjects = (): string[] => {
    return Object.keys(tasksByProject).sort();
  };

  const getFilteredTasksByProject = () => {
    if (selectedStatuses.length === 0 && selectedPriorities.length === 0 && selectedProjects.length === 0) {
      return tasksByProject;
    }

    const filtered: any = {};
    Object.entries(tasksByProject).forEach(([projectKey, projectData]: [string, any]) => {
      // Filter by project first
      if (selectedProjects.length > 0 && !selectedProjects.includes(projectKey)) {
        return;
      }

      const filteredTasks = projectData.tasks.filter((task: any) => {
        const statusMatch = selectedStatuses.length === 0 || selectedStatuses.includes(task.status);
        const priorityMatch = selectedPriorities.length === 0 || selectedPriorities.includes(task.priority);
        return statusMatch && priorityMatch;
      });

      if (filteredTasks.length > 0) {
        filtered[projectKey] = {
          ...projectData,
          tasks: filteredTasks
        };
      }
    });

    return filtered;
  };

  const toggleStatusFilter = (status: string) => {
    setSelectedStatuses(prev =>
      prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]
    );
  };

  const togglePriorityFilter = (priority: string) => {
    setSelectedPriorities(prev =>
      prev.includes(priority) ? prev.filter(p => p !== priority) : [...prev, priority]
    );
  };

  const toggleProjectFilter = (project: string) => {
    setSelectedProjects(prev =>
      prev.includes(project) ? prev.filter(p => p !== project) : [...prev, project]
    );
  };

  const clearFilters = () => {
    setSelectedStatuses([]);
    setSelectedPriorities([]);
    setSelectedProjects([]);
  };

  const formatDueDate = (dateStr: string | null) => {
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

  const getStatusStyle = (status: string) => {
    const statusLower = status.toLowerCase();
    if (statusLower.includes('done') || statusLower.includes('resolved') || statusLower.includes('closed')) {
      return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
    }
    if (statusLower.includes('progress') || statusLower.includes('in development')) {
      return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
    }
    if (statusLower.includes('review') || statusLower.includes('testing')) {
      return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400';
    }
    if (statusLower.includes('blocked')) {
      return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
    }
    return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'highest':
      case 'high':
        return 'bg-red-500';
      case 'medium':
        return 'bg-yellow-500';
      case 'low':
      case 'lowest':
        return 'bg-green-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getPriorityIcon = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'highest':
      case 'high':
        return '🔴';
      case 'medium':
        return '🟡';
      case 'low':
      case 'lowest':
        return '🟢';
      default:
        return '⚪';
    }
  };

  // AI Filter Chatbot Functions
  const processFilterCommand = async (userCommand: string) => {
    if (!session || !userCommand.trim()) return;

    setIsFilterProcessing(true);
    setFilterChatMessages(prev => [...prev, { role: 'user', content: userCommand }]);
    setFilterChatInput('');

    try {
      const prompt = `You are a filter extraction assistant for a Jira tasks dashboard. Extract filter criteria from natural language.

Available filter criteria:
- **assignee**: Name of task assignee (e.g., "John Doe", "Unassigned")
- **priority**: Priority level (Highest, High, Medium, Low, Lowest)
- **status**: Task status (e.g., "To Do", "In Progress", "Done", "Blocked")
- **project**: Project key (e.g., "PROJ", "DEV")
- **action**: Always "select"

User command: "${userCommand}"

Respond with ONLY valid JSON. No markdown, no code blocks.

Examples:
{"action": "select", "filters": {"assignee": "John Doe"}}
{"action": "select", "filters": {"priority": "High"}}
{"action": "select", "filters": {"status": "In Progress"}}
{"action": "select", "filters": {"project": "PROJ"}}

If unclear, respond:
{"action": "none", "message": "Try: 'select all high priority tasks' or 'show tasks assigned to [name]'"}

JSON:`;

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
        const selectedCount = applyFiltersAndSelect(filterResult.filters);
        setFilterChatMessages(prev => [...prev, {
          role: 'assistant',
          content: `✓ Selected ${selectedCount} task(s) matching: ${JSON.stringify(filterResult.filters, null, 2)}`
        }]);
      } else {
        setFilterChatMessages(prev => [...prev, {
          role: 'assistant',
          content: filterResult.message || "Try: 'select all high priority tasks'"
        }]);
      }
    } catch (error) {
      console.error('Error:', error);
      setFilterChatMessages(prev => [...prev, {
        role: 'assistant',
        content: '❌ Error. Try: "select all high priority tasks"'
      }]);
    } finally {
      setIsFilterProcessing(false);
    }
  };

  const createTask = async () => {
    if (!newTaskTitle.trim() || !newTaskProjectKey) {
      alert('Please select a project and enter a task title');
      return;
    }

    setCreatingTask(true);
    try {
      const response = await fetch(
        `${BASE_URL}/integrations/jira/projects/${newTaskProjectKey}/tasks/create`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({
            title: newTaskTitle,
            description: newTaskDescription,
            priority: newTaskPriority
          })
        }
      );

      if (!response.ok) {
        throw new Error('Failed to create task');
      }

      const data = await response.json();

      // Automatically track the newly created task
      try {
        const trackResponse = await fetch(
          `${BASE_URL}/integrations/jira/tasks/select`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session?.access_token}`
            },
            body: JSON.stringify({ task_keys: [data.task_key] })
          }
        );

        if (trackResponse.ok) {
          alert(`✓ Task ${data.task_key} created and tracked successfully!`);
        } else {
          alert(`✓ Task ${data.task_key} created! Please track it manually from the list.`);
        }
      } catch (trackError) {
        console.error('Error tracking task:', trackError);
        alert(`✓ Task ${data.task_key} created! Please track it manually from the list.`);
      }

      // Reset form and close modal
      setNewTaskTitle('');
      setNewTaskDescription('');
      setNewTaskPriority('Medium');
      setNewTaskProjectKey('');
      setShowCreateTaskModal(false);

      // Refresh tasks
      await fetchTasks();
    } catch (error) {
      console.error('Error creating task:', error);
      alert(`Failed to create task: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setCreatingTask(false);
    }
  };

  const applyFiltersAndSelect = (filters: any): number => {
    const allTasks = Object.values(tasksByProject).flatMap((project: any) => project.tasks || []);

    console.log('🔍 Filter Debug:');
    console.log('Total tasks:', allTasks.length);
    console.log('Filters:', filters);
    console.log('Sample task:', allTasks[0]);

    const matchingTasks = allTasks.filter((task: any) => {
      let matches = true;

      if (filters.assignee) {
        const assigneeLower = filters.assignee.toLowerCase();
        const taskAssignee = task.assignee?.toLowerCase() || '';
        const assigneeMatches = taskAssignee.includes(assigneeLower);
        console.log(`Assignee check: "${taskAssignee}" includes "${assigneeLower}"? ${assigneeMatches}`);
        matches = matches && assigneeMatches;
      }

      if (filters.priority) {
        const priorityLower = filters.priority.toLowerCase();
        const taskPriority = task.priority?.toLowerCase() || '';
        const priorityMatches = taskPriority.includes(priorityLower);
        console.log(`Priority check: "${taskPriority}" includes "${priorityLower}"? ${priorityMatches}`);
        matches = matches && priorityMatches;
      }

      if (filters.status) {
        const statusLower = filters.status.toLowerCase();
        const taskStatus = task.status?.toLowerCase() || '';
        const statusMatches = taskStatus.includes(statusLower);
        console.log(`Status check: "${taskStatus}" includes "${statusLower}"? ${statusMatches}`);
        matches = matches && statusMatches;
      }

      if (filters.project) {
        const projectUpper = filters.project.toUpperCase();
        const taskProject = task.project_key?.toUpperCase() || '';
        const projectMatches = taskProject.includes(projectUpper);
        console.log(`Project check: "${taskProject}" includes "${projectUpper}"? ${projectMatches}`);
        matches = matches && projectMatches;
      }

      return matches;
    });

    console.log('Matching tasks:', matchingTasks.length);
    console.log('Matching task keys:', matchingTasks.map(t => t.task_key));

    const matchingKeys = matchingTasks.map((t: any) => t.task_key);
    setSelectedTaskKeys(matchingKeys);
    return matchingKeys.length;
  };

  const filteredTasksByProject = getFilteredTasksByProject();
  const activeFilterCount = selectedStatuses.length + selectedPriorities.length + selectedProjects.length;

  if (loading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
        <div className="text-center">
          <Loader className={`w-12 h-12 animate-spin mx-auto mb-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-500'}`} />
          <p className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Loading Jira tasks...</p>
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
              src="https://cdn.worldvectorlogo.com/logos/jira-1.svg"
              alt="Jira"
              className="w-20 h-20 mx-auto mb-6"
            />
            <h2 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              Connect Jira
            </h2>
            <p className={`mb-8 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
              Track your Jira tasks during meetings with real-time progress analysis and sync insights automatically.
            </p>
            <button
              onClick={handleConnect}
              disabled={!session}
              className={`px-8 py-3 rounded-lg transition-colors font-medium ${
                session
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-400 text-gray-200 cursor-not-allowed'
              }`}
            >
              Connect to Jira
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
              Jira Tasks
            </h1>
            <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
              Select tasks to track with real-time progress analysis during meetings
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
              onClick={fetchTasks}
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
        {selectedTaskKeys.length > 0 && (
          <div className={`mb-6 p-5 rounded-xl border-2 ${
            isDarkMode ? 'bg-slate-800 border-blue-500/50' : 'bg-blue-50 border-blue-500/50'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-5 h-5 text-blue-500" />
                <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  {selectedTaskKeys.length} task{selectedTaskKeys.length !== 1 ? 's' : ''} selected
                </span>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => setSelectedTaskKeys([])}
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
                    trackSelectedTasks();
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
                Filter Tasks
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Status Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Status
                </label>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-2">
                  {getUniqueStatuses().map(status => (
                    <label
                      key={status}
                      className={`flex items-center space-x-3 p-2 rounded-lg cursor-pointer transition-colors ${
                        isDarkMode ? 'hover:bg-slate-700/50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedStatuses.includes(status)}
                        onChange={() => toggleStatusFilter(status)}
                        className="w-4 h-4 text-blue-500 rounded focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${getStatusStyle(status)}`}>
                        {status}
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
                        <span className={`text-sm ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`}>
                          {priority}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Project Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Project
                </label>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-2">
                  {getUniqueProjects().map(project => (
                    <label
                      key={project}
                      className={`flex items-center space-x-3 p-2 rounded-lg cursor-pointer transition-colors ${
                        isDarkMode ? 'hover:bg-slate-700/50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedProjects.includes(project)}
                        onChange={() => toggleProjectFilter(project)}
                        className="w-4 h-4 text-blue-500 rounded focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className={`text-sm font-mono ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`}>
                        {project}
                      </span>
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

        {/* Tasks by Project */}
        {Object.keys(getFilteredTasksByProject()).length === 0 ? (
          <div className={`text-center py-16 rounded-xl ${isDarkMode ? 'bg-slate-800' : 'bg-white'}`}>
            <AlertCircle className={`w-12 h-12 mx-auto mb-3 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`} />
            <p className={`text-lg font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              No tasks found
            </p>
            <p className={`text-sm mt-1 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              Create tasks in Jira and refresh, or adjust your filters
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {Object.entries(getFilteredTasksByProject()).map(([projectKey, projectData]: [string, any]) => (
              <div key={projectKey}>
                {/* Project Header */}
                <div className="flex items-center justify-between mb-4">
                  <h2 className={`text-2xl font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {projectData.project_name}
                  </h2>
                  <span className={`text-sm font-medium px-4 py-2 rounded-full ${
                    isDarkMode ? 'bg-slate-800 text-gray-400' : 'bg-blue-100 text-blue-700'
                  }`}>
                    {projectData.tasks.length} {projectData.tasks.length === 1 ? 'task' : 'tasks'}
                  </span>
                </div>

                {/* Tasks Grid/List */}
                <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3'}>
                  {projectData.tasks.map((task: any) => (
                    <div
                      key={task.task_key}
                      onClick={() => toggleTaskSelection(task.task_key)}
                      className={`group relative p-5 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
                        selectedTaskKeys.includes(task.task_key)
                          ? 'border-blue-500 shadow-lg shadow-blue-500/20 scale-[1.02]'
                          : isDarkMode
                          ? 'border-slate-700/50 hover:border-slate-600 hover:shadow-lg bg-slate-800'
                          : 'border-gray-200 hover:border-gray-300 hover:shadow-md bg-white'
                      }`}
                    >
                      {/* Selection Indicator */}
                      {selectedTaskKeys.includes(task.task_key) && (
                        <div className="absolute top-3 right-3">
                          <CheckCircle className="w-6 h-6 text-blue-500 drop-shadow-lg" />
                        </div>
                      )}

                      {/* Task Header */}
                      <div className="flex items-start space-x-3 mb-3">
                        <span className="text-xs font-mono bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-1 rounded uppercase font-bold">
                          {task.task_key}
                        </span>
                        <div className="flex-1">
                          <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${getStatusStyle(task.status)}`}>
                            {task.status}
                          </span>
                        </div>
                      </div>

                      {/* Task Title */}
                      <h3 className={`font-semibold mb-3 line-clamp-2 pr-8 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                        {task.title}
                      </h3>

                      {/* Task Metadata */}
                      <div className="space-y-2.5 pt-3 border-t border-gray-200 dark:border-slate-700">
                        {/* Priority */}
                        <div className="flex items-center justify-between">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Priority:</span>
                          <div className="flex items-center space-x-1">
                            <span>{getPriorityIcon(task.priority)}</span>
                            <span className={`text-xs font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                              {task.priority}
                            </span>
                          </div>
                        </div>

                        {/* Assignee */}
                        <div className="flex items-center justify-between">
                          <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Assignee:</span>
                          <div className="flex items-center space-x-1.5">
                            <User className="w-3.5 h-3.5 text-gray-400" />
                            <span className={`text-xs font-medium truncate max-w-[120px] ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                              {task.assignee}
                            </span>
                          </div>
                        </div>

                        {/* Due Date */}
                        {task.due_date && (
                          <div className="flex items-center justify-between">
                            <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Due:</span>
                            <div className="flex items-center space-x-1.5">
                              <Calendar className={`w-3.5 h-3.5 ${isOverdue(task.due_date) ? 'text-red-500' : 'text-gray-400'}`} />
                              <span className={`text-xs font-medium ${
                                isOverdue(task.due_date) ? 'text-red-500 font-bold' : isDarkMode ? 'text-gray-400' : 'text-gray-600'
                              }`}>
                                {formatDueDate(task.due_date)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Subtasks Section */}
                      {task.subtasks && task.subtasks.length > 0 && (
                        <div onClick={(e) => e.stopPropagation()} className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
                          <button
                            onClick={() => toggleTaskExpansion(task.task_key)}
                            className={`flex items-center space-x-2 text-sm font-medium transition-colors ${
                              expandedTaskKeys.has(task.task_key) ? 'text-blue-500' : 'text-gray-500 hover:text-gray-700'
                            }`}
                          >
                            {expandedTaskKeys.has(task.task_key) ? <ChevronUp className="w-4 h-4"/> : <ChevronDown className="w-4 h-4"/>}
                            <span>
                              {task.subtasks.length} Subtask{task.subtasks.length !== 1 ? 's' : ''}
                            </span>
                          </button>

                          {expandedTaskKeys.has(task.task_key) && (
                            <div className="mt-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
                              {task.subtasks.map((subtask: any) => (
                                <div key={subtask.task_key} className={`p-2 rounded border text-xs ${
                                  isDarkMode ? 'bg-slate-700 border-slate-600' : 'bg-gray-50 border-gray-200'
                                }`}>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-mono text-blue-600 dark:text-blue-400">{subtask.task_key}</span>
                                    <span className={`px-2 py-0.5 rounded-full text-xs ${getStatusStyle(subtask.status)}`}>
                                      {subtask.status}
                                    </span>
                                  </div>
                                  <p className={`font-medium ${isDarkMode ? 'text-gray-200' : 'text-gray-800'}`}>
                                    {subtask.title}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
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
                <p className="text-xs text-white/90 mt-1">Ask me to filter your Jira tasks</p>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {filterChatMessages.length === 0 ? (
                  <div className="text-center text-gray-500 dark:text-gray-400 mt-8">
                    <Bot className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-sm font-medium mb-2">No messages yet</p>
                    <div className="text-xs space-y-1">
                      <p>Try commands like:</p>
                      <div className="bg-gray-100 dark:bg-gray-700 rounded p-2 mt-2">
                        <p>"select all high priority tasks"</p>
                        <p>"show me tasks assigned to John"</p>
                        <p>"select tasks in DEV project"</p>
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
                  <button onClick={() => setFilterChatInput("select all high priority tasks")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">High priority</button>
                  <button onClick={() => setFilterChatInput("show me tasks in progress")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">In Progress</button>
                  <button onClick={() => setFilterChatInput("select tasks assigned to ")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">By assignee</button>
                  <button onClick={() => { setFilterChatMessages([]); setFilterChatInput(''); }} className="text-xs px-3 py-1 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 rounded-full text-red-700 dark:text-red-300 transition-colors">Clear chat</button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Create Task Modal */}
        {showCreateTaskModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className={`w-full max-w-md rounded-xl shadow-2xl ${
              isDarkMode ? 'bg-slate-800' : 'bg-white'
            }`}>
              <div className={`p-6 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                <div className="flex items-center justify-between">
                  <h3 className={`text-xl font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Create New Task
                  </h3>
                  <button
                    onClick={() => {
                      setShowCreateTaskModal(false);
                      setNewTaskTitle('');
                      setNewTaskDescription('');
                      setNewTaskPriority('Medium');
                      setNewTaskProjectKey('');
                    }}
                    className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <label className={`block text-sm font-semibold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Project *
                  </label>
                  <select
                    value={newTaskProjectKey}
                    onChange={(e) => setNewTaskProjectKey(e.target.value)}
                    className={`w-full px-4 py-2 rounded-lg border ${
                      isDarkMode
                        ? 'bg-slate-700 border-slate-600 text-white'
                        : 'bg-white border-gray-300 text-gray-900'
                    } focus:outline-none focus:ring-2 focus:ring-blue-500`}
                  >
                    <option value="">Select a project...</option>
                    {Object.entries(tasksByProject).map(([projectKey, projectData]: [string, any]) => (
                      <option key={projectKey} value={projectKey}>
                        {projectData.project_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={`block text-sm font-semibold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Title *
                  </label>
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Enter task title"
                    className={`w-full px-4 py-2 rounded-lg border ${
                      isDarkMode
                        ? 'bg-slate-700 border-slate-600 text-white'
                        : 'bg-white border-gray-300 text-gray-900'
                    } focus:outline-none focus:ring-2 focus:ring-blue-500`}
                  />
                </div>

                <div>
                  <label className={`block text-sm font-semibold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Description
                  </label>
                  <textarea
                    value={newTaskDescription}
                    onChange={(e) => setNewTaskDescription(e.target.value)}
                    placeholder="Enter task description"
                    rows={4}
                    className={`w-full px-4 py-2 rounded-lg border ${
                      isDarkMode
                        ? 'bg-slate-700 border-slate-600 text-white'
                        : 'bg-white border-gray-300 text-gray-900'
                    } focus:outline-none focus:ring-2 focus:ring-blue-500`}
                  />
                </div>

                <div>
                  <label className={`block text-sm font-semibold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Priority
                  </label>
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value)}
                    className={`w-full px-4 py-2 rounded-lg border ${
                      isDarkMode
                        ? 'bg-slate-700 border-slate-600 text-white'
                        : 'bg-white border-gray-300 text-gray-900'
                    } focus:outline-none focus:ring-2 focus:ring-blue-500`}
                  >
                    <option value="Highest">Highest</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                    <option value="Lowest">Lowest</option>
                  </select>
                </div>

                <div className="flex items-center space-x-3 pt-4">
                  <button
                    onClick={() => {
                      setShowCreateTaskModal(false);
                      setNewTaskTitle('');
                      setNewTaskDescription('');
                      setNewTaskPriority('Medium');
                      setNewTaskProjectKey('');
                    }}
                    className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                      isDarkMode
                        ? 'bg-slate-700 text-white hover:bg-slate-600'
                        : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={createTask}
                    disabled={!newTaskTitle.trim() || !newTaskProjectKey || creatingTask}
                    className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                      !newTaskTitle.trim() || !newTaskProjectKey || creatingTask
                        ? 'bg-gray-400 cursor-not-allowed'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {creatingTask ? 'Creating...' : 'Create Task'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default JiraDashboard;
