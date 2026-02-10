# not the latest code (recall- different users but in-state only)
from fastapi import Depends, FastAPI, BackgroundTasks, Request, Form, HTTPException
from fastapi.responses import StreamingResponse, HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import asyncio, json, os, re
import requests
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
from collections import defaultdict
from dotenv import load_dotenv
from web import html, SYS_PROMPT, sys_prompt2, sys_prompt3, sys_prompt4, sys_prompt5  
import httpx

#redis/supabase imports
from supabase import Client, create_client
import redis.asyncio as redis
from contextlib import asynccontextmanager

# Global Redis clients
redis_client = None
redis_pubsub_client = None

# Load environment variables
load_dotenv()

# Bot segregated in-memory storage
user_bot_mapping: Dict[str, str] = {}  # user_id -> bot_id
transcript_storage: Dict[str, List[dict]] = defaultdict(list)  # bot_id -> list of transcript dicts
question_storage: Dict[str, List[dict]] = defaultdict(list)    # bot_id -> list of question dicts
question_history: Dict[str, List[str]] = defaultdict(list)     # bot_id -> list of question strings

# Real-time queues for each bot
transcript_queues: Dict[str, asyncio.Queue] = defaultdict(lambda: asyncio.Queue())
question_queues: Dict[str, asyncio.Queue] = defaultdict(lambda: asyncio.Queue())

# API Keys and Configuration
groq_api_key = os.getenv("GROQ_API_KEY")
openai_api_key = os.getenv("OPENAI_API_KEY")
RECALL_API_KEY = os.getenv("RECALL_API_KEY")
WEBHOOK_SERVER_URL = os.getenv("WEBHOOK_SERVER_URL")
APP_ENV = os.getenv("APP_ENV", "development")
DEFAULT_TEST_USER_ID = "fd3ff615-b248-4e8f-84f1-ff458bf30d48" # Your test user UUID

# LLM Model Setup
if openai_api_key:
    model = ChatOpenAI(model="gpt-4o-mini", api_key=openai_api_key)
elif groq_api_key:
    model = ChatGroq(model="llama-3.3-70b-versatile", api_key=groq_api_key)
else:
    raise ValueError("Either GROQ_API_KEY or OPENAI_API_KEY must be set")

# Auto-detect webhook URL for Cloud Run
if not WEBHOOK_SERVER_URL:
    service_url = os.getenv("K_SERVICE", "")
    if service_url:
        WEBHOOK_SERVER_URL = f"https://{service_url}/webhook/recall/transcript"
    else:
        WEBHOOK_SERVER_URL = "https://d85c11d6f0b6.ngrok-free.app/webhook/recall/transcript"

# Groq Configuration for Sentiment Analysis
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "llama-3.3-70b-versatile"

# --- Supabase Client ---
supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_KEY")
if not supabase_url or not supabase_key:
    raise ValueError("SUPABASE_URL and SUPABASE_KEY must be set.")
supabase: Client = create_client(supabase_url, supabase_key)



@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client, redis_pubsub_client
    print("inside lifespan")
    redis_url = os.getenv("REDIS_URL")
    if not redis_url:
        raise ValueError("REDIS_URL must be set for production state management.")
    redis_client = redis.from_url(redis_url, decode_responses=True)
    redis_pubsub_client = redis.from_url(redis_url, decode_responses=True)
    yield
    # Cleanup
    await redis_client.close()
    await redis_pubsub_client.close()


app = FastAPI(title="Recall Meeting Transcript API with Sentiment Analysis", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins
    allow_credentials=True,
    allow_methods=["*"],  # Allows all methods
    allow_headers=["*"],  # Allows all headers
)
# ==============================================================================
# 2. AUTHENTICATION
# ==============================================================================

async def get_user_id_from_token(request: Request) -> str:
    """Validates the bearer token and returns the user ID, with a dev fallback."""
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        if APP_ENV == "development":
            print("⚠️ No Authorization header. Using default test user.")
            return DEFAULT_TEST_USER_ID
        raise HTTPException(status_code=401, detail="Authorization header is required.")

    try:
        scheme, token = auth_header.split()
        if scheme.lower() != "bearer":
            raise HTTPException(status_code=401, detail="Invalid authentication scheme.")
        
        user_response = await asyncio.to_thread(supabase.auth.get_user, token)
        if not user_response.user:
            raise HTTPException(status_code=401, detail="Invalid or expired token.")
        
        return user_response.user.id
    except Exception:
        if APP_ENV == "development":
            print("⚠️ Authentication failed. Falling back to default test user.")
            return DEFAULT_TEST_USER_ID
        raise HTTPException(status_code=401, detail="Could not validate credentials.")

# add the pydantic models
# ===== PYDANTIC MODELS =====
class FullModelResponse(BaseModel):
    is_question: bool = Field(description="whether the provided message contains a relevant question or not")
    question: Optional[str] = Field(description="the question detected in the message (might be explicit or implicit)")
    explanation: str = Field(description="the explanation for the detection")

class TranscriptSegment(BaseModel):
    id: Optional[int] = None; start: float; end: float; text: str
    language: str = "en"; created_at: Optional[str] = None; speaker: Optional[str] = None
    absolute_start_time: str; absolute_end_time: str

class Transcript(BaseModel):
    id: int; platform: str = "recall"; meeting_id: Optional[str] = None
    constructed_meeting_url: str; status: str; start_time: str
    end_time: Optional[str]; segments: List[TranscriptSegment]

class CriticalAlert(BaseModel):
    id: str; timestamp: str; phrase: str; severity: str; alert_type: str
    context: str; speaker: str; acknowledged: bool = False; suggestion: str = ""

class BuyingSignal(BaseModel):
    phrase: str; timestamp: str; speaker: str; signal_type: str; points: int; confidence: float

class ParticipantCard(BaseModel):
    speaker: str; role: str; status: str; status_color: str; speaking_percentage: float
    total_words: int; buying_signals_count: int; concerns_count: int
    concerns_list: List[str]; action_needed: str; last_activity: str

class ConversationHealth(BaseModel):
    overall_score: float; health_status: str; risk_factors: List[str]
    positive_indicators: List[str]; recommendation: str; trend: str

class ParticipantEngagement(BaseModel):
    speaker: str; speaking_time_seconds: float; speaking_percentage: float
    total_words: int; segment_count: int

class MedpicQnA(BaseModel):
    question: str; answer: str; timestamp: str; speakers: List[str]
    duration_seconds: float = 0.0; segment_start: int = 0; segment_end: int = 0

class MedpicCategory(BaseModel):
    discussed: bool = False; percentage_of_meeting: float = 0.0
    total_discussion_seconds: float = 0.0; qna_list: List[MedpicQnA] = []
    current_qna_index: int = 0; total_qna_count: int = 0

class MedpicProgress(BaseModel):
    metrics: MedpicCategory = MedpicCategory(); economic_buyer: MedpicCategory = MedpicCategory()
    decision_criteria: MedpicCategory = MedpicCategory(); decision_process: MedpicCategory = MedpicCategory()
    identify_pain: MedpicCategory = MedpicCategory(); champion: MedpicCategory = MedpicCategory()
    total_meeting_duration: float = 0.0; most_discussed_category: str = ""; least_discussed_category: str = ""

