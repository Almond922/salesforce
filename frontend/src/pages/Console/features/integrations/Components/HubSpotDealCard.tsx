import React from 'react';
import {
  User,
  DollarSign,
  Calendar,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Loader,
  XCircle,
  Plus
} from 'lucide-react';
import type { TrackedHubSpotDeal } from '../types';

interface HubSpotDealCardProps {
  deal: TrackedHubSpotDeal;
  progress: any;
  isExpanded: boolean;
  isSummarized: boolean;
  hasAnalysis: boolean;
  analysis: string;
  dealTasks: any[];
  isLoadingAnalysis: boolean;
  isLoadingTasks: boolean;
  trackedTaskAnalyses: Record<string, string>;
  loadingTrackedTasks: Set<string>;
  onToggle: (dealId: string, isOpen: boolean) => void;
  onAnalyze: (dealId: string, dealTitle: string) => void;
  onUntrack: (dealId: string) => void;
  onOpenTaskModal: (dealId: string) => void;
  onFetchTasks: (dealId: string) => void;
  onAnalyzeTask: (taskId: string, task: any) => void;
}

const HubSpotDealCard: React.FC<HubSpotDealCardProps> = ({
  deal,
  isExpanded,
  isSummarized,
  hasAnalysis,
  analysis,
  dealTasks,
  isLoadingAnalysis,
  isLoadingTasks,
  trackedTaskAnalyses,
  loadingTrackedTasks,
  onToggle,
  onAnalyze,
  onUntrack,
  onOpenTaskModal,
  onFetchTasks,
  onAnalyzeTask
}) => {

  return (
    <details
      className={`group rounded-lg border transition-all ${
        isSummarized
          ? 'border-green-500 bg-green-50 dark:bg-green-900/20'
          : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50'
      }`}
      open={isExpanded}
      onToggle={(e) => {
        const isOpen = (e.target as HTMLDetailsElement).open;
        onToggle(deal.id, isOpen);
        if (isOpen && !dealTasks) {
          onFetchTasks(deal.id);
        }
      }}
    >
      <summary className="p-3 cursor-pointer list-none hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="flex items-center space-x-3 mb-2">
              <span className="text-2xl">{deal.icon}</span>
              <div className="flex-1">
                <h4 className="font-semibold text-gray-800 dark:text-gray-200">
                  {deal.title}
                </h4>
                {/* OWNER NAME ROW - First metadata row */}
                <div className="flex items-center space-x-3 text-xs text-gray-600 dark:text-gray-400 mt-1">
                  <span className="flex items-center space-x-1">
                    <User className="w-3 h-3" />
                    <span>{deal.owner_name || deal.metadata?.owner_name || 'Unassigned'}</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center space-x-1">
                    <DollarSign className="w-3 h-3" />
                    <span>${parseFloat(String(deal.metadata?.amount || '0')).toLocaleString()}</span>
                  </span>
                  {deal.metadata?.close_date && (
                    <>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Calendar className="w-3 h-3" />
                        <span>{new Date(deal.metadata.close_date).toLocaleDateString()}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Expand/Collapse Button */}
          <button
            className="ml-4 px-3 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center space-x-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/50"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                <span>Expand</span>
              </>
            )}
          </button>
        </div>
      </summary>

      {/* Expanded Content */}
      <div className="p-4 pt-2 space-y-4 border-t border-gray-200 dark:border-gray-700">
        {/* Action Buttons Row */}
        <div className="flex items-center space-x-2">
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onAnalyze(deal.id, deal.title);
            }}
            disabled={isLoadingAnalysis}
            className="flex items-center space-x-2 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 shadow-sm"
          >
            {isLoadingAnalysis ? (
              <>
                <Loader className="w-4 h-4 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Analyze Deal</span>
              </>
            )}
          </button>

          {hasAnalysis && (
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenTaskModal(deal.id);
              }}
              className="flex items-center space-x-2 px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Tasks</span>
            </button>
          )}

          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onUntrack(deal.id);
            }}
            className="flex items-center space-x-2 px-3 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm ml-auto"
          >
            <XCircle className="w-4 h-4" />
            <span>Untrack</span>
          </button>
        </div>

        {/* AI Analysis Display */}
        {hasAnalysis && (
          <div className="p-4 bg-white dark:bg-gray-900 rounded-lg border border-green-200 dark:border-green-800 shadow-sm">
            <div className="flex items-center space-x-2 mb-3">
              <Sparkles className="w-5 h-5 text-green-500" />
              <h5 className="font-semibold text-gray-900 dark:text-gray-100">Deal Analysis</h5>
            </div>
            <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
              {analysis}
            </div>
          </div>
        )}

        {/* Associated Tasks Display */}
        {(() => {
          const hasTasks = dealTasks && dealTasks.length > 0;

          if (isLoadingTasks) {
            return (
              <div className="flex justify-center py-4">
                <Loader className="w-5 h-5 animate-spin text-blue-500" />
              </div>
            );
          }

          if (!hasTasks) {
            return (
              <div className="text-center py-4 text-gray-500 dark:text-gray-400 text-sm">
                No tasks associated with this deal
              </div>
            );
          }

          return (
            <div className="space-y-3">
              <h5 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
                <span>Associated Tasks ({dealTasks.length})</span>
              </h5>
              <div className="space-y-2">
                {dealTasks.map((task: any) => {
                  const isLoadingAnalysis = loadingTrackedTasks.has(task.task_id);
                  const hasTaskAnalysis = !!trackedTaskAnalyses[task.task_id];

                  return (
                    <div
                      key={task.task_id}
                      className="p-3 bg-gray-100 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-1">
                            {task.title}
                          </p>
                          <div className="flex items-center space-x-2 text-xs text-gray-600 dark:text-gray-400">
                            <span className={`px-2 py-0.5 rounded-full ${
                              task.status === 'COMPLETED'
                                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                                : 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                            }`}>
                              {task.status}
                            </span>
                            <span>•</span>
                            <span>{task.assignee_name || 'Unassigned'}</span>
                            <span>•</span>
                            <span className={task.priority === 'HIGH' ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                              {task.priority || 'Low'}
                            </span>
                            {task.due_date && (
                              <>
                                <span>•</span>
                                <span>{new Date(task.due_date).toLocaleDateString()}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            onAnalyzeTask(task.task_id, {
                              title: task.title,
                              description: task.description,
                              status: task.status,
                              project_name: "HubSpot Task"
                            });
                          }}
                          disabled={isLoadingAnalysis}
                          className={`ml-2 p-1.5 rounded-full transition-colors ${
                            isLoadingAnalysis
                              ? 'bg-gray-200 dark:bg-gray-700 cursor-not-allowed'
                              : 'bg-purple-100 dark:bg-purple-900/30 hover:bg-purple-200 dark:hover:bg-purple-900/50'
                          }`}
                          title="Analyze this task"
                        >
                          {isLoadingAnalysis ? (
                            <Loader className="w-4 h-4 animate-spin text-gray-500" />
                          ) : (
                            <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                          )}
                        </button>
                      </div>

                      {/* Task Analysis Display */}
                      {hasTaskAnalysis && (
                        <div className="mt-3 p-3 bg-blue-50 dark:bg-slate-800 rounded-lg border border-blue-200 dark:border-slate-700">
                          <p className="text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed">
                            {(() => {
                              const analysis = trackedTaskAnalyses[task.task_id] || '';
                              // Remove **Status:** and **Analysis:** prefixes for cleaner display
                              return analysis
                                .replace(/\*\*Status:\*\*[^\n]*\n?/gi, '')
                                .replace(/\*\*Analysis:\*\*/gi, '')
                                .trim();
                            })()}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
    </details>
  );
};

export default HubSpotDealCard;