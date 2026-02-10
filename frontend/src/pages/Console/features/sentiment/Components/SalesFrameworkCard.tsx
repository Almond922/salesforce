import React, { useState, useEffect } from "react";
import { Settings, RefreshCw, Loader, Sparkles, ChevronRight, AlertTriangle } from "lucide-react";
import { MedpicProgress, MedpicSummaries, MedpicCategoryKey } from "../types";
import { SALES_FRAMEWORKS } from "../types";

interface SalesFrameworkCardProps {
  medpicProgress: MedpicProgress;
  isDarkMode: boolean;
  onAnalyzeCategory: (category: string) => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

const MEDPIC_CATEGORIES = {
  "metrics": "Metrics",
  "economic_buyer": "Economic Buyer",
  "decision_criteria": "Decision Criteria",
  "decision_process": "Decision Process",
  "identify_pain": "Pain Points",
  "champion": "Champion"
};

const formatSummary = (rawText: string): string => {
  if (!rawText) return rawText;
  
  const followupIndex = rawText.toLowerCase().indexOf('follow-up questions');
  const cleanText = followupIndex > -1 ? rawText.substring(0, followupIndex).trim() : rawText;
  
  return cleanText
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
    .replace(/(\d+\.)/g, '\n$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const SalesFrameworkCard: React.FC<SalesFrameworkCardProps> = ({
  medpicProgress,
  isDarkMode,
  onAnalyzeCategory,
  onRefreshAll,
}) => {
  const [selectedFramework, setSelectedFramework] = useState<keyof typeof SALES_FRAMEWORKS>(() => {
    const saved = localStorage.getItem('selectedSalesFramework');
    return (saved && saved in SALES_FRAMEWORKS) ? saved as keyof typeof SALES_FRAMEWORKS : 'MEDPIC';
  });
  const [showFrameworkSelector, setShowFrameworkSelector] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState<Set<string>>(new Set());
  const [medpicSummaries, setMedpicSummaries] = useState<MedpicSummaries>({});
  const [medpicErrors, setMedpicErrors] = useState<Record<string, string>>({});
  const [medpicGenerationTimes, setMedpicGenerationTimes] = useState<Record<string, number>>({});

  useEffect(() => {
    localStorage.setItem('selectedSalesFramework', selectedFramework);
  }, [selectedFramework]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (showFrameworkSelector) {
        const target = e.target as HTMLElement;
        if (!target.closest('.framework-selector')) {
          setShowFrameworkSelector(false);
        }
      }
    };

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [showFrameworkSelector]);

  const loadCategorySummary = async (categoryName: string) => {
    if (!(categoryName in MEDPIC_CATEGORIES)) {
      return;
    }

    setLoadingCategories(prev => new Set(prev).add(categoryName));
    setMedpicErrors(prev => ({ ...prev, [categoryName]: '' }));

    try {
      await onAnalyzeCategory(categoryName);
      setMedpicGenerationTimes(prev => ({ ...prev, [categoryName]: Date.now() }));
    } catch (error) {
      console.error(`Error analyzing ${categoryName}:`, error);
      setMedpicErrors(prev => ({
        ...prev,
        [categoryName]: 'Failed to generate summary. Please try again.'
      }));
    } finally {
      setLoadingCategories(prev => {
        const newSet = new Set(prev);
        newSet.delete(categoryName);
        return newSet;
      });
    }
  };

  const refreshAllSummaries = async () => {
    if (selectedFramework !== 'MEDPIC') return;
    await onRefreshAll();
  };

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
          <span>📋</span>
          <span>Sales Framework ({SALES_FRAMEWORKS[selectedFramework].name})</span>
        </span>

