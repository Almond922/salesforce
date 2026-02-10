import React from "react";
import { CheckCircle, Circle, AlertTriangle, TrendingUp, Target } from "lucide-react";
import { SentimentData, MedpicCategory } from "../types";
import { MEDPIC_CATEGORIES } from "../constants";

interface AnalysisViewProps {
  data: SentimentData;
}

export const AnalysisView: React.FC<AnalysisViewProps> = ({ data }) => {
  const { medpic_progress, buying_signals, critical_alerts } = data;

  return (
    <div className="h-full overflow-y-auto space-y-6 pr-2 p-1">
      
      {/* Critical Alerts */}
      {critical_alerts.length > 0 && (
        <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-4 border border-red-100 dark:border-red-900/30">
          <h3 className="text-sm font-semibold text-red-800 dark:text-red-300 flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4" />
            Critical Alerts
          </h3>
          <div className="space-y-2">
            {critical_alerts.map((alert) => (
              <div key={alert.id} className="text-sm text-red-700 dark:text-red-400 bg-white dark:bg-gray-800 p-2 rounded shadow-sm">
                "{alert.phrase}"
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Buying Signals */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border dark:border-gray-700 shadow-sm">
          <div className="text-sm text-gray-500 mb-1">Signal Score</div>
          <div className="text-2xl font-bold text-green-600 dark:text-green-400 flex items-center gap-2">
            {buying_signals.total_score}
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border dark:border-gray-700 shadow-sm">
           <div className="text-sm text-gray-500 mb-1">Trend</div>
           <div className="text-lg font-medium capitalize text-blue-600">
             {buying_signals.trend}
           </div>
        </div>
      </div>

      {/* MEDPIC Status */}
      <div className="space-y-4">
        <h3 className="font-semibold text-gray-800 dark:text-white flex items-center gap-2">
          <Target className="w-4 h-4 text-purple-500" />
          MEDPIC Qualification
        </h3>
        
        <div className="space-y-3">
          {Object.entries(MEDPIC_CATEGORIES).map(([key, label]) => {
            const metric = medpic_progress[key as keyof typeof medpic_progress] as MedpicCategory;
            if (!metric) return null;

            return (
              <div key={key} className="bg-white dark:bg-gray-800 p-3 rounded-lg border dark:border-gray-700">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-200">{label}</span>
                  {metric.discussed ? (
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  ) : (
                    <Circle className="w-4 h-4 text-gray-300 dark:text-gray-600" />
                  )}
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-1.5">
                  <div 
                    className="bg-purple-500 h-1.5 rounded-full transition-all duration-500"
                    style={{ width: `${metric.percentage_of_meeting || 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};