class MeetingGoal(BaseModel):
    id: str; user_id: str; goal_description: str
    evaluation_strictness: str = "medium"; emoji_icon: Optional[str] = None

class MeetingGoalCreate(BaseModel):
    goal_description: str = Field(..., min_length=3); evaluation_strictness: str = "medium"
    emoji_icon: Optional[str] = None

class CustomGoalProgress(BaseModel):
    goal: MeetingGoal; is_achieved: bool = False; evidence: str = "No evidence found."

class SentimentAnalysisResponse(BaseModel):
    critical_alerts: List[CriticalAlert]; buying_signals: Dict[str, Any]
    participant_cards: List[ParticipantCard]; conversation_health: ConversationHealth
    engagement_scores: List[ParticipantEngagement]; medpic_progress: MedpicProgress
    custom_goals_progress: List[CustomGoalProgress] = []; last_updated: str

# ==============================================================================
# 4. CONFIGURATION & CONSTANTS
# ==============================================================================

ROLE_KEYWORDS = {
    "ceo": ["ceo", "chief executive", "president", "founder"],
    "cto": ["cto", "chief technology", "tech lead", "technical director"],
    "cfo": ["cfo", "chief financial", "finance director", "controller"],
    "manager": ["manager", "director", "head of", "vp", "vice president"],
    "procurement": ["procurement", "purchasing", "buyer", "sourcing"],
}

CRITICAL_TRIGGERS = {
    "negative_high": [
        r"\b(end the call|not interested|waste of time|wrong solution|competitor)\b",
        r"\b(cancel|terminate|stop|abort)\b.*\b(meeting|call|demo)\b",
        r"\b(completely wrong|totally off|way off base)\b"
    ],
    "negative_medium": [
        r"\b(too expensive|can't afford|over budget|price is high)\b",
        r"\b(need to think|think about it|discuss internally|talk to team)\b",
        r"\b(not the right fit|doesn't match|not what we need)\b",
        r"\b(concerns about|worried about|hesitant)\b"
    ],
    "positive_low": [
        r"\b(when do we start|how long does it take|what's the timeline)\b",
        r"\b(more information|additional details|want to know more)\b",
        r"\b(tell me more|sounds interesting|looks good)\b",
        r"\b(next steps|move forward|how do we proceed)\b"
    ]
}

BUYING_SIGNAL_PATTERNS = {
    "pricing": {"patterns": [r"\b(pricing for \d+|cost for \d+ users|price for \d+ licenses)\b", r"\b(what would it cost|how much for|pricing structure)\b", r"\b(budget allocation|budget planning|cost breakdown)\b"], "points": 15},
    "timeline": {"patterns": [r"\b(implementation timeline|rollout schedule|go live date)\b", r"\b(when can we start|start date|launch timeline)\b", r"\b(how quickly|how fast|how soon)\b.*\b(implement|deploy|launch)\b"], "points": 20},
    "decision_making": {"patterns": [r"\b(next steps|move forward|proceed with|ready to)\b", r"\b(sign the contract|close the deal|finalize)\b", r"\b(approve|approval|sign off|green light)\b"], "points": 25},
    "features": {"patterns": [r"\b(love this feature|exactly what we need|perfect solution)\b", r"\b(this solves|addresses our|meets our needs)\b", r"\b(integration capabilities|API access|customization)\b"], "points": 10},
    "team_expansion": {"patterns": [r"\b(add more users|expand to team|scale up)\b", r"\b(enterprise plan|additional licenses|more seats)\b", r"\b(team size|number of users|user count)\b"], "points": 18}
}

POSITIVE_WORDS = ["excellent", "perfect", "amazing", "love", "great", "fantastic", "wonderful", "exactly", "definitely", "absolutely", "yes", "agree", "correct", "right", "good", "nice", "awesome", "outstanding", "impressive", "solid", "strong"]
NEGATIVE_WORDS = ["terrible", "awful", "hate", "horrible", "bad", "wrong", "no", "never", "impossible", "difficult", "problem", "issue", "concern", "worry", "doubt", "confused", "unclear", "complicated", "expensive", "costly", "slow"]

ALERT_SUGGESTIONS = {
    "negative_high": ["💡 **Pause and Listen**: Let them express their concerns fully before responding", "🔄 **Redirect Focus**: Ask what specific aspects aren't working for them", "🤝 **Find Common Ground**: Identify shared goals or pain points"],
    "negative_medium": ["💰 **Address Budget**: Present ROI calculations and payment options", "👥 **Involve Decision Makers**: Ask who else should be part of the conversation", "📊 **Show Value**: Provide case studies and success stories"],
    "positive_low": ["🚀 **Seize Momentum**: Provide detailed implementation timeline", "📋 **Share Resources**: Send relevant documentation and materials", "📅 **Schedule Next Steps**: Book follow-up meetings or demos"]
}


# ===== CORE RECALL FUNCTIONS =====


from langchain_core.messages import SystemMessage, HumanMessage


import json

async def process_question(body, bot_id: str):
    text = " ".join(w["text"] for w in body["data"]["data"]["words"])
    print("process question called with text: ", text)
    speaker = body["data"]["data"]["participant"].get("name", "Unknown")
    
    # Get last 5 transcription chunks for this specific bot
    last_5_transcripts = transcript_storage[bot_id][-5:-1] if len(transcript_storage[bot_id]) > 1 else []
    context = "\n".join([t["text"] for t in last_5_transcripts])
    
    # Get last 5 questions for this specific bot
    last_questions = "\n".join(question_history[bot_id][-5:])
    
    print("context: ", context)
    print("last 5 questions: ", last_questions)
    
    sys = SystemMessage(content=sys_prompt5)
    user_prompt = f"""
    ## Last Questions: \n{last_questions}  \n\n\n 
    ## client's previous transcripts: \n{context} \n\n\n
    ## client's latest utterance: \n{text}
    """
    user = HumanMessage(content=user_prompt)
    model_with_struct = model.with_structured_output(FullModelResponse)
    prompt = [sys, user]
    res = await model_with_struct.ainvoke(prompt)  
    print("result: ", res, '\n\n')
    
    if res.is_question and res.question not in question_history[bot_id][-5:]:
        question_entry = {"speaker": speaker, "question": res.question}
        
        # Store for this bot
        question_storage[bot_id].append(question_entry)
        question_history[bot_id].append(res.question)
        
        # Keep only last 500 items
        if len(question_storage[bot_id]) > 500:
            question_storage[bot_id] = question_storage[bot_id][-500:]
        if len(question_history[bot_id]) > 500:
            question_history[bot_id] = question_history[bot_id][-500:]
        
        # Add to real-time queue for this bot
        await question_queues[bot_id].put(question_entry)
# ===== SENTIMENT ANALYSIS FUNCTIONS =====

