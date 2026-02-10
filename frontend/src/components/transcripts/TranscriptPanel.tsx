import React, { useMemo } from "react";
import {
  Headphones,
  Activity,
  Sparkles,
  Mic,
} from "lucide-react";

interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  language: string;
  created_at: string;
  speaker: string | null;
  absolute_start_time: string;
  absolute_end_time: string;
}

interface TranscriptPanelProps {
  isDarkMode: boolean;
  transcript: TranscriptSegment[];
  totalTranscriptCount: number;
  isTranscribing: boolean;
  interimTranscript: string;
  isHotMicActive: boolean;
  isTyping: boolean;
  mutedSpeakers: string[];
  transcriptEndRef: React.RefObject<HTMLDivElement>;
  onAskTranscript: (text: string) => void;
  getSentimentColor: (speaker: string | null) => string;
}

export const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  isDarkMode,
  transcript,
  totalTranscriptCount,
  isTranscribing,
  interimTranscript,
  isHotMicActive,
  isTyping,
  mutedSpeakers,
  transcriptEndRef,
  onAskTranscript,
  getSentimentColor,
}) => {
  // Memoize filtered transcript
  const memoizedTranscriptData = useMemo(() => {
    return transcript.filter(
      (entry) => !mutedSpeakers.includes(entry.speaker || "")
    );
  }, [transcript, mutedSpeakers]);

  return (
    <div
      className={`h-full w-full flex flex-col ${
        isDarkMode ? "bg-slate-800/50" : "bg-white/80"
      } backdrop-blur-xl border-r ${
        isDarkMode ? "border-slate-700/50" : "border-non-photo-blue/30"
      }`}
    >
      {/* Header */}
      <div
        className={`flex-shrink-0 px-6 py-4 border-b ${
          isDarkMode ? "border-slate-700/50" : "border-non-photo-blue/30"
        } flex items-center justify-between`}
      >
        <div className="flex flex-col space-y-4 w-full">
          <div className="flex justify-between items-center">
            {/* Left: Headphones + Title */}
            <div className="flex items-center space-x-3">
              <div
                className={`p-2 rounded-lg ${
                  isDarkMode ? "bg-cerulean/20" : "bg-cerulean/30"
                }`}
              >
                <Headphones
                  className={`w-5 h-5 ${
                    isDarkMode ? "text-cerulean" : "text-berkeley-blue"
                  }`}
                />
              </div>
              <div>
                <h2
                  className={`font-bold ${
                    isDarkMode ? "text-white" : "text-berkeley-blue"
                  }`}
                >
                  {isHotMicActive ? "Hot Transcribe" : "Live-Assist"}
                </h2>
                <p
                  className={`text-xs ${
                    isDarkMode ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  {isHotMicActive
                    ? "Direct microphone capture"
                    : "Real-time meeting insights"}
                </p>
              </div>
            </div>

            {/* Right: Activity */}
            <div className="flex items-center space-x-2">
              <Activity
                className={`w-4 h-4 ${
                  isTranscribing
                    ? "text-emerald-500 animate-pulse"
                    : "text-slate-400"
                }`}
              />
              <span
                className={`text-xs font-medium ${
                  isDarkMode ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {totalTranscriptCount} entries
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Transcript Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
        {transcript.length === 0 ? (
          <div
            className={`flex flex-col items-center justify-center h-full text-center py-12 ${
              isDarkMode ? "text-slate-400" : "text-slate-500"
            }`}
          >
            <Headphones className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium mb-2">No transcription yet</p>
            <p className="text-sm">
              Connect your meeting bot to start real-time transcription
            </p>
          </div>
        ) : (
          memoizedTranscriptData.map((entry, index) => (
            <div
              key={entry.id}
              className={`group relative p-3 rounded-lg border ${
                isDarkMode
                  ? "bg-slate-700/40 border-slate-600/20"
                  : "bg-honeydew/40 border-non-photo-blue/20"
              } shadow-sm hover:shadow-md transition duration-200 ease-in-out text-sm ${getSentimentColor(
                entry.speaker
              )}`}
            >
              {/* Speaker info and time */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-2">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                      entry.speaker === "Spiked"
                        ? "bg-gradient-to-r from-cerulean to-berkeley-blue text-white"
                        : entry.speaker?.toLowerCase().includes("customer")
                        ? "bg-gradient-to-r from-emerald-500 to-green-500 text-white"
                        : index % 2 === 0
                        ? "bg-gradient-to-r from-cerulean to-non-photo-blue text-white"
                        : "bg-gradient-to-r from-non-photo-blue to-cerulean text-white"
                    }`}
                  >
                    {entry.speaker === "Spiked"
                      ? "🧠"
                      : entry.speaker?.toLowerCase().includes("customer")
                      ? "👤"
                      : entry.speaker
                      ? entry.speaker.charAt(0)
                      : "?"}
                  </div>
                  <span
                    className={`font-medium ${
                      entry.speaker === "Spiked"
                        ? "text-cerulean dark:text-cerulean"
                        : entry.speaker?.toLowerCase().includes("customer")
                        ? "text-emerald-500 dark:text-emerald-400"
                        : isDarkMode
                        ? "text-non-photo-blue"
                        : "text-berkeley-blue"
                    }`}
                  >
                    {entry.speaker || "Unknown"}
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  <span
                    className={`text-[10px] ${
                      isDarkMode ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    {new Date(entry.absolute_start_time).toLocaleTimeString(
                      [],
                      {
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    )}
                  </span>
                </div>
              </div>

              {/* Text and Ask Button */}
              <div className="flex items-start justify-between gap-2">
                <p
                  className={`flex-1 leading-snug text-[13px] ${
                    isDarkMode ? "text-slate-300" : "text-berkeley-blue"
                  }`}
                >
                  {entry.text}
                </p>
                <button
                  onClick={() => onAskTranscript(entry.text)}
                  disabled={isTyping}
                  className={`p-1.5 rounded-full flex-shrink-0 transition-all duration-300 transform hover:scale-110 ${
                    isTyping
                      ? "opacity-50 cursor-not-allowed"
                      : "opacity-0 group-hover:opacity-100"
                  } ${
                    isDarkMode
                      ? "bg-cerulean/20 text-cerulean hover:bg-cerulean/30"
                      : "bg-cerulean/10 text-cerulean hover:bg-cerulean/20"
                  }`}
                  title="Ask Copilot about this segment"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}

        {/* Interim Transcript */}
        {interimTranscript && (
          <div
            className={`relative p-3 rounded-lg shadow-sm border-l-4 transition duration-200 ease-in-out text-sm ${
              isDarkMode
                ? "bg-slate-700/40 border-slate-600/20 text-slate-300"
                : "bg-honeydew/40 border-non-photo-blue/20 text-berkeley-blue"
            } border-l-4 border-orange-500`}
          >
            <div className="flex items-center space-x-2 mb-1">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold
           bg-gradient-to-r from-orange-400 to-yellow-500 text-white`}
              >
                <Mic className="w-4 h-4" />
              </span>
              <span
                className={`font-medium ${
                  isDarkMode ? "text-orange-400" : "text-orange-600"
                }`}
              >
                Hot Mic
              </span>
            </div>
            <p className="leading-snug text-[13px]">{interimTranscript}</p>
          </div>
        )}

        <div ref={transcriptEndRef} />
      </div>
    </div>
  );
};

export default TranscriptPanel;