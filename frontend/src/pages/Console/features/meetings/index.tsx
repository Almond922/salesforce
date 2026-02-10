import React, { useState } from "react";
import { 
  LayoutDashboard, 
  FileText, 
  Activity, 
  Wifi, 
  WifiOff 
} from "lucide-react";
import { useMeetingBot } from "./hooks/useMeetingBot";
import { MeetingControls } from "./components/MeetingControls";
import { TranscriptView } from "./components/TranscriptView";
import { AnalysisView } from "./components/AnalysisView";

const MeetingFeature: React.FC = () => {
  const {
    meetingUrl,
    setMeetingUrl,
    status,
    error,
    sentimentData,
    connectBot,
    disconnectBot
  } = useMeetingBot();

  // Optional: Toggles to hide/show panels if the user wants full screen focus
  const [showAnalysis, setShowAnalysis] = useState(true);

  // Helper for Status Badge
  const getStatusBadge = () => {
    switch (status) {
      case "running":
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border border-green-200 dark:border-green-800 animate-pulse">
            <span className="w-2 h-2 mr-2 bg-green-500 rounded-full"></span>
            Live Recording
          </span>
        );
      case "starting":
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
            <Wifi className="w-3 h-3 mr-2 animate-bounce" />
            Connecting...
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800">
            <WifiOff className="w-3 h-3 mr-2" />
            Connection Failed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 border border-gray-200 dark:border-gray-700">
            <span className="w-2 h-2 mr-2 bg-gray-400 rounded-full"></span>
            Ready to Connect
          </span>
        );
    }
  };

  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-gray-900 overflow-hidden">
      
      {/* Top Bar: Header & Controls */}
      <div className="flex-none p-6 pb-2 space-y-6">
        {/* Header Title Area */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
              <LayoutDashboard className="w-6 h-6 text-blue-600 dark:text-blue-500" />
              Meeting Assistant
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 ml-9">
              Real-time transcription & sales qualification engine
            </p>
          </div>
          
          <div className="flex items-center gap-4">
             {getStatusBadge()}
          </div>
        </div>

        {/* Controls Card */}
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm transition-all hover:shadow-md">
          <MeetingControls
            meetingUrl={meetingUrl}
            setMeetingUrl={setMeetingUrl}
            status={status}
            connectBot={connectBot}
            disconnectBot={disconnectBot}
            error={error}
          />
        </div>
      </div>

      {/* Main Content Grid - Resizable & Scrollable */}
      <div className="flex-1 min-h-0 p-6 pt-2">
        <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Panel: Transcript (Takes up 7 or 8 columns) */}
          <div className={`h-full flex flex-col min-h-0 transition-all duration-300 ${showAnalysis ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
            <div className="flex items-center justify-between mb-3 px-1">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-500" />
                Live Transcript
              </h2>
              {/* Toggle Analysis Button */}
              <button 
                onClick={() => setShowAnalysis(!showAnalysis)}
                className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 font-medium"
              >
                {showAnalysis ? "Hide Analysis" : "Show Analysis"}
              </button>
            </div>
            
            <div className="flex-1 min-h-0 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden relative group">
              <TranscriptView transcript={sentimentData.transcript} />
              {/* Gradient fade at top for aesthetics */}
              <div className="absolute top-0 left-0 right-0 h-4 bg-gradient-to-b from-white dark:from-gray-800 to-transparent pointer-events-none" />
            </div>
          </div>

          {/* Right Panel: Analysis (Takes up 4 or 5 columns) */}
          {showAnalysis && (
            <div className="h-full flex flex-col min-h-0 lg:col-span-4 animate-in slide-in-from-right-4 duration-300">
               <div className="flex items-center justify-between mb-3 px-1">
                  <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-purple-500" />
                    Live Insights
                  </h2>
               </div>

               <div className="flex-1 min-h-0 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden p-1">
                  <AnalysisView data={sentimentData} />
               </div>
            </div>
          )}
          
        </div>
      </div>
    </div>
  );
};

export default MeetingFeature;