async def query_groq(messages: List[dict]) -> str:
    """Query Groq API with fallback"""
    if not GROQ_API_KEY:
        print("No Groq API key, using fallback response")
        return "Fallback analysis due to missing API configuration"
    
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                GROQ_API_URL,
                headers={"Authorization": f"Bearer {GROQ_API_KEY}"},
                json={
                    "model": GROQ_MODEL,
                    "messages": messages,
                    "temperature": 0.2,
                    "max_tokens": 800
                }
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:
        print(f"Groq query failed: {e}")
        return "Analysis unavailable due to API error"

async def fetch_transcript_from_recall(bot_id: str) -> Optional[Transcript]:
    """
    Fetches the full transcript for a given bot_id from the Recall.ai API
    and converts it into our Pydantic Transcript model.
    """
    if not RECALL_API_KEY:
        print("Error: RECALL_API_KEY is not set.")
        return None

    url = f"https://us-west-2.recall.ai/api/v1/bot/{bot_id}/transcript"
    headers = {"Authorization": f"Token {RECALL_API_KEY}"}
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            recall_segments = response.json()

        if not recall_segments:
            return None

        segments = []
        # Recall API returns segments directly. We map them to our model.
        # This assumes Recall returns a list of dictionaries with expected keys.
        for i, data in enumerate(recall_segments):
            # Fallback for missing timestamps, though Recall should provide them.
            start_time_str = data.get("start_timestamp", datetime.now().isoformat())
            end_time_str = data.get("end_timestamp", datetime.now().isoformat())
            
            segment = TranscriptSegment(
                id=i,
                # Recall provides timestamps in seconds from the start.
                start=data.get("words", [{}])[0].get("start_time", i * 3.0),
                end=data.get("words", [{}])[-1].get("end_time", i * 3.0 + 3.0),
                text=" ".join(w.get("text", "") for w in data.get("words", [])),
                speaker=data.get("speaker", "Unknown"),
                absolute_start_time=start_time_str,
                absolute_end_time=end_time_str,
            )
            segments.append(segment)

        if not segments:
            return None

        return Transcript(
            id=1,
            meeting_id=bot_id,
            constructed_meeting_url=f"recall://{bot_id}",
            status="recording",
            start_time=segments[0].absolute_start_time,
            end_time=None,
            segments=segments,
        )

    except httpx.HTTPStatusError as e:
        print(f"Error fetching transcript from Recall API: {e.response.status_code} - {e.response.text}")
        return None
    except Exception as e:
        print(f"An unexpected error occurred while fetching transcript: {e}")
        return None

async def get_transcript_segments_from_redis(bot_id: str) -> List[TranscriptSegment]:
    """Convert Redis transcript data to TranscriptSegment objects"""
    try:
        transcript_entries = await redis_client.lrange(f"transcripts:{bot_id}", 0, -1)
        segments = []
        
        for i, entry_json in enumerate(transcript_entries):
            try:
                entry = json.loads(entry_json)
                segment = TranscriptSegment(
                    id=i,
                    start=i * 3.0,  # Approximate timing
                    end=(i + 1) * 3.0,
                    text=entry.get("text", ""),
                    language="en",
                    created_at=datetime.now().isoformat(),
                    speaker=entry.get("speaker", "Unknown"),
                    absolute_start_time=datetime.now().isoformat(),
                    absolute_end_time=datetime.now().isoformat()
                )
                segments.append(segment)
            except json.JSONDecodeError:
                continue
                
        return segments
    except Exception as e:
        print(f"Error converting Redis transcript to segments: {e}")
        return []

