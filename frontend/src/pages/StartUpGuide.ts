import { Settings, Database, Target, Link2, GraduationCap, BookOpen, UserCircle, PhoneCall, MessageSquare, BarChart3, Users2, FileText, TrendingUp, Clock, Headphones } from 'lucide-react';
import React from 'react';

export interface PhaseOption {
  id: string;
  title: string;
  icon: React.ElementType;
  description: string;
  content: string;
  badge?: string;
  imageLeft?: string;
  imageRight?: string;
  imageAspectRatio?: string;
  bulletPoints?: string[];
  tutorialNote?: string;
}

export interface Phase {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  options: PhaseOption[];
}

export const startupGuidePhases: Phase[] = [
  {
    id: 'pre-meeting',
    title: 'Pre-Meeting Setup',
    subtitle: 'Configure AI and prepare context',
    icon: Settings,
    options: [
      {
        id: 'content-hub',
        title: 'Content Hub',
        icon: Database,
        description: 'Upload documents and add reference websites.',
        content: 'Build your knowledge base with verified documents and websites for accurate AI responses.',
        badge: 'Important',
        imageLeft: '/tutorial/doc-location.png',
        imageRight: '/tutorial/web-agent-main.png',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Upload product specs, whitepapers, and case studies to Knowledge AI',
          'Add reference websites through Web Agent AI for real-time information',
          'AI retrieves answers from your sources during meetings automatically'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'personalization-hub',
        title: 'Personalization Hub',
        icon: Target,
        description: 'Set customer personas, goals, and focus keywords.',
        content: 'Configure AI behavior by selecting personas, answering styles, and defining meeting goals.',
        badge: 'Important',
        imageLeft: '/tutorial/answerstyles.png',
        imageRight: '/tutorial/meetingfocus.png',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Choose customer persona and select answering style that matches your approach',
          'Set meeting focus and define primary objectives for the conversation',
          'Add 5-10 focus keywords to help AI prioritize key topics',
          'Save changes to push settings to the main console'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'know-your-customer',
        title: 'Know Your Customer',
        icon: UserCircle,
        description: 'Deep customer analysis and strategic insights.',
        content: 'Generate customer intelligence and strategic keywords for better meeting preparation.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Access from Content Hub and add customer identity and your identity',
          'Answer guided questions about customer pain points and objectives',
          'Generate deep analysis with strategic keywords and talking points',
          'Review the detailed report and insights before your meeting'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'enterprise-hub',
        title: 'Enterprise Hub',
        icon: Link2,
        description: 'Connect CRM and project management systems.',
        content: 'Link HubSpot, Jira, or other tools for live contextual information during calls.',
        badge: 'Optional',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Navigate to Integrations page and connect your CRM (HubSpot) or project tools (Jira)',
          'Use Open Workspace for custom integrations if needed',
          'Select specific deals or records to track during meetings',
          'Configure track selection to display data in console (can also be done in-meeting)'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'coach-assist',
        title: 'Coach Assist',
        icon: GraduationCap,
        description: 'Practice responses with AI-generated quizzes.',
        content: 'Prepare for meetings with AI simulations, quizzes, and practice sessions.',
        badge: 'Optional',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Start simulator and upload specific product documentation',
          'Select audience type: technical, business, or other personas',
          'Practice with AI-generated Q&A sessions and interactive quizzes',
          'Build skills to handle difficult questions before meetings'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      }
    ]
  },
  {
    id: 'in-meeting',
    title: 'In-Meeting Actions',
    subtitle: 'Real-time assistance and tracking',
    icon: PhoneCall,
    options: [
      {
        id: 'bot-connection',
        title: 'Bot Connection & NoteTaker',
        icon: MessageSquare,
        description: 'Connect bot and start conversation tracking.',
        content: 'Activate AI assistant to capture live transcriptions and track conversations.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Paste your meeting link and click to admit the bot to your call',
          'Open Conversational Assist (NoteTaker) to begin capturing transcriptions',
          'System automatically tracks conversation by speaker with timestamps'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'meeting-questions',
        title: 'Generate Meeting Questions',
        icon: FileText,
        description: 'Get AI-suggested questions and strategic keywords.',
        content: 'Generate relevant questions and view strategic keywords to guide your conversation.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Click "Generate Meeting Questions" to get AI-suggested questions based on context',
          'View strategic keywords panel to see highlighted focus areas',
          'AI retrieves answers from your knowledge base in real-time when questions arise'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'medpick-analysis',
        title: 'MEDPIC & Live Analysis',
        icon: BarChart3,
        description: 'Analyze conversations with sales frameworks.',
        content: 'Track custom goals, sentiment, and sales framework analysis in real-time.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Access Custom Goal Analysis to track progress toward meeting objectives',
          'View MEDPIC scoring and other sales framework metrics during conversation',
          'Monitor Live Sentiment Playbook for real-time customer engagement insights',
          'Click "Analyze" button anytime for instant conversation analysis'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'enterprise-tracking',
        title: 'Enterprise Tracking',
        icon: TrendingUp,
        description: 'View and update CRM deals and tasks.',
        content: 'Access live CRM data and update deals or tasks without leaving the meeting.',
        badge: 'Optional',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'View tracks and deals selected from Enterprise Hub integration',
          'Check current status of deals, tasks, and recent activities',
          'Make updates to deal stages or task statuses directly from console',
          'Changes sync automatically back to your CRM or project tools'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'conversational-assist',
        title: 'Conversational Assist Features',
        icon: Users2,
        description: 'Build templates and track custom goals.',
        content: 'Use advanced features for tracking, summarization, and stakeholder mapping.',
        badge: 'Optional',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Create custom templates to track specific patterns like objections or feature requests',
          'Enable custom goal tracking to monitor meeting objectives in real-time',
          'Use automatic summary generation to build structured meeting notes',
          'Activate stakeholder mapping to identify decision-makers and organizational structure'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      }
    ]
  },
  {
    id: 'post-meeting',
    title: 'Post-Meeting Actions',
    subtitle: 'Review, share, and optimize',
    icon: Clock,
    options: [
      {
        id: 'save-share',
        title: 'Save & Share Summary',
        icon: FileText,
        description: 'Export and distribute meeting insights.',
        content: 'Save meeting summaries as PDF and share with stakeholders.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Access summary from Conversational Assist panel after meeting',
          'Review for accuracy and ensure all key points are captured',
          'Click "Save as PDF" to export professionally formatted document',
          'Share PDF with team members via email or other channels'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'meeting-logs',
        title: 'Meeting Analysis & Logs',
        icon: BarChart3,
        description: 'Access recordings and analytics.',
        content: 'Review past meetings, recordings, and performance analytics.',
        badge: 'Important',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Access Meeting Logs to view archive of all recorded meetings',
          'Click any meeting to view recording, transcript, and analysis',
          'Review average meeting duration and efficiency patterns',
          'Analyze performance trends like talk-listen ratio and sentiment scores'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      },
      {
        id: 'support-optimization',
        title: 'Support & Optimization',
        icon: Headphones,
        description: 'Get help and request features.',
        content: 'Report issues, ask questions, and submit feature requests.',
        badge: 'Optional',
        imageLeft: '',
        imageRight: '',
        imageAspectRatio: '2.6:1',
        bulletPoints: [
          'Use "Report an Issue" to submit bug reports with screenshots',
          'Access "Ask a Question" portal for help with features and best practices',
          'Submit feature requests through the feedback form',
          'Review personalized optimization tips based on your usage patterns'
        ],
        tutorialNote: 'For more details, refer to Tutorials'
      }
    ]
  }
];