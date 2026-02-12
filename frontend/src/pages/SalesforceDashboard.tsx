import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from '../AuthContext';
import { CheckCircle, Loader, MessageCircle } from 'lucide-react';
import SalesforceChatbot from '../components/SalesforceChatbot';

interface Opportunity {
  deal_id: string;
  deal_name: string;
  stage?: string | null;
  amount?: string;
  close_date?: string | null;
  priority?: string | null;
  owner_name?: string | null;
}

interface Task {
  task_id: string;
  title: string;
  description?: string;
  status: string;
  priority?: string;
  due_date?: string | null;
  assignee_id?: string | null;
  assignee_name?: string | null;
  deal_id?: string;
}

const BASE_URL =
  import.meta.env.VITE_API_URL ||
  "https://recall-backend-production-409019309412.us-central1.run.app";

export default function SalesforceDashboard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { session } = useAuth();

  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [expandedOpp, setExpandedOpp] = useState<string | null>(null);
  const [dealTasks, setDealTasks] = useState<Record<string, Task[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [selectedDealIds, setSelectedDealIds] = useState<string[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);

  // Fetch deals from integrations endpoint
  const fetchOpps = async () => {
    try {
      const res = await fetch(`${BASE_URL}/integrations/salesforce/deals`);
      if (!res.ok) throw new Error('Failed to fetch opportunities');
      const data = await res.json();
      setOpps(data.deals || []);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch opportunities');
    }
  };

  /* ---------------- CHECK CONNECTION ---------------- */
  useEffect(() => {
    const oauthError = searchParams.get('error');
    if (oauthError) {
      const desc = searchParams.get('error_description') || '';
      if (oauthError === 'OAUTH_APP_ACCESS_DENIED') {
        setError('Connection failed: your Salesforce admin must approve this Connected App or allow self-authorization.');
      } else {
        setError(`OAuth failed: ${oauthError}${desc ? ' — ' + decodeURIComponent(desc) : ''}`);
      }
      setLoading(false);
      return;
    }

    const check = async () => {
      try {
        const res = await fetch(`${BASE_URL}/integrations/salesforce/connection`);
        if (!res.ok) throw new Error('Not connected');
        const data = await res.json();
        setConnected(data.connected === true);
        if (data.connected) {
          await fetchOpps();
        }
      } catch (err) {
        setConnected(false);
      } finally {
        setLoading(false);
      }
    };

    check();
  }, [searchParams]);

  // If OAuth callback landed with ?connected=true, re-check connection and fetch deals
  useEffect(() => {
    if (searchParams.get('connected') === 'true') {
      (async () => {
        setLoading(true);
        try {
          const res = await fetch(`${BASE_URL}/integrations/salesforce/connection`);
          if (res.ok) {
            const data = await res.json();
            if (data.connected) {
              setConnected(true);
              await fetchOpps();
            }
          }
        } catch (err) {
          console.error('Error checking connection after OAuth', err);
        } finally {
          setLoading(false);
        }
      })();
    }
  }, [searchParams]);

  /* ---------------- LOAD TASKS ---------------- */
  const loadTasks = async (oppId: string) => {
    console.log('🔵 loadTasks called for:', oppId);
    console.log('🔵 Current expandedOpp:', expandedOpp);
    
    // If clicking the same deal that's already expanded, collapse it
    if (expandedOpp === oppId) {
      console.log('🔵 Collapsing deal:', oppId);
      setExpandedOpp(null);
      return;
    }

    // Otherwise, collapse any other deal and expand this one
    console.log('🔵 Expanding deal:', oppId, 'Collapsing:', expandedOpp);
    setExpandedOpp(oppId);
    
    // Only fetch tasks if we haven't already
    if (dealTasks[oppId]) {
      console.log('🔵 Using cached tasks for', oppId);
      return;
    }
    
    try {
      const res = await fetch(`${BASE_URL}/integrations/salesforce/deals/${oppId}/tasks`);
      if (!res.ok) throw new Error('Failed to fetch tasks');
      const data = await res.json();
      console.log('🔵 Fetched tasks for', oppId, ':', data.tasks?.length || 0, 'tasks');
      setDealTasks(prev => ({ ...prev, [oppId]: data.tasks || [] }));
    } catch (err: any) {
      console.error('🔴 Error loading tasks:', err);
      setError(err.message);
      setExpandedOpp(null);
    }
  };

  /* ---------------- TOGGLE DEAL SELECTION ---------------- */
  const toggleDealSelection = (dealId: string) => {
    setSelectedDealIds(prev => 
      prev.includes(dealId) 
        ? prev.filter(id => id !== dealId)
        : [...prev, dealId]
    );
  };

  // Toggle individual task selection (by task_id)
  const toggleTaskSelection = (taskId: string) => {
    setSelectedTaskIds(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  /* ---------------- TRACK SELECTED DEALS ---------------- */
  const trackSelectedDeals = async () => {
    if (syncing) return;
    
    if (selectedDealIds.length === 0) {
      alert('Please select at least one deal to track');
      return;
    }

    setSyncing(true);
    setError(null);

    try {
      // Get full deal details for selected deals
      const selectedDeals = opps.filter(opp => selectedDealIds.includes(opp.deal_id));
      
      // Log the deals being tracked
      console.log('🎯 === TRACKING SALESFORCE DEALS ===');
      console.log(`📊 Tracking ${selectedDealIds.length} deal(s)`);
      console.log('Selected Deals:', selectedDeals.map(deal => ({
        id: deal.deal_id,
        name: deal.deal_name,
        stage: deal.stage,
        amount: deal.amount,
        close_date: deal.close_date,
        owner: deal.owner_name,
        priority: deal.priority
      })));
      console.log('Deal IDs:', selectedDealIds);
      console.log('====================================');

      const response = await fetch(`${BASE_URL}/integrations/salesforce/deals/select`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ deal_ids: selectedDealIds })
      });

      if (!response.ok) {
        throw new Error('Failed to track deals');
      }

      // Prepare selected tasks belonging to the selected deals
      const selectedTasksPayload: Task[] = [];
      selectedDealIds.forEach(dealId => {
        const tasks = dealTasks[dealId] || [];
        tasks.forEach(t => {
          if (selectedTaskIds.has(t.task_id)) {
            selectedTasksPayload.push({
              task_id: t.task_id,
              title: t.title,
              description: t.description || '',
              status: t.status,
              priority: t.priority || 'Normal',
              due_date: t.due_date || null,
              assignee_id: t.assignee_id || null,
              assignee_name: t.assignee_name || null,
              deal_id: dealId
            });
          }
        });
      });

      // If any tasks selected, send to backend to track
      if (selectedTasksPayload.length > 0) {
        const taskRes = await fetch(`${BASE_URL}/integrations/salesforce/tasks/select-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`
          },
          body: JSON.stringify({ tasks: selectedTasksPayload })
        });

        if (!taskRes.ok) {
          console.warn('Failed to track selected tasks');
        }
      }

      console.log('✅ Successfully tracked deals!');
      alert(`✓ Tracked ${selectedDealIds.length} deal(s) and ${selectedTasksPayload.length} task(s)!`);
      setSelectedDealIds([]);
      setSelectedTaskIds(new Set());
      navigate('/');
    } catch (err: any) {
      console.error('❌ Error tracking deals:', err);
      setError(err.message || 'Failed to track deals');
    } finally {
      setSyncing(false);
    }
  };

  /* ---------------- OAUTH CONNECT ---------------- */
  const connectSalesforce = async () => {
    try {
      const res = await fetch(`${BASE_URL}/integrations/salesforce/auth/initiate`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      if (res.ok) {
        const data = await res.json();      try {
        const parsed = new URL(data.auth_url);
        const host = parsed.hostname.toLowerCase();
        if (!/salesforce\.com$/.test(host) && !host.includes('salesforce.com')) {
          console.error('Rejecting non-salesforce auth_url', host, data.auth_url);
          setError('Salesforce backend misconfigured (SF_LOGIN_URL). Please contact your admin.');
          return;
        }
      } catch (err) {
        console.error('Invalid auth_url returned from server', err, data);
        setError('Invalid auth URL returned by backend');
        return;
      }
        window.location.href = data.auth_url;
        return;
      }

      // If initiate isn't available, fallback to redirect endpoint
      console.warn('Initiate endpoint failed, falling back to redirect');
      window.location.href = `${BASE_URL}/auth/salesforce/login`;
    } catch (err: any) {
      console.error('Error initiating Salesforce OAuth', err);
      // final fallback: redirect
      window.location.href = `${BASE_URL}/auth/salesforce/login`;
    }
  };

  /* ---------------- UI STATES ---------------- */
  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f1a] text-gray-400">
        Loading Salesforce…
      </div>
    );

  if (!connected)
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f1a]">
        <div className="bg-[#11162a] border border-white/10 rounded-xl p-8 text-center w-[360px]">
          <img
            src="https://cdn.worldvectorlogo.com/logos/salesforce-2.svg"
            className="w-16 mx-auto mb-6"
          />
          <h2 className="text-2xl font-bold text-white mb-3">
            Connect Salesforce
          </h2>
          <p className="text-gray-400 mb-6">
            Sync opportunities and tasks from Salesforce
          </p>

          {error && (
            <div className="bg-red-500/10 text-red-400 p-3 rounded mb-4 text-sm text-left">
              <div>{error}</div>
              {error.includes('admin must approve') && (
                <div className="mt-2 text-xs text-gray-300">
                  Ask your Salesforce admin to either set the Connected App's <strong>Permitted Users</strong> to "All users may self-authorize" or pre-authorize this app for your Profile/Permission Set.
                  See the integration docs in the repo for exact steps.
                </div>
              )}
            </div>
          )}

          <button
            onClick={connectSalesforce}
            className="w-full py-3 rounded-lg bg-orange-600 hover:bg-orange-700 transition text-white font-semibold"
          >
            Connect Now
          </button>

          <button
            onClick={() => navigate("/integrations")}
            className="mt-4 text-gray-400 hover:text-white text-sm"
          >
            ← Back
          </button>
        </div>
      </div>
    );

  /* ---------------- MAIN DASHBOARD ---------------- */
  return (
    <div className="min-h-screen bg-[#0b0f1a] text-white p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white">Salesforce Opportunities</h1>
          <p className="text-gray-400 mt-1">{opps.length} opportunities</p>
        </div>
        
        <div className="flex items-center space-x-3">
          <button
            onClick={() => {
              fetchOpps();
            }}
            className="p-2 rounded-lg hover:bg-[#11162a] transition-colors"
            title="Refresh opportunities"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
          
          <button
            onClick={() => {
              trackSelectedDeals();
            }}
            disabled={syncing || selectedDealIds.length === 0}
            className={`px-6 py-2 rounded-lg font-semibold transition-all duration-200 ${
              syncing || selectedDealIds.length === 0
                ? 'bg-gray-600 cursor-not-allowed text-gray-400'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {syncing ? (
              <span className="flex items-center space-x-2">
                <Loader className="w-4 h-4 animate-spin" />
                <span>Tracking...</span>
              </span>
            ) : (
              `Track ${selectedDealIds.length || ''} • ${selectedTaskIds.size} task${selectedTaskIds.size !== 1 ? 's' : ''}`
            )}
          </button>
          
          <button
            onClick={() => setSelectedDealIds([])}
            disabled={selectedDealIds.length === 0}
            className={`px-6 py-2 rounded-lg font-semibold transition-colors ${
              selectedDealIds.length === 0
                ? 'bg-gray-700 cursor-not-allowed text-gray-500'
                : 'bg-gray-600 hover:bg-gray-500 text-white'
            }`}
          >
            Clear
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 text-red-400 p-3 rounded mb-4">
          {error}
        </div>
      )}

      {/* Opportunities Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
        {opps.map((opp) => (
          <div
            key={opp.deal_id}
            onClick={() => toggleDealSelection(opp.deal_id)}
            className={`relative p-5 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
              selectedDealIds.includes(opp.deal_id)
                ? 'border-blue-500 bg-[#1a2237]'
                : 'border-gray-700 hover:border-gray-600 bg-[#161b2e]'
            }`}
          >
              {/* Selection Indicator */}
              {selectedDealIds.includes(opp.deal_id) && (
                <div className="absolute top-4 right-4">
                  <CheckCircle className="w-6 h-6 text-blue-500" />
                </div>
              )}

              {/* Deal Name */}
              <h2 className="text-lg font-semibold text-white mb-1 pr-8">
                {opp.deal_name}
              </h2>
              
              {/* Stage */}
              <p className="text-sm text-gray-400 mb-3">
                Stage: {opp.stage || "N/A"}
              </p>
              
              {/* Amount */}
              <p className="text-2xl font-bold text-teal-400 mb-2">
                ${opp.amount ? parseFloat(opp.amount).toLocaleString() : "0"}
              </p>
              
              {/* Close Date */}
              <p className="text-sm text-gray-500 mb-4">
                Close: {opp.close_date || "N/A"}
              </p>

              {/* Tasks Section */}
              <div 
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="mt-auto pt-4 border-t border-gray-700/50"
              >
                <div className="flex items-center justify-between">
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      loadTasks(opp.deal_id);
                    }}
                    className="text-sm text-gray-400 hover:text-white transition-colors flex items-center space-x-1"
                  >
                    <span>Tasks</span>
                    <svg 
                      className={`w-4 h-4 transition-transform ${expandedOpp === opp.deal_id ? 'rotate-180' : ''}`} 
                      fill="none" 
                      stroke="currentColor" 
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      // TODO: Add task creation logic
                    }}
                    className="text-sm text-green-400 hover:text-green-300 transition-colors flex items-center space-x-1"
                  >
                    <span>+</span>
                    <span>Add Task</span>
                  </button>
                </div>

                {/* Tasks List */}
                {expandedOpp === opp.deal_id && dealTasks[opp.deal_id] && dealTasks[opp.deal_id].length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="mt-3 space-y-2"
                  >
                    {dealTasks[opp.deal_id].map((t) => (
                      <div
                        key={t.task_id}
                        className="bg-[#1a1f2e] p-3 rounded-lg"
                      >
                        <div className="flex items-start space-x-3 mb-2">
                          <input
                            type="checkbox"
                            checked={selectedTaskIds.has(t.task_id)}
                            onChange={() => toggleTaskSelection(t.task_id)}
                            className="mt-1 w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
                          />
                          <p className="font-medium text-white text-base">{t.title}</p>
                        </div>

                        {/* Status + date (left) and Priority (right) */}
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-gray-400">
                            {t.status}
                            {t.due_date ? ` • ${t.due_date}` : ''}
                          </span>
                          {t.priority && (
                            <div className="flex items-center space-x-1">
                              <svg className="w-3 h-3 text-orange-400" fill="currentColor" viewBox="0 0 20 20">
                                <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zM15.657 5.757a1 1 0 00-1.414-1.414l-.707.707a1 1 0 001.414 1.414l.707-.707zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM5.05 6.464A1 1 0 106.464 5.05l-.707-.707a1 1 0 00-1.414 1.414l.707.707zM5 10a1 1 0 01-1 1H3a1 1 0 110-2h1a1 1 0 011 1zM8 16v-1h4v1a2 2 0 11-4 0zM12 14c.015-.34.208-.646.477-.859a4 4 0 10-4.954 0c.27.213.462.519.476.859h4.002z" />
                              </svg>
                              <span className="text-orange-400">{t.priority}</span>
                            </div>
                          )}
                        </div>

                        {/* Assignee row */}
                        {t.assignee_name && (
                          <div className="flex items-center space-x-2 text-sm text-purple-200">
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                            </svg>
                            <span>{t.assignee_name}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </motion.div>
                )}
                {expandedOpp === opp.deal_id && dealTasks[opp.deal_id] && dealTasks[opp.deal_id].length === 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="mt-3"
                  >
                    <p className="text-gray-400 text-sm py-2">
                      No tasks found
                    </p>
                  </motion.div>
                )}
              </div>
            </div>
          ))}
      </div>

      {/* Chatbot */}
      <SalesforceChatbot 
        opportunities={opps} 
        isOpen={chatbotOpen}
        onClose={() => setChatbotOpen(false)}
      />

      {/* Floating Chatbot Button */}
      {!chatbotOpen && (
        <button
          onClick={() => setChatbotOpen(true)}
          className="fixed bottom-6 right-6 p-3 bg-blue-600 hover:bg-blue-700 rounded-full shadow-lg transition-all duration-200 hover:scale-110 z-40"
          title="Open Salesforce Assistant"
        >
          <MessageCircle className="w-6 h-6 text-white" />
        </button>
      )}
    </div>
  );
}
