import React from 'react';
import { 
  Activity, 
  AlertCircle, 
  Users, 
  TrendingUp, 
  Heart,
  Target 
} from 'lucide-react';
import { useSentimentAnalysis } from './hooks/useSentimentAnalysis';

interface SentimentFeatureProps {
  session: any;
  botId: string | null;
  isBotRunning: boolean;
  transcript: any[];
}

const SentimentFeature: React.FC<SentimentFeatureProps> = ({
  session,
  botId,
  isBotRunning,
  transcript
}) => {
  const {
    sentimentData,
    isLoading,
    error,
    selectedParticipant,
    setSelectedParticipant,
    participantDetails,
    loadingParticipantDetails,
    analyzingCategory,
    categoryAnalyses,
    acknowledgingAlert,
    acknowledgeAlert,
    fetchParticipant,
    analyzeMedpic,
    navigateMedpic,
    resetSentiment
  } = useSentimentAnalysis({ session, botId, isBotRunning, transcript });

  if (!isBotRunning) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="text-center">
          <Activity className="w-16 h-16 mx-auto mb-4 text-gray-400" />
          <h3 className="text-xl font-semibold text-gray-700 dark:text-gray-300 mb-2">
            No Active Meeting
          </h3>
          <p className="text-gray-500 dark:text-gray-400">
            Start a meeting to see real-time sentiment analysis
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-gray-900 overflow-hidden">
      {/* Header */}
      <div className="flex-none p-6 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
              <Activity className="w-6 h-6 text-purple-600 dark:text-purple-500" />
              Sentiment Analysis
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 ml-9">
              Real-time insights, buying signals, and conversation health
            </p>
          </div>
          
          <button
            onClick={resetSentiment}
            className="px-4 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
          >
            Reset Analysis
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-6 mb-4 p-4 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
          <p className="text-sm text-red-800 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="flex-1 min-h-0 p-6 pt-2">
        <div className="h-full grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          
          {/* Critical Alerts */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Critical Alerts
              </h3>
              <span className="ml-auto bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-400 text-xs font-medium px-2 py-1 rounded-full">
                {sentimentData.critical_alerts.filter(a => !a.acknowledged).length}
              </span>
            </div>
            
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {sentimentData.critical_alerts.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-8">
                  No alerts yet
                </p>
              ) : (
                sentimentData.critical_alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`p-3 rounded-lg border ${
                      alert.acknowledged 
                        ? 'bg-gray-50 dark:bg-gray-700/30 border-gray-200 dark:border-gray-600' 
                        : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
                    }`}
                  >
                    <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">
                      {alert.phrase}
                    </p>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">
                      {alert.speaker} • {alert.context}
                    </p>
                    {!alert.acknowledged && (
                      <button
                        onClick={() => acknowledgeAlert(alert.id)}
                        disabled={acknowledgingAlert === alert.id}
                        className="text-xs text-red-600 dark:text-red-400 hover:underline"
                      >
                        {acknowledgingAlert === alert.id ? 'Acknowledging...' : 'Acknowledge'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Participant Cards */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-5 h-5 text-blue-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Participants
              </h3>
              <span className="ml-auto bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400 text-xs font-medium px-2 py-1 rounded-full">
                {sentimentData.participant_cards.length}
              </span>
            </div>
            
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {sentimentData.participant_cards.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-8">
                  No participants detected yet
                </p>
              ) : (
                sentimentData.participant_cards.map((participant) => (
                  <div
                    key={participant.speaker}
                    className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-600 transition-colors cursor-pointer"
                    onClick={() => fetchParticipant(participant.speaker, 'buying-signals')}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        {participant.speaker}
                      </p>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {participant.speaking_percentage.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      {participant.role} • {participant.status}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Buying Signals */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-5 h-5 text-green-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Buying Signals
              </h3>
              <span className="ml-auto bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400 text-xs font-medium px-2 py-1 rounded-full">
                {sentimentData.buying_signals.signal_count}
              </span>
            </div>
            
            <div className="mb-4">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-gray-900 dark:text-white">
                  {sentimentData.buying_signals.total_score}
                </span>
                <span className="text-sm text-gray-500 dark:text-gray-400">points</span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Trend: {sentimentData.buying_signals.trend}
              </p>
            </div>
            
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {sentimentData.buying_signals.recent_signals.map((signal, idx) => (
                <div
                  key={idx}
                  className="p-2 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800"
                >
                  <p className="text-xs font-medium text-gray-900 dark:text-white">
                    {signal.phrase}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {signal.speaker} • {signal.signal_type}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Conversation Health */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <Heart className="w-5 h-5 text-pink-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Conversation Health
              </h3>
            </div>
            
            <div className="mb-4">
              <div className="flex items-center gap-3 mb-2">
                <div className="flex-1 bg-gray-200 dark:bg-gray-700 rounded-full h-3">
                  <div
                    className={`h-3 rounded-full transition-all ${
                      sentimentData.conversation_health.health_status === 'healthy'
                        ? 'bg-green-500'
                        : sentimentData.conversation_health.health_status === 'concerning'
                        ? 'bg-red-500'
                        : 'bg-gray-400'
                    }`}
                    style={{ width: `${sentimentData.conversation_health.overall_score}%` }}
                  />
                </div>
                <span className="text-sm font-medium text-gray-900 dark:text-white">
                  {sentimentData.conversation_health.overall_score.toFixed(0)}%
                </span>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Status: {sentimentData.conversation_health.health_status}
              </p>
            </div>
            
            <div className="space-y-3">
              {sentimentData.conversation_health.positive_indicators.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-green-600 dark:text-green-400 mb-1">
                    ✓ Positive Indicators
                  </p>
                  <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-1 ml-4">
                    {sentimentData.conversation_health.positive_indicators.map((indicator, idx) => (
                      <li key={idx}>• {indicator}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              {sentimentData.conversation_health.risk_factors.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 mb-1">
                    ⚠ Risk Factors
                  </p>
                  <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-1 ml-4">
                    {sentimentData.conversation_health.risk_factors.map((risk, idx) => (
                      <li key={idx}>• {risk}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* MEDPIC Progress */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6 col-span-1 lg:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <Target className="w-5 h-5 text-purple-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                MEDPIC Qualification
              </h3>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {Object.entries(sentimentData.medpic_progress).map(([key, value]) => {
                if (typeof value !== 'object' || !('discussed' in value)) return null;
                
                return (
                  <div
                    key={key}
                    className={`p-3 rounded-lg border ${
                      value.discussed
                        ? 'bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800'
                        : 'bg-gray-50 dark:bg-gray-700/30 border-gray-200 dark:border-gray-600'
                    }`}
                  >
                    <p className="text-xs font-medium text-gray-900 dark:text-white mb-1 capitalize">
                      {key.replace('_', ' ')}
                    </p>
                    <p className="text-lg font-bold text-purple-600 dark:text-purple-400">
                      {value.percentage_of_meeting.toFixed(0)}%
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {value.discussed ? '✓ Discussed' : 'Not yet'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default SentimentFeature;