class SentimentAnalyzer:
    def __init__(self):
        pass  # Remove class-level state - everything goes to Redis

    async def _get_alert_counter(self, redis_client, bot_id: str) -> int:
        """Get current alert counter from Redis"""
        try:
            counter = await redis_client.get(f"sentiment_alert_counter:{bot_id}")
            return int(counter) if counter else 0
        except Exception:
            return 0

    async def _increment_alert_counter(self, redis_client, bot_id: str) -> int:
        """Increment and return new alert counter"""
        try:
            return await redis_client.incr(f"sentiment_alert_counter:{bot_id}")
        except Exception:
            return 1

    async def _get_recent_alerts(self, redis_client, bot_id: str) -> List[Dict]:
        """Get recent alerts from Redis"""
        try:
            alerts_json = await redis_client.get(f"sentiment_recent_alerts:{bot_id}")
            return json.loads(alerts_json) if alerts_json else []
        except Exception:
            return []

    async def _update_recent_alerts(self, redis_client, bot_id: str, alerts: List[Dict]):
        """Update recent alerts in Redis"""
        try:
            await redis_client.setex(f"sentiment_recent_alerts:{bot_id}", 86400, json.dumps(alerts))
        except Exception:
            pass

    async def _is_duplicate_alert(self, redis_client, bot_id: str, phrase: str, speaker: str, timestamp: str) -> bool:
        """Check if similar alert was sent in the past 3 minutes"""
        recent_alerts = await self._get_recent_alerts(redis_client, bot_id)
        
        try:
            if 'Z' in timestamp:
                timestamp_clean = timestamp.replace('Z', '')
            else:
                timestamp_clean = timestamp
            
            current_time = datetime.fromisoformat(timestamp_clean.split('+')[0])
            three_minutes_ago = current_time - timedelta(minutes=3)
            
            filtered_alerts = []
            for alert in recent_alerts:
                try:
                    alert_timestamp = alert['timestamp']
                    if 'Z' in alert_timestamp:
                        alert_timestamp = alert_timestamp.replace('Z', '')
                    alert_time = datetime.fromisoformat(alert_timestamp.split('+')[0])
                    
                    if alert_time > three_minutes_ago:
                        filtered_alerts.append(alert)
                except (ValueError, KeyError):
                    filtered_alerts.append(alert)
            
            await self._update_recent_alerts(redis_client, bot_id, filtered_alerts)
            
            for recent_alert in filtered_alerts:
                if (recent_alert['phrase'].lower() == phrase.lower() and 
                    recent_alert['speaker'] == speaker):
                    return True
            
            return False
            
        except (ValueError, KeyError):
            return any(
                alert['phrase'].lower() == phrase.lower() and alert['speaker'] == speaker 
                for alert in recent_alerts[-10:]
            )

    async def analyze_critical_alerts(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> List[CriticalAlert]:
        """Analyze transcript for critical alert triggers"""
        alerts = []
        
        for segment in segments:
            text = segment.text.lower()
            
            if segment.speaker and 'spiked' in segment.speaker.lower():
                continue
                
            for severity, patterns in CRITICAL_TRIGGERS.items():
                for pattern in patterns:
                    matches = re.finditer(pattern, text, re.IGNORECASE)
                    for match in matches:
                        phrase = match.group()
                        speaker = segment.speaker or "Unknown"
                        timestamp = segment.absolute_start_time
                        
                        if await self._is_duplicate_alert(redis_client, bot_id, phrase, speaker, timestamp):
                            continue
                        
                        alert_counter = await self._increment_alert_counter(redis_client, bot_id)
                        
                        alert_type = "negative" if "negative" in severity else "positive"
                        
                        import random
                        suggestions = ALERT_SUGGESTIONS.get(severity, ["Consider your response carefully"])
                        suggestion = random.choice(suggestions)
                        
                        start_idx = max(0, match.start() - 50)
                        end_idx = min(len(text), match.end() + 50)
                        context = text[start_idx:end_idx]
                        
                        alert = CriticalAlert(
                            id=f"alert_{alert_counter}",
                            timestamp=timestamp,
                            phrase=phrase,
                            severity=severity,
                            alert_type=alert_type,
                            context=context,
                            speaker=speaker,
                            suggestion=suggestion
                        )
                        alerts.append(alert)
                        
                        # Update recent alerts
                        recent_alerts = await self._get_recent_alerts(redis_client, bot_id)
                        recent_alerts.append({
                            'phrase': phrase,
                            'speaker': speaker,
                            'timestamp': timestamp
                        })
                        await self._update_recent_alerts(redis_client, bot_id, recent_alerts)
        
        return sorted(alerts, key=lambda x: x.timestamp, reverse=True)

    async def analyze_buying_signals(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> Dict[str, Any]:
        """Analyze transcript for buying signals"""
        signals = []
        signals_by_type = defaultdict(int)
        total_score = 0
        
        for segment in segments:
            text = segment.text.lower()
            
            if segment.speaker and 'spiked' in segment.speaker.lower():
                continue
                
            for signal_type, config in BUYING_SIGNAL_PATTERNS.items():
                for pattern in config["patterns"]:
                    matches = re.finditer(pattern, text, re.IGNORECASE)
                    for match in matches:
                        confidence = 0.8
                        
                        buying_signal_words = ['pricing', 'timeline', 'next steps', 'implement', 'start', 'cost']
                        matching_words = sum(1 for word in buying_signal_words if word in text)
                        if matching_words > 1:
                            confidence = min(0.95, confidence + 0.1)
                        
                        signal = BuyingSignal(
                            phrase=match.group(),
                            timestamp=segment.absolute_start_time,
                            speaker=segment.speaker or "Unknown",
                            signal_type=signal_type,
                            points=config["points"],
                            confidence=confidence
                        )
                        signals.append(signal)
                        signals_by_type[signal_type] += config["points"]
                        total_score += config["points"]
        
        now = datetime.now()
        last_10_min = now - timedelta(minutes=10)
        prev_10_min = now - timedelta(minutes=20)
        
        recent_signals = []
        previous_signals = []
        
        for signal in signals:
            try:
                if 'Z' in signal.timestamp:
                    timestamp_str = signal.timestamp.replace('Z', '')
                else:
                    timestamp_str = signal.timestamp
                
                signal_time = datetime.fromisoformat(timestamp_str.split('+')[0].split('T')[0] + 'T' + timestamp_str.split('T')[1].split('+')[0])
                
                if signal_time > last_10_min:
                    recent_signals.append(signal)
                elif prev_10_min < signal_time <= last_10_min:
                    previous_signals.append(signal)
                    
            except (ValueError, IndexError):
                continue
        
        if not recent_signals and not previous_signals and signals:
            recent_signals = signals[-5:] if len(signals) > 5 else signals
            previous_signals = signals[-10:-5] if len(signals) > 10 else []
        
        recent_score = sum(s.points for s in recent_signals)
        previous_score = sum(s.points for s in previous_signals)
        
        if previous_score == 0:
            trend = "neutral" if recent_score == 0 else "increasing"
        else:
            trend = "increasing" if recent_score > previous_score else "decreasing" if recent_score < previous_score else "stable"
        
        return {
            "total_score": total_score,
            "signals_by_type": dict(signals_by_type),
            "trend": trend,
            "recent_signals": [s.dict() for s in signals[-5:]],
            "signal_count": len(signals)
        }

    async def detect_participant_role(self, redis_client, bot_id: str, speaker: str, segments: List[TranscriptSegment]) -> str:
        """Detect participant role based on name and speech patterns"""
        if not speaker or speaker == "Unknown":
            return "Unknown"
        
        speaker_lower = speaker.lower()
        speaker_segments = [s for s in segments if s.speaker == speaker]
        combined_text = " ".join([s.text.lower() for s in speaker_segments])
        
        for role, keywords in ROLE_KEYWORDS.items():
            if any(keyword in speaker_lower for keyword in keywords):
                return role.upper()
            if any(keyword in combined_text for keyword in keywords):
                return role.upper()
        
        if len(speaker_segments) > 20:
            return "DECISION_MAKER"
        elif any(word in combined_text for word in ["technical", "integration", "system", "api"]):
            return "TECHNICAL"
        elif any(word in combined_text for word in ["budget", "cost", "price", "financial"]):
            return "FINANCIAL"
        else:
            return "STAKEHOLDER"

    async def analyze_participant_sentiment(self, redis_client, bot_id: str, speaker: str, segments: List[TranscriptSegment]) -> Dict[str, Any]:
        """Analyze individual participant sentiment and concerns"""
        speaker_segments = [s for s in segments if s.speaker == speaker]
        
        if not speaker_segments:
            return {
                "sentiment_score": 0,
                "buying_signals": 0,
                "concerns": [],
                "last_activity": "",
                "dominant_sentiment": "neutral"
            }
        
        buying_signals = 0
        concerns = []
        sentiment_score = 0
        
        for segment in speaker_segments:
            text = segment.text.lower()
            
            for signal_type, config in BUYING_SIGNAL_PATTERNS.items():
                for pattern in config["patterns"]:
                    if re.search(pattern, text, re.IGNORECASE):
                        buying_signals += 1
            
            for severity, patterns in CRITICAL_TRIGGERS.items():
                if "negative" in severity:
                    for pattern in patterns:
                        matches = re.findall(pattern, text, re.IGNORECASE)
                        for match in matches:
                            concerns.append(match)
            
            positive_words = sum(1 for word in POSITIVE_WORDS if word in text)
            negative_words = sum(1 for word in NEGATIVE_WORDS if word in text)
            sentiment_score += (positive_words - negative_words)
        
        if sentiment_score > 2:
            dominant_sentiment = "positive"
        elif sentiment_score < -2:
            dominant_sentiment = "negative"
        else:
            dominant_sentiment = "neutral"
        
        return {
            "sentiment_score": sentiment_score,
            "buying_signals": buying_signals,
            "concerns": list(set(concerns))[:3],
            "last_activity": speaker_segments[-1].absolute_start_time if speaker_segments else "",
            "dominant_sentiment": dominant_sentiment
        }

    async def analyze_engagement_scores(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> List[ParticipantEngagement]:
        """Analyze speaking time percentage for each participant"""
        if not segments:
            return []
        
        speaker_stats = defaultdict(lambda: {
            'total_time': 0.0,
            'word_count': 0,
            'segment_count': 0
        })
        
        total_meeting_time = 0.0
        
        for segment in segments:
            if segment.speaker and 'spiked' in segment.speaker.lower():
                continue
                
            speaker = segment.speaker or "Unknown"
            segment_duration = segment.end - segment.start
            word_count = len(segment.text.split())
            
            speaker_stats[speaker]['total_time'] += segment_duration
            speaker_stats[speaker]['word_count'] += word_count
            speaker_stats[speaker]['segment_count'] += 1
            total_meeting_time += segment_duration
        
        engagement_scores = []
        for speaker, stats in speaker_stats.items():
            if total_meeting_time > 0:
                speaking_percentage = (stats['total_time'] / total_meeting_time) * 100
            else:
                speaking_percentage = 0.0
                
            engagement = ParticipantEngagement(
                speaker=speaker,
                speaking_time_seconds=round(stats['total_time'], 2),
                speaking_percentage=round(speaking_percentage, 1),
                total_words=int(stats['word_count']),
                segment_count=int(stats['segment_count'])
            )
            engagement_scores.append(engagement)
        
        return sorted(engagement_scores, key=lambda x: x.speaking_percentage, reverse=True)

    async def analyze_participant_cards(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> List[ParticipantCard]:
        """Generate participant status cards"""
        engagement_scores = await self.analyze_engagement_scores(redis_client, bot_id, segments)
        participant_cards = []
        
        for engagement in engagement_scores:
            speaker = engagement.speaker
            
            if 'spiked' in speaker.lower():
                continue
            
            role = await self.detect_participant_role(redis_client, bot_id, speaker, segments)
            sentiment_data = await self.analyze_participant_sentiment(redis_client, bot_id, speaker, segments)
            
            concerns_count = len(sentiment_data["concerns"])
            buying_signals_count = sentiment_data["buying_signals"]
            speaking_percentage = engagement.speaking_percentage
            
            if buying_signals_count >= 2 and concerns_count == 0 and speaking_percentage > 15:
                status = "champion"
                status_color = "green"
                action_needed = "Keep engaging - they're your advocate!"
            elif concerns_count >= 2 or speaking_percentage < 10:
                status = "blocker" if concerns_count >= 3 else "skeptical"
                status_color = "red"
                if speaking_percentage < 10:
                    action_needed = f"Get them talking - only {speaking_percentage:.1f}% engagement"
                else:
                    action_needed = f"Address their concerns: {', '.join(sentiment_data['concerns'][:2])}"
            elif concerns_count == 1 or (speaking_percentage < 20 and buying_signals_count == 0):
                status = "neutral"
                status_color = "yellow"
                action_needed = "Need to engage more - unclear position"
            else:
                status = "positive"
                status_color = "green"
                action_needed = "Maintain momentum"
            
            participant_card = ParticipantCard(
                speaker=speaker,
                role=role,
                status=status,
                status_color=status_color,
                speaking_percentage=speaking_percentage,
                total_words=engagement.total_words,
                buying_signals_count=buying_signals_count,
                concerns_count=concerns_count,
                concerns_list=sentiment_data["concerns"],
                action_needed=action_needed,
                last_activity=sentiment_data["last_activity"]
            )
            
            participant_cards.append(participant_card)
        
        color_priority = {"red": 0, "yellow": 1, "green": 2}
        participant_cards.sort(key=lambda x: color_priority.get(x.status_color, 3))
        
        return participant_cards

    async def analyze_conversation_health(self, redis_client, bot_id: str, segments: List[TranscriptSegment], participant_cards: List[ParticipantCard]) -> ConversationHealth:
        """Analyze overall conversation health"""
        if not segments:
            return ConversationHealth(
                overall_score=50.0,
                health_status="neutral",
                risk_factors=[],
                positive_indicators=[],
                recommendation="Start the conversation",
                trend="stable"
            )
        
        risk_factors = []
        positive_indicators = []
        score = 50.0
        
        red_participants = [p for p in participant_cards if p.status_color == "red"]
        green_participants = [p for p in participant_cards if p.status_color == "green"]
        
        if len(red_participants) > len(green_participants):
            risk_factors.append("More skeptical than positive participants")
            score -= 15
        
        if any(p.speaking_percentage < 5 for p in participant_cards):
            risk_factors.append("Key participants not engaging")
            score -= 10
        
        total_concerns = sum(p.concerns_count for p in participant_cards)
        if total_concerns > 3:
            risk_factors.append(f"{total_concerns} concerns raised")
            score -= 10
        
        decision_makers = [p for p in participant_cards if p.role in ["CEO", "DECISION_MAKER", "MANAGER"]]
        if decision_makers and all(p.speaking_percentage < 15 for p in decision_makers):
            risk_factors.append("Decision makers not actively participating")
            score -= 20
        
        if len(green_participants) > 1:
            positive_indicators.append("Multiple champions identified")
            score += 15
        
        total_buying_signals = sum(p.buying_signals_count for p in participant_cards)
        if total_buying_signals > 2:
            positive_indicators.append(f"{total_buying_signals} buying signals detected")
            score += 10
        
        if any(p.speaking_percentage > 30 for p in participant_cards if p.status_color == "green"):
            positive_indicators.append("Champions are actively engaged")
            score += 10
        
        if score >= 70:
            health_status = "healthy"
            recommendation = "Deal progressing well - maintain momentum"
        elif score >= 40:
            health_status = "concerning"
            recommendation = "Address key concerns and engage quiet participants"
        else:
            health_status = "critical"
            recommendation = "Deal at risk - immediate intervention needed"
        
        recent_segments = segments[-10:] if len(segments) > 10 else segments
        recent_positive = sum(1 for s in recent_segments if any(word in s.text.lower() for word in POSITIVE_WORDS))
        recent_negative = sum(1 for s in recent_segments if any(word in s.text.lower() for word in NEGATIVE_WORDS))
        
        if recent_positive > recent_negative:
            trend = "improving"
        elif recent_negative > recent_positive:
            trend = "declining"
        else:
            trend = "stable"
        
        return ConversationHealth(
            overall_score=round(max(0, min(100, score)), 1),
            health_status=health_status,
            risk_factors=risk_factors,
            positive_indicators=positive_indicators,
            recommendation=recommendation,
            trend=trend
        )

    async def analyze_medpic_progress(self, redis_client, bot_id: str, segments: List[TranscriptSegment], meeting_id: str = "active") -> MedpicProgress:
        """Enhanced MEDPIC analysis with LLM"""
        if not segments:
            return MedpicProgress()
        
        meaningful_segments = [
            s for s in segments 
            if s.speaker and 'spiked' not in s.speaker.lower() and len(s.text.strip()) > 15
        ]
        
        if not meaningful_segments:
            return MedpicProgress()

        recent_segments = meaningful_segments[-100:] if len(meaningful_segments) > 100 else meaningful_segments
        
        conversation = "\n".join([
            f"[{i}] {s.speaker}: {s.text}" 
            for i, s in enumerate(recent_segments)
        ])
        
        system_prompt = """Analyze this sales conversation for MEDPIC qualification progress.

MEDPIC Categories:
- METRICS: ROI, KPIs, success metrics, cost savings
- ECONOMIC_BUYER: Budget authority, decision maker
- DECISION_CRITERIA: Requirements, evaluation criteria
- DECISION_PROCESS: Timeline, approval steps
- IDENTIFY_PAIN: Current problems, challenges
- CHAMPION: Internal advocate, supporter

Return JSON format:
{
"metrics": {"discussed": true/false, "qna_pairs": [{"question": "...", "answer": "...", "segment_range": [0, 2]}]},
"economic_buyer": {"discussed": true/false, "qna_pairs": [...]},
"decision_criteria": {"discussed": true/false, "qna_pairs": [...]},
"decision_process": {"discussed": true/false, "qna_pairs": [...]},
"identify_pain": {"discussed": true/false, "qna_pairs": [...]},
"champion": {"discussed": true/false, "qna_pairs": [...]}
}"""

        try:
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"Analyze this conversation:\n\n{conversation}"}
            ]
            
            raw_response = await query_groq(messages)
            
            json_match = re.search(r'\{.*\}', raw_response, re.DOTALL)
            if json_match:
                medpic_data = json.loads(json_match.group())
            else:
                medpic_data = {}
                
        except (json.JSONDecodeError, Exception) as e:
            print(f"MEDPIC analysis error: {e}")
            medpic_data = {}
        
        total_duration = sum(segment.end - segment.start for segment in segments)
        progress = MedpicProgress(total_meeting_duration=total_duration)
        
        for category_name in ["metrics", "economic_buyer", "decision_criteria", "decision_process", "identify_pain", "champion"]:
            category_data = medpic_data.get(category_name, {})
            
            category = MedpicCategory(
                discussed=category_data.get("discussed", False),
                percentage_of_meeting=10.0 if category_data.get("discussed", False) else 0.0,
                total_discussion_seconds=total_duration * 0.1 if category_data.get("discussed", False) else 0.0,
                total_qna_count=len(category_data.get("qna_pairs", []))
            )
            
            qna_pairs = category_data.get("qna_pairs", [])
            for qna_data in qna_pairs:
                try:
                    qna = MedpicQnA(
                        question=(qna_data.get("question") or "No question")[:200],
                        answer=(qna_data.get("answer") or "No answer")[:200],
                        timestamp=segments[-1].absolute_start_time if segments else "",
                        speakers=["Client", "Sales Rep"],
                        duration_seconds=30.0,
                        segment_start=qna_data.get("segment_range", [0, 0])[0] if qna_data.get("segment_range") and len(qna_data.get("segment_range", [])) > 0 else 0,
                        segment_end=qna_data.get("segment_range", [0, 0])[1] if qna_data.get("segment_range") and len(qna_data.get("segment_range", [])) > 1 else 0
                    )
                    category.qna_list.append(qna)
                except Exception as e:
                    print(f"Error creating MedpicQnA object: {e}")
                    continue
            
            if category.qna_list:
                category.current_qna_index = len(category.qna_list) - 1
            
            setattr(progress, category_name, category)
        
        return progress

    async def analyze_full_sentiment(self, redis_client, bot_id: str, segments: List[TranscriptSegment], meeting_id: str = "active") -> SentimentAnalysisResponse:
        """Run complete sentiment analysis"""
        critical_alerts = await self.analyze_critical_alerts(redis_client, bot_id, segments)
        buying_signals = await self.analyze_buying_signals(redis_client, bot_id, segments)
        participant_cards = await self.analyze_participant_cards(redis_client, bot_id, segments)
        conversation_health = await self.analyze_conversation_health(redis_client, bot_id, segments, participant_cards)
        engagement_scores = await self.analyze_engagement_scores(redis_client, bot_id, segments)
        medpic_progress = await self.analyze_medpic_progress(redis_client, bot_id, segments, meeting_id)
        
        return SentimentAnalysisResponse(
            critical_alerts=critical_alerts,
            buying_signals=buying_signals,
            participant_cards=participant_cards,
            conversation_health=conversation_health,
            engagement_scores=engagement_scores,
            medpic_progress=medpic_progress,
            last_updated=datetime.now().isoformat()
        )

# Initialize sentiment analyzer
analyzer = SentimentAnalyzer()
acknowledged_alerts = set()




# ===== RECALL API ENDPOINTS =====

@app.post("/start")
async def start_recall(meeting_url: str = Form(...), user_id: str = Depends(get_user_id_from_token)):
    payload = {
        "meeting_url": meeting_url,
        "recording_config": {
            "transcript": {"provider": {"meeting_captions": {}}},
            "realtime_endpoints": [{
                "type": "webhook",
                "url": WEBHOOK_SERVER_URL,
                "events": ["transcript.data", "transcript.partial_data"]
            }]
        }
    }
    headers = {
        "Authorization": f"Token {RECALL_API_KEY}",
        "accept": "application/json",
        "content-type": "application/json"
    }
    resp = requests.post("https://us-west-2.recall.ai/api/v1/bot/", headers=headers, json=payload)
    resp.raise_for_status()
    
    bot_data = resp.json()
    print("Start endpoint called: ", bot_data)
    
    # Store user-bot mapping
    user_bot_mapping[user_id] = bot_data['id']
    
    return bot_data['id']




@app.post("/webhook/recall/transcript")
async def receive(event: Request, background_tasks: BackgroundTasks):
    body = await event.json()
    
    # Extract bot_id from the webhook body
    bot_id = body["data"]["bot"]["id"]
    
    # Push transcript immediately to bot-specific storage
    speaker = body["data"]["data"]["participant"].get("name", "Unknown")
    text = " ".join(w["text"] for w in body["data"]["data"]["words"])
    transcript_entry = {"speaker": speaker, "text": text}
    
    # Store for this bot
    transcript_storage[bot_id].append(transcript_entry)
    
    # Keep only last 500 items
    if len(transcript_storage[bot_id]) > 500:
        transcript_storage[bot_id] = transcript_storage[bot_id][-500:]
    
    # Add to real-time queue for this bot
    await transcript_queues[bot_id].put(transcript_entry)
    
    # Process question in background
    background_tasks.add_task(process_question, body, bot_id)
    return {"ok": True}


@app.get("/transcripts/{bot_id}")
async def transcripts(request: Request, bot_id:str, user_id: str = Depends(get_user_id_from_token)):
    # Get bot_id for this user
    #bot_id = user_bot_mapping.get(user_id)

    if not bot_id:
        return StreamingResponse(
            iter([]), 
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "Access-Control-Allow-Origin": "*",
            }
        )
    
    async def event_generator():
        # Send existing transcripts for this bot first
        existing_transcripts = transcript_storage[bot_id].copy()
        for transcript in existing_transcripts:
            if await request.is_disconnected():
                return
            yield f"data: {json.dumps(transcript)}\n\n"
        
        # Get the queue for this bot
        queue = transcript_queues[bot_id]
        
        # Listen for new transcripts in real-time
        while True:
            if await request.is_disconnected():
                break
            
            try:
                # This blocks until new data arrives - REAL TIME!
                item = await queue.get()
                yield f"data: {json.dumps(item)}\n\n"
            except Exception as e:
                print(f"Error in transcript stream: {e}")
                break
    
    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
        }
    )

