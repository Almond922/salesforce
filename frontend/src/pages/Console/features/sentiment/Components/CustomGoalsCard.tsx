import React, { useState } from "react";
import { Target, ChevronDown, ChevronUp } from "lucide-react";
import { CustomGoalProgress } from "../types";

interface CustomGoalsCardProps {
  goals: CustomGoalProgress[];
  isDarkMode: boolean;
}

export const CustomGoalsCard: React.FC<CustomGoalsCardProps> = ({
  goals,
  isDarkMode,
}) => {
  const [expandedGoals, setExpandedGoals] = useState<Set<string>>(new Set());

  const toggleGoal = (goalId: string) => {
    const newExpanded = new Set(expandedGoals);
    if (newExpanded.has(goalId)) {
      newExpanded.delete(goalId);
    } else {
      newExpanded.add(goalId);
    }
    setExpandedGoals(newExpanded);
  };

  if (goals.length === 0) {
    return null;
  }

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <Target className="w-5 h-5 text-purple-500" />
          <span>Custom Goals</span>
        </span>
        <span className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded-full">
          {goals.length} goals
        </span>
      </div>

      <div className="space-y-3">
        {goals.map((goalProgress) => {
          const isExpanded = expandedGoals.has(goalProgress.goal.id);
          const currentEvidence = goalProgress.evidences[goalProgress.current_evidence_index];

          return (
            <div
              key={goalProgress.goal.id}
              className={`p-3 rounded-lg border ${
                goalProgress.is_achieved
                  ? "border-green-500 bg-green-50 dark:bg-green-900/20"
                  : "border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/30"
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center space-x-2 mb-2">
                    {goalProgress.goal.emoji_icon && (
                      <span className="text-lg">{goalProgress.goal.emoji_icon}</span>
                    )}
                    <span className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                      {goalProgress.goal.goal_description}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="mb-2">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-gray-600 dark:text-gray-400">
                        Progress: {goalProgress.achievement_percentage}%
                      </span>
                      <span
                        className={`font-medium ${
                          goalProgress.is_achieved
                            ? "text-green-600 dark:text-green-400"
                            : "text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {goalProgress.is_achieved ? "✅ Achieved" : "⏳ In Progress"}
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full transition-all duration-300 ${
                          goalProgress.is_achieved
                            ? "bg-green-500"
                            : "bg-blue-500"
                        }`}
                        style={{ width: `${goalProgress.achievement_percentage}%` }}
                      />
                    </div>
                  </div>

                  {/* Evidence Count */}
                  {goalProgress.evidences.length > 0 && (
                    <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                      <span>
                        {goalProgress.evidences.length} evidence{goalProgress.evidences.length !== 1 ? 's' : ''} found
                      </span>
                      <button
                        onClick={() => toggleGoal(goalProgress.goal.id)}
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
                  {isExpanded && goalProgress.evidences.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {goalProgress.evidences.map((evidence, idx) => (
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
                              Match: {(evidence.match_score * 100).toFixed(0)}%
                            </span>
                          </div>
                          <div className="text-gray-400 dark:text-gray-500 mt-1">
                            {new Date(evidence.timestamp).toLocaleString()}
                          </div>
                        </div>
                      ))}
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