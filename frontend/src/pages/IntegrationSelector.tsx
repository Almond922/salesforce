import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, Loader, ArrowRight, AlertCircle } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useTheme } from '../ThemeContext';

const BASE_URL = import.meta.env.VITE_API_URL || "https://recall-backend-production-409019309412.us-central1.run.app";

interface Integration {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  connected: boolean;
}

const IntegrationSelector = () => {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { isDarkMode } = useTheme();

  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [selectedIntegrations, setSelectedIntegrations] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const MAX_SELECTIONS = 3;

  useEffect(() => {
    checkConnectedIntegrations();
  }, []);

  const checkConnectedIntegrations = async () => {
    setLoading(true);
    try {
      // Check JIRA connection
      const jiraResponse = await fetch(`${BASE_URL}/integrations/jira/connection`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      const jiraData = await jiraResponse.json();

      // Check HubSpot connection
      const hubspotResponse = await fetch(`${BASE_URL}/integrations/hubspot/connection`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      const hubspotData = await hubspotResponse.json();

      const availableIntegrations: Integration[] = [
        {
          id: 'jira',
          name: 'JIRA',
          icon: '📋',
          color: 'blue',
          description: 'Project management and issue tracking',
          connected: jiraData.connected || false
        },
        {
          id: 'hubspot',
          name: 'HubSpot',
          icon: '💼',
          color: 'orange',
          description: 'CRM deals and tasks',
          connected: hubspotData.connected || false
        },
        {
          id: 'asana',
          name: 'Asana',
          icon: '📌',
          color: 'pink',
          description: 'Work and project management (Coming Soon)',
          connected: false
        }
      ];

      setIntegrations(availableIntegrations);

      // Auto-select connected integrations (up to MAX_SELECTIONS)
      const connected = availableIntegrations
        .filter(i => i.connected)
        .map(i => i.id)
        .slice(0, MAX_SELECTIONS);

      setSelectedIntegrations(connected);

    } catch (error) {
      console.error('Error checking integrations:', error);
      setError('Failed to load integrations. Please refresh the page.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSelection = (id: string) => {
    setSelectedIntegrations(prev => {
      if (prev.includes(id)) {
        return prev.filter(i => i !== id);
      } else if (prev.length < MAX_SELECTIONS) {
        return [...prev, id];
      } else {
        return prev; // Already at max
      }
    });
  };

  const proceedToWorkspace = () => {
    if (selectedIntegrations.length === 0) {
      alert('Please select at least one integration');
      return;
    }

    // Save selection to localStorage
    localStorage.setItem('selectedIntegrations', JSON.stringify(selectedIntegrations));

    // Navigate to unified workspace
    navigate('/integrations/workspace');
  };

  const connectedCount = integrations.filter(i => i.connected).length;

  if (loading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
        <div className="text-center">
          <Loader className={`w-12 h-12 animate-spin mx-auto mb-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-500'}`} />
          <p className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Loading integrations...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${isDarkMode ? 'bg-slate-900' : 'bg-gray-50'}`}>
      <div className="max-w-4xl mx-auto p-8">

        {/* Header */}
        <div className="mb-8">
          <h1 className={`text-3xl font-bold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
            Select Integrations
          </h1>
          <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
            Choose up to {MAX_SELECTIONS} integrations to view in your unified workspace
          </p>
        </div>

        {/* Connection Status */}
        <div className={`mb-6 p-4 rounded-lg ${isDarkMode ? 'bg-slate-800' : 'bg-white'} border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {connectedCount > 0 ? (
                <>
                  <CheckCircle className="w-5 h-5 text-green-500" />
                  <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {connectedCount} integration{connectedCount !== 1 ? 's' : ''} connected
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-5 h-5 text-yellow-500" />
                  <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    No integrations connected yet
                  </span>
                </>
              )}
            </div>

            <button
              onClick={() => navigate('/integrations')}
              className={`text-sm ${isDarkMode ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'} font-medium`}
            >
              Manage Integrations →
            </button>
          </div>
        </div>

        {/* Selection Limit Info */}
        <div className={`mb-6 p-4 rounded-lg border-2 ${
          selectedIntegrations.length >= MAX_SELECTIONS
            ? 'border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20'
            : 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
        }`}>
          <div className="flex items-center justify-between">
            <span className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              {selectedIntegrations.length} / {MAX_SELECTIONS} selected
            </span>

            {selectedIntegrations.length >= MAX_SELECTIONS && (
              <span className="text-sm text-yellow-600 dark:text-yellow-400">
                Maximum selections reached
              </span>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg">
            <p className="text-red-500 text-sm">{error}</p>
          </div>
        )}

        {/* Integration Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {integrations.map((integration) => {
            const isSelected = selectedIntegrations.includes(integration.id);
            const isDisabled = !integration.connected || (selectedIntegrations.length >= MAX_SELECTIONS && !isSelected);

            return (
              <div
                key={integration.id}
                onClick={() => integration.connected && toggleSelection(integration.id)}
                className={`p-6 rounded-xl border-2 transition-all duration-200 ${
                  !integration.connected
                    ? 'opacity-50 cursor-not-allowed'
                    : isDisabled
                    ? 'opacity-60 cursor-not-allowed'
                    : 'cursor-pointer hover:shadow-lg'
                } ${
                  isSelected
                    ? 'border-blue-500 shadow-lg shadow-blue-500/20 scale-[1.02]'
                    : isDarkMode
                    ? 'border-slate-700 bg-slate-800'
                    : 'border-gray-200 bg-white'
                }`}
              >
                {/* Selection Indicator */}
                {isSelected && (
                  <div className="absolute top-4 right-4">
                    <CheckCircle className="w-6 h-6 text-blue-500 drop-shadow-lg" />
                  </div>
                )}

                {/* Icon */}
                <div className="text-5xl mb-4">{integration.icon}</div>

                {/* Name */}
                <h3 className={`text-xl font-bold mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  {integration.name}
                </h3>

                {/* Description */}
                <p className={`text-sm mb-4 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                  {integration.description}
                </p>

                {/* Status */}
                <div className="flex items-center space-x-2">
                  {integration.connected ? (
                    <>
                      <div className="w-2 h-2 rounded-full bg-green-500"></div>
                      <span className="text-xs text-green-500 font-medium">Connected</span>
                    </>
                  ) : (
                    <>
                      <div className="w-2 h-2 rounded-full bg-gray-400"></div>
                      <span className="text-xs text-gray-400 font-medium">Not Connected</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate('/integrations')}
            className={`px-6 py-3 rounded-lg font-medium transition-colors ${
              isDarkMode
                ? 'bg-slate-800 text-white hover:bg-slate-700'
                : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-300'
            }`}
          >
            ← Back to Integrations
          </button>

          <button
            onClick={proceedToWorkspace}
            disabled={selectedIntegrations.length === 0}
            className={`px-8 py-3 rounded-lg font-medium transition-all duration-200 flex items-center space-x-2 ${
              selectedIntegrations.length === 0
                ? 'bg-gray-400 cursor-not-allowed'
                : 'bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white shadow-lg'
            }`}
          >
            <span>Continue to Workspace</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>

      </div>
    </div>
  );
};

export default IntegrationSelector;