@app.get("/questions/{bot_id}")
async def questions(request: Request, bot_id:str,user_id: str = Depends(get_user_id_from_token)):
    # Get bot_id for this user
    #bot_id = user_bot_mapping.get(user_id)
    if not bot_id:
        return StreamingResponse(
            iter([]), 
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "Access-Control-Allow-Origin": "*",
            }
        )
    
    async def event_generator():
        # Send existing questions for this bot first
        existing_questions = question_storage[bot_id].copy()
        for question in existing_questions:
            if await request.is_disconnected():
                return
            yield f"data: {json.dumps(question)}\n\n"
        
        # Get the queue for this bot
        queue = question_queues[bot_id]
        
        # Listen for new questions in real-time
        while True:
            if await request.is_disconnected():
                break
            
            try:
                # This blocks until new data arrives - REAL TIME!
                item = await queue.get()
                yield f"data: {json.dumps(item)}\n\n"
            except Exception as e:
                print(f"Error in questions stream: {e}")
                break
    
    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
        }
    )

@app.get("/bot/{bot_id}/data")
async def get_bot_data(bot_id: str, user_id: str = Depends(get_user_id_from_token)):
    """
    Get all transcriptions and questions for a specific bot ID
    """
    # Get all data for this bot
    transcripts = transcript_storage.get(bot_id, [])
    questions = question_storage.get(bot_id, [])
    
    return {
        "bot_id": bot_id,
        "transcripts": transcripts,
        "questions": questions,
        "transcript_count": len(transcripts),
        "question_count": len(questions)
    }

