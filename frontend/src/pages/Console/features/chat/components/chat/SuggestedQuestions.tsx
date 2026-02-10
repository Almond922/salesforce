import React from 'react';
import { 
  Lightbulb, 
  HelpCircle, 
  Target, 
  TrendingUp, 
  FileText, 
  ExternalLink, 
  X, 
  BookOpenCheck 
} from 'lucide-react';
import { ChatSource } from '../../types/chat';

interface SuggestedQuestionsProps {
  isDarkMode: boolean;
  selectedCategories: string[];
  onQuestionClick: (question: string) => void;
  
  // Data Props
  suggestedQuestions: string[];
  unansweredMeetingQuestions: string[];
  answeredMeetingQuestions?: string[];
  clientFollowUps?: string[];
  salesFollowUps?: string[];
  currentSources?: ChatSource[];
  strategicKeywords?: string[];
  onClearKeywords?: () => void;
}

const SuggestedQuestions: React.FC<SuggestedQuestionsProps> = ({
  isDarkMode,
  selectedCategories,
  onQuestionClick,
  suggestedQuestions,
  unansweredMeetingQuestions,
  answeredMeetingQuestions = [],
  clientFollowUps = [],
  salesFollowUps = [],
  currentSources = [],
  strategicKeywords = [],
  onClearKeywords
}) => {
  const showAll = selectedCategories.includes("all");

  // Helper to render standard question lists
  const renderSection = (
    title: string, 
    icon: React.ElementType, 
    questions: string[], 
    colorClass: string,
    bgClass: string,
    borderClass: string
  ) => {
    if (!questions || questions.length === 0) return null;
    
    return (
      <div className="mb-4 animate-fadeIn">
        <h4 className={`text-sm font-semibold mb-3 flex items-center space-x-2 ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
          {React.createElement(icon, { className: `w-4 h-4 ${colorClass}` })}
          <span>{title}</span>
        </h4>
        <div className="space-y-2">
          {questions.slice(-5).reverse().map((question, idx) => (
            <div 
              key={idx}
              onClick={() => onQuestionClick(question)}
              className={`p-3 rounded-xl border transition-all duration-200 cursor-pointer group
                ${isDarkMode 
                  ? "bg-slate-800/50 border-slate-700 hover:bg-slate-700 hover:border-slate-600" 
                  : `${bgClass} ${borderClass} hover:shadow-md hover:-translate-y-0.5`
                }`}
            >
              <div className="flex items-start space-x-3">
                <div className={`p-2 rounded-lg ${isDarkMode ? "bg-slate-600" : "bg-white/50"}`}>
                  {React.createElement(icon, { className: `w-4 h-4 ${colorClass}` })}
                </div>
                <p className={`text-sm leading-relaxed ${isDarkMode ? "text-slate-300" : "text-slate-800"}`}>
                  {question}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Helper to render Keywords (if they exist)
  const renderKeywords = () => {
    if (!strategicKeywords || strategicKeywords.length === 0) return null;

    return (
      <div className="mb-6">
         <div className="flex items-center justify-between mb-3">
            <h4 className={`text-sm font-semibold flex items-center gap-2 ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
              <Target className="w-4 h-4 text-indigo-500" />
              Strategic Keywords
            </h4>
            {onClearKeywords && (
              <button 
                onClick={onClearKeywords}
                className="text-xs text-red-500 hover:text-red-600 flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
         </div>
         <div className="flex flex-wrap gap-2">
            {strategicKeywords.map((keyword, idx) => (
              <span 
                key={idx}
                className={`text-xs px-2.5 py-1 rounded-md font-medium border
                  ${isDarkMode 
                    ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/20" 
                    : "bg-indigo-50 text-indigo-700 border-indigo-200"}`}
              >
                {keyword}
              </span>
            ))}
         </div>
      </div>
    );
  };

  // Helper to render Sources
  const renderSources = () => {
    if ((!showAll && !selectedCategories.includes("sources")) || currentSources.length === 0) return null;

    return (
      <div className="mb-6">
        <h4 className={`text-sm font-semibold mb-3 flex items-center gap-2 ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
          <FileText className="w-4 h-4 text-amber-500" />
          Current Sources
        </h4>
        <div className="space-y-2">
          {currentSources.map((source, idx) => (
            <a
              key={idx}
              href={source.url || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex items-center gap-3 p-3 rounded-xl border transition-all duration-200 group
                ${isDarkMode 
                  ? "bg-slate-800/50 border-slate-700 hover:bg-slate-700" 
                  : "bg-amber-50/50 border-amber-200/50 hover:bg-amber-50 hover:border-amber-300"}`}
            >
              <div className={`p-2 rounded-lg ${isDarkMode ? "bg-slate-600" : "bg-white/80"}`}>
                <FileText className="w-4 h-4 text-amber-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium truncate ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
                  {source.filename}
                </p>
                {source.url && (
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    Open Document <ExternalLink className="w-3 h-3" />
                  </p>
                )}
              </div>
            </a>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Keywords */}
      {renderKeywords()}

      {/* 2. Sources (Only if 'sources' or 'all' is selected) */}
      {renderSources()}

      {/* 3. General Suggestions */}
      {renderSection(
        "Suggested Questions", 
        Lightbulb, 
        suggestedQuestions, 
        "text-green-600",
        "bg-green-50/50",
        "border-green-500/30"
      )}

      {/* 4. Client Follow-ups (Forecasted) */}
      {(showAll || selectedCategories.includes("client_followups")) && 
        renderSection(
          "Forecasted Client Follow-ups", 
          Target, 
          clientFollowUps, 
          "text-purple-600",
          "bg-purple-50/50",
          "border-purple-500/30"
      )}

      {/* 5. Sales Follow-ups */}
      {(showAll || selectedCategories.includes("sales_followups")) && 
        renderSection(
          "Sales Follow-ups", 
          TrendingUp, 
          salesFollowUps, 
          "text-indigo-600",
          "bg-indigo-50/50",
          "border-indigo-500/30"
      )}

      {/* 6. Unanswered Meeting Questions */}
      {(showAll || selectedCategories.includes("meeting_questions")) && 
        renderSection(
          "Unanswered Questions", 
          HelpCircle, 
          unansweredMeetingQuestions, 
          "text-blue-600",
          "bg-blue-50/50",
          "border-blue-500/30"
      )}

      {/* 7. Answered Meeting Questions */}
      {(showAll || selectedCategories.includes("meeting_questions")) && answeredMeetingQuestions.length > 0 && 
        renderSection(
          "Answered Questions", 
          BookOpenCheck, 
          answeredMeetingQuestions, 
          "text-slate-500",
          "bg-slate-50/50",
          "border-slate-200"
      )}
    </div>
  );
};

export default SuggestedQuestions;