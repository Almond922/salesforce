import React from 'react';
import {
  User,
  Flag,
  Calendar,
  ChevronUp,
  ChevronDown,
  Brain,
  Loader,
  XCircle,
  Plus} from 'lucide-react';
import type { TrackedJiraTask } from '../types';

interface JiraTaskCardProps {
  task: TrackedJiraTask;
  progress: any;
  isExpanded: boolean;
  isSummarized: boolean;
  hasAnalysis: boolean;
  analysis: string;
  subtasks: any[];
  isLoadingAnalysis: boolean;
  isLoadingSubtasks: boolean;
  onToggle: (taskId: string, isOpen: boolean) => void;
  onAnalyze: (taskId: string, taskTitle: string) => void;
  onUntrack: (taskId: string) => void;
  onOpenTaskModal: (taskId: string) => void;
  onFetchSubtasks: (taskId: string) => void;
}

const JiraTaskCard: React.FC<JiraTaskCardProps> = ({
  task,
  isExpanded,
  isSummarized,
  hasAnalysis,
  analysis,
  subtasks,
  isLoadingAnalysis,
  isLoadingSubtasks,
  onToggle,
  onAnalyze,
  onUntrack,
  onOpenTaskModal,
  onFetchSubtasks
}) => {

  // Priority color helper
  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'highest':
      case 'high':
        return 'text-red-500';
      case 'medium':
        return 'text-yellow-500';
      case 'low':
      case 'lowest':
        return 'text-green-500';
      default:
        return 'text-gray-500';
    }
  };

  return (
    <details
      className={`group rounded-lg border transition-all ${
        isSummarized
          ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
          : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50'
      }`}
      open={isExpanded}
      onToggle={(e) => {
        const isOpen = (e.target as HTMLDetailsElement).open;
        onToggle(task.id, isOpen);
        if (isOpen && subtasks.length === 0) {
          onFetchSubtasks(task.id);
        }
      }}
    >
      <summary className="p-3 cursor-pointer list-none hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="flex items-center space-x-3 mb-2">
              <span className="text-2xl">{task.icon}</span>
              <div className="flex-1">
                <h4 className="font-semibold text-gray-800 dark:text-gray-200">
                  {task.title}
                </h4>
                {/* Metadata Row */}
                <div className="flex items-center space-x-3 text-xs text-gray-600 dark:text-gray-400 mt-1">
                  <span className="flex items-center space-x-1">
                    <span className="font-mono bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded uppercase font-bold">
                      {task.metadata?.project_key || task.id}
                    </span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center space-x-1">
                    <User className="w-3 h-3" />
                    <span>{task.metadata?.assignee || 'Unassigned'}</span>
                  </span>
                  <span>•</span>
                  <span className={`flex items-center space-x-1 font-medium ${getPriorityColor(task.metadata?.priority || 'Medium')}`}>
                    <Flag className="w-3 h-3" />
                    <span>{task.metadata?.priority || 'Medium'}</span>
                  </span>
                  {task.metadata?.due_date && (
                    <>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Calendar className="w-3 h-3" />
                        <span>{new Date(task.metadata.due_date).toLocaleDateString()}</span>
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
              onAnalyze(task.id, task.title);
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
                <Brain className="w-4 h-4" />
                <span>Analyze Task</span>
              </>
            )}
          </button>

          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onUntrack(task.id);
            }}
            className="flex items-center space-x-2 px-3 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm ml-auto"
          >
            <XCircle className="w-4 h-4" />
            <span>Untrack</span>
          </button>
        </div>

        {/* AI Analysis Display */}
        {hasAnalysis && (
          <div className="space-y-3">
            <div className="p-4 bg-white dark:bg-gray-900 rounded-lg border border-blue-200 dark:border-blue-800 shadow-sm">
              <div className="flex items-center space-x-2 mb-3">
                <Brain className="w-5 h-5 text-blue-500" />
                <h5 className="font-semibold text-gray-900 dark:text-gray-100">AI Analysis</h5>
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                {analysis}
              </div>
            </div>

            {/* Create Tasks Button - Prominently displayed below analysis */}
            <div className="p-4 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 rounded-lg border-2 border-green-300 dark:border-green-700 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
                    <Plus className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      Create New Tasks from Next Steps
                    </p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      Generate Jira tasks from the AI analysis above
                    </p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onOpenTaskModal(task.id);
                  }}
                  className="flex items-center space-x-2 px-5 py-2.5 text-sm font-semibold bg-green-600 text-white rounded-lg hover:bg-green-700 transition-all hover:scale-105 shadow-lg"
                >
                  <Plus className="w-5 h-5" />
                  <span>Create Tasks</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Subtasks Display */}
        {subtasks.length > 0 && (
          <div className="pt-3 border-t border-gray-200 dark:border-gray-700">
            <h5 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center space-x-2">
              <span>Subtasks ({subtasks.length})</span>
            </h5>
            <div className="space-y-2">
              {subtasks.map((subtask: any) => (
                <div key={subtask.task_key} className="p-3 bg-gray-100 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded uppercase font-bold">
                      {subtask.task_key}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-300">
                      {subtask.status}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-1">
                    {subtask.title}
                  </p>
                  <div className="flex items-center space-x-3 text-xs text-gray-600 dark:text-gray-400">
                    <span>👤 {subtask.assignee}</span>
                    <span className={getPriorityColor(subtask.priority)}>
                      🏴 {subtask.priority}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isLoadingSubtasks && (
          <div className="flex justify-center py-4">
            <Loader className="w-5 h-5 animate-spin text-blue-500" />
          </div>
        )}
      </div>
    </details>
  );
};

export default JiraTaskCard;