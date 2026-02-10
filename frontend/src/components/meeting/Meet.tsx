import React from "react";
import { Bot, X, Loader } from "lucide-react";

interface MeetingURLInputProps {
  meetingUrl: string;
  onMeetingUrlChange: (url: string) => void;
  isBotRunning: boolean;
  botStatus: "idle" | "starting" | "running" | "stopping" | "error";
  onConnect: () => void;
  onDisconnect: () => void;
  isDarkMode: boolean;
  notification: {
    show: boolean;
    message: string;
    type: "success" | "error";
  };
  onCloseNotification: () => void;
}

const SuccessNotification = ({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) => (
  <div className="fixed top-4 right-4 z-50 p-4 rounded-xl shadow-xl flex items-center space-x-3 bg-gradient-to-r from-emerald-500 to-green-500 text-white animate-slide-in-right">
    <div className="flex-1">{message}</div>
    <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-lg">
      <X className="w-4 h-4" />
    </button>
  </div>
);

export const MeetingURLInput: React.FC<MeetingURLInputProps> = ({
  meetingUrl,
  onMeetingUrlChange,
  isBotRunning,
  botStatus,
  onConnect,
  onDisconnect,
  isDarkMode,
  notification,
  onCloseNotification,
}) => {
  return (
    <div className="flex items-center space-x-6">
      {/* <div className="flex items-center space-x-3">
        <div className="relative">
          <img
            src="/logo.png"
            alt="SpikedAI Logo"
            className="w-11 h-11 rounded-2lg shadow-lg object-cover"
            style={{ background: isDarkMode ? "#0a2540" : "#e0f7fa" }}
          />
          <div
            className={`absolute -top-1 -right-1 w-4 h-4 rounded-full animate-pulse shadow-sm bg-gradient-to-r from-emerald-400 to-green-500`}
          ></div>
        </div>
        <div>
          <h1
            className={`text-2xl font-extrabold ${
              isDarkMode ? "text-white" : "text-black"
            }`}
          >
            SpikedAI
          </h1>
          <p
            className={`text-sm font-medium ${
              isDarkMode ? "text-slate-300" : "text-slate-600"
            }`}
          >
            AI Assisted Cognitive Hub{" "}
            <span className="ml-2 px-2 py-0.5 rounded bg-cerulean/10 text-cerulean text-xs">
              v2.1
            </span>
          </p>
        </div>
      </div> */}

      <div className="relative">
        <input
          type="text"
          placeholder="🔗 Paste your meeting URL here..."
          value={meetingUrl}
          onChange={(e) => onMeetingUrlChange(e.target.value)}
          className={`pl-4 pr-12 py-3 rounded-xl border-2 w-96 transition-all duration-300 focus:ring-2 focus:ring-cerulean/50 focus:border-cerulean ${
            isDarkMode
              ? "bg-slate-700/50 border-slate-600 text-white placeholder-slate-400"
              : "bg-white/80 border-non-photo-blue/30 text-gray-900 placeholder-slate-500 shadow-sm"
          }`}
        />
        {meetingUrl && (
          <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
          </div>
        )}
      </div>

      {notification.show && notification.type === "success" && (
        <SuccessNotification
          message={notification.message}
          onClose={onCloseNotification}
        />
      )}

      <button
        onClick={isBotRunning ? onDisconnect : onConnect}
        disabled={
          !meetingUrl ||
          botStatus === "starting" ||
          botStatus === "stopping"
        }
        className={`px-6 py-3 rounded-xl font-semibold flex items-center space-x-2 transition-all duration-300 transform hover:scale-105 ${
          meetingUrl &&
          !(botStatus === "starting" || botStatus === "stopping")
            ? isBotRunning
              ? "bg-gradient-to-r from-red-pantone to-red-500 text-white hover:from-red-500 hover:to-red-pantone shadow-lg"
              : "bg-gradient-to-r from-cerulean to-berkeley-blue text-white hover:from-berkeley-blue hover:to-cerulean shadow-lg"
            : "bg-gray-300 text-gray-500 cursor-not-allowed"
        }`}
      >
        {botStatus === "starting" || botStatus === "stopping" ? (
          <Loader className="w-5 h-5 animate-spin" />
        ) : isBotRunning ? (
          <X className="w-5 h-5" />
        ) : (
          <Bot className="w-5 h-5" />
        )}
        <span>
          {botStatus === "starting"
            ? "Connecting..."
            : botStatus === "stopping"
            ? "Disconnecting..."
            : isBotRunning
            ? "Stop"
            : "Connect Meet"}
        </span>
      </button>
    </div>
  );
};

export default MeetingURLInput;