BASE_URL = "https://us-west-2.recall.ai"

async def cleanup_bot_data(bot_id: str):
    """Clean up data when bot session ends"""
    if bot_id in transcript_storage:
        del transcript_storage[bot_id]
    if bot_id in question_storage:
        del question_storage[bot_id]
    if bot_id in question_history:
        del question_history[bot_id]
    if bot_id in transcript_queues:
        del transcript_queues[bot_id]
    if bot_id in question_queues:
        del question_queues[bot_id]
    print(f"Cleaned up data for bot: {bot_id}")

@app.post("/remove-bot/{bot_id}")
def remove_bot(bot_id: str, user_id: str = Depends(get_user_id_from_token)):
    url = f"{BASE_URL}/api/v1/bot/{bot_id}/leave_call/"
    headers = {
    
        "Authorization": f"Token {RECALL_API_KEY}",
        "Content-Type": "application/json"
    }
    response = requests.post(url, headers=headers, json={})
    
    if response.status_code == 200:
        # It's good practice to also clean up your in-memory/Redis data here
        asyncio.run(cleanup_bot_data(bot_id)) # Example for cleanup
        return response.json()
        
    raise HTTPException(status_code=response.status_code, detail=response.text)




# ===== SENTIMENT ANALYSIS ENDPOINTS =====

