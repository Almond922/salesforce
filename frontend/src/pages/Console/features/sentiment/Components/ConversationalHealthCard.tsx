import React from "react";
import { Activity, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { ConversationHealth } from "../types";

interface ConversationHealthCardProps {
  health: ConversationHealth;
  isDarkMode: boolean;
}

export const ConversationHealthCard: React.FC<ConversationHealthCardProps> = ({
  health,
  isDarkMode,
}) => {
  const getHealthColor = (status: string) => {
    switch (status) {
      case "healthy":
        return "text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800";
      case "concerning":
        return "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800";
      default:
        return "text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800";
    }
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case "improving":
        return <TrendingUp className="w-4 h-4 text-green-500" />;
      case "declining":
        return <TrendingDown className="w-4 h-4 text-red-500" />;
      default:
        return <Minus className="w-4 h-4 text-gray-500" />;
    }
  };

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <Activity className="w-5 h-5" />
          <span>Conversation Health</span>
        </span>
        <div className="flex items-center space-x-2">
          {getTrendIcon(health.trend)}
          <span className="text-xs text-gray-500 dark:text-gray-400 capitalize">
            {health.trend}
          </span>
        </div>
      </div>

      {/* Health Score */}
      <div className={`p-4 rounded-lg border ${getHealthColor(health.health_status)} mb-4`}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-3xl font-bold">
              {health.overall_score.toFixed(0)}%
            </div>
            <div className="text-sm font-medium capitalize mt-1">
              {health.health_status}
            </div>
          </div>
          <div className="text-5xl">
            {health.health_status === "healthy"
              ? "💚"
              : health.health_status === "concerning"
              ? "❤️‍🩹"
              : "💛"}
          </div>
        </div>
      </div>

      {/* Recommendation */}
      {health.recommendation && (
        <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1">
            💡 Recommendation:
          </p>
          <p className="text-sm text-blue-700 dark:text-blue-300">
            {health.recommendation}
          </p>
        </div>
      )}

      {/* Risk Factors */}
      {health.risk_factors.length > 0 && (
        <div className="mb-3">
          <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-2">
            ⚠️ Risk Factors:
          </p>
          <ul className="space-y-1">
            {health.risk_factors.map((risk, index) => (
              <li
                key={index}
                className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded"
              >
                • {risk}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Positive Indicators */}
      {health.positive_indicators.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-green-600 dark:text-green-400 mb-2">
            ✅ Positive Indicators:
          </p>
          <ul className="space-y-1">
            {health.positive_indicators.map((indicator, index) => (
              <li
                key={index}
                className="text-xs text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-900/20 px-2 py-1 rounded"
              >
                • {indicator}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};