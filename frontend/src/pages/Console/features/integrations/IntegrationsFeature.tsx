import React, { useState } from 'react';
import { useAuth } from '../../../../AuthContext';
import { useHubSpotIntegration } from './hooks/useHubSpotIntegration';
import { useJiraIntegration } from './hooks/useJiraIntegration';
import { 
  Building2, 
  CheckSquare, 
  Loader,
  AlertCircle 
} from 'lucide-react';

type IntegrationType = 'hubspot' | 'jira';

const IntegrationsFeature: React.FC = () => {
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState<IntegrationType>('hubspot');

  // HubSpot Hook
  const hubspot = useHubSpotIntegration({ session });

  // Jira Hook
  const jira = useJiraIntegration({ session });

  const renderTabButton = (type: IntegrationType, icon: React.ReactNode, label: string) => (
    <button
      onClick={() => setActiveTab(type)}
      className={`flex items-center gap-2 px-6 py-3 font-medium transition-all ${
        activeTab === type
          ? 'text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400'
          : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="flex-none p-6 pb-0">
        <div className="mb-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
            Integrations Dashboard
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Manage your HubSpot deals and Jira tasks
          </p>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 dark:border-gray-700">
          {renderTabButton(
            'hubspot',
            <Building2 className="w-4 h-4" />,
            'HubSpot'
          )}
          {renderTabButton(
            'jira',
            <CheckSquare className="w-4 h-4" />,
            'Jira'
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto">
        {activeTab === 'hubspot' ? (
          <HubSpotContent {...hubspot} />
        ) : (
          <JiraContent {...jira} />
        )}
      </div>
    </div>
  );
};

// HubSpot Content Component
const HubSpotContent: React.FC<ReturnType<typeof useHubSpotIntegration>> = ({
  connected,
  loading,
  error,
  dealsByPipeline,
  trackedDeals,
  selectedDealIds,
  syncing,
  initiateConnection,
  trackSelectedDeals
}) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Loader className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600 dark:text-gray-400">Loading HubSpot data...</p>
        </div>
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="flex items-center justify-center h-full p-6">
        <div className="max-w-md text-center">
          <Building2 className="w-16 h-16 mx-auto mb-4 text-gray-400" />
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
            HubSpot Not Connected
          </h3>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            Connect your HubSpot account to track deals and sync progress
          </p>
          <button
            onClick={initiateConnection}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
          >
            Connect HubSpot
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {error && (
        <div className="mb-4 p-4 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-800 dark:text-red-400">{error}</p>
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Tracked Deals
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {trackedDeals.length} deals being monitored
            </p>
          </div>
          
          <button
            onClick={trackSelectedDeals}
            disabled={syncing || selectedDealIds.length === 0}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              syncing || selectedDealIds.length === 0
                ? 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {syncing ? (
              <>
                <Loader className="w-4 h-4 animate-spin inline mr-2" />
                Syncing...
              </>
            ) : (
              `Track Selected (${selectedDealIds.length})`
            )}
          </button>
        </div>

        {trackedDeals.length === 0 ? (
          <div className="text-center py-12">
            <Building2 className="w-12 h-12 mx-auto mb-3 text-gray-400" />
            <p className="text-gray-600 dark:text-gray-400">No tracked deals yet</p>
            <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
              Select deals from your pipelines to start tracking
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trackedDeals.map((deal) => (
              <div
                key={deal.id}
                className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-300 dark:hover:border-blue-600 transition-colors"
              >
                <h3 className="font-medium text-gray-900 dark:text-white mb-2">
                  {deal.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {deal.status}
                </p>
                {deal.metadata.amount && (
                  <p className="text-sm text-green-600 dark:text-green-400 mt-1">
                    ${deal.metadata.amount.toLocaleString()}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// Jira Content Component
const JiraContent: React.FC<ReturnType<typeof useJiraIntegration>> = ({
  connected,
  loading,
  error,
  trackedTasks,
  selectedTaskKeys,
  syncing,
  initiateConnection,
  trackSelectedTasks
}) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Loader className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600 dark:text-gray-400">Loading Jira data...</p>
        </div>
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="flex items-center justify-center h-full p-6">
        <div className="max-w-md text-center">
          <CheckSquare className="w-16 h-16 mx-auto mb-4 text-gray-400" />
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
            Jira Not Connected
          </h3>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            Connect your Jira account to track tasks and sync progress
          </p>
          <button
            onClick={initiateConnection}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
          >
            Connect Jira
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {error && (
        <div className="mb-4 p-4 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-800 dark:text-red-400">{error}</p>
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Tracked Tasks
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {trackedTasks.length} tasks being monitored
            </p>
          </div>
          
          <button
            onClick={trackSelectedTasks}
            disabled={syncing || selectedTaskKeys.length === 0}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              syncing || selectedTaskKeys.length === 0
                ? 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {syncing ? (
              <>
                <Loader className="w-4 h-4 animate-spin inline mr-2" />
                Syncing...
              </>
            ) : (
              `Track Selected (${selectedTaskKeys.length})`
            )}
          </button>
        </div>

        {trackedTasks.length === 0 ? (
          <div className="text-center py-12">
            <CheckSquare className="w-12 h-12 mx-auto mb-3 text-gray-400" />
            <p className="text-gray-600 dark:text-gray-400">No tracked tasks yet</p>
            <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
              Select tasks from your projects to start tracking
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trackedTasks.map((task) => (
              <div
                key={task.id}
                className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-300 dark:hover:border-blue-600 transition-colors"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-mono text-gray-500 dark:text-gray-400">
                    {task.id}
                  </span>
                </div>
                <h3 className="font-medium text-gray-900 dark:text-white mb-2">
                  {task.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {task.status} • {task.metadata.project}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default IntegrationsFeature;
