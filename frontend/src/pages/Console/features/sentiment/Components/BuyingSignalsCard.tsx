import React from "react";
import { TrendingUp } from "lucide-react";
import { BuyingSignalsData } from "../types";

interface BuyingSignalsCardProps {
  buyingSignals: BuyingSignalsData;
  isDarkMode: boolean;
  llmSummary?: string;
  generationTime?: string;
}

const getSignalTypeIcon = (type: string): string => {
  const icons: Record<string, string> = {
    budget_mentioned: "💰",
    timeline_discussed: "📅",
    decision_maker_identified: "👤",
    implementation_interest: "🔧",
    feature_request: "✨",
    pricing_inquiry: "💵",
    competitor_comparison: "⚔️",
    urgency_expressed: "⚡",
    positive_feedback: "👍",
    commitment_language: "🤝",
  };
  return icons[type] || "📊";
};

export const BuyingSignalsCard: React.FC<BuyingSignalsCardProps> = ({
  buyingSignals,
  isDarkMode,
  llmSummary,
  generationTime,
}) => {
  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <TrendingUp className="w-5 h-5 text-green-500" />
          <span>Buying Signals Detected</span>
        </span>
        <span
          className={`text-xs px-2 py-1 rounded-full font-medium ${
            buyingSignals.trend === "increasing"
              ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
              : buyingSignals.trend === "decreasing"
              ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
              : "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300"
          }`}
        >
          {buyingSignals.trend.toUpperCase()}
        </span>
      </div>

      {/* Score Display */}
      <div className="mb-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="text-center p-3 bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 rounded-lg border border-green-200 dark:border-green-800">
            <div className="text-2xl font-bold text-green-600 dark:text-green-400">
              {buyingSignals.total_score} points
            </div>
            <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">
              {buyingSignals.signal_count} signals detected
            </div>
          </div>
          <div className="flex items-center justify-center">
            <div className="text-center">
              <div className="text-4xl mb-1">
                {buyingSignals.trend === "increasing"
                  ? "📈"
                  : buyingSignals.trend === "decreasing"
                  ? "📉"
                  : "➡️"}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Trend: {buyingSignals.trend}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LLM Summary */}
      {llmSummary && (
        <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-2">
            📊 AI Analysis:
          </p>
          <p className="text-sm text-blue-700 dark:text-blue-300 leading-relaxed">
            {llmSummary}
          </p>
          {generationTime && (
            <p className="text-xs text-gray-400 mt-2">
              Generated {new Date(generationTime).toLocaleTimeString()}
            </p>
          )}
        </div>
      )}

      {/* Signal Types Breakdown */}
      {Object.keys(buyingSignals.signals_by_type).length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-gray-200 dark:border-gray-700 pt-3">
          {Object.entries(buyingSignals.signals_by_type).map(([type, points]) => (
            <div
              key={type}
              className="flex justify-between text-sm items-center"
            >
              <span className="flex items-center text-gray-600 dark:text-gray-300">
                {getSignalTypeIcon(type)} {type.replace("_", " ").toUpperCase()}
              </span>
              <span className="font-medium text-gray-800 dark:text-gray-200">
                {points} pts
              </span>
            </div>
          ))}
        </div>
      )}

      {buyingSignals.signal_count === 0 && (
        <div className="text-center py-4 text-gray-500 dark:text-gray-400 text-sm">
          No buying signals detected yet
        </div>
      )}
    </div>
  );
};