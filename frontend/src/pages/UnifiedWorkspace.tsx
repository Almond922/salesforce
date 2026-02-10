import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, Loader, Filter, RefreshCw, X, Settings, ExternalLink, Calendar, User, DollarSign, List, Grid3x3, MessageCircle, Sparkles, Bot, Send } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useTheme } from '../ThemeContext';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

interface WorkItem {
  id: string;
  title: string;
  type: 'task' | 'deal';
  platform: string;
  status: string;
  priority: string;
  description?: string;
  assignee?: string;
  due_date?: string;
  project_name?: string;
  pipeline_name?: string;
  amount?: string;
  is_tracked: boolean;
  platform_icon: string;
  platform_color: string;
  url?: string;
  metadata?: any;
}

const UnifiedWorkspace = () => {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { isDarkMode } = useTheme();

  const [items, setItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Selected platforms from localStorage
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);

  // Filters
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filters, setFilters] = useState({
    type: 'all',
    status: 'all',
    priority: 'all',
    tracked: 'all'
  });

  // AI Filter Chatbot States
  const [showFilterChatbot, setShowFilterChatbot] = useState(false);
  const [filterChatMessages, setFilterChatMessages] = useState<Array<{role: 'user' | 'assistant', content: string}>>([]);
  const [filterChatInput, setFilterChatInput] = useState('');
  const [isFilterProcessing, setIsFilterProcessing] = useState(false);

  useEffect(() => {
    // Load selected platforms from localStorage
    const saved = localStorage.getItem('selectedIntegrations');
    if (saved) {
      const platforms = JSON.parse(saved);
      setSelectedPlatforms(platforms);
    } else {
      // Redirect back to selector if no platforms selected
      navigate('/integrations/select');
    }
  }, []);

  useEffect(() => {
    if (selectedPlatforms.length > 0) {
      fetchAllItems();
    }
  }, [selectedPlatforms]);

  const fetchAllItems = async () => {
    setLoading(true);
    setError(null);

    try {
      const allItems: WorkItem[] = [];

      // Fetch JIRA tasks if selected
      if (selectedPlatforms.includes('jira')) {
        try {
          const jiraResponse = await fetch(`${BASE_URL}/integrations/jira/tasks?all=true`, {
            headers: { Authorization: `Bearer ${session?.access_token}` }
          });

          if (jiraResponse.ok) {
            const jiraData = await jiraResponse.json();

            // Transform Jira data to WorkItem format
            Object.entries(jiraData).forEach(([projectKey, projectData]: [string, any]) => {
              if (projectData.tasks) {
                projectData.tasks.forEach((task: any) => {
                  allItems.push({
                    id: task.task_key,
                    title: task.title,
                    type: 'task',
                    platform: 'jira',
                    status: task.status,
                    priority: task.priority,
                    description: task.description || '',
                    assignee: task.assignee || 'Unassigned',
                    due_date: task.due_date,
                    project_name: projectData.project_name,
                    is_tracked: task.is_tracked || false,
                    platform_icon: '📋',
                    platform_color: 'blue',
                    url: task.url,
                    metadata: { project_key: projectKey }
                  });
                });
              }
            });
          }
        } catch (err) {
          console.error('Error fetching Jira tasks:', err);
        }
      }

      // Fetch HubSpot deals and tasks if selected
      if (selectedPlatforms.includes('hubspot')) {
        try {
          const hubspotResponse = await fetch(`${BASE_URL}/integrations/hubspot/deals`, {
            headers: { Authorization: `Bearer ${session?.access_token}` }
          });

          if (hubspotResponse.ok) {
            const hubspotData = await hubspotResponse.json();

            // HubSpot data is grouped by pipeline
            // Extract all deals from all pipelines
            const allDeals: any[] = [];
            Object.values(hubspotData).forEach((pipelineData: any) => {
              if (pipelineData.deals && Array.isArray(pipelineData.deals)) {
                allDeals.push(...pipelineData.deals);
              }
            });

            // Fetch tasks for each deal in parallel
            const dealTaskPromises = allDeals.map(async (deal: any) => {
              try {
                const tasksResponse = await fetch(
                  `${BASE_URL}/integrations/hubspot/deals/${deal.deal_id}/tasks`,
                  { headers: { Authorization: `Bearer ${session?.access_token}` } }
                );
                if (tasksResponse.ok) {
                  const tasksData = await tasksResponse.json();
                  return { deal, tasks: tasksData.tasks || [] };
                }
                return { deal, tasks: [] };
              } catch {
                return { deal, tasks: [] };
              }
            });

            const dealsWithTasks = await Promise.all(dealTaskPromises);

            // Add deals
            dealsWithTasks.forEach(({ deal }) => {
              allItems.push({
                id: deal.deal_id,
                title: deal.deal_name,
                type: 'deal',
                platform: 'hubspot',
                status: deal.stage,
                priority: deal.priority || 'Medium',
                description: '',
                assignee: deal.owner_name || 'Unassigned',
                due_date: deal.close_date,
                pipeline_name: deal.pipeline_name,
                amount: deal.amount,
                is_tracked: deal.is_tracked || false,
                platform_icon: '💼',
                platform_color: 'orange',
                url: `https://app.hubspot.com/contacts/${deal.portal_id}/deal/${deal.deal_id}`,
                metadata: { deal_id: deal.deal_id }
              });
            });

            // Add tasks from each deal
            dealsWithTasks.forEach(({ deal, tasks }) => {
              tasks.forEach((task: any) => {
                allItems.push({
                  id: task.task_id,
                  title: task.title,
                  type: 'task',
                  platform: 'hubspot',
                  status: task.status,
                  priority: task.priority || 'Medium',
                  description: task.description || '',
                  assignee: task.assignee_name || 'Unassigned',
                  due_date: task.due_date,
                  is_tracked: false, // Tasks don't have tracked status from API
                  platform_icon: '✓',
                  platform_color: 'orange',
                  metadata: { deal_id: deal.deal_id, task_id: task.task_id }
                });
              });
            });
          }
        } catch (err) {
          console.error('Error fetching HubSpot data:', err);
        }
      }

      setItems(allItems);
    } catch (error) {
      console.error('Error fetching work items:', error);
      setError('Failed to fetch work items. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSelection = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const trackSelection = async () => {
    if (syncing || selectedIds.length === 0) return;

    setSyncing(true);
    setError(null);

    try {
      // Group by platform
      const jiraTaskKeys = selectedIds.filter(id => {
        const item = items.find(i => i.id === id);
        return item?.platform === 'jira' && item?.type === 'task';
      });

      const hubspotDealIds = selectedIds.filter(id => {
        const item = items.find(i => i.id === id);
        return item?.platform === 'hubspot' && item?.type === 'deal';
      });

      const hubspotTaskIds = selectedIds.filter(id => {
        const item = items.find(i => i.id === id);
        return item?.platform === 'hubspot' && item?.type === 'task';
      });

      let trackedCount = 0;

      // Track JIRA tasks
      if (jiraTaskKeys.length > 0) {
        const response = await fetch(`${BASE_URL}/integrations/jira/tasks/select`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ task_keys: jiraTaskKeys })
        });

        if (!response.ok) throw new Error('Failed to track JIRA tasks');
        trackedCount += jiraTaskKeys.length;
      }

      // Track HubSpot deals
      if (hubspotDealIds.length > 0) {
        const response = await fetch(`${BASE_URL}/integrations/hubspot/deals/select`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ deal_ids: hubspotDealIds })
        });

        if (!response.ok) throw new Error('Failed to track HubSpot deals');
        trackedCount += hubspotDealIds.length;
      }

      // Track HubSpot tasks
      if (hubspotTaskIds.length > 0) {
        const tasksToTrack = hubspotTaskIds.map(id => items.find(i => i.id === id)).filter(Boolean);

        const response = await fetch(`${BASE_URL}/integrations/hubspot/tasks/select-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ tasks: tasksToTrack.map(t => ({
            task_id: t!.id,
            title: t!.title,
            description: t!.description || '',
            status: t!.status,
            priority: t!.priority,
            due_date: t!.due_date,
            assignee_name: t!.assignee,
            deal_id: t!.metadata?.deal_id
          })) })
        });

        if (!response.ok) throw new Error('Failed to track HubSpot tasks');
        trackedCount += hubspotTaskIds.length;
      }

      alert(`✓ Successfully tracked ${trackedCount} item${trackedCount !== 1 ? 's' : ''}!`);
      setSelectedIds([]);
      fetchAllItems(); // Refresh to show tracked state

    } catch (error) {
      console.error('Tracking error:', error);
      setError(error instanceof Error ? error.message : 'Failed to track selection');
    } finally {
      setSyncing(false);
    }
  };

  const getFilteredItems = () => {
    return items.filter(item => {
      if (filters.type !== 'all' && item.type !== filters.type) return false;
      if (filters.status !== 'all' && item.status !== filters.status) return false;
      if (filters.priority !== 'all' && item.priority !== filters.priority) return false;
      if (filters.tracked === 'tracked' && !item.is_tracked) return false;
      if (filters.tracked === 'untracked' && item.is_tracked) return false;
      return true;
    });
  };

  const filteredItems = getFilteredItems();

  // Group items by platform
  const groupedItems = filteredItems.reduce((acc, item) => {
    const key = item.platform;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {} as Record<string, WorkItem[]>);

  const getUniqueStatuses = () => {
    const statuses = new Set(items.map(i => i.status));
    return Array.from(statuses).sort();
  };

  const getUniquePriorities = () => {
    const priorities = new Set(items.map(i => i.priority));
    return Array.from(priorities).sort();
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'high':
        return 'text-red-500 font-bold';
      case 'medium':
        return 'text-yellow-500';
      case 'low':
        return 'text-green-500';
      default:
        return 'text-gray-500';
    }
  };

  const formatDueDate = (dateStr: string | undefined) => {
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

  const isOverdue = (dateStr: string | undefined): boolean => {
    if (!dateStr) return false;
    return new Date(dateStr) < new Date();
  };

  const getPlatformDisplayName = (platform: string) => {
    const map: Record<string, string> = {
      jira: 'JIRA',
      hubspot: 'HubSpot',
      asana: 'Asana'
    };
    return map[platform] || platform.charAt(0).toUpperCase() + platform.slice(1);
  };

  // AI Filter Chatbot Functions
  const processFilterCommand = async (userCommand: string) => {
    if (!session || !userCommand.trim()) return;

    setIsFilterProcessing(true);
    setFilterChatMessages(prev => [...prev, { role: 'user', content: userCommand }]);
    setFilterChatInput('');

    try {
      const prompt = `You are a filter extraction assistant for a unified workspace dashboard. Extract filter criteria from natural language.

Available filter criteria:
- **assignee**: Name of assignee (e.g., "John Doe", "Unassigned")
- **priority**: Priority level (High, Medium, Low)
- **status**: Item status (e.g., "To Do", "In Progress", "Done", "Open", "Closed")
- **type**: Item type ("task" or "deal")
- **platform**: Platform name ("jira", "hubspot", "asana")
- **action**: Always "select"

User command: "${userCommand}"

Respond with ONLY valid JSON. No markdown, no code blocks.

Examples:
{"action": "select", "filters": {"assignee": "John Doe"}}
{"action": "select", "filters": {"priority": "High"}}
{"action": "select", "filters": {"status": "In Progress"}}
{"action": "select", "filters": {"type": "task"}}
{"action": "select", "filters": {"platform": "jira"}}

If unclear, respond:
{"action": "none", "message": "Try: 'select all high priority items' or 'show tasks assigned to [name]'"}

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
          content: `✓ Selected ${selectedCount} item(s) matching: ${JSON.stringify(filterResult.filters, null, 2)}`
        }]);
      } else {
        setFilterChatMessages(prev => [...prev, {
          role: 'assistant',
          content: filterResult.message || "Try: 'select all high priority items'"
        }]);
      }
    } catch (error) {
      console.error('Error:', error);
      setFilterChatMessages(prev => [...prev, {
        role: 'assistant',
        content: '❌ Error. Try: "select all high priority items"'
      }]);
    } finally {
      setIsFilterProcessing(false);
    }
  };

  const applyFiltersAndSelect = (filters: any): number => {
    console.log('🔍 Filter Debug:');
    console.log('Total items:', items.length);
    console.log('Filters:', filters);
    console.log('Sample item:', items[0]);

    const matchingItems = items.filter((item: WorkItem) => {
      let matches = true;

      if (filters.assignee) {
        const assigneeLower = filters.assignee.toLowerCase();
        const itemAssignee = item.assignee?.toLowerCase() || '';
        const assigneeMatches = itemAssignee.includes(assigneeLower);
        console.log(`Assignee check: "${itemAssignee}" includes "${assigneeLower}"? ${assigneeMatches}`);
        matches = matches && assigneeMatches;
      }

      if (filters.priority) {
        const priorityLower = filters.priority.toLowerCase();
        const itemPriority = item.priority?.toLowerCase() || '';
        const priorityMatches = itemPriority.includes(priorityLower);
        console.log(`Priority check: "${itemPriority}" includes "${priorityLower}"? ${priorityMatches}`);
        matches = matches && priorityMatches;
      }

      if (filters.status) {
        const statusLower = filters.status.toLowerCase();
        const itemStatus = item.status?.toLowerCase() || '';
        const statusMatches = itemStatus.includes(statusLower);
        console.log(`Status check: "${itemStatus}" includes "${statusLower}"? ${statusMatches}`);
        matches = matches && statusMatches;
      }

      if (filters.type) {
        const typeLower = filters.type.toLowerCase();
        const itemType = item.type?.toLowerCase() || '';
        const typeMatches = itemType.includes(typeLower);
        console.log(`Type check: "${itemType}" includes "${typeLower}"? ${typeMatches}`);
        matches = matches && typeMatches;
      }

      if (filters.platform) {
        const platformLower = filters.platform.toLowerCase();
        const itemPlatform = item.platform?.toLowerCase() || '';
        const platformMatches = itemPlatform.includes(platformLower);
        console.log(`Platform check: "${itemPlatform}" includes "${platformLower}"? ${platformMatches}`);
        matches = matches && platformMatches;
      }

      return matches;
    });

    console.log('Matching items:', matchingItems.length);
    console.log('Matching item IDs:', matchingItems.map(i => i.id));

    const matchingIds = matchingItems.map((i: WorkItem) => i.id);
    setSelectedIds(matchingIds);
    return matchingIds.length;
  };

  if (loading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
        <div className="text-center">
          <Loader className={`w-12 h-12 animate-spin mx-auto mb-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-500'}`} />
          <p className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Loading work items...</p>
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
              My Work Items
            </h1>
            <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
              Viewing {selectedPlatforms.map(getPlatformDisplayName).join(', ')} • {filteredItems.length} items
            </p>
          </div>

          <div className="flex items-center space-x-3">
            {/* Change Integrations */}
            <button
              onClick={() => navigate('/integrations/select')}
              className={`p-2 rounded-lg transition-colors ${
                isDarkMode
                  ? 'bg-slate-800 text-gray-300 hover:bg-slate-700'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
              title="Change integrations"
            >
              <Settings className="w-5 h-5" />
            </button>

            {/* Filters */}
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
            </button>

            {/* AI Filter */}
            <button
              onClick={() => setShowFilterChatbot(true)}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white transition-colors flex items-center space-x-2 shadow-md"
              title="AI Filter Assistant"
            >
              <MessageCircle className="w-4 h-4" />
              <span>AI Filter</span>
              <Sparkles className="w-3 h-3" />
            </button>

            {/* View Toggle */}
            <div className={`flex rounded-lg border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
              <button
                onClick={() => setViewMode('list')}
                className={`px-3 py-2 rounded-l-lg transition-colors ${
                  viewMode === 'list'
                    ? isDarkMode ? 'bg-slate-700 text-white' : 'bg-gray-100 text-gray-900'
                    : isDarkMode ? 'text-gray-400 hover:text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <List className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={`px-3 py-2 rounded-r-lg transition-colors ${
                  viewMode === 'grid'
                    ? isDarkMode ? 'bg-slate-700 text-white' : 'bg-gray-100 text-gray-900'
                    : isDarkMode ? 'text-gray-400 hover:text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Grid3x3 className="w-5 h-5" />
              </button>
            </div>

            {/* Refresh */}
            <button
              onClick={fetchAllItems}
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

        {/* Filters Panel */}
        {showFilters && (
          <div className={`mb-6 p-5 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-gray-200 shadow-sm'}`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-base font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                Filters
              </h3>
              <button
                onClick={() => setFilters({ type: 'all', status: 'all', priority: 'all', tracked: 'all' })}
                className="text-sm text-blue-500 hover:text-blue-600 flex items-center space-x-1 font-medium"
              >
                <X className="w-4 h-4" />
                <span>Clear all</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Type Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Type
                </label>
                <select
                  value={filters.type}
                  onChange={(e) => setFilters({ ...filters, type: e.target.value })}
                  className={`w-full px-3 py-2 border rounded-lg ${
                    isDarkMode
                      ? 'bg-slate-700 border-slate-600 text-white'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                >
                  <option value="all">All Types</option>
                  <option value="task">Tasks</option>
                  <option value="deal">Deals</option>
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Status
                </label>
                <select
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                  className={`w-full px-3 py-2 border rounded-lg ${
                    isDarkMode
                      ? 'bg-slate-700 border-slate-600 text-white'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                >
                  <option value="all">All Statuses</option>
                  {getUniqueStatuses().map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>

              {/* Priority Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Priority
                </label>
                <select
                  value={filters.priority}
                  onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
                  className={`w-full px-3 py-2 border rounded-lg ${
                    isDarkMode
                      ? 'bg-slate-700 border-slate-600 text-white'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                >
                  <option value="all">All Priorities</option>
                  {getUniquePriorities().map(priority => (
                    <option key={priority} value={priority}>{priority}</option>
                  ))}
                </select>
              </div>

              {/* Tracked Filter */}
              <div>
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Tracking Status
                </label>
                <select
                  value={filters.tracked}
                  onChange={(e) => setFilters({ ...filters, tracked: e.target.value })}
                  className={`w-full px-3 py-2 border rounded-lg ${
                    isDarkMode
                      ? 'bg-slate-700 border-slate-600 text-white'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                >
                  <option value="all">All Items</option>
                  <option value="tracked">Tracked Only</option>
                  <option value="untracked">Untracked Only</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Selection Summary */}
        {selectedIds.length > 0 && (
          <div className={`mb-6 p-5 rounded-xl border-2 ${isDarkMode ? 'bg-slate-800 border-blue-500/50' : 'bg-blue-50 border-blue-500/50'}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-5 h-5 text-blue-500" />
                <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  {selectedIds.length} item{selectedIds.length !== 1 ? 's' : ''} selected
                </span>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setSelectedIds([])}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    isDarkMode
                      ? 'bg-slate-700 text-white hover:bg-slate-600'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-300'
                  }`}
                >
                  Clear
                </button>

                <button
                  onClick={trackSelection}
                  disabled={syncing}
                  className={`px-6 py-2 rounded-lg font-medium transition-all duration-200 flex items-center space-x-2 shadow-lg ${
                    syncing
                      ? 'bg-gray-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-500 to-green-500 hover:from-blue-600 hover:to-green-600 text-white'
                  }`}
                >
                  {syncing ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin" />
                      <span>Tracking...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>Track Selection</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg">
            <p className="text-red-500 text-sm">{error}</p>
          </div>
        )}

        {/* Work Items */}
        {Object.keys(groupedItems).length === 0 ? (
          <div className={`text-center py-16 rounded-xl ${isDarkMode ? 'bg-slate-800' : 'bg-white'}`}>
            <p className={`text-lg font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              No items found
            </p>
            <p className={`text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              Try adjusting your filters or refresh the page
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {Object.entries(groupedItems).map(([platform, platformItems]) => (
              <div key={platform}>
                <div className="flex items-center justify-between mb-4">
                  <h2 className={`text-xl font-bold flex items-center space-x-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    <span>{platformItems[0]?.platform_icon}</span>
                    <span>{getPlatformDisplayName(platform)}</span>
                    <span className={`text-sm font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                      ({platformItems.length})
                    </span>
                  </h2>
                </div>

                <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3'}>
                  {platformItems.map(item => (
                    <div
                      key={item.id}
                      onClick={() => toggleSelection(item.id)}
                      className={`p-5 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
                        selectedIds.includes(item.id)
                          ? 'border-blue-500 shadow-lg shadow-blue-500/20 scale-[1.02]'
                          : isDarkMode
                          ? 'border-slate-700 hover:border-slate-600 bg-slate-800'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      {/* Selection Indicator */}
                      {selectedIds.includes(item.id) && (
                        <div className="absolute top-3 right-3">
                          <CheckCircle className="w-6 h-6 text-blue-500 drop-shadow-lg" />
                        </div>
                      )}

                      {/* Header */}
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded-full font-mono">
                          {item.id}
                        </span>

                        {item.is_tracked && (
                          <span className="text-xs px-2 py-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full font-medium">
                            Tracked
                          </span>
                        )}
                      </div>

                      {/* Title */}
                      <h3 className={`font-semibold mb-3 line-clamp-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                        {item.title}
                      </h3>

                      {/* Metadata */}
                      <div className="space-y-2 text-sm">
                        {/* Type Badge */}
                        <div className="flex items-center space-x-2">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${
                            item.type === 'deal'
                              ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                          }`}>
                            {item.type === 'deal' ? '💼 Deal' : '📋 Task'}
                          </span>

                          <span className={`px-2 py-1 rounded text-xs ${isDarkMode ? 'bg-slate-700 text-gray-300' : 'bg-gray-100 text-gray-700'}`}>
                            {item.status}
                          </span>
                        </div>

                        {/* Priority */}
                        <div className="flex items-center justify-between">
                          <span className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Priority:</span>
                          <span className={`font-medium ${getPriorityColor(item.priority)}`}>
                            {item.priority}
                          </span>
                        </div>

                        {/* Assignee */}
                        {item.assignee && (
                          <div className="flex items-center justify-between">
                            <span className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Assignee:</span>
                            <div className="flex items-center space-x-1">
                              <User className="w-3 h-3" />
                              <span className={`font-medium truncate max-w-[120px] ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                {item.assignee}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Due Date */}
                        {item.due_date && (
                          <div className="flex items-center justify-between">
                            <span className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Due:</span>
                            <div className="flex items-center space-x-1">
                              <Calendar className={`w-3 h-3 ${isOverdue(item.due_date) ? 'text-red-500' : 'text-gray-400'}`} />
                              <span className={`font-medium ${isOverdue(item.due_date) ? 'text-red-500' : isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                                {formatDueDate(item.due_date)}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Amount (for deals) */}
                        {item.amount && (
                          <div className="flex items-center justify-between">
                            <span className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Amount:</span>
                            <div className="flex items-center space-x-1">
                              <DollarSign className="w-3 h-3 text-green-500" />
                              <span className="font-bold text-green-600 dark:text-green-400">
                                {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(parseFloat(item.amount))}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Project/Pipeline */}
                        {(item.project_name || item.pipeline_name) && (
                          <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-slate-700">
                            <span className={`text-xs truncate ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
                              {item.project_name || item.pipeline_name}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* External Link */}
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className={`mt-3 text-xs flex items-center space-x-1 ${isDarkMode ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'}`}
                        >
                          <span>Open in {getPlatformDisplayName(platform)}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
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
                <p className="text-xs text-white/90 mt-1">Ask me to filter your work items</p>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {filterChatMessages.length === 0 ? (
                  <div className="text-center text-gray-500 dark:text-gray-400 mt-8">
                    <Bot className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-sm font-medium mb-2">No messages yet</p>
                    <div className="text-xs space-y-1">
                      <p>Try commands like:</p>
                      <div className="bg-gray-100 dark:bg-gray-700 rounded p-2 mt-2">
                        <p>"select all high priority items"</p>
                        <p>"show me tasks from Jira"</p>
                        <p>"select deals assigned to John"</p>
                        <p>"show high priority Jira tasks"</p>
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
                  <button onClick={() => setFilterChatInput("select all high priority items")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">High priority</button>
                  <button onClick={() => setFilterChatInput("show me Jira tasks")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">Jira tasks</button>
                  <button onClick={() => setFilterChatInput("select HubSpot deals")} className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors">HubSpot deals</button>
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

export default UnifiedWorkspace;
