import React from "react";
import { 
  RefreshCw, Loader, ChevronRight, Sparkles, MessageCircle, 
  Target, Send, Bot, X, Filter 
} from "lucide-react";
import ReactMarkdown from "react-markdown";

// Import types if needed, or rely on inference
import { CustomGoal, JiraTask, HubSpotDeal } from "./types";

interface CustomGoalsPanelProps {
  // Pass the entire return object from the hook
  data: any; 
}

const TaskCreationModal = ({ isOpen, onClose, tasks, type, actions }: any) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-[600px] max-h-[80vh] flex flex-col">
        <div className="p-4 border-b flex justify-between items-center">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-500" />
            Create {type === 'jira' ? 'Jira' : 'HubSpot'} Tasks
          </h3>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {tasks.map((task: any) => (
            <div key={task.id} className={`p-3 border rounded-lg transition-colors ${task.enabled ? 'border-blue-500 bg-blue-50/50' : 'border-gray-200 opacity-60'}`}>
              <div className="flex items-start gap-3">
                <input 
                  type="checkbox" 
                  checked={task.enabled} 
                  onChange={() => actions.toggleTaskEnabled(task.id, type)}
                  className="mt-1.5 w-4 h-4 text-blue-600 rounded"
                />
                <div className="flex-1 space-y-2">
                  <input 
                    value={task.title}
                    onChange={(e) => actions.updateTaskField(task.id, 'title', e.target.value, type)}
                    className="w-full text-sm font-medium bg-transparent border-none focus:ring-0 p-0"
                  />
                  {task.enabled && (
                    <div className="flex gap-2">
                       <select 
                         value={task.priority}
                         onChange={(e) => actions.updateTaskField(task.id, 'priority', e.target.value, type)}
                         className="text-xs border rounded px-2 py-1"
                       >
                         <option>High</option><option>Medium</option><option>Low</option>
                       </select>
                       <input 
                         type="date"
                         value={task.due_date}
                         onChange={(e) => actions.updateTaskField(task.id, 'due_date', e.target.value, type)}
                         className="text-xs border rounded px-2 py-1"
                       />
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t bg-gray-50 dark:bg-gray-900 rounded-b-xl flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-200 rounded-lg">Cancel</button>
          <button 
            onClick={() => actions.submitCreateTasks(type)}
            className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-md"
          >
            Create {tasks.filter((t: any) => t.enabled).length} Tasks
          </button>
        </div>
      </div>
    </div>
  );
};

export const CustomGoalsPanel: React.FC<CustomGoalsPanelProps> = ({ data }) => {
  const { 
    customGoals, goalAnalysis, trackedJiraTasks, 
    loading, modals, sections, actions 
  } = data;

  return (
    <div className="space-y-6">
      
      {/* --- SECTION 1: CUSTOM GOALS --- */}
      {customGoals.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
          
          {/* Header */}
          <div className="flex items-center justify-between mb-4 cursor-pointer" onClick={sections.goals.toggle}>
            <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
              <Target className="w-5 h-5 text-blue-500" />
              <span>Custom Goals</span>
            </span>
            
            <div className="flex items-center space-x-2">
              <button
                onClick={(e) => { e.stopPropagation(); actions.refreshAllGoals(); }}
                disabled={loading.analyzingAll}
                className={`p-1.5 rounded-full transition-all ${
                  loading.analyzingAll ? "bg-gray-200" : "bg-blue-100 text-blue-600 hover:bg-blue-200"
                }`}
              >
                {loading.analyzingAll ? <Loader className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              </button>
              <span className="text-xs bg-gray-100 px-2 py-1 rounded-full">
                {customGoals.length} active
              </span>
            </div>
          </div>

          {/* Goals List */}
          {sections.goals.isOpen && (
            <div className="space-y-3">
              {customGoals.map((goal: CustomGoal, index: number) => {
                const analysis = goalAnalysis[goal.id];
                const isLoading = loading.goals.has(goal.id);
                const hasAnalysis = analysis && !analysis.startsWith("Error");

                return (
                  <details key={goal.id} className="group">
                    <summary className={`p-4 cursor-pointer font-medium rounded-lg border transition-all list-none flex items-center justify-between ${
                        hasAnalysis ? "bg-green-50 border-green-200" : "bg-gray-50 border-gray-200"
                    }`}>
                      <div className="flex items-center space-x-3 flex-1">
                        <div className="w-8 h-8 flex items-center justify-center bg-white rounded-full border shadow-sm text-sm font-bold text-gray-500">
                          {index + 1}
                        </div>
                        <span className="text-gray-800 dark:text-gray-200">{goal.goal_description}</span>
                      </div>
                      
                      <button
                        onClick={(e) => { e.preventDefault(); actions.analyzeGoal(goal.id); }}
                        disabled={isLoading}
                        className="p-2 hover:bg-gray-200 rounded-full"
                      >
                         {isLoading ? <Loader className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-blue-500" />}
                      </button>
                    </summary>
                    
                    {/* Analysis Content */}
                    <div className="p-4 mt-2 bg-gray-50 rounded-lg border border-gray-100 text-sm text-gray-700">
                        {hasAnalysis ? (
                             <div dangerouslySetInnerHTML={{ __html: actions.formatSummary(analysis) }} />
                        ) : (
                            <p className="text-gray-400 italic">No analysis generated yet.</p>
                        )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SECTION 2: JIRA TASKS --- */}
      <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="flex items-center justify-between mb-4">
             <span className="font-semibold text-gray-700 dark:text-gray-300 flex items-center space-x-2">
              <span>📋 Jira Integration</span>
            </span>
            {/* Filter Chat Button */}
            <button 
                onClick={() => modals.filterChat.setIsOpen(!modals.filterChat.isOpen)}
                className="p-2 bg-gray-100 rounded-lg hover:bg-gray-200 flex items-center gap-2 text-sm"
            >
                <Bot className="w-4 h-4" /> AI Filter
            </button>
        </div>

        {/* Filter Chat Interface */}
        {modals.filterChat.isOpen && (
            <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-100">
                <div className="max-h-40 overflow-y-auto mb-2 space-y-2">
                    {modals.filterChat.messages.map((msg: any, i: number) => (
                        <div key={i} className={`text-xs p-2 rounded ${msg.role === 'user' ? 'bg-white ml-auto max-w-[80%]' : 'bg-blue-100 mr-auto'}`}>
                            {msg.content}
                        </div>
                    ))}
                </div>
                <form onSubmit={actions.submitFilterChat} className="flex gap-2">
                    <input 
                        className="flex-1 text-sm p-2 rounded border" 
                        placeholder="e.g., 'Show high priority tasks'"
                        value={modals.filterChat.input}
                        onChange={(e) => modals.filterChat.setInput(e.target.value)}
                    />
                    <button type="submit" disabled={modals.filterChat.isProcessing} className="p-2 bg-blue-600 text-white rounded">
                        <Send className="w-4 h-4" />
                    </button>
                </form>
            </div>
        )}

        {/* Task List */}
        <div className="space-y-2">
            {trackedJiraTasks.map((task: JiraTask) => (
                <div key={task.task_key} className="p-3 border rounded-lg hover:shadow-md transition-shadow">
                    <div className="flex justify-between items-start">
                        <div>
                            <h4 className="font-medium text-gray-800">{task.title}</h4>
                            <p className="text-xs text-gray-500">{task.task_key} • {task.status}</p>
                        </div>
                        {/* Add Analysis/Action buttons here similar to Custom Goals */}
                    </div>
                </div>
            ))}
            {trackedJiraTasks.length === 0 && (
                <p className="text-center text-gray-400 py-4">No tracked Jira tasks found.</p>
            )}
        </div>
      </div>
    </div>
  );
};