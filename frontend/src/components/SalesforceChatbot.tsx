import { useState, useRef, useEffect } from 'react';
import { Send, X, MessageCircle } from 'lucide-react';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: Date;
}

interface SalesforceChatbotProps {
  opportunities: any[];
  isOpen: boolean;
  onClose: () => void;
}

const SALESFORCE_PROMPTS = [
  "Show me high-value deals at risk",
  "Which deals are closing this week?",
  "Create tasks for my deals",
  "What's the status of my pipeline?",
  "Help me prioritize my opportunities",
  "Which deals need follow-up?",
  "Summarize my sales metrics"
];

export default function SalesforceChatbot({ opportunities, isOpen, onClose }: SalesforceChatbotProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      text: "Hello! I'm your Salesforce assistant. I can help you analyze deals, create tasks, and manage your pipeline. What would you like to know?",
      sender: 'bot',
      timestamp: new Date()
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const generateBotResponse = (userMessage: string): string => {
    const lowerMessage = userMessage.toLowerCase();

    // High-value deals analysis
    if (lowerMessage.includes('high-value') || lowerMessage.includes('risk')) {
      const sortedDeals = [...opportunities]
        .sort((a, b) => (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0))
        .slice(0, 3);
      
      if (sortedDeals.length === 0) {
        return "You don't have any deals yet. Track some opportunities to get started!";
      }

      return `📊 Top deals by value:\n\n${sortedDeals
        .map((d, i) => `${i + 1}. **${d.deal_name}** - $${parseFloat(d.amount).toLocaleString()}\n   Stage: ${d.stage || 'Unknown'}\n   Close: ${d.close_date || 'TBD'}`)
        .join('\n\n')}\n\nWould you like me to create follow-up tasks for any of these?`;
    }

    // Deals closing soon
    if (lowerMessage.includes('closing') || lowerMessage.includes('this week')) {
      const thisWeek = opportunities.filter(d => {
        if (!d.close_date) return false;
        const closeDate = new Date(d.close_date);
        const today = new Date();
        const weekFromNow = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
        return closeDate >= today && closeDate <= weekFromNow;
      });

      if (thisWeek.length === 0) {
        return "✓ Great news! No deals are closing this week. Your pipeline is on track.";
      }

      return `⏰ **Deals closing this week:**\n\n${thisWeek
        .map(d => `• **${d.deal_name}** - $${parseFloat(d.amount).toLocaleString()}\n  Close Date: ${d.close_date}`)
        .join('\n\n')}\n\nMake sure to follow up with the account owners!`;
    }

    // Create tasks
    if (lowerMessage.includes('create task') || lowerMessage.includes('task for')) {
      return "📝 I can help you create tasks! Here's what I recommend:\n\n✓ Follow up on stalled deals\n✓ Schedule demos for pipeline deals\n✓ Send proposals for interested prospects\n✓ Check in on closed deals for upsells\n\nClick the '✨ Task Suggestions' button on the main dashboard to generate AI-powered task recommendations!";
    }

    // Pipeline status
    if (lowerMessage.includes('pipeline') || lowerMessage.includes('status') || lowerMessage.includes('metrics')) {
      const totalAmount = opportunities.reduce((sum, d) => sum + (parseFloat(d.amount) || 0), 0);
      const byStage: Record<string, number> = {};
      
      opportunities.forEach(d => {
        const stage = d.stage || 'Unknown';
        byStage[stage] = (byStage[stage] || 0) + 1;
      });

      return `📈 **Pipeline Overview:**\n\n**Total Opportunities:** ${opportunities.length}\n**Total Pipeline Value:** $${totalAmount.toLocaleString()}\n\n**By Stage:**\n${Object.entries(byStage)
        .map(([stage, count]) => `• ${stage}: ${count} deal(s)`)
        .join('\n')}\n\nYour pipeline is healthy! Focus on deals closing soon and nurture early-stage opportunities.`;
    }

    // Prioritize opportunities
    if (lowerMessage.includes('prioritize') || lowerMessage.includes('important')) {
      const sorted = [...opportunities]
        .sort((a, b) => (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0))
        .slice(0, 5);

      if (sorted.length === 0) {
        return "No opportunities to prioritize. Add some deals to your pipeline!";
      }

      return `🎯 **Top Priorities (by value):**\n\n${sorted
        .map((d, i) => `${i + 1}. **${d.deal_name}**\n   Amount: $${parseFloat(d.amount).toLocaleString()}\n   Stage: ${d.stage || 'Unknown'}`)
        .join('\n\n')}\n\nFocus your energy on closing these deals!`;
    }

    // Follow-up needed
    if (lowerMessage.includes('follow-up') || lowerMessage.includes('follow up')) {
      const needFollowUp = opportunities.filter(d => {
        const stage = d.stage?.toLowerCase() || '';
        return stage.includes('proposal') || stage.includes('negotiation') || stage.includes('qualified');
      });

      if (needFollowUp.length === 0) {
        return "✓ All your deals are moving forward! No immediate follow-ups needed.";
      }

      return `🔔 **Deals needing follow-up:**\n\n${needFollowUp
        .map(d => `• **${d.deal_name}** (${d.stage})\n  Amount: $${parseFloat(d.amount).toLocaleString()}`)
        .join('\n\n')}\n\nI recommend reaching out today to move these forward!`;
    }

    // Suggestions if no match
    return "I can help you with:\n\n• Analyzing high-value deals\n• Finding deals closing soon\n• Creating tasks and follow-ups\n• Reviewing your pipeline\n• Prioritizing opportunities\n\nTry asking 'Show me high-value deals' or 'What's closing this week?'";
  };

  const handleSendMessage = async () => {
    if (!input.trim()) return;

    const userMessage = input.trim();
    setInput('');

    // Add user message
    const userMsg: Message = {
      id: Date.now().toString(),
      text: userMessage,
      sender: 'user',
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    // Simulate bot thinking delay
    setTimeout(() => {
      const botResponse = generateBotResponse(userMessage);
      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: botResponse,
        sender: 'bot',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, botMsg]);
      setLoading(false);
    }, 800);
  };

  const handleQuickPrompt = (prompt: string) => {
    setInput(prompt);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-4 right-4 w-96 h-[600px] bg-gradient-to-b from-[#0f1419] to-[#1a1f2e] rounded-xl shadow-2xl border border-gray-700 flex flex-col z-50 animate-in fade-in slide-in-from-bottom-4">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-700 bg-gradient-to-r from-blue-600/20 to-purple-600/20">
        <div className="flex items-center space-x-2">
          <MessageCircle className="w-5 h-5 text-blue-400" />
          <h3 className="font-semibold text-white">Salesforce Assistant</h3>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-gray-700 rounded-lg transition-colors"
        >
          <X className="w-5 h-5 text-gray-400" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-xs px-4 py-2 rounded-lg ${
                msg.sender === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-700 text-gray-100'
              }`}
            >
              <p className="text-sm whitespace-pre-wrap">{msg.text}</p>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-700 text-gray-100 px-4 py-2 rounded-lg">
              <div className="flex space-x-2">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100"></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200"></div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      {messages.length === 1 && (
        <div className="px-4 py-2 border-t border-gray-700 max-h-24 overflow-y-auto">
          <p className="text-xs text-gray-400 mb-2">Quick suggestions:</p>
          <div className="flex flex-wrap gap-2">
            {SALESFORCE_PROMPTS.slice(0, 3).map((prompt, i) => (
              <button
                key={i}
                onClick={() => handleQuickPrompt(prompt)}
                className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 px-3 py-1 rounded-full transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div className="p-4 border-t border-gray-700 flex space-x-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage();
            }
          }}
          placeholder="Ask me about your deals..."
          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
        <button
          onClick={handleSendMessage}
          disabled={loading || !input.trim()}
          className="p-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
        >
          <Send className="w-4 h-4 text-white" />
        </button>
      </div>
    </div>
  );
}
