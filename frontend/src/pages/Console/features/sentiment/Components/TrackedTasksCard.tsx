import React, { useState } from "react";
import { Hash, ChevronDown, ChevronUp } from "lucide-react";
import { TrackedTaskProgress } from "../types";

interface TrackedTasksCardProps {
  tasks: TrackedTaskProgress[];
  isDarkMode: boolean;
}

export const TrackedTasksCard: React.FC<TrackedTasksCardProps> = ({
  tasks,
  isDarkMode,
}) => {
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());

  const toggleTask = (taskKey: string) => {
    const newExpanded = new Set(expandedTasks);
    if (newExpanded.has(taskKey)) {
      newExpanded.delete(taskKey);
    } else {
      newExpanded.add(taskKey);
    }
    setExpandedTasks(newExpanded);
  };

  if (tasks.length === 0) {
    return null;
  }

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <Hash className="w-5 h-5 text-blue-500" />
          <span>Tracked Jira Tasks</span>
        </span>
        <span className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded-full">
          {tasks.length} tasks
        </span>
      </div>

      <div className="space-y-3">
        {tasks.map((taskProgress) => {
          const isExpanded = expandedTasks.has(taskProgress.task.task_key);

          return (
            <div
              key={taskProgress.task.task_key}
              className={`p-3 rounded-lg border ${
                taskProgress.is_achieved
                  ? "border-green-500 bg-green-50 dark:bg-green-900/20"
                  : "border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/30"
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center space-x-2 mb-2">
                    <span className="text-xs font-mono px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">
                      {taskProgress.task.task_key}
                    </span>
                    <span className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                      {taskProgress.task.title}
                    </span>
                  </div>

                  {/* Task Details */}
                  <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 dark:text-gray-400 mb-2">
                    <span>
                      📁 Project: {taskProgress.task.project_name}
                    </span>
                    <span>
                      👤 Assignee: {taskProgress.task.assignee || "Unassigned"}
                    </span>
                    <span>
                      📊 Status: {taskProgress.task.status}
                    </span>
                    {taskProgress.task.due_date && (
                      <span>
                        📅 Due: {new Date(taskProgress.task.due_date).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  {/* Progress Bar */}
                  <div className="mb-2">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-gray-600 dark:text-gray-400">
                        Achievement: {taskProgress.achievement_percentage}%
                      </span>
                      <span
                        className={`font-medium ${
                          taskProgress.is_achieved
                            ? "text-green-600 dark:text-green-400"
                            : "text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {taskProgress.is_achieved ? "✅ Achieved" : "⏳ In Progress"}
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full transition-all duration-300 ${
                          taskProgress.is_achieved
                            ? "bg-green-500"
                            : "bg-blue-500"
                        }`}
                        style={{ width: `${taskProgress.achievement_percentage}%` }}
                      />
                    </div>
                  </div>

                  {/* Evidence Count */}
                  {taskProgress.evidences.length > 0 && (
                    <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                      <span>
                        {taskProgress.evidences.length} evidence{taskProgress.evidences.length !== 1 ? 's' : ''} found
                      </span>
                      <button
                        onClick={() => toggleTask(taskProgress.task.task_key)}
                        className="flex items-center space-x-1 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                      >
                        <span>{isExpanded ? "Hide" : "Show"} Evidence</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  )}

                  {/* Expanded Evidence */}
                  {isExpanded && taskProgress.evidences.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {taskProgress.evidences.map((evidence, idx) => (
                        <div
                          key={idx}
                          className="p-2 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-600 text-xs"
                        >
                          <div className="font-medium text-gray-700 dark:text-gray-300 mb-1">
                            "{evidence.text}"
                          </div>
                          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
                            <span>
                              Speaker: <span className="font-medium">{evidence.primary_speaker}</span>
                            </span>
                            <span>
                              Relevance: {(evidence.relevance_score * 100).toFixed(0)}%
                            </span>
                          </div>
                          <div className="text-gray-400 dark:text-gray-500 mt-1">
                            {new Date(evidence.timestamp).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Task Description */}
                  {taskProgress.task.description && (
                    <div className="mt-2 p-2 bg-blue-50 dark:bg-blue-900/20 rounded text-xs">
                      <p className="font-semibold text-blue-600 dark:text-blue-400 mb-1">
                        📝 Description:
                      </p>
                      <p className="text-blue-700 dark:text-blue-300">
                        {taskProgress.task.description}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};