@app.get("/sentiment/analysis", response_model=SentimentAnalysisResponse, tags=["Sentiment Analysis"])
async def get_sentiment_analysis(user_id: str = Depends(get_user_id_from_token)):
    """Get comprehensive sentiment analysis for current transcript data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return SentimentAnalysisResponse(
                critical_alerts=[],
                buying_signals={"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0},
                participant_cards=[],
                conversation_health=ConversationHealth(
                    overall_score=50.0, health_status="neutral", risk_factors=[], 
                    positive_indicators=[], recommendation="Start the conversation", trend="stable"
                ),
                engagement_scores=[],
                medpic_progress=MedpicProgress(),
                last_updated=datetime.now().isoformat()
            )
        
        # Get transcript segments from Redis
        segments = await get_transcript_segments_from_redis(bot_id)
        
        if not segments:
            print(f"No transcript data available in Redis for bot_id: {bot_id}")
            return SentimentAnalysisResponse(
                critical_alerts=[],
                buying_signals={"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0},
                participant_cards=[],
                conversation_health=ConversationHealth(
                    overall_score=50.0, health_status="neutral", risk_factors=[], 
                    positive_indicators=[], recommendation="Start the conversation", trend="stable"
                ),
                engagement_scores=[],
                medpic_progress=MedpicProgress(),
                last_updated=datetime.now().isoformat()
            )
        
        print(f"Analyzing {len(segments)} segments from Redis for bot_id: {bot_id}")
        return await analyzer.analyze_full_sentiment(redis_client, bot_id, segments, bot_id)
        
    except Exception as e:
        print(f"Error in sentiment analysis: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")

@app.get("/sentiment/participants")
async def get_participant_cards_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only participant status cards from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"participant_cards": []}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"participant_cards": []}
        
        participant_cards = await analyzer.analyze_participant_cards(redis_client, bot_id, segments)
        return {"participant_cards": participant_cards}
    except Exception as e:
        print(f"Error getting participant cards: {str(e)}")
        return {"participant_cards": []}

@app.get("/sentiment/health")
async def get_conversation_health_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only conversation health score from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"conversation_health": ConversationHealth(
                overall_score=50.0, health_status="neutral", risk_factors=[], 
                positive_indicators=[], recommendation="Start the conversation", trend="stable"
            )}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"conversation_health": ConversationHealth(
                overall_score=50.0, health_status="neutral", risk_factors=[], 
                positive_indicators=[], recommendation="Start the conversation", trend="stable"
            )}
        
        participant_cards = await analyzer.analyze_participant_cards(redis_client, bot_id, segments)
        health = await analyzer.analyze_conversation_health(redis_client, bot_id, segments, participant_cards)
        return {"conversation_health": health}
    except Exception as e:
        print(f"Error getting conversation health: {str(e)}")
        return {"conversation_health": ConversationHealth(
            overall_score=50.0, health_status="neutral", risk_factors=[], 
            positive_indicators=[], recommendation="Start the conversation", trend="stable"
        )}

@app.get("/sentiment/alerts")
async def get_critical_alerts_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only critical alerts from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"critical_alerts": []}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"critical_alerts": []}
        
        alerts = await analyzer.analyze_critical_alerts(redis_client, bot_id, segments)
        return {"critical_alerts": alerts}
    except Exception as e:
        print(f"Error getting critical alerts: {str(e)}")
        return {"critical_alerts": []}

@app.get("/sentiment/engagement")
async def get_engagement_scores_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only engagement scores from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"engagement_scores": []}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"engagement_scores": []}
        
        engagement = await analyzer.analyze_engagement_scores(redis_client, bot_id, segments)
        return {"engagement_scores": engagement}
    except Exception as e:
        print(f"Error getting engagement scores: {str(e)}")
        return {"engagement_scores": []}

@app.get("/sentiment/medpic")
async def get_medpic_progress_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only MEDPIC progress from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            response_data = {"medpic_progress": MedpicProgress().dict()}
        else:
            segments = await get_transcript_segments_from_redis(bot_id)
            if not segments:
                response_data = {"medpic_progress": MedpicProgress().dict()}
            else:
                medpic = await analyzer.analyze_medpic_progress(redis_client, bot_id, segments, bot_id)
                response_data = {"medpic_progress": medpic.model_dump()}
        
        return JSONResponse(
            content=response_data,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Credentials": "true"
            }
        )
    except Exception as e:
        print(f"Error in MEDPIC endpoint: {e}")
        return JSONResponse(
            content={"medpic_progress": MedpicProgress().dict()},
            headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", 
                "Access-Control-Allow-Headers": "*",
            }
        )

@app.get("/sentiment/buying-signals", tags=["Sentiment Analysis"])
async def get_buying_signals_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only buying signals from Redis data"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"buying_signals": {"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0}}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"buying_signals": {"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0}}
        
        buying_signals = await analyzer.analyze_buying_signals(redis_client, bot_id, segments)
        return {"buying_signals": buying_signals}
    except Exception as e:
        print(f"Error getting buying signals: {str(e)}")
        return {"buying_signals": {"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0}}

@app.post("/sentiment/medpic/{meeting_id}/navigate/{category}/{direction}")
async def navigate_medpic_qna(meeting_id: str, category: str, direction: str, user_id: str = Depends(get_user_id_from_token)):
    """Navigate through MEDPIC Q&A pairs"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"message": f"No active meeting found for user", "current_index": 0}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"message": f"No transcript data found for meeting {meeting_id}", "current_index": 0}
            
        medpic_progress = await analyzer.analyze_medpic_progress(redis_client, bot_id, segments, meeting_id)
        
        if not hasattr(medpic_progress, category):
            raise HTTPException(status_code=404, detail=f"Category {category} not found")
        
        category_data = getattr(medpic_progress, category)
        
        if not category_data.qna_list:
            return {"message": f"No Q&A pairs found for {category}", "current_index": 0}
        
        current_index = category_data.current_qna_index
        total_count = len(category_data.qna_list)
        
        if direction == "next" and current_index < total_count - 1:
            new_index = current_index + 1
        elif direction == "prev" and current_index > 0:
            new_index = current_index - 1
        else:
            new_index = current_index
        
        category_data.current_qna_index = new_index
        
        return {"current_index": new_index}
    except Exception as e:
        print(f"Error navigating MEDPIC: {str(e)}")
        return {"message": f"Error navigating MEDPIC: {str(e)}", "current_index": 0}

