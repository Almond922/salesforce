import React from 'react';
import { X, MessageCircle, Bot, Loader, Send } from 'lucide-react';
import type { FilterMessage } from '../types';

interface FilterChatbotProps {
  isOpen: boolean;
  onClose: () => void;
  messages: FilterMessage[];
  inputValue: string;
  onInputChange: (value: string) => void;
  onSubmit: (command: string) => void;
  isProcessing: boolean;
  onClearChat: () => void;
}

const FilterChatbot: React.FC<FilterChatbotProps> = ({
  isOpen,
  onClose,
  messages,
  inputValue,
  onInputChange,
  onSubmit,
  isProcessing,
  onClearChat
}) => {
  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isProcessing && inputValue.trim()) {
      onSubmit(inputValue);
    }
  };

  return (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
        onClick={onClose}
      />

      {/* Sidebar */}
      <div className="fixed top-0 right-0 h-full w-96 bg-white dark:bg-gray-800 shadow-2xl z-50 flex flex-col animate-slide-in-right">
        {/* Header */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-blue-500 to-purple-500">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-white">
              <MessageCircle className="w-5 h-5" />
              <h3 className="font-bold text-lg">AI Filter Assistant</h3>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-white/20 transition-colors"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>
          <p className="text-xs text-white/90 mt-1">
            Ask me to filter your HubSpot tasks and deals
          </p>
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="text-center text-gray-500 dark:text-gray-400 mt-8">
              <Bot className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p className="text-sm font-medium mb-2">No messages yet</p>
              <div className="text-xs space-y-1">
                <p>Try commands like:</p>
                <div className="bg-gray-100 dark:bg-gray-700 rounded p-2 mt-2">
                  <p>"select all tasks assigned to Dhruv"</p>
                  <p>"show me high priority tasks"</p>
                  <p>"select completed tasks"</p>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg, index) => (
              <div
                key={index}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] rounded-lg px-4 py-2 ${
                    msg.role === 'user'
                      ? 'bg-blue-500 text-white'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  }`}
                >
                  <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            ))
          )}

          {isProcessing && (
            <div className="flex justify-start">
              <div className="bg-gray-100 dark:bg-gray-700 rounded-lg px-4 py-2">
                <div className="flex items-center space-x-2">
                  <Loader className="w-4 h-4 animate-spin text-blue-500" />
                  <p className="text-sm text-gray-600 dark:text-gray-300">Processing...</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Input Area */}
        <div className="p-4 border-t border-gray-200 dark:border-gray-700">
          <form onSubmit={handleSubmit} className="flex space-x-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder="Type your filter command..."
              disabled={isProcessing}
              className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isProcessing || !inputValue.trim()}
              className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>

          {/* Quick Actions */}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => onInputChange("select all tasks assigned to ")}
              className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors"
            >
              Assignee filter
            </button>
            <button
              onClick={() => onInputChange("select all high priority tasks")}
              className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors"
            >
              High priority
            </button>
            <button
              onClick={() => onInputChange("select all completed tasks")}
              className="text-xs px-3 py-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-full text-gray-700 dark:text-gray-300 transition-colors"
            >
              Completed
            </button>
            <button
              onClick={onClearChat}
              className="text-xs px-3 py-1 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 rounded-full text-red-700 dark:text-red-300 transition-colors"
            >
              Clear chat
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default FilterChatbot;