        <div className="flex items-center space-x-2">
          {/* Framework Selector */}
          <div className="relative framework-selector">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowFrameworkSelector(!showFrameworkSelector);
              }}
              className="p-1.5 rounded-full transition-all duration-200 hover:scale-110 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 hover:bg-blue-200 dark:hover:bg-blue-800/50"
              title="Change Sales Framework"
            >
              <Settings className="w-4 h-4" />
            </button>

            {showFrameworkSelector && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50">
                <div className="p-2 border-b border-gray-200 dark:border-gray-700">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Select Framework
                  </p>
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {Object.entries(SALES_FRAMEWORKS).map(([key, framework]) => (
                    <button
                      key={key}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFramework(key as keyof typeof SALES_FRAMEWORKS);
                        setShowFrameworkSelector(false);
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                        selectedFramework === key ? 'bg-blue-50 dark:bg-blue-900/30' : ''
                      }`}
                    >
                      <div className="font-medium text-sm text-gray-900 dark:text-gray-100">
                        {framework.name}
                        {selectedFramework === key && <span className="ml-2 text-blue-600">✓</span>}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        {framework.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Refresh All Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (selectedFramework === 'MEDPIC') {
                refreshAllSummaries();
              }
            }}
            disabled={loadingCategories.size > 0 || selectedFramework !== 'MEDPIC'}
            className={`p-1.5 rounded-full transition-all duration-200 hover:scale-110 ${
              loadingCategories.size > 0 || selectedFramework !== 'MEDPIC'
                ? "bg-gray-200 dark:bg-gray-700 cursor-not-allowed opacity-50"
                : "bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-400 hover:bg-purple-200 dark:hover:bg-purple-800/50"
            }`}
            title={
              selectedFramework !== 'MEDPIC'
                ? `Individual category analysis only available for MEDPIC. Use HubSpot deal analysis for ${SALES_FRAMEWORKS[selectedFramework].name}`
                : "Refresh all category summaries"
            }
          >
            {loadingCategories.size > 0 ? (
              <Loader className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
          </button>

          {/* Collapse/Expand Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(!isOpen);
            }}
            className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 rounded font-medium hover:bg-gray-200 dark:hover:bg-gray-600"
            title={isOpen ? "Collapse Section" : "Expand Section"}
          >
            {isOpen ? 'Collapse' : 'Expand'}
          </button>
        </div>
      </div>

      {/* Content */}
      {isOpen && (
        <div className="space-y-3">
          {/* Info message for non-MEDPIC frameworks */}
          {selectedFramework !== 'MEDPIC' && (
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg">
              <p className="text-sm text-blue-800 dark:text-blue-200">
                <span className="font-semibold">ℹ️ Note:</span> Individual category analysis is only available for MEDPIC framework. For {SALES_FRAMEWORKS[selectedFramework].name} analysis, use the <strong>"Analyze Deal"</strong> button in the HubSpot Deals section.
              </p>
            </div>
          )}

          {Object.entries(SALES_FRAMEWORKS[selectedFramework].categories).map(([categoryName, label]) => {
            const isLoading = loadingCategories.has(categoryName);
            const summary = medpicSummaries[categoryName];
            const error = medpicErrors[categoryName];
            const lastGenerated = medpicGenerationTimes[categoryName];
            const canRegenerate = !lastGenerated || (Date.now() - lastGenerated) >= 60000;
            const isCategorySupported = categoryName in MEDPIC_CATEGORIES;

            return (
              <details key={categoryName} className="group">
                <summary
                  className={`p-3 cursor-pointer font-medium rounded-lg border transition-all list-none flex items-center justify-between ${
                    summary?.discussed
                      ? "bg-green-50 dark:bg-green-900/30 border-green-300 dark:border-green-700/50"
                      : summary
                      ? "bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700/50"
                      : "bg-gray-50 dark:bg-gray-900/20 border-gray-200 dark:border-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-800/50"
                  }`}
                >
                  <div className="flex items-center space-x-2 flex-1 text-gray-700 dark:text-gray-100">
                    <span>{label}</span>
                    {summary?.discussed && (
                      <span className="text-xs bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300 px-2 py-0.5 rounded-full">
                        Discussed
                      </span>
                    )}
                    {summary && !summary.discussed && (
                      <span className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 px-2 py-0.5 rounded-full">
                        Analyzed
                      </span>
                    )}
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (isCategorySupported) {
                          loadCategorySummary(categoryName);
                        }
                      }}
                      disabled={isLoading || !canRegenerate || !isCategorySupported}
                      className={`p-1.5 rounded-full transition-all ${
                        isLoading
                          ? "bg-blue-100 dark:bg-blue-900/50 cursor-wait"
                          : (!canRegenerate || !isCategorySupported)
                          ? "bg-gray-200 dark:bg-gray-700 cursor-not-allowed opacity-50"
                          : "bg-blue-100 dark:bg-blue-900/50 hover:bg-blue-200 dark:hover:bg-blue-800/50"
                      }`}
                      title={
                        !isCategorySupported
                          ? `Individual analysis not available for ${SALES_FRAMEWORKS[selectedFramework].name}. Use "Analyze Deal" in HubSpot Deals section.`
                          : isLoading
                          ? "Generating summary..."
                          : !canRegenerate
                          ? "Wait 1 minute before regenerating"
                          : summary
                          ? "Regenerate summary"
                          : "Generate summary"
                      }
                    >
                      {isLoading ? (
                        <Loader className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      )}
                    </button>
                    <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" />
                  </div>
                </summary>

                <div className="p-3 mt-2 border-t border-gray-200 dark:border-gray-700">
                  {error && (
                    <div className="mb-3 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (categoryName in MEDPIC_CATEGORIES) {
                              loadCategorySummary(categoryName);
                            }
                          }}
                          disabled={!(categoryName in MEDPIC_CATEGORIES)}
                          className="px-3 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Retry
                        </button>
                      </div>
                    </div>
                  )}

                  {summary ? (
                    <div className="space-y-2">
                      <div className="p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                        <div
                          className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-line"
                          dangerouslySetInnerHTML={{ __html: formatSummary(summary.summary) }}
                        />
                      </div>
                      <p className="text-xs text-gray-400">
                        Generated {summary.analyzed_at ? new Date(summary.analyzed_at).toLocaleTimeString() : "Unknown"}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
                      Click the ✨ icon to generate AI summary
                    </p>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
};