@app.get("/sentiment/medpic/{meeting_id}/summary")
async def get_medpic_summary(meeting_id: str = "active", user_id: str = Depends(get_user_id_from_token)):
    """Get MEDPIC summary"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"error": "No active meeting found for user"}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"error": "No transcript data found"}
            
        medpic_progress = await analyzer.analyze_medpic_progress(redis_client, bot_id, segments, meeting_id)
        
        categories_discussed = sum(1 for cat in [
            medpic_progress.metrics, medpic_progress.economic_buyer, medpic_progress.decision_criteria,
            medpic_progress.decision_process, medpic_progress.identify_pain, medpic_progress.champion
        ] if cat.discussed)
        
        summary = {
            "total_categories_discussed": categories_discussed,
            "most_discussed": medpic_progress.most_discussed_category,
            "completion_percentage": (categories_discussed / 6) * 100,
            "key_insights": ["Real-time sentiment analysis active"],
            "next_steps": ["Continue monitoring live conversation"]
        }
        
        return summary
    except Exception as e:
        print(f"Error getting MEDPIC summary: {str(e)}")
        return {"error": f"Error getting MEDPIC summary: {str(e)}"}

@app.post("/sentiment/alerts/{alert_id}/acknowledge")
async def acknowledge_alert(alert_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Acknowledge a critical alert"""
    acknowledged_alerts.add(alert_id)
    return {"message": "Alert acknowledged", "alert_id": alert_id}

@app.get("/sentiment/alerts/{alert_id}/suggestion", tags=["Sentiment Analysis"])
async def get_alert_suggestion(alert_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Get AI suggestion for handling an alert - DEPRECATED: Suggestions now included in alert directly"""
    return {
        "alert_id": alert_id,
        "message": "Suggestions are now included directly in the alert object. Check the 'suggestion' field.",
        "suggestions": [
            "This endpoint is deprecated - suggestions are now in the alert.suggestion field"
        ]
    }

@app.post("/sentiment/medpic/reset")
async def reset_medpic_progress(user_id: str = Depends(get_user_id_from_token)):
    """Reset MEDPIC progress for the current user's active meeting"""
    try:
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"message": "No active meeting found for user", "status": "error"}
        
        # Clear MEDPIC-related Redis keys
        redis_keys_to_clear = [
            f"sentiment_alert_counter:{bot_id}",
            f"sentiment_recent_alerts:{bot_id}",
            f"medpic_progress:{bot_id}",
            f"buying_signals:{bot_id}"
        ]
        
        pipe = redis_client.pipeline()
        for key in redis_keys_to_clear:
            pipe.delete(key)
        await pipe.execute()
        
        return {
            "message": "MEDPIC progress reset successfully",
            "status": "success",
            "bot_id": bot_id,
            "cleared_keys": len(redis_keys_to_clear)
        }
    except Exception as e:
        print(f"Error resetting MEDPIC progress: {str(e)}")
        return {
            "message": f"Error resetting MEDPIC progress: {str(e)}",
            "status": "error"
        }

@app.get("/sentiment/health-check")
async def sentiment_health_check(user_id: str = Depends(get_user_id_from_token)):
    """Check if sentiment analysis is working properly"""
    try:
        if not analyzer:
            return {"status": "error", "message": "Sentiment analyzer not initialized"}
        
        # Get bot_id for this user
        bot_id = await redis_client.get(f"user_id:{user_id}")
        
        # Test with sample data
        test_segments = [
            TranscriptSegment(
                id=1,
                start=0.0,
                end=3.0,
                text="This is a test message to check sentiment analysis",
                language="en",
                created_at=datetime.now().isoformat(),
                speaker="Test Speaker",
                absolute_start_time=datetime.now().isoformat(),
                absolute_end_time=datetime.now().isoformat()
            )
        ]
        
        # Try to run analysis
        result = await analyzer.analyze_full_sentiment(redis_client, bot_id or "test", test_segments, "health_check")
        
        # Get actual transcript count
        actual_segments = await get_transcript_segments_from_redis(bot_id) if bot_id else []
        
        return {
            "status": "healthy", 
            "message": "Sentiment analysis working correctly",
            "actual_transcript_segments": len(actual_segments),
            "user_has_active_bot": bool(bot_id),
            "test_result": {
                "alerts_count": len(result.critical_alerts),
                "participants_count": len(result.participant_cards),
                "health_score": result.conversation_health.overall_score
            }
        }
    except Exception as e:
        return {
            "status": "error", 
            "message": f"Sentiment analysis error: {str(e)}",
            "user_has_active_bot": bool(await redis_client.get(f"user_id:{user_id}") if redis_client else None)
        }

# Health check endpoint
@app.get("/health")
async def health_check():
    """Health check endpoint"""
    try:
        # Test Redis connection
        await redis_client.ping()
        
        return {
            "status": "healthy",
            "timestamp": datetime.now().isoformat(),
            "redis_connected": True,
            "groq_configured": bool(GROQ_API_KEY)
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "error": str(e),
            "timestamp": datetime.now().isoformat(),
            "redis_connected": False
        }

@app.get("/", response_class=HTMLResponse)
async def homepage():
    return "<html><body><h1>Recall Meeting Transcript API is running.</h1></body></html>"
