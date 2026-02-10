# Console Features - Refactoring Documentation

## Overview
This directory contains all feature modules for the Console application, following a consistent, modular architecture pattern inspired by the `meetings` feature.

## Directory Structure

```
features/
├── chat/                   # Chat & Q&A functionality
├── documents/              # Document management (placeholder)
├── integrations/           # HubSpot & Jira integrations
├── meetings/               # Meeting bot & real-time transcription
└── sentiment/              # Sentiment analysis & insights
```

## Standard Feature Structure

Each feature follows this consistent pattern:

```
feature-name/
├── api.ts                  # API calls & backend communication
├── types.ts                # TypeScript interfaces & types
├── constants.ts            # Constants, configs, initial states
├── index.ts                # Barrel exports (public API)
├── FeatureName.tsx         # Main orchestrator component
├── hooks/                  # Custom React hooks
│   └── useFeatureName.ts   # Business logic hook
└── components/             # UI components
    ├── ComponentA.tsx
    └── ComponentB.tsx
```

## Feature Details

### 1. Chat Feature (`features/chat/`)
- **Purpose**: Chat interface with multiple search modes
- **Key Hook**: `useChat` - Manages chat state, messages, and API calls
- **Search Modes**: documents, beyond, graph
- **Components**: ChatInput, ChatHistory, SuggestedQuestions

### 2. Meetings Feature (`features/meetings/`)
- **Purpose**: Meeting bot control, live transcription, and analysis
- **Key Hook**: `useMeetingBot` - Bot lifecycle, SSE connection, polling
- **API**: Start/stop bot, SSE transcript streaming, sentiment polling
- **Components**: MeetingControls, TranscriptView, AnalysisView

### 3. Integrations Feature (`features/integrations/`)
- **Purpose**: HubSpot & Jira integrations for deal/task tracking
- **Key Hooks**: 
  - `useHubSpotIntegration` - HubSpot deals, tasks, sync
  - `useJiraIntegration` - Jira tasks, subtasks, sync
- **Features**: AI-powered filtering, batch operations, analysis
- **Components**: FilterChatbot, DealCard, TaskCard, Modals

### 4. Sentiment Feature (`features/sentiment/`)
- **Purpose**: Real-time sentiment analysis during meetings
- **Key Hook**: `useSentimentAnalysis` - Staggered data fetching, alerts
- **Analysis Types**: Critical alerts, buying signals, participant cards, MEDPIC
- **Features**: Priority-based polling, real-time streaming

### 5. Documents Feature (`features/documents/`)
- **Status**: Placeholder for future development

## Key Patterns

### 1. Custom Hooks Pattern
```typescript
export const useFeatureName = ({ session, ...config }) => {
  const [state, setState] = useState(initialState);
  
  const fetchData = useCallback(async () => {
    // API logic
  }, [dependencies]);
  
  const performAction = useCallback(() => {
    // Action logic
  }, [dependencies]);
  
  return {
    // State
    data,
    loading,
    error,
    
    // Actions
    fetchData,
    performAction
  };
};
```

### 2. API Module Pattern
```typescript
const BASE_URL = "...";

export const apiFunction = async (params, token) => {
  try {
    const response = await fetch(`${BASE_URL}/endpoint`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return await response.json();
  } catch (error) {
    console.error("Error:", error);
    return null; // Graceful failure
  }
};
```

### 3. Component Pattern
```typescript
interface ComponentProps {
  data: DataType;
  onAction: () => void;
}

export const Component: React.FC<ComponentProps> = ({ data, onAction }) => {
  // Minimal logic, mostly presentation
  return <div>...</div>;
};
```

### 4. Barrel Export Pattern
```typescript
// index.ts - Public API
export type { Type1, Type2 } from './types';
export { api1, api2 } from './api';
export { useHook } from './hooks/useHook';
export { default as Component } from './Component';
```

## Benefits of This Architecture

1. **Separation of Concerns**: Clear boundaries between API, business logic, and UI
2. **Reusability**: Hooks and components can be easily reused
3. **Testability**: Each layer can be tested independently
4. **Scalability**: Easy to add new features following the same pattern
5. **Maintainability**: Consistent structure makes code easy to understand
6. **Type Safety**: Comprehensive TypeScript coverage
7. **Developer Experience**: Clear public APIs via barrel exports

## Usage Examples

### Using a Feature Hook
```typescript
import { useMeetingBot } from './features/meetings';

const MyComponent = () => {
  const { 
    meetingUrl, 
    status, 
    sentimentData,
    connectBot, 
    disconnectBot 
  } = useMeetingBot();
  
  // Use the hook data and actions
};
```

### Importing from Feature
```typescript
// Import everything from feature
import { 
  useHubSpotIntegration,
  FilterChatbot,
  HubSpotDealCard,
  type HubSpotDeal
} from './features/integrations';

// Import main component
import MeetingFeature from './features/meetings';
```

## Migration Guide

If you need to refactor another feature to follow this pattern:

1. **Create folder structure**: `api.ts`, `types.ts`, `constants.ts`, `index.ts`, `hooks/`, `components/`
2. **Extract API calls**: Move all fetch logic to `api.ts`
3. **Define types**: Create interfaces in `types.ts`
4. **Create constants**: Move initial states and configs to `constants.ts`
5. **Create custom hook**: Extract business logic to `hooks/useFeatureName.ts`
6. **Create main component**: Orchestrator that uses the hook in `FeatureName.tsx`
7. **Update barrel export**: Export everything via `index.ts`
8. **Update imports**: Change imports throughout codebase

## Best Practices

1. ✅ Keep hooks focused on one feature area
2. ✅ Use TypeScript for all files
3. ✅ Handle errors gracefully with try-catch
4. ✅ Provide loading states for async operations
5. ✅ Use `useCallback` for functions passed as dependencies
6. ✅ Clean up effects (intervals, event listeners)
7. ✅ Document complex logic with comments
8. ✅ Follow naming conventions consistently

## Testing Recommendations

- **Unit Tests**: Test hooks with `@testing-library/react-hooks`
- **Integration Tests**: Test components with `@testing-library/react`
- **API Tests**: Mock API calls with `msw` or `jest.mock`
- **E2E Tests**: Use Playwright or Cypress for full flows

## Contributing

When adding new features:
1. Follow the standard structure
2. Create comprehensive types
3. Write clear API functions
4. Implement custom hooks with all business logic
5. Keep components presentational
6. Update this README with feature details
