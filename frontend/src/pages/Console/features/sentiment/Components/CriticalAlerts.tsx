import React from "react";
import { AlertTriangle, X } from "lucide-react";
import { CriticalAlert } from "../types";

interface CriticalAlertsProps {
  alerts: CriticalAlert[];
  onAcknowledge: (alertId: string) => void;
  isDarkMode: boolean;
  formatTimeAgo: (timestamp: string) => string;
}

export const CriticalAlerts: React.FC<CriticalAlertsProps> = ({
  alerts,
  onAcknowledge,
  isDarkMode,
  formatTimeAgo,
}) => {
  if (alerts.length === 0) return null;

  return (
    <div className="space-y-4">
      <h4
        className={`text-base font-semibold mb-3 flex items-center space-x-2 ${
          isDarkMode ? "text-red-400" : "text-red-600"
        }`}
      >
        <AlertTriangle className="w-5 h-5" />
        <span>Critical Alerts</span>
        <span className="text-xs bg-red-500 text-white px-2 py-1 rounded-full">
          {alerts.length}
        </span>
      </h4>
      
      <div className="space-y-3">
        {alerts.map((alert) => (
          <div
            key={alert.id}
            className={`p-4 rounded-xl border-l-4 shadow-md transition-all duration-300 ${
              alert.severity === "negative_high"
                ? "border-red-500 bg-red-50 dark:bg-red-900/20 animate-pulse"
                : alert.alert_type === "positive"
                ? "border-green-500 bg-green-50 dark:bg-green-900/20"
                : "border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20"
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center space-x-2 mb-2">
                  <span
                    className={`text-xs font-bold px-2 py-1 rounded-full ${
                      alert.severity === "negative_high"
                        ? "bg-red-500 text-white"
                        : alert.alert_type === "positive"
                        ? "bg-green-500 text-white"
                        : "bg-yellow-500 text-white"
                    }`}
                  >
                    {alert.severity.replace("_", " ").toUpperCase()}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {formatTimeAgo(alert.timestamp)}
                  </span>
                </div>
                
                <p
                  className={`font-bold text-sm mb-2 ${
                    alert.severity === "negative_high"
                      ? "text-red-700 dark:text-red-300"
                      : alert.alert_type === "positive"
                      ? "text-green-700 dark:text-green-300"
                      : "text-yellow-700 dark:text-yellow-300"
                  }`}
                >
                  "{alert.phrase}"
                </p>
                
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                  Speaker: <span className="font-medium">{alert.speaker}</span>
                </p>
                
                <p className="text-xs text-gray-600 dark:text-gray-300 mb-3 italic">
                  "{alert.context}"
                </p>
                
                {alert.suggestion && (
                  <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                      💡 Suggestion:
                    </p>
                    <p className="text-xs text-gray-700 dark:text-gray-300 mt-1">
                      {alert.suggestion}
                    </p>
                  </div>
                )}
              </div>
              
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onAcknowledge(alert.id);
                }}
                className={`ml-2 p-2 rounded-full transition-all duration-200 hover:scale-110 ${
                  isDarkMode
                    ? "hover:bg-slate-600/50 text-slate-400 hover:text-white"
                    : "hover:bg-slate-200 text-slate-500 hover:text-slate-700"
                }`}
                title="Dismiss Alert"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};