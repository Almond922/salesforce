import React, { useState } from "react";
import { User, Eye, Loader } from "lucide-react";
import { ParticipantCard } from "../types";

interface ParticipantCardsProps {
  cards: ParticipantCard[];
  isDarkMode: boolean;
  formatTimeAgo: (timestamp: string) => string;
  onFetchDetails: (speaker: string, type: "buying-signals" | "concerns") => Promise<any>;
}

const EyeButton: React.FC<{
  onClick: () => void;
  isExpanded: boolean;
}> = ({ onClick, isExpanded }) => (
  <button
    onClick={onClick}
    className="p-1 hover:bg-gray-200 dark:hover:bg-gray-600 rounded transition-colors"
    title={isExpanded ? "Hide details" : "Show details"}
  >
    <Eye className={`w-3 h-3 ${isExpanded ? "text-blue-500" : "text-gray-400"}`} />
  </button>
);

export const ParticipantCards: React.FC<ParticipantCardsProps> = ({
  cards,
  isDarkMode,
  formatTimeAgo,
  onFetchDetails,
}) => {
  const [expandedBuyingSignals, setExpandedBuyingSignals] = useState<Set<string>>(new Set());
  const [expandedConcerns, setExpandedConcerns] = useState<Set<string>>(new Set());
  const [participantDetails, setParticipantDetails] = useState<Record<string, any>>({});
  const [loadingDetails, setLoadingDetails] = useState<Set<string>>(new Set());

  const toggleBuyingSignals = async (speaker: string) => {
    const newExpanded = new Set(expandedBuyingSignals);
    if (newExpanded.has(speaker)) {
      newExpanded.delete(speaker);
    } else {
      newExpanded.add(speaker);
      // Fetch details if not already loaded
      if (!participantDetails[speaker]?.buying_signals) {
        setLoadingDetails(new Set(loadingDetails).add(`${speaker}-signals`));
        const details = await onFetchDetails(speaker, "buying-signals");
        if (details) {
          setParticipantDetails(prev => ({
            ...prev,
            [speaker]: { ...prev[speaker], buying_signals: details.buying_signals || [] }
          }));
        }
        setLoadingDetails(prev => {
          const newSet = new Set(prev);
          newSet.delete(`${speaker}-signals`);
          return newSet;
        });
      }
    }
    setExpandedBuyingSignals(newExpanded);
  };

  const toggleConcerns = async (speaker: string) => {
    const newExpanded = new Set(expandedConcerns);
    if (newExpanded.has(speaker)) {
      newExpanded.delete(speaker);
    } else {
      newExpanded.add(speaker);
      // Fetch details if not already loaded
      if (!participantDetails[speaker]?.concerns) {
        setLoadingDetails(new Set(loadingDetails).add(`${speaker}-concerns`));
        const details = await onFetchDetails(speaker, "concerns");
        if (details) {
          setParticipantDetails(prev => ({
            ...prev,
            [speaker]: { ...prev[speaker], concerns: details.concerns || [] }
          }));
        }
        setLoadingDetails(prev => {
          const newSet = new Set(prev);
          newSet.delete(`${speaker}-concerns`);
          return newSet;
        });
      }
    }
    setExpandedConcerns(newExpanded);
  };

  if (cards.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-gray-700 dark:text-gray-300">
            Participant Sentiments
          </span>
        </div>
        <div className="text-center py-8">
          <User className="w-12 h-12 mx-auto mb-4 opacity-50 text-gray-400" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">
            No participants detected yet
          </p>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            Participants will appear here once the conversation starts
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="font-semibold text-gray-700 dark:text-gray-300">
          Participant Sentiments
        </span>
        <span className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded-full">
          {cards.length} participants
        </span>
      </div>

      <div className="space-y-3">
        {cards
          .filter(card => !card.speaker.toLowerCase().includes("spiked"))
          .sort((a, b) => b.speaking_percentage - a.speaking_percentage)
          .map((card) => (
            <div
              key={card.speaker}
              className={`p-3 rounded-lg border-l-4 ${
                card.status_color === "green"
                  ? "border-green-500 bg-green-50 dark:bg-green-900/20"
                  : card.status_color === "red"
                  ? "border-red-500 bg-red-50 dark:bg-red-900/20"
                  : "border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20"
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center space-x-2 mb-1">
                    <span className="font-bold text-sm text-gray-800 dark:text-gray-200">
                      {card.speaker}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        card.status_color === "green"
                          ? "bg-green-100 text-green-700 dark:bg-green-800/50 dark:text-green-300"
                          : card.status_color === "red"
                          ? "bg-red-100 text-red-700 dark:bg-red-800/50 dark:text-red-300"
                          : "bg-yellow-100 text-yellow-700 dark:bg-yellow-800/50 dark:text-yellow-300"
                      }`}
                    >
                      {card.status.toUpperCase()}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {card.role}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 dark:text-gray-400 mb-2">
                    <span>🗣️ {card.speaking_percentage.toFixed(1)}% speaking</span>
                    <span>⏱️ {formatTimeAgo(card.last_activity)}</span>
                    <div className="flex items-center space-x-1">
                      <span>📊 {card.buying_signals_count} buying signals</span>
                      {card.buying_signals_count > 0 && (
                        <EyeButton
                          onClick={() => toggleBuyingSignals(card.speaker)}
                          isExpanded={expandedBuyingSignals.has(card.speaker)}
                        />
                      )}
                    </div>
                    <div className="flex items-center space-x-1">
                      <span>⚠️ {card.concerns_count} concerns</span>
                      {card.concerns_count > 0 && (
                        <EyeButton
                          onClick={() => toggleConcerns(card.speaker)}
                          isExpanded={expandedConcerns.has(card.speaker)}
                        />
                      )}
                    </div>
                  </div>

                  {/* Expanded Buying Signals */}
                  {expandedBuyingSignals.has(card.speaker) && (
                    <div className="mb-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg text-xs">
                      <p className="font-semibold text-blue-600 dark:text-blue-400 mb-2">
                        Buying Signals:
                      </p>
                      {loadingDetails.has(`${card.speaker}-signals`) ? (
                        <div className="flex items-center space-x-2">
                          <Loader className="w-4 h-4 animate-spin" />
                          <span className="text-gray-500">Loading details...</span>
                        </div>
                      ) : participantDetails[card.speaker]?.buying_signals ? (
                        participantDetails[card.speaker].buying_signals.length > 0 ? (
                          participantDetails[card.speaker].buying_signals.map((signal: any, index: number) => (
                            <div key={index} className="mb-2 p-2 bg-white dark:bg-blue-800/30 rounded border-l-2 border-blue-400">
                              <div className="font-medium text-blue-700 dark:text-blue-300">
                                "{signal.phrase}"
                              </div>
                              <div className="text-gray-600 dark:text-gray-400 mt-1">
                                Type: {signal.signal_type} • Points: {signal.points} • {new Date(signal.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          ))
                        ) : (
                          <span className="text-gray-500">No buying signals detected yet</span>
                        )
                      ) : (
                        <div className="flex items-center space-x-2">
                          <Loader className="w-4 h-4 animate-spin" />
                          <span className="text-gray-500">Loading details...</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expanded Concerns */}
                  {expandedConcerns.has(card.speaker) && (
                    <div className="mb-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg text-xs">
                      <p className="font-semibold text-red-600 dark:text-red-400 mb-2">
                        Concerns:
                      </p>
                      {loadingDetails.has(`${card.speaker}-concerns`) ? (
                        <div className="flex items-center space-x-2">
                          <Loader className="w-4 h-4 animate-spin" />
                          <span className="text-gray-500">Loading details...</span>
                        </div>
                      ) : participantDetails[card.speaker]?.concerns ? (
                        participantDetails[card.speaker].concerns.length > 0 ? (
                          participantDetails[card.speaker].concerns.map((concern: any, index: number) => (
                            <div key={index} className="mb-2 p-2 bg-white dark:bg-red-800/30 rounded border-l-2 border-red-400">
                              <div className="font-medium text-red-700 dark:text-red-300">
                                "{concern.phrase}"
                              </div>
                              <div className="text-gray-600 dark:text-gray-400 mt-1">
                                Context: {concern.context} • {new Date(concern.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          ))
                        ) : (
                          <span className="text-gray-500">No concerns detected yet</span>
                        )
                      ) : (
                        <div className="flex items-center space-x-2">
                          <Loader className="w-4 h-4 animate-spin" />
                          <span className="text-gray-500">Loading details...</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Action Needed */}
                  {card.action_needed && (
                    <div className="mt-2 p-2 bg-purple-50 dark:bg-purple-900/20 rounded border-l-2 border-purple-400">
                      <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 mb-1">
                        🎯 Action Needed:
                      </p>
                      <p className="text-xs text-purple-700 dark:text-purple-300">
                        {card.action_needed}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
};