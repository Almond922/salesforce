import React from 'react';
import { X, Loader, Plus } from 'lucide-react';
import type { JiraSubtask } from '../types';

interface JiraTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTask: { id: string; title: string } | null;
  parsedTasks: JiraSubtask[];
  onUpdateTask: (taskId: string, field: string, value: any) => void;
  onCreateTasks: () => void;
  isCreating: boolean;
}

const JiraTaskModal: React.FC<JiraTaskModalProps> = ({
  isOpen,
  onClose,
  selectedTask,
  parsedTasks,
  onUpdateTask,
  onCreateTasks,
  isCreating
}) => {
  if (!isOpen || !selectedTask) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-3xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                Create Tasks in Jira
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                For task: {selectedTask.title}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <X className="w-5 h-5 text-gray-600 dark:text-gray-400" />
            </button>
          </div>
        </div>

        {/* Modal Body - Scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {parsedTasks.map((task) => (
            <div
              key={task.id}
              className={`p-4 rounded-lg border-2 transition-all ${
                task.enabled
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 opacity-60'
              }`}
            >
              <div className="flex items-start space-x-3">
                {/* Checkbox */}
                <input
                  type="checkbox"
                  checked={task.enabled}
                  onChange={(e) => onUpdateTask(task.id, 'enabled', e.target.checked)}
                  className="mt-1 w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />

                <div className="flex-1 space-y-3">
                  {/* Task Title */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Task Title
                    </label>
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) => onUpdateTask(task.id, 'title', e.target.value)}
                      disabled={!task.enabled}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm disabled:opacity-50"
                    />
                  </div>

                  {/* Assignee, Priority and Due Date Row */}
                  <div className="grid grid-cols-3 gap-3">
                    {/* Assignee */}
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Assignee
                      </label>
                      <input
                        type="text"
                        value={task.assignee || ''}
                        onChange={(e) => onUpdateTask(task.id, 'assignee', e.target.value)}
                        disabled={!task.enabled}
                        placeholder="Name"
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm disabled:opacity-50"
                      />
                    </div>

                    {/* Priority */}
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Priority
                      </label>
                      <select
                        value={task.priority}
                        onChange={(e) => onUpdateTask(task.id, 'priority', e.target.value)}
                        disabled={!task.enabled}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm disabled:opacity-50"
                      >
                        <option value="Lowest">Lowest</option>
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Highest">Highest</option>
                      </select>
                    </div>

                    {/* Due Date */}
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={task.due_date}
                        onChange={(e) => onUpdateTask(task.id, 'due_date', e.target.value)}
                        disabled={!task.enabled}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {parsedTasks.length === 0 && (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              No tasks found in the Next Steps section
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-6 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <div className="text-sm text-gray-600 dark:text-gray-400">
            {parsedTasks.filter(t => t.enabled).length} of {parsedTasks.length} tasks selected
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors font-medium"
            >
              Cancel
            </button>
            <button
              onClick={onCreateTasks}
              disabled={isCreating || parsedTasks.filter(t => t.enabled).length === 0}
              className="px-6 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium flex items-center space-x-2 shadow-sm"
            >
              {isCreating ? (
                <>
                  <Loader className="w-4 h-4 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Create in Jira</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default JiraTaskModal;