import React from "react";
import {
  RefreshCw,
  Loader,
  ChevronRight,
  Sparkles,
  Trash2,
  X
} from "lucide-react";

import { SentimentData } from "./types";

interface SalesforcePanelProps {
  data: {
    trackedSalesforceDeals: any[];
    trackedSalesforceTasksList: any[];
    selectedDeals: string[];
    selectedSalesforceTasks: string[];
    dealAnalyses: Record<string, string>;
    trackedTaskAnalyses: Record<string, string>;
    loadingDealAnalyses: Set<string>;
    loadingTrackedTasks: Set<string>;
    dealGenerationTimes: Record<string, number>;
    trackedTaskGenerationTimes: Record<string, number>;
    isGeneratingSalesforceSummaries: boolean;
    isExtractingTasks: boolean;
    isLoadingSuggestions: boolean;
    syncingSalesforce: boolean;
    salesforceSyncResults: any;
    createdTasksFromSummary: any[];
    taskExtractionError: string | null;
    sentimentData: SentimentData;
    isDarkMode: boolean;
    actions: {
      analyzeDeal: (dealId: string, dealName: string) => void;
      analyzeTrackedTask: (taskKey: string, task: any) => void;
      toggleDealSelection: (dealId: string, dealTitle: string, dealType: string) => void;
      toggleSalesforceTaskSelection: (taskId: string, taskTitle: string) => void;
      fetchTrackedSalesforceDeals: () => void;
      generateSalesforceDealSummaries: () => void;
      syncProgressToSalesforce: () => void;
      extractTaskSuggestionsFromSummaries: (platform: 'salesforce') => void;
      navigateEvidence: (taskKey: string, direction: 'next' | 'prev') => void;
    };
  };
}

