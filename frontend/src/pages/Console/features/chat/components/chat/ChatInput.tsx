import React, { useState } from 'react';
import { Send, ChevronDown, Mic, MicOff, FileText, Sparkles, LineChart } from 'lucide-react';
import { SearchMode } from '../../types/chat';

interface ChatInputProps {
  chatInput: string;
  setChatInput: (val: string) => void;
  interimTranscript: string;
  searchMode: SearchMode;
  setSearchMode: (mode: SearchMode) => void;
  isDarkMode: boolean;
  isListening: boolean;
  isSupported: boolean;
  onSendMessage: () => void;
  onToggleListening: () => void;
  apiStatus: "online" | "offline" | "checking";
}

const ChatInput: React.FC<ChatInputProps> = ({
  chatInput,
  setChatInput,
  interimTranscript,
  searchMode,
  setSearchMode,
  isDarkMode,
  isListening,
  isSupported,
  onSendMessage,
  onToggleListening,
  apiStatus
}) => {
  const [showSearchModeDropdown, setShowSearchModeDropdown] = useState(false);

  const getPlaceholder = () => {
    switch (searchMode) {
      case "documents": return "💬 Ask me anything about your documents...";
      case "beyond": return "💬 Ask beyond documents...";
      case "graph": return "💬 Get your answers from Graph RAG...";
      default: return "";
    }
  };

  return (
    <div className={`px-6 py-4 border-b ${isDarkMode ? "border-slate-700/50" : "border-non-photo-blue/30"}`}>
      <div className="flex space-x-3">
        {/* Input Field Wrapper */}
        <div className="flex-1 relative">
          <input
            type="text"
            placeholder={getPlaceholder()}
            value={chatInput + interimTranscript}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && onSendMessage()}
            className={`w-full pl-4 pr-16 py-3 rounded-xl border-2 transition-all duration-300 focus:ring-2 focus:ring-cerulean/50 focus:border-cerulean ${
              isDarkMode
                ? "bg-slate-700/50 border-slate-600 text-white placeholder-slate-400"
                : "bg-white/80 border-non-photo-blue/30 text-gray-900 placeholder-slate-500 shadow-sm"
            } ${interimTranscript ? "ring-2 ring-blue-500/30" : ""}`}
          />

          {/* Mic Button */}
          {isSupported && (
            <button
              onClick={onToggleListening}
              disabled={!isSupported}
              className={`absolute right-3 top-1/2 transform -translate-y-1/2 p-2 rounded-lg transition-all duration-300 ${
                isListening
                  ? "bg-red-500 text-white animate-pulse hover:bg-red-600"
                  : isDarkMode
                  ? "bg-slate-600 text-slate-300 hover:bg-slate-500"
                  : "bg-gray-200 text-gray-600 hover:bg-gray-300"
              } hover:scale-105`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Send & Mode Dropdown */}
        <div className="flex rounded-xl shadow-lg">
          <button
            onClick={onSendMessage}
            disabled={!chatInput.trim() || apiStatus !== "online"}
            className={`px-6 py-3 font-semibold flex items-center space-x-2 transition-all duration-300 rounded-l-xl ${
              chatInput.trim() && apiStatus === "online"
                ? "bg-gradient-to-r from-cerulean to-berkeley-blue text-white hover:from-berkeley-blue hover:to-cerulean"
                : "bg-gray-300 text-gray-500 cursor-not-allowed"
            }`}
          >
            <Send className="w-5 h-5" />
          </button>

          <div className="relative">
            <button
              onClick={() => setShowSearchModeDropdown(!showSearchModeDropdown)}
              className={`h-full px-2 transition-all duration-300 rounded-r-xl ${
                isDarkMode
                  ? "bg-berkeley-blue text-white hover:bg-cerulean"
                  : "bg-cerulean text-white hover:bg-berkeley-blue"
              }`}
            >
              <ChevronDown className={`w-5 h-5 transition-transform ${showSearchModeDropdown ? "rotate-180" : ""}`} />
            </button>

            {showSearchModeDropdown && (
              <div className={`absolute top-full right-0 mt-2 w-48 rounded-xl shadow-2xl border backdrop-blur-xl z-20 ${
                isDarkMode ? "bg-slate-800/95 border-slate-700/50" : "bg-white/95 border-gray-200/50"
              }`}>
                {[
                  { id: "documents", icon: FileText, label: "Ask Documents", sub: "Ask your files", color: "text-cerulean" },
                  { id: "beyond", icon: Sparkles, label: "Ask Beyond", sub: "Use AI with web access", color: "text-purple-400" },
                  { id: "graph", icon: LineChart, label: "Ask Graph RAG", sub: "Get answers from graph RAG", color: "text-pink-400" }
                ].map((item, idx) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setSearchMode(item.id as SearchMode);
                      setShowSearchModeDropdown(false);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center space-x-3 transition-colors duration-200 
                      ${idx === 0 ? "rounded-t-xl" : ""} ${idx === 2 ? "rounded-b-xl" : ""}
                      ${searchMode === item.id ? "bg-cerulean/20" : "hover:bg-slate-100 dark:hover:bg-slate-700/50"}`
                    }
                  >
                    <item.icon className={`w-4 h-4 ${item.color}`} />
                    <div>
                      <p className={`font-semibold text-sm ${isDarkMode ? "text-white" : "text-slate-800"}`}>{item.label}</p>
                      <p className={`text-xs ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{item.sub}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatInput;