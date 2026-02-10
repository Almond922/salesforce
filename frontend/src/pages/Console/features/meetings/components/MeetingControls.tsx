import React from "react";
import { Link2, Power, AlertCircle, Loader } from "lucide-react";
import { BotStatus } from "../types";

interface MeetingControlsProps {
  meetingUrl: string;
  setMeetingUrl: (url: string) => void;
  status: BotStatus;
  connectBot: () => void;
  disconnectBot: () => void;
  error: string | null;
}

export const MeetingControls: React.FC<MeetingControlsProps> = ({
  meetingUrl,
  setMeetingUrl,
  status,
  connectBot,
  disconnectBot,
  error,
}) => {
  const isRunning = status === "running" || status === "stopping";
  const isStarting = status === "starting";

  return (
    <div className="w-full max-w-4xl mx-auto mb-6">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Link2 className="h-5 w-5 text-gray-400" />
          </div>
          <input
            type="text"
            value={meetingUrl}
            onChange={(e) => setMeetingUrl(e.target.value)}
            disabled={isRunning || isStarting}
            placeholder="Paste Google Meet, Zoom, or Teams URL here..."
            className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors disabled:bg-gray-100 dark:disabled:bg-gray-900"
          />
        </div>

        {!isRunning ? (
          <button
            onClick={connectBot}
            disabled={isStarting || !meetingUrl}
            className={`flex items-center justify-center px-6 py-2.5 rounded-lg font-medium text-white transition-all shadow-sm
              ${isStarting 
                ? "bg-blue-400 cursor-wait" 
                : "bg-blue-600 hover:bg-blue-700 hover:shadow-md active:transform active:scale-95"
              }`}
          >
            {isStarting ? (
              <>
                <Loader className="animate-spin -ml-1 mr-2 h-5 w-5" />
                Connecting...
              </>
            ) : (
              <>
                <Power className="-ml-1 mr-2 h-5 w-5" />
                Connect Bot
              </>
            )}
          </button>
        ) : (
          <button
            onClick={disconnectBot}
            className="flex items-center justify-center px-6 py-2.5 rounded-lg font-medium text-white bg-red-500 hover:bg-red-600 transition-all shadow-sm hover:shadow-md"
          >
            <Power className="-ml-1 mr-2 h-5 w-5" />
            Stop Bot
          </button>
        )}
      </div>

      {error && (
        <div className="mt-2 flex items-center text-sm text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 mr-1.5" />
          {error}
        </div>
      )}
    </div>
  );
};