export const SalesforcePanel: React.FC<SalesforcePanelProps> = ({ data }) => {
  const {
    trackedSalesforceDeals,
    selectedDeals,
    selectedSalesforceTasks,
    dealAnalyses,
    loadingDealAnalyses,
    dealGenerationTimes,
    isGeneratingSalesforceSummaries,
    isExtractingTasks,
    isLoadingSuggestions,
    syncingSalesforce,
    salesforceSyncResults,
    createdTasksFromSummary,
    taskExtractionError,
    actions
  } = data;

  if (trackedSalesforceDeals.length === 0) {
    return null;
  }

  const formatAmount = (amount: any) => {
    if (!amount) return '$0';
    const num = parseFloat(String(amount));
    if (isNaN(num)) return '$0';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(num);
  };

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm mt-4">
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <span>☁️ Salesforce</span>
        </span>
        <div className="flex items-center space-x-2">
          {selectedDeals.length > 0 && (
            <span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-2.5 py-1 rounded-full font-medium">
              {selectedDeals.length} deal{selectedDeals.length !== 1 ? 's' : ''}
            </span>
          )}
          {selectedSalesforceTasks.length > 0 && (
            <span className="text-xs bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 px-2.5 py-1 rounded-full font-medium">
              {selectedSalesforceTasks.length} task{selectedSalesforceTasks.length !== 1 ? 's' : ''}
            </span>
          )}
          <span className="text-xs bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 px-2.5 py-1 rounded-full font-medium">
            {trackedSalesforceDeals.length} tracking
          </span>
          <button
            onClick={() => actions.generateSalesforceDealSummaries()}
            disabled={isGeneratingSalesforceSummaries}
            className={`px-2 py-1 rounded-lg text-xs font-medium flex items-center space-x-1 transition-colors ${
              isGeneratingSalesforceSummaries
                ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                : 'bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-200'
            }`}
            title="Generate summaries for tracked Salesforce deals"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isGeneratingSalesforceSummaries ? 'Summarizing…' : 'Summary'}</span>
          </button>
          <button
            onClick={() => actions.fetchTrackedSalesforceDeals()}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            title="Refresh Salesforce deals"
          >
            <RefreshCw className="w-4 h-4 text-gray-600 dark:text-gray-400" />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {trackedSalesforceDeals.map((deal) => {
          const hasAnalysis = dealAnalyses[deal.id] && 
                            dealAnalyses[deal.id] !== 'Generating analysis...' && 
                            !dealAnalyses[deal.id].startsWith('Error');
          const isLoading = loadingDealAnalyses.has(deal.id);
          const lastGenerated = dealGenerationTimes[deal.id];
          const canRegenerate = !lastGenerated || (Date.now() - lastGenerated) >= 60000;

          return (
            <details key={deal.id} className="group">
              <summary className={`p-4 cursor-pointer rounded-lg border-2 transition-all list-none ${
                hasAnalysis
                  ? 'bg-green-50 dark:bg-green-900/30 border-green-300 dark:border-green-700/50'
                  : 'bg-gray-50 dark:bg-gray-900/20 border-gray-200 dark:border-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-800/50'
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <input
                      type="checkbox"
                      checked={selectedDeals.includes(deal.id)}
                      onChange={(e) => {
                        e.stopPropagation();
                        actions.toggleDealSelection(deal.id, deal.title, 'Salesforce');
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600 cursor-pointer"
                    />
                    
                    <div className="flex-1 min-w-0 pr-4">
                      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {deal.title}
                      </h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
                        {formatAmount(deal.metadata.amount)}, {deal.status}, {deal.priority || 'Low'}, {deal.metadata.close_date ? new Date(deal.metadata.close_date).toLocaleDateString() : 'No date'}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-center space-x-2 ml-4">
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        actions.analyzeDeal(deal.id, deal.title);
                      }}
                      disabled={isLoading || !canRegenerate}
                      className={`p-2 rounded-lg transition-colors ${
                        isLoading
                          ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                          : hasAnalysis
                          ? 'bg-green-100 text-green-600 hover:bg-green-200 dark:bg-green-900/50 dark:text-green-300'
                          : 'bg-blue-100 text-blue-600 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300'
                      }`}
                      title={hasAnalysis ? "Regenerate analysis" : "Generate AI analysis"}
                    >
                      {isLoading ? (
                        <Loader className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                    </button>
                    
                    <button
                      onClick={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (confirm(`Stop tracking "${deal.title}"?`)) {
                          // Call untrack action
                        }
                      }}
                      className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-900/50 dark:text-red-300 transition-colors"
                      title="Stop tracking this deal"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    
                    <ChevronRight className="w-5 h-5 text-gray-400 transition-transform group-open:rotate-90" />
                  </div>
                </div>
              </summary>
              
              <div className="p-4 mt-2 border-t border-gray-200 dark:border-gray-700 space-y-3">
                {hasAnalysis && (
                  <div className="p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-2">
                      AI Analysis:
                    </p>
                    <div 
                      className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed prose prose-sm dark:prose-invert max-w-none"
                      dangerouslySetInnerHTML={{ 
                        __html: dealAnalyses[deal.id]
                          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                          .replace(/\n/g, '<br/>')
                      }}
                    />
                    {lastGenerated && (
                      <p className="text-xs text-gray-400 mt-2">
                        Generated {new Date(lastGenerated).toLocaleTimeString()}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </div>
      
      {/* SYNC TO SALESFORCE BUTTON */}
      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700 space-y-2">
        <button
          onClick={() => actions.syncProgressToSalesforce()}
          disabled={syncingSalesforce || isExtractingTasks}
          className={`w-full flex items-center justify-center space-x-2 px-4 py-2 rounded-lg font-medium transition-colors ${
            syncingSalesforce || isExtractingTasks
              ? 'bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
              : 'bg-orange-600 hover:bg-orange-700 text-white'
          }`}
        >
          {syncingSalesforce || isExtractingTasks ? (
            <Loader className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          <span>
            {syncingSalesforce ? 'Syncing to Salesforce...' : isExtractingTasks ? 'Creating tasks...' : 'Sync Progress to Salesforce'}
          </span>
        </button>
        
        <button
          onClick={() => actions.extractTaskSuggestionsFromSummaries('salesforce')}
          disabled={isLoadingSuggestions || isExtractingTasks}
          className={`w-full flex items-center justify-center space-x-2 px-4 py-2 rounded-lg font-medium transition-colors ${
            isLoadingSuggestions || isExtractingTasks
              ? 'bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {isLoadingSuggestions ? (
            <Loader className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>
            {isLoadingSuggestions ? 'Loading Suggestions...' : 'Task Suggestions'}
          </span>
        </button>

        {salesforceSyncResults && (
          <div className="mt-2 text-xs text-center text-green-600 dark:text-green-400">
            ✓ Successfully synced {salesforceSyncResults.filter((i: any) => i.status === 'synced').length} deal(s)!
          </div>
        )}
        
        {createdTasksFromSummary.length > 0 && (
          <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg">
            <div className="text-sm font-semibold text-blue-700 dark:text-blue-300 mb-2">
              ✨ Tasks Created from AI Summaries
            </div>
            {createdTasksFromSummary.map((item, idx) => (
              <div key={idx} className="text-xs text-blue-600 dark:text-blue-400 mb-1">
                <span className="font-medium">{item.deal_name}</span> ({item.platform}): {item.tasks_created} tasks created
                {item.tasks_failed > 0 && <span className="text-red-600 dark:text-red-400 ml-1">({item.tasks_failed} failed)</span>}
              </div>
            ))}
          </div>
        )}
        
        {taskExtractionError && (
          <div className="mt-2 p-2 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded text-xs text-red-600 dark:text-red-400">
            ⚠️ {taskExtractionError}
          </div>
        )}
      </div>
    </div>
  );
};