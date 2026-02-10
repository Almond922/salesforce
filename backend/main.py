# main.py

from fastapi import Depends, FastAPI, BackgroundTasks, Request, Form, HTTPException, status
from fastapi.responses import StreamingResponse, HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import asyncio, json, os, re
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from dotenv import load_dotenv
from supabase import create_client, Client
from web import html, SYS_PROMPT, sys_prompt2, sys_prompt3, sys_prompt4, sys_prompt5, generate_dynamic_prompt
import httpx
import requests
from uuid import UUID
import redis.asyncio as redis
from contextlib import asynccontextmanager
import traceback # Added for better error logging
from integrations import router as integrations_router

# Global Redis clients
redis_client = None
redis_pubsub_client = None

# Load environment variables
load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# Bot segregated in-memory
bot_user_mapping: Dict[str, str] = {}
user_bot_mapping: Dict[str, str] = {}  # user_id -> bot_id
transcript_storage: Dict[str, List[dict]] = defaultdict(list)  # bot_id -> list of transcript dicts
question_storage: Dict[str, List[dict]] = defaultdict(list)    # bot_id -> list of question dicts
question_history: Dict[str, List[str]] = defaultdict(list)      # bot_id -> list of question strings

# Real-time queues for each bot
transcript_queue={}
question_queue={}
question_client_connections = {}
client_cleanup_tasks = {}

# API Keys and Configuration
groq_api_key = os.getenv("GROQ_API_KEY")
openai_api_key = os.getenv("OPENAI_API_KEY")
RECALL_API_KEY = os.getenv("RECALL_API_KEY")
WEBHOOK_SERVER_URL = os.getenv("WEBHOOK_SERVER_URL")
APP_ENV = os.getenv("APP_ENV", "development")
DEFAULT_TEST_USER_ID = "fd3ff615-b248-4e8f-84f1-ff458bf30d48" # Your test user UUID
MAKE_WEBHOOK_URL = os.getenv("MAKE_WEBHOOK_URL")
#question detection for every user_id
ques_dect_prompt={}


# LLM Model Setup
if openai_api_key:
    model = ChatOpenAI(model="gpt-4o-mini", api_key=openai_api_key)
elif groq_api_key:
    model = ChatGroq(model="llama-3.3-70b-versatile", api_key=groq_api_key, stop_sequences=[])
else:
    raise ValueError("Either GROQ_API_KEY or OPENAI_API_KEY must be set")

# Auto-detect webhook URL for Cloud Run
if not WEBHOOK_SERVER_URL:
    service_url = os.getenv("K_SERVICE", "")
    if service_url:
        WEBHOOK_SERVER_URL = f"https://{service_url}/webhook/recall/transcript"
    else:
        # Fallback for local development (e.g., ngrok)
        WEBHOOK_SERVER_URL = "https://fe9f7c9ae1b0.ngrok-free.app/webhook/recall/transcript"

# Groq Configuration for Sentiment Analysis
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "llama-3.3-70b-versatile"


@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client, redis_pubsub_client
    print("inside lifespan")
    redis_url = os.getenv("REDIS_URL")
    if not redis_url:
        print("⚠️ REDIS_URL not set, running without Redis")
        redis_client = None
        redis_pubsub_client = None
    else:
        try:
            redis_client = redis.from_url(redis_url, decode_responses=True)
            redis_pubsub_client = redis.from_url(redis_url, decode_responses=True)
            await redis_client.ping()
            print("✅ Redis connected")
        except Exception as e:
            print(f"⚠️ Redis connection failed: {e}, running without Redis")
            redis_client = None
            redis_pubsub_client = None
    yield
    # Cleanup
    if redis_client:
        await redis_client.close()
    if redis_pubsub_client:
        await redis_pubsub_client.close()


app = FastAPI(title="Recall Meeting Transcript API with Sentiment Analysis", version="2.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://spikedai.vercel.app",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi import Request
from fastapi.responses import JSONResponse

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Standardize error responses across all endpoints"""
    error_response = {
        "error": {
            "type": type(exc).__name__,
            "message": str(exc),
            "timestamp": datetime.now().isoformat(),
            "path": str(request.url)
        },
        "status": "error"
    }

    # Log the full traceback for debugging
    print(f"Global error handler caught an exception for path: {request.url}")
    traceback.print_exc()

    # Return appropriate status code
    if isinstance(exc, HTTPException):
        status_code = exc.status_code
    else:
        status_code = 500

    return JSONResponse(
        status_code=status_code,
        content=error_response,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "*",
        }
    )


# Include all integration routes (Jira, HubSpot, Salesforce, etc.)
app.include_router(integrations_router, prefix="/integrations")


# ==============================================================================
# 2. AUTHENTICATION
# ==============================================================================
async def cleanup_client_connection(client_id: str, connection_type: str):
    """Clean up client connection after delay"""
    await asyncio.sleep(30)  # Wait 30 seconds before cleanup

    if connection_type == "transcript" and client_id in client_connections:
        del client_connections[client_id]
        print(f"Cleaned up transcript connection: {client_id}")
    elif connection_type == "question" and client_id in question_client_connections:
        del question_client_connections[client_id]
        print(f"Cleaned up question connection: {client_id}")

async def get_user_id_from_token(request: Request) -> str:
    """Validates the bearer token and returns the user ID, with better error handling."""
    auth_header = request.headers.get("Authorization")

    if not auth_header:
        if APP_ENV == "development":
            print("⚠️ No Authorization header. Using default test user.")
            return DEFAULT_TEST_USER_ID
        raise HTTPException(
            status_code=401,
            detail={
                "error": "missing_authorization",
                "message": "Authorization header is required.",
                "type": "AuthenticationError"
            }
        )

    try:
        scheme, token = auth_header.split(" ", 1)
        if scheme.lower() != "bearer":
            raise HTTPException(
                status_code=401,
                detail={
                    "error": "invalid_scheme",
                    "message": "Invalid authentication scheme. Use 'Bearer <token>'",
                    "type": "AuthenticationError"
                }
            )

        user_response = await asyncio.to_thread(supabase.auth.get_user, token)
        if not user_response.user:
            raise HTTPException(
                status_code=401,
                detail={
                    "error": "invalid_token",
                    "message": "Invalid or expired token.",
                    "type": "AuthenticationError"
                }
            )

        return user_response.user.id

    except HTTPException:
        raise  # Re-raise HTTP exceptions as-is
    except Exception as e:
        if APP_ENV == "development":
            print(f"⚠️ Authentication failed: {e}. Falling back to default test user.")
            return DEFAULT_TEST_USER_ID
        raise HTTPException(
            status_code=401,
            detail={
                "error": "authentication_failed",
                "message": "Could not validate credentials.",
                "type": "AuthenticationError"
            }
        )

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
    speaker: str
    role: str
    status: str
    status_color: str
    speaking_percentage: float
    engagement_duration: float
    buying_signals_count: int
    concerns_count: int
    sentiment_score: float # To track individual sentiment scores
    concerns_list: List[str]
    buying_signals_details: List[Dict[str, Any]] = []
    concerns_details: List[Dict[str, Any]] = []
    action_needed: str
    last_activity: str
    last_interaction_time: str = ""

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

class MeetingGoalCreate(BaseModel):
    goal_description: str = Field(..., min_length=3, max_length=500)
    evaluation_criteria: Optional[str] = Field(default="medium", pattern="^(low|medium|high)$")
    emoji_icon: Optional[str] = Field(default=None, max_length=10)

class ProcessTemplateRequest(BaseModel):
    prompt: str

class MeetingGoalUpdate(BaseModel):
    goal_description: Optional[str] = Field(None, min_length=3, max_length=500)
    evaluation_criteria: Optional[str] = Field(None, pattern="^(low|medium|high)$")
    emoji_icon: Optional[str] = Field(None, max_length=10)
    status: Optional[str] = Field(None, pattern="^(pending|active|completed)$")

class MeetingGoal(BaseModel):
    id: str
    user_id: str
    goal_description: str
    evaluation_criteria: str = "medium"
    emoji_icon: Optional[str] = None
    status: str = "pending"
    created_at: datetime
    updated_at: datetime

class CustomGoalProgress(BaseModel):
    goal: MeetingGoal
    is_achieved: bool = False
    evidences: List[Dict[str, Any]] = []
    current_evidence_index: int = 0
    total_evidence_count: int = 0
    achievement_percentage: float = 0.0
    confidence_score: Optional[float] = Field(None, ge=0.0, le=1.0)

class JiraTask(BaseModel):
    id: Optional[str] = None
    task_key: str
    title: str
    description: Optional[str]
    status: str
    project_key: str
    project_name: str
    due_date: Optional[str]
    assignee: str

class TrackedTaskProgress(BaseModel):
    task: JiraTask
    is_achieved: bool = False
    evidences: List[Dict[str, Any]] = []
    current_evidence_index: int = 0
    total_evidence_count: int = 0
    achievement_percentage: float = 0.0

class SentimentAnalysisResponse(BaseModel):
    critical_alerts: List[CriticalAlert]
    buying_signals: Dict[str, Any]
    participant_cards: List[ParticipantCard]
    engagement_scores: List[ParticipantEngagement]
    medpic_progress: MedpicProgress
    custom_goals_progress: List[CustomGoalProgress] = []
    tracked_tasks_progress: List["TrackedTaskProgress"] = [] 
    last_updated: str

class SummaryResponse(BaseModel):
    summary: str

# ==============================================================================
# SUPABASE LOGGING HELPERS
# ==============================================================================

async def get_log_id_for_bot(bot_id: str) -> Optional[UUID]:
    """
    Fetches the meeting_log UUID for a given bot_id, using Redis as a cache.
    """
    try:
        # 1. Check Redis cache first
        cached_log_id = await redis_client.get(f"log_id:{bot_id}")
        if cached_log_id:
            return UUID(cached_log_id)

        # 2. If not in cache, query Supabase
        print(f"Cache miss for log_id:{bot_id}. Querying Supabase.")
        response = supabase.table("meeting_logs").select("id").eq("bot_id", bot_id).limit(1).execute()

        if response.data:
            log_id = response.data[0]['id']
            # 3. Store in Redis cache for future requests
            await redis_client.setex(f"log_id:{bot_id}", 86400, str(log_id)) # 24h expiry
            return UUID(log_id)
        else:
            print(f"Warning: No meeting_log found for bot_id {bot_id}")
            return None
    except Exception as e:
        print(f"Error getting log_id for bot {bot_id}: {e}")
        return None

async def get_user_name(user_id: str) -> Optional[str]:
    """
    Fetches the user's full name from Supabase user metadata, with caching in Redis.
    """
    # 1. Check Redis cache first
    cached_name = await redis_client.get(f"user_name:{user_id}")
    if cached_name:
        return cached_name

    # 2. If not in cache, query Supabase
    try:
        # Note: This requires the service role key to be configured in the Supabase client
        res = await asyncio.to_thread(supabase.auth.admin.get_user_by_id, user_id)
        user_name = res.user.user_metadata.get("full_name") or res.user.user_metadata.get("name")

        if user_name:
            # 3. Store in Redis cache for 1 hour
            await redis_client.setex(f"user_name:{user_id}", 3600, user_name)
            return user_name
        return None
    except Exception as e:
        print(f"Could not fetch user name for {user_id}: {e}")
        return None

async def persist_transcript_segment(bot_id: str, webhook_body: dict):
    """
    Saves a single transcript segment to the log_transcripts table with improved robustness.
    """
    log_id = await get_log_id_for_bot(bot_id)
    if not log_id:
        print(f"Cannot save transcript segment, no log_id found for bot {bot_id}")
        return

    try:
        data = webhook_body.get("data", {}).get("data", {})
        if not data:
            print("Webhook body for transcript logging missing nested 'data' object.")
            return

        words = data.get("words", [])
        if not words:
            # Don't log empty segments
            return

        text = " ".join(w["text"] for w in words)
        speaker = data.get("participant", {}).get("name", "Unknown")

        start_offset = words[0].get('start_time')
        end_offset = words[-1].get('end_time')

        db_segment = {
            "log_id": str(log_id),
            "speaker_name": speaker,
            "text_segment": text,
            "start_offset_seconds": float(start_offset) if start_offset is not None else None,
            "end_offset_seconds": float(end_offset) if end_offset is not None else None,
            "absolute_timestamp": datetime.now(timezone.utc).isoformat()
        }

        response = supabase.table("log_transcripts").insert(db_segment).execute()

        if hasattr(response, 'error') and response.error:
             print(f"Supabase error inserting transcript for log {log_id}: {response.error}")

    except Exception as e:
        print(f"CRITICAL ERROR inserting transcript segment for log {log_id}: {type(e).__name__} - {e}")
        traceback.print_exc()

async def persist_analysis_data(bot_id: str, analysis_result: SentimentAnalysisResponse):
    """
    Persists the full analysis result to Supabase tables with robust, monotonic updates.
    This function handles periodic updates and ensures data integrity.
    """
    log_id = await get_log_id_for_bot(bot_id)
    if not log_id:
        print(f"Cannot persist analysis data, no log_id for bot {bot_id}")
        return

    # --- 1. Fetch Existing Data and User Info ---
    try:
        response = supabase.table("meeting_logs").select("*").eq("id", str(log_id)).single().execute()
        existing_log = response.data if response.data else {}
    except Exception as e:
        print(f"Could not fetch existing log for comparison: {e}. Proceeding with update anyway.")
        existing_log = {}

    user_id = await redis_client.get(f"bot_id:{bot_id}")
    user_name = await get_user_name(user_id) if user_id else None

    # --- 2. Calculate New Values from Analysis ---
    participant_cards = analysis_result.participant_cards or []
    buying_signals = analysis_result.buying_signals or {}

    # --- REVISED TALK RATIO LOGIC ---
    human_participants = [p for p in participant_cards if 'SpikedAI' not in p.speaker]
    talk_ratio = None
    primary_speaker = None

    if human_participants:
        # ✅ REVISED: Loose name matching logic
        # Normalize the user's name once for efficiency
        normalized_user_name = re.sub(r'[^a-z0-9]', '', user_name.lower()) if user_name else None

        # Priority 1: Find the user (meeting owner) in the participant list
        if normalized_user_name:
            for p in human_participants:
                # Normalize the speaker's name for comparison
                normalized_speaker_name = re.sub(r'[^a-z0-9]', '', p.speaker.lower())
                
                # Check if one name contains the other for a flexible match
                if normalized_user_name in normalized_speaker_name or normalized_speaker_name in normalized_user_name:
                    primary_speaker = p
                    print(f"Primary speaker identified via loose match: User '{user_name}' == Participant '{p.speaker}'")
                    break
        
        # Priority 2 (Fallback): If user not found, use the highest speaker
        if not primary_speaker and human_participants:
            primary_speaker = max(human_participants, key=lambda p: p.speaking_percentage)
            print(f"User not found, defaulting to highest speaker: {primary_speaker.speaker}")

    # Calculate ratio based on the identified primary speaker
    if primary_speaker and len(human_participants) >= 2:
        primary_speaker_percentage = primary_speaker.speaking_percentage
        
        # Sum percentages of all other human participants
        rest_percentage = sum(p.speaking_percentage for p in human_participants if p.speaker != primary_speaker.speaker)

        if rest_percentage > 0:
            talk_ratio = primary_speaker_percentage / rest_percentage
    # --- END REVISED TALK RATIO LOGIC ---

    # Calculate MEDPICC Completion
    medpicc_completion = 0.0
    if analysis_result.medpic_progress:
        categories = ["metrics", "economic_buyer", "decision_criteria", "decision_process", "identify_pain", "champion"]
        discussed_count = sum(1 for cat in categories if getattr(analysis_result.medpic_progress, cat).discussed)
        medpicc_completion = (discussed_count / len(categories)) * 100

    # Calculate Overall Sentiment Score
    overall_sentiment_score = None
    if participant_cards:
        valid_scores = [p.sentiment_score for p in participant_cards if p.sentiment_score is not None]
        if valid_scores:
            overall_sentiment_score = sum(valid_scores) / len(valid_scores)

    # Calculate current duration
    duration_seconds = 0
    if existing_log.get("meeting_started_at"):
        start_time = datetime.fromisoformat(existing_log["meeting_started_at"])
        duration_seconds = (datetime.now(timezone.utc) - start_time).total_seconds()

    # --- 3. Build Update Payload with Monotonic Logic ---
    log_update_data = {}

    # Values that should only increase
    new_medpicc = round(medpicc_completion, 2)
    if new_medpicc > existing_log.get("medpicc_completion_percentage", -1):
        log_update_data["medpicc_completion_percentage"] = new_medpicc

    new_bs_score = buying_signals.get("total_score", 0)
    if new_bs_score > existing_log.get("buying_signals_total_score", -1):
        log_update_data["buying_signals_total_score"] = new_bs_score

    new_duration = int(duration_seconds)
    if new_duration > existing_log.get("duration_seconds", -1):
        log_update_data["duration_seconds"] = new_duration

    # Values that can be updated normally
    if talk_ratio is not None:
        log_update_data["talk_to_listen_ratio"] = round(talk_ratio, 2)
    if overall_sentiment_score is not None:
        log_update_data["overall_sentiment_score"] = round(overall_sentiment_score, 2)

    log_update_data["critical_alerts_count"] = len(analysis_result.critical_alerts or [])
    log_update_data["participant_count"] = len(human_participants)

    sentiment_trend = buying_signals.get("trend")
    if sentiment_trend == "increasing": sentiment_trend = "improving"
    if sentiment_trend == "decreasing": sentiment_trend = "declining"
    if sentiment_trend in ('improving', 'declining', 'stable', 'neutral'):
        log_update_data["sentiment_trend"] = sentiment_trend
    else:
        log_update_data["sentiment_trend"] = 'neutral'

    log_update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

    # --- 4. Execute DB Operations in Separate, Robust Blocks ---
    # Block 4.1: Update meeting_logs table
    if log_update_data:
        try:
            print(f"Updating meeting_logs for {log_id} with: {log_update_data}")
            supabase.table("meeting_logs").update(log_update_data).eq("id", str(log_id)).execute()
        except Exception as e:
            print(f"ROBUSTNESS-FAILSAFE: Error updating meeting_logs for log {log_id}: {e}")

    # Block 4.2: Upsert log_participants table
    try:
        participants_data = []
        for p in participant_cards:
            participants_data.append({
                "log_id": str(log_id),
                "speaker_name": p.speaker,
                "role": p.role,
                "speaking_time_seconds": int(p.engagement_duration),
                "speaking_percentage": p.speaking_percentage,
                "buying_signals_count": p.buying_signals_count,
                "concerns_count": p.concerns_count,
                "sentiment_score": p.sentiment_score,
            })
        if participants_data:
            supabase.table("log_participants").upsert(
                participants_data, on_conflict="log_id, speaker_name"
            ).execute()
    except Exception as e:
        print(f"ROBUSTNESS-FAILSAFE: Error upserting participants for log {log_id}: {e}")

    # Block 4.3: Insert new log_events
    try:
        new_events = []
        redis_set_key = f"processed_events:{bot_id}"
        for alert in (analysis_result.critical_alerts or []):
            event_id = f"alert:{alert.id}"
            if await redis_client.sadd(redis_set_key, event_id):
                new_events.append({
                    "log_id": str(log_id), "event_type": "CRITICAL_ALERT",
                    "details": alert.dict(), "speaker_name": alert.speaker
                })
        for signal in (buying_signals.get("recent_signals", []) or []):
            event_id = f"signal:{signal.get('timestamp')}:{signal.get('speaker')}:{signal.get('phrase', '')[:50]}"
            if await redis_client.sadd(redis_set_key, event_id):
                new_events.append({
                    "log_id": str(log_id), "event_type": "BUYING_SIGNAL",
                    "details": signal, "speaker_name": signal.get('speaker')
                })
        for goal_progress in (analysis_result.custom_goals_progress or []):
            for evidence in (goal_progress.evidences or []):
                event_id = f"goal:{goal_progress.goal.id}:{evidence.get('timestamp')}:{evidence.get('text', '')[:50]}"
                if await redis_client.sadd(redis_set_key, event_id):
                    new_events.append({
                        "log_id": str(log_id), "event_type": "CUSTOM_GOAL_EVIDENCE",
                        "details": {"goal_description": goal_progress.goal.goal_description, "evidence": evidence},
                        "speaker_name": evidence.get('primary_speaker')
                    })
        if new_events:
            await redis_client.expire(redis_set_key, 86400)
            supabase.table("log_events").insert(new_events).execute()
    except Exception as e:
        print(f"ROBUSTNESS-FAILSAFE: Error inserting log events for log {log_id}: {e}")

async def finalize_meeting_log(bot_id: str):
    """
    Updates the meeting_log with end time and final duration when a meeting concludes.
    Also syncs tracked tasks to Make.com webhook.
    """
    log_id = await get_log_id_for_bot(bot_id)
    if not log_id:
        return

    try:
        # Get user_id for webhook sync
        user_id = await redis_client.get(f"bot_id:{bot_id}")
        
        response = supabase.table("meeting_logs").select("meeting_started_at").eq("id", str(log_id)).single().execute()
        if response.data and response.data.get("meeting_started_at"):
            start_time_str = response.data["meeting_started_at"]
            start_time = datetime.fromisoformat(start_time_str)
            end_time = datetime.now(start_time.tzinfo)
            duration = (end_time - start_time).total_seconds()

            final_data = {
                "meeting_ended_at": end_time.isoformat(),
                "duration_seconds": int(duration)
            }
            supabase.table("meeting_logs").update(final_data).eq("id", str(log_id)).execute()
            print(f"Finalized meeting log {log_id} for bot {bot_id}")
            
            # NEW: Sync tracked tasks to Make.com
            if user_id:
                await sync_tracked_tasks_to_make(bot_id, user_id)
        else:
             print(f"Could not find start time for log {log_id} to finalize.")
    except Exception as e:
        print(f"Error finalizing meeting log {log_id}: {e}")

async def sync_tracked_tasks_to_make(bot_id: str, user_id: str):
    """
    Sync tracked task progress to Make.com webhook when meeting ends
    """
    if not MAKE_WEBHOOK_URL:
        print("MAKE_WEBHOOK_URL not configured, skipping sync")
        return
    
    try:
        print(f"Syncing tracked tasks to Make.com for bot_id: {bot_id}")
        
        # Get Jira connection info
        conn_result = supabase.table("integration_connections")\
            .select("jira_domain, cloud_id, access_token")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .single()\
            .execute()
        
        if not conn_result.data:
            print("No Jira connection found, skipping sync")
            return
        
        jira_domain = conn_result.data.get("jira_domain")
        
        # Get tracked tasks
        tracked_result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()
        
        if not tracked_result.data:
            print("No tracked tasks found, skipping sync")
            return
        
        tasks_payload = []
        
        for item in tracked_result.data:
            task = item["integration_tasks"]
            task_key = task["task_key"]
            
            # Get cumulative progress from Redis
            progress_key = f"tracked_task_cumulative:{bot_id}:{task_key}"
            progress_data = await redis_client.get(progress_key)
            
            if not progress_data:
                continue
            
            progress = json.loads(progress_data)
            evidences = progress.get("evidences", [])
            achievement_pct = progress.get("achievement_percentage", 0)
            
            if not evidences:
                continue
            
            # Format comment
            comment_lines = [
                f"📊 Meeting Progress Update - {datetime.now().strftime('%Y-%m-%d %H:%M')}",
                f"",
                f"✅ Achievement: {achievement_pct:.0f}%",
                f"📝 Evidence Count: {len(evidences)}",
                f""
            ]
            
            if evidences:
                comment_lines.append("Key Discussion Points:")
                for i, evidence in enumerate(evidences[:3], 1):
                    speaker = evidence.get("primary_speaker", "Unknown")
                    text = evidence.get("text", "")[:100]
                    comment_lines.append(f"{i}. {speaker}: {text}...")
            
            comment_text = "\n".join(comment_lines)
            
            tasks_payload.append({
                "task_key": task_key,
                "evidences": evidences,
                "achievement_percentage": achievement_pct,
                "add_comment": comment_text
            })
        
        if not tasks_payload:
            print("No task updates to sync")
            return
        
        # Send to Make.com webhook
        payload = {
            "jira_domain": jira_domain,
            "tasks": tasks_payload,
            "synced_at": datetime.now().isoformat(),
            "meeting_bot_id": bot_id
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(MAKE_WEBHOOK_URL, json=payload)
            response.raise_for_status()
        
        print(f"Successfully synced {len(tasks_payload)} tasks to Make.com")
        
    except Exception as e:
        print(f"Error syncing to Make.com: {e}")
        traceback.print_exc()
# ==============================================================================
# 4. CONFIGURATION & CONSTANTS
# ==============================================================================

# ✅ NEW: System prompt for generating the final meeting summary
SUMMARY_SYSTEM_PROMPT = """You are an expert meeting summarizer. Create a concise, professional summary of the provided meeting transcript in under 100 words. 

The summary must be direct, without headings, section titles, or introductory phrases like 'Meeting Summary'. Focus only on:
- Main topics discussed
- Key decisions made
- Action items with responsibilities
- Outcomes and next steps

Avoid filler language, keep sentences clear and factual, and ensure the entire summary remains under 100 words and in 1 or 2 paragraphs.
"""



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

BUYING_SIGNAL_SYSTEM_PROMPT = """Analyze this sales conversation for buying signals - statements that indicate purchase intent or interest.

Buying Signal Categories:
- PRICING: Questions about cost, budget, pricing tiers, payment terms
- TIMELINE: Questions about implementation time, go-live dates, rollout schedule
- DECISION_MAKING: Mentions of next steps, approvals, contracts, moving forward
- FEATURES: Interest in specific capabilities, integrations, customizations
- TEAM_EXPANSION: Discussions about user count, scaling, additional licenses
- AUTHORITY: Mentions of decision makers, stakeholders, approval processes
- URGENCY: Time-sensitive needs, immediate requirements
- VALIDATION: Seeking references, case studies, proof of concept

For each buying signal found, provide:
1. The exact phrase/statement
2. Signal category from above
3. Confidence score (1-10)
4. Points value (5-25 based on strength)
5. Speaker who said it
6. Context/reasoning

Return JSON format:
{
  "signals": [
    {
      "phrase": "exact phrase from conversation",
      "category": "PRICING/TIMELINE/etc",
      "confidence": 8,
      "points": 15,
      "speaker": "speaker name",
      "reasoning": "why this indicates buying intent"
    }
  ],
  "total_score": 45,
  "trend_analysis": "increasing/decreasing/stable",
  "summary": "Brief summary of buying intent level"
}

Only identify genuine buying signals, not casual mentions."""

POSITIVE_WORDS = ["excellent", "perfect", "amazing", "love", "great", "fantastic", "wonderful", "exactly", "definitely", "absolutely", "yes", "agree", "correct", "right", "good", "nice", "awesome", "outstanding", "impressive", "solid", "strong"]
NEGATIVE_WORDS = ["terrible", "awful", "hate", "horrible", "bad", "wrong", "no", "never", "impossible", "difficult", "problem", "issue", "concern", "worry", "doubt", "confused", "unclear", "complicated", "expensive", "costly", "slow"]

CRITICAL_ALERT_SYSTEM_PROMPT = """Analyze this sales conversation for critical moments that require immediate attention to improve call quality.

ONLY flag situations that are:
1. TRULY CRITICAL - Deal-threatening or opportunity-enhancing moments
2. ACTIONABLE - Where the sales rep can immediately improve the situation
3. TIMELY - Requiring near real-time intervention

Alert Categories:
- OBJECTION_HANDLING: Strong objections that need immediate response
- ENGAGEMENT_DROP: Key decision maker becoming disengaged
- OPPORTUNITY_MISSED: Clear buying signal not being pursued
- RELATIONSHIP_RISK: Trust or rapport being damaged
- MOMENTUM_LOSS: Conversation losing energy/direction
- COMPETITIVE_THREAT: Competitor being mentioned favorably
- URGENCY_SIGNAL: Time-sensitive requirements mentioned

Severity Levels:
- HIGH: Immediate intervention needed (deal at risk)
- MEDIUM: Important to address soon (opportunity at risk)
- LOW: Coaching opportunity (improvement suggestion)

For each alert, provide:
1. Exact phrase/context that triggered it
2. Why it's critical right now
3. Specific 1-2 line action to take immediately
4. Expected outcome of the action

Return JSON:
{
  "alerts": [
    {
      "phrase": "exact triggering phrase",
      "category": "OBJECTION_HANDLING/etc",
      "severity": "HIGH/MEDIUM/LOW",
      "speaker": "speaker name",
      "context": "surrounding conversation",
      "immediate_action": "specific action to take now",
      "reasoning": "why this needs attention",
      "expected_outcome": "what this action should achieve"
    }
  ],
  "conversation_health": "HEALTHY/AT_RISK/CRITICAL",
  "recommendation": "overall guidance for the call"
}

IMPORTANT: Only flag 1-2 truly critical moments per analysis. Avoid alert fatigue."""

ALERT_SUGGESTIONS = {
    "negative_high": ["💡 **Pause and Listen**: Let them express their concerns fully before responding", "🔄 **Redirect Focus**: Ask what specific aspects aren't working for them", "🤝 **Find Common Ground**: Identify shared goals or pain points"],
    "negative_medium": ["💰 **Address Budget**: Present ROI calculations and payment options", "👥 **Involve Decision Makers**: Ask who else should be part of the conversation", "📊 **Show Value**: Provide case studies and success stories"],
    "positive_low": ["🚀 **Seize Momentum**: Provide detailed implementation timeline", "📋 **Share Resources**: Send relevant documentation and materials", "📅 **Schedule Next Steps**: Book follow-up meetings or demos"]
}

MEDPIC_QUESTIONS = {
    "metrics": "What metrics, ROI, KPIs, or success measurements were discussed throughout this meeting?",
    "economic_buyer": "Who are the decision makers with budget authority mentioned in this meeting?",
    "decision_criteria": "What requirements, evaluation criteria, or decision factors were discussed?",
    "decision_process": "What is the timeline, approval process, or decision-making steps mentioned?",
    "identify_pain": "What problems, challenges, or pain points were identified in this meeting?",
    "champion": "Who are the internal advocates, supporters, or champions mentioned in this meeting?"
}

CHAT_API_URL = "https://spikedai-old-backend-409019309412.us-central1.run.app/api/chat"
# ===== CORE RECALL FUNCTIONS =====

from langchain_core.messages import SystemMessage, HumanMessage


import json

async def validate_bot_access(bot_id: str, user_id: str) -> bool:
    """Validate that the user has access to this bot with better error handling"""
    try:
        # Clean bot_id of any URL encoding or quotes
        clean_bot_id = bot_id.strip('"').strip("'")

        if not clean_bot_id or not user_id:
            print(f"Invalid parameters: bot_id={clean_bot_id}, user_id={user_id}")
            return False

        # Check if this user owns this bot
        stored_user_id = await redis_client.get(f"bot_id:{clean_bot_id}")
        user_bot_id = await redis_client.get(f"user_id:{user_id}")

        print(f"Validation check: clean_bot_id={clean_bot_id}, stored_user_id={stored_user_id}, user_bot_id={user_bot_id}")

        if not stored_user_id or not user_bot_id:
            print(f"Missing Redis mappings: stored_user_id={stored_user_id}, user_bot_id={user_bot_id}")
            return False

        is_valid = stored_user_id == user_id and user_bot_id == clean_bot_id
        print(f"Bot access validation: bot_id={clean_bot_id}, user_id={user_id}, valid={is_valid}")
        return is_valid
    except Exception as e:
        print(f"Error validating bot access: {e}")
        return False

async def process_question(body, bot_id: str, user_id:str):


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
    sys_prompt = ques_dect_prompt.get(user_id, sys_prompt5)
    sys = SystemMessage(content=sys_prompt)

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
        question_queue[bot_id].append(question_entry)

# =====CUSTOM GOALS FUNCTIONS=====

async def create_meeting_goal_in_db(user_id: str, goal_data: MeetingGoalCreate) -> MeetingGoal:
    """Create a new meeting goal in Supabase"""
    try:
        goal_record = {
            "user_id": user_id,
            "goal_description": goal_data.goal_description,
            "evaluation_criteria": goal_data.evaluation_criteria,
            "emoji_icon": goal_data.emoji_icon,
            "status": "pending"  # Default status
        }

        result = supabase.table("meeting_goals").insert(goal_record).execute()

        if result.data and len(result.data) > 0:
            return MeetingGoal(**result.data[0])
        else:
            raise Exception("Failed to create goal")

    except Exception as e:
        print(f"Error creating meeting goal: {e}")
        raise HTTPException(status_code=500, detail="Failed to create meeting goal")

async def get_user_meeting_goals(user_id: str) -> List[MeetingGoal]:
    """Get all meeting goals for a user"""
    try:
        result = supabase.table("meeting_goals")\
            .select("*")\
            .eq("user_id", user_id)\
            .order("created_at", desc=True)\
            .execute()

        return [MeetingGoal(**goal) for goal in result.data] if result.data else []

    except Exception as e:
        print(f"Error fetching meeting goals: {e}")
        return []

async def update_meeting_goal_in_db(goal_id: str, user_id: str, updates: MeetingGoalUpdate) -> Optional[MeetingGoal]:
    """Update a meeting goal"""
    try:
        update_data = {k: v for k, v in updates.dict(exclude_unset=True).items() if v is not None}
        if not update_data:
            return None

        update_data["updated_at"] = datetime.now().isoformat()

        result = supabase.table("meeting_goals")\
            .update(update_data)\
            .eq("id", goal_id)\
            .eq("user_id", user_id)\
            .execute()

        if result.data and len(result.data) > 0:
            return MeetingGoal(**result.data[0])
        return None

    except Exception as e:
        print(f"Error updating meeting goal: {e}")
        raise HTTPException(status_code=500, detail="Failed to update meeting goal")

async def delete_meeting_goal_from_db(goal_id: str, user_id: str) -> bool:
    """Delete a meeting goal"""
    try:
        result = supabase.table("meeting_goals")\
            .delete()\
            .eq("id", goal_id)\
            .eq("user_id", user_id)\
            .execute()

        return len(result.data) > 0 if result.data else False

    except Exception as e:
        print(f"Error deleting meeting goal: {e}")
        return False

async def analyze_custom_goals_progress(
    redis_client,
    bot_id: str,
    segments: List[TranscriptSegment],
    user_goals: List[MeetingGoal]
) -> List[CustomGoalProgress]:
    """Cumulative custom goals analysis that only moves forward"""

    if not segments or not user_goals:
        return []

    progress_results = []

    for goal in user_goals:
        try:
            print(f"Cumulative analysis for goal: {goal.goal_description}")

            # Get existing progress from Redis (persistent state)
            existing_key = f"custom_goal_cumulative:{bot_id}:{goal.id}"
            existing_data = await redis_client.get(existing_key)

            if existing_data:
                existing_progress = json.loads(existing_data)
                current_evidences = existing_progress.get("evidences", [])
                current_percentage = existing_progress.get("achievement_percentage", 0.0)
                last_processed_segment = existing_progress.get("last_processed_segment", 0)
                print(f"Found existing progress: {current_percentage}% with {len(current_evidences)} evidences")
            else:
                current_evidences = []
                current_percentage = 0.0
                last_processed_segment = 0
                print(f"Starting fresh analysis for goal: {goal.id}")

            # Only analyze NEW segments (incremental approach)
            new_segments = [s for s in segments if s.id and s.id > last_processed_segment]

            if not new_segments and existing_data:
                # No new segments, return existing progress
                print(f"No new segments, returning existing progress: {current_percentage}%")
                progress = CustomGoalProgress(
                    goal=goal,
                    is_achieved=current_percentage >= 80.0,
                    evidences=current_evidences,
                    current_evidence_index=0,
                    total_evidence_count=len(current_evidences),
                    achievement_percentage=current_percentage,
                    confidence_score=existing_progress.get("confidence_score", 0.0)
                )
                progress_results.append(progress)
                continue

            # Find new evidence in new segments using pattern matching + LLM
            new_evidences = await find_new_evidence_for_goal(
                new_segments, goal, current_evidences
            )

            # Combine existing + new evidences (CUMULATIVE)
            all_evidences = current_evidences + new_evidences

            # MONOTONIC progress calculation
            new_percentage = calculate_monotonic_progress(
                all_evidences,
                current_percentage,
                goal
            )

            print(f"Goal progress update: {current_percentage}% -> {new_percentage}% (+{len(new_evidences)} new evidences)")

            # Update persistent state
            max_segment_id = max((s.id for s in segments if s.id), default=0)
            updated_progress = {
                "evidences": all_evidences[-50:],  # Keep last 50 evidences to avoid memory bloat
                "achievement_percentage": new_percentage,
                "confidence_score": min(1.0, len(all_evidences) * 0.2),
                "last_processed_segment": max_segment_id,
                "is_achieved": new_percentage >= 80.0,
                "last_updated": datetime.now().isoformat()
            }

            # Store in Redis with long TTL (24 hours)
            await redis_client.setex(existing_key, 86400, json.dumps(updated_progress))

            progress = CustomGoalProgress(
                goal=goal,
                is_achieved=new_percentage >= 80.0,
                evidences=all_evidences[-20:],  # Show last 20 for UI
                current_evidence_index=0,
                total_evidence_count=len(all_evidences),
                achievement_percentage=new_percentage,
                confidence_score=updated_progress["confidence_score"]
            )

            progress_results.append(progress)

        except Exception as e:
            print(f"Error in cumulative analysis for goal {goal.id}: {e}")
            # Return existing data on error to prevent data loss
            try:
                existing_key = f"custom_goal_cumulative:{bot_id}:{goal.id}"
                existing_data = await redis_client.get(existing_key)
                if existing_data:
                    existing_progress = json.loads(existing_data)
                    progress = CustomGoalProgress(
                        goal=goal,
                        is_achieved=existing_progress.get("is_achieved", False),
                        evidences=existing_progress.get("evidences", []),
                        current_evidence_index=0,
                        total_evidence_count=len(existing_progress.get("evidences", [])),
                        achievement_percentage=existing_progress.get("achievement_percentage", 0.0),
                        confidence_score=existing_progress.get("confidence_score", 0.0)
                    )
                    progress_results.append(progress)
            except:
                pass
            continue

    print(f"Cumulative analysis completed: {len(progress_results)} goals processed")
    return progress_results

async def get_stable_custom_goals_progress(
    redis_client,
    bot_id: str,
    segments: List[TranscriptSegment],
    user_goals: List[MeetingGoal]
) -> List[CustomGoalProgress]:
    """Get stable custom goals progress using cumulative approach"""
    # Always use the cumulative approach now
    return await analyze_custom_goals_progress(redis_client, bot_id, segments, user_goals)


async def analyze_custom_goals_progress_stable(
    redis_client,
    bot_id: str,
    segments: List[TranscriptSegment],
    user_goals: List[MeetingGoal]
) -> List[CustomGoalProgress]:
    """Stable version with deterministic LLM calls"""

    if not segments or not user_goals:
        return []

    # Use more recent segments for stability
    meaningful_segments = [
        s for s in segments
        if (s.speaker and 'spiked' not in s.speaker.lower() and
            len(s.text.strip()) > 15 and
            len(s.text.split()) >= 3)
    ]

    if not meaningful_segments:
        return []

    # Use recent segments but ensure minimum context
    recent_segments = meaningful_segments[-80:] if len(meaningful_segments) > 80 else meaningful_segments

    progress_results = []

    for goal_idx, goal in enumerate(user_goals):
        try:
            print(f"Stable analysis for goal {goal_idx + 1}: {goal.goal_description}")

            # Create deterministic conversation context
            conversation = "\n".join([
                f"[{i}] {s.speaker}: {s.text}"
                for i, s in enumerate(recent_segments)
            ])

            # Add conversation hash for consistency
            conversation_hash = hash(conversation + goal.goal_description)

            # More deterministic system prompt
            system_prompt = f"""Analyze this sales conversation for progress on a specific goal with CONSISTENT SCORING.

GOAL: "{goal.goal_description}"
CONVERSATION_HASH: {conversation_hash}

CONSISTENCY RULES:
1. Always use the same scoring methodology for similar evidence
2. Be conservative - only increase scores with clear, relevant evidence
3. Don't decrease scores unless evidence contradicts the goal
4. Minimum evidence quality: directly mentions goal concepts or keywords

STRICT EVIDENCE REQUIREMENTS:
- Evidence must contain keywords from the goal description
- Generic responses ("yes", "ok") don't count unless they answer goal-specific questions
- Score conservatively: weak evidence = max 25%, moderate = max 50%, strong = max 75%

Return JSON:
{{
  "is_achieved": true/false,
  "achievement_percentage": 0-100,
  "confidence_score": 0.0-1.0,
  "evidence_pairs": [
    {{
      "type": "statement",
      "answer": "relevant statement or response",
      "speaker": "speaker name",
      "segment_range": [start, end],
      "relevance_score": 0.7-1.0,
      "reasoning": "why this relates to the goal",
      "keywords_matched": ["goal", "keywords", "found"]
    }}
  ],
  "analysis_consistency_hash": "{conversation_hash}"
}}

SCORING RULES (BE CONSISTENT):
- 0-20%: Goal mentioned or acknowledged
- 21-40%: Some relevant discussion
- 41-60%: Clear progress or interest shown
- 61-80%: Strong evidence of advancement
- 81-100%: Goal clearly achieved

Only change scores significantly with new, relevant evidence."""

            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"Analyze consistently for goal progress:\n\n{conversation}"}
            ]

            # Use lower temperature for more consistent results
            raw_response = await query_groq_stable(messages, temperature=0.1)

            # Parse with better error handling
            json_match = re.search(r'\{.*\}', raw_response, re.DOTALL)
            if json_match:
                goal_data = json.loads(json_match.group())
            else:
                print(f"No JSON in LLM response for goal {goal.id}")
                goal_data = {}

        except (json.JSONDecodeError, Exception) as e:
            print(f"Stable LLM analysis error for goal {goal.id}: {e}")
            goal_data = {}

        # Process with stricter validation
        try:
            evidences = []
            evidence_pairs = goal_data.get("evidence_pairs", [])

            for evidence_data in evidence_pairs:
                try:
                    relevance_score = float(evidence_data.get("relevance_score", 0.0))

                    # Only accept high-relevance evidence
                    if relevance_score < 0.7:
                        continue

                    keywords_matched = evidence_data.get("keywords_matched", [])
                    if not keywords_matched:
                        continue

                    # Create evidence entry
                    evidence = {
                        'text': evidence_data.get("answer", "")[:500],
                        'timestamp': recent_segments[0].absolute_start_time if recent_segments else datetime.now().isoformat(),
                        'primary_speaker': evidence_data.get("speaker", "Unknown"),
                        'relevance_score': relevance_score,
                        'match_score': relevance_score,
                        'reasoning': evidence_data.get("reasoning", "")[:150],
                        'keywords_matched': keywords_matched,
                        'llm_generated': True
                    }
                    evidences.append(evidence)

                except Exception as e:
                    print(f"Error processing evidence: {e}")
                    continue

            # Conservative scoring
            achievement_percentage = float(goal_data.get("achievement_percentage", 0.0))
            confidence_score = float(goal_data.get("confidence_score", 0.0))

            # Limit based on evidence count for stability
            if len(evidences) == 0:
                achievement_percentage = 0.0
            elif len(evidences) == 1:
                achievement_percentage = min(25.0, achievement_percentage)
            elif len(evidences) == 2:
                achievement_percentage = min(50.0, achievement_percentage)

            # Ensure ranges
            achievement_percentage = max(0.0, min(100.0, achievement_percentage))
            confidence_score = max(0.0, min(1.0, confidence_score))

            progress = CustomGoalProgress(
                goal=goal,
                is_achieved=achievement_percentage >= 80.0,
                evidences=evidences,
                current_evidence_index=0,
                total_evidence_count=len(evidences),
                achievement_percentage=round(achievement_percentage, 1),
                confidence_score=round(confidence_score, 2)
            )

            progress_results.append(progress)
            print(f"Stable goal {goal_idx + 1}: {achievement_percentage}% ({len(evidences)} evidences)")

        except Exception as e:
            print(f"Error creating stable progress for goal {goal.id}: {e}")
            # Return zero progress instead of error

            progress_results.append(CustomGoalProgress(
                goal=goal,
                is_achieved=False,
                evidences=[{
                    'text': f"Analysis temporarily unavailable: {str(e)[:100]}",
                    'timestamp': datetime.now().isoformat(),
                    'primary_speaker': "System",
                    'relevance_score': 0.0,
                    'conversation_type': 'error',
                    'llm_generated': False
                }],
                current_evidence_index=0,
                total_evidence_count=0,
                achievement_percentage=0.0,
                confidence_score=0.0
            ))

    print(f"Custom goals LLM analysis completed: {len(progress_results)} goals processed")
    return progress_results

async def find_new_evidence_for_goal(
    new_segments: List[TranscriptSegment],
    goal: MeetingGoal,
    existing_evidences: List[dict]
) -> List[dict]:
    """Find only NEW evidence in new segments using pattern matching + LLM validation"""

    if not new_segments:
        return []

    # Step 1: Pattern-based pre-filtering (fast, deterministic)
    goal_keywords = set(word.lower() for word in goal.goal_description.split() if len(word) > 2)
    candidate_segments = []

    for segment in new_segments:
        segment_words = set(segment.text.lower().split())
        keyword_overlap = goal_keywords.intersection(segment_words)

        # Pre-filter: must have at least 1 keyword match and minimum length
        if len(keyword_overlap) >= 1 and len(segment.text.strip()) > 20:
            relevance_score = len(keyword_overlap) / max(len(goal_keywords), 1)
            candidate_segments.append((segment, keyword_overlap, relevance_score))

    if not candidate_segments:
        return []

    # Step 2: LLM validation for top candidates (limit to 3 most relevant)
    top_candidates = sorted(candidate_segments, key=lambda x: x[2], reverse=True)[:3]
    new_evidences = []

    for segment, keywords, pattern_score in top_candidates:
        # Check for exact duplicates first
        evidence_text = segment.text[:300]
        is_duplicate = any(
            evidence_text.lower().strip() == existing["text"].lower().strip()
            for existing in existing_evidences
        )

        if is_duplicate:
            continue

        # LLM validation (only for promising candidates)
        try:
            llm_relevance = await validate_evidence_with_llm(segment, goal, existing_evidences)
            if llm_relevance >= 0.6:  # Lower threshold since we pre-filtered
                evidence = {
                    'text': evidence_text,
                    'timestamp': segment.absolute_start_time,
                    'primary_speaker': segment.speaker or "Unknown",
                    'relevance_score': max(pattern_score, llm_relevance),
                    'segment_id': segment.id,
                    'keywords_matched': list(keywords),
                    'detection_method': 'pattern_llm_hybrid',
                    'pattern_score': pattern_score,
                    'llm_score': llm_relevance
                }
                new_evidences.append(evidence)
        except Exception as e:
            # Fallback to pattern-based scoring on LLM error
            if pattern_score >= 0.3:  # Lower threshold for fallback
                evidence = {
                    'text': evidence_text,
                    'timestamp': segment.absolute_start_time,
                    'primary_speaker': segment.speaker or "Unknown",
                    'relevance_score': pattern_score,
                    'segment_id': segment.id,
                    'keywords_matched': list(keywords),
                    'detection_method': 'pattern_based_fallback',
                    'error': str(e)[:100]
                }
                new_evidences.append(evidence)

    return new_evidences

async def validate_evidence_with_llm(segment: TranscriptSegment, goal: MeetingGoal, existing_evidences: List[dict]) -> float:
    """Quick LLM validation of evidence relevance (simplified prompt)"""

    system_prompt = f"""Rate how relevant this conversation segment is to the goal: "{goal.goal_description}"

Return only a number between 0.0 and 1.0 where:
- 0.0-0.3: Not relevant
- 0.4-0.6: Somewhat relevant
- 0.7-0.8: Highly relevant
- 0.9-1.0: Directly addresses the goal

Segment: "{segment.text}"

Reply with just the number (e.g., 0.7):"""

    try:
        messages = [{"role": "user", "content": system_prompt}]
        response = await query_groq(messages)

        # Extract number from response
        import re
        numbers = re.findall(r'0\.\d+|1\.0', response)
        if numbers:
            return float(numbers[0])
        return 0.0

    except Exception:
        return 0.0

def calculate_monotonic_progress(
    all_evidences: List[dict],
    current_percentage: float,
    goal: MeetingGoal
) -> float:
    """Calculate progress that can only increase (monotonic)"""

    evidence_count = len(all_evidences)

    if evidence_count == 0:
        base_percentage = 0.0
    elif evidence_count == 1:
        base_percentage = 20.0
    elif evidence_count == 2:
        base_percentage = 40.0
    elif evidence_count == 3:
        base_percentage = 60.0
    elif evidence_count == 4:
        base_percentage = 75.0
    else:
        base_percentage = 85.0  # Multiple evidences = high confidence

    # Quality multiplier based on relevance scores
    if all_evidences:
        relevance_scores = [e.get('relevance_score', 0.5) for e in all_evidences]
        avg_relevance = sum(relevance_scores) / len(relevance_scores)
        high_quality_count = sum(1 for score in relevance_scores if score >= 0.8)

        # Boost for high-quality evidence
        quality_multiplier = 1.0 + (high_quality_count * 0.1)
        adjusted_percentage = base_percentage * quality_multiplier
    else:
        adjusted_percentage = base_percentage

    # ENSURE MONOTONIC: never decrease
    final_percentage = max(current_percentage, adjusted_percentage)

    return min(100.0, final_percentage)


async def query_groq_stable(messages: List[dict], temperature: float = 0.1) -> str:
    """Groq query with lower temperature for consistency"""
    if not GROQ_API_KEY:
        return "Analysis unavailable"

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                GROQ_API_URL,
                headers={"Authorization": f"Bearer {GROQ_API_KEY}"},
                json={
                    "model": GROQ_MODEL,
                    "messages": messages,
                    "temperature": temperature,  # Lower temperature for consistency
                    "max_tokens": 600,
                    "top_p": 0.8  # Also reduce top_p for more deterministic results
                }
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:
        print(f"Stable Groq query failed: {e}")
        return "Analysis temporarily unavailable"

async def analyze_tracked_tasks_progress(
        redis_client,
        bot_id: str,
        segments: List[TranscriptSegment],
        tracked_tasks: List[Dict]
    ) -> List[TrackedTaskProgress]:
        """Analyze progress on tracked tasks using holistic context (Same as Deals)"""
        
        if not segments or not tracked_tasks:
            return []
        
        # 1. Use a large context window (Last ~150 segments)
        # This mimics the Deal Analysis "memory"
        meaningful_segments = [
            s for s in segments
            if (s.speaker and 'spiked' not in s.speaker.lower() and len(s.text.strip()) > 5)
        ]
        
        if not meaningful_segments:
            return []
            
        recent_segments = meaningful_segments[-150:]
        conversation = "\n".join([
            f"[{i}] {s.speaker}: {s.text}"
            for i, s in enumerate(recent_segments)
        ])
        
        progress_results = []
        
        for task in tracked_tasks:
            try:
                # 2. Holistic Prompt (Same style as Deal Analysis)
                system_prompt = f"""You are a project manager tracking this task in a meeting.
                
TASK: "{task['title']}"
DESCRIPTION: "{task.get('description', '')}"

Analyze the transcript for ANY discussion related to this task.
- Be sensitive: Even if it was mentioned briefly or indirectly (e.g. "procurement", "legal", "next steps"), capture it.
- Status: determine if it is NOT_STARTED, IN_PROGRESS, or COMPLETED/DISCUSSED.

Return JSON:
{{
  "status": "status_enum",
  "analysis": "A brief 2-3 sentence summary of what was said about this task.",
  "evidences": ["quote 1", "quote 2"],
  "relevant": true/false
}}
"""
                messages = [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"Transcript:\n{conversation}"}
                ]
                
                # 3. Call LLM
                response_json = await query_groq(messages)
                
                # 4. Parse Result
                import re
                json_match = re.search(r'\{.*\}', response_json, re.DOTALL)
                result = json.loads(json_match.group()) if json_match else {}
                
                is_relevant = result.get("relevant", False)
                evidences_text = result.get("evidences", [])
                
                # 5. Format Evidences
                formatted_evidences = []
                for text in evidences_text:
                    formatted_evidences.append({
                        "text": text,
                        "timestamp": datetime.now().isoformat(),
                        "primary_speaker": "Participant",
                        "relevance_score": 0.9
                    })
                
                # 6. Calculate Progress %
                status_map = {"NOT_STARTED": 0, "IN_PROGRESS": 50, "DISCUSSED": 50, "COMPLETED": 100}
                pct = status_map.get(result.get("status", "NOT_STARTED"), 0)

                # 7. Create Response Object
                task_obj = JiraTask(
                    task_key=task['task_key'],
                    title=task['title'],
                    description=task.get('description', ''),
                    status=result.get("status", task['status']), # Update status if LLM detected change
                    project_key=task.get('project_key', ''),
                    project_name=task.get('project_name', ''),
                    due_date=task.get('due_date'),
                    assignee=task.get('assignee', '')
                )

                progress_results.append(TrackedTaskProgress(
                    task=task_obj,
                    is_achieved=pct >= 80,
                    evidences=formatted_evidences,
                    current_evidence_index=0,
                    total_evidence_count=len(formatted_evidences),
                    achievement_percentage=float(pct)
                ))

            except Exception as e:
                print(f"Error analyzing task {task.get('title')}: {e}")
                continue
                
        return progress_results

async def find_new_evidence_for_task(
    new_segments: List[TranscriptSegment],
    task: Dict,
    existing_evidences: List[dict]
) -> List[dict]:
    """Find new evidence for Jira task using pattern + LLM"""
    
    if not new_segments:
        return []
    
    # Pattern-based pre-filtering
    task_keywords = set(word.lower() for word in (task['title'] + ' ' + task.get('description', '')).split() if len(word) > 2)
    candidate_segments = []
    
    for segment in new_segments:
        segment_words = set(segment.text.lower().split())
        keyword_overlap = task_keywords.intersection(segment_words)
        
        if len(keyword_overlap) >= 1 and len(segment.text.strip()) > 20:
            relevance_score = len(keyword_overlap) / max(len(task_keywords), 1)
            candidate_segments.append((segment, keyword_overlap, relevance_score))
    
    if not candidate_segments:
        return []
    
    # LLM validation for top candidates
    top_candidates = sorted(candidate_segments, key=lambda x: x[2], reverse=True)[:3]
    new_evidences = []
    
    for segment, keywords, pattern_score in top_candidates:
        evidence_text = segment.text[:300]
        
        # Check duplicates
        is_duplicate = any(
            evidence_text.lower().strip() == existing["text"].lower().strip()
            for existing in existing_evidences
        )
        
        if is_duplicate:
            continue
        
        # LLM validation
        try:
            llm_relevance = await validate_task_evidence_with_llm(segment, task, existing_evidences)
            if llm_relevance >= 0.6:
                evidence = {
                    'text': evidence_text,
                    'timestamp': segment.absolute_start_time,
                    'primary_speaker': segment.speaker or "Unknown",
                    'relevance_score': max(pattern_score, llm_relevance),
                    'segment_id': segment.id,
                    'keywords_matched': list(keywords),
                    'detection_method': 'pattern_llm_hybrid'
                }
                new_evidences.append(evidence)
        except Exception as e:
            # Fallback to pattern-based
            if pattern_score >= 0.3:
                evidence = {
                    'text': evidence_text,
                    'timestamp': segment.absolute_start_time,
                    'primary_speaker': segment.speaker or "Unknown",
                    'relevance_score': pattern_score,
                    'segment_id': segment.id,
                    'keywords_matched': list(keywords),
                    'detection_method': 'pattern_based_fallback'
                }
                new_evidences.append(evidence)
    
    return new_evidences

async def validate_task_evidence_with_llm(segment: TranscriptSegment, task: Dict, existing_evidences: List[dict]) -> float:
    """Quick LLM validation of evidence relevance for Jira task"""
    
    system_prompt = f"""Rate how relevant this conversation segment is to the Jira task: "{task['title']}"

Task Description: {task.get('description', 'No description')}

Return only a number between 0.0 and 1.0 where:
- 0.0-0.3: Not relevant
- 0.4-0.6: Somewhat relevant
- 0.7-0.8: Highly relevant
- 0.9-1.0: Directly addresses the task

Segment: "{segment.text}"

Reply with just the number:"""
    
    try:
        messages = [{"role": "user", "content": system_prompt}]
        response = await query_groq(messages)
        
        import re
        numbers = re.findall(r'0\.\d+|1\.0', response)
        if numbers:
            return float(numbers[0])
        return 0.0
    except Exception:
        return 0.0

def calculate_monotonic_task_progress(
    all_evidences: List[dict],
    current_percentage: float,
    task: Dict
) -> float:
    """Calculate monotonic progress for Jira task"""
    
    evidence_count = len(all_evidences)
    
    if evidence_count == 0:
        base_percentage = 0.0
    elif evidence_count == 1:
        base_percentage = 20.0
    elif evidence_count == 2:
        base_percentage = 40.0
    elif evidence_count == 3:
        base_percentage = 60.0
    elif evidence_count == 4:
        base_percentage = 75.0
    else:
        base_percentage = 85.0
    
    # Quality multiplier
    if all_evidences:
        relevance_scores = [e.get('relevance_score', 0.5) for e in all_evidences]
        avg_relevance = sum(relevance_scores) / len(relevance_scores)
        high_quality_count = sum(1 for score in relevance_scores if score >= 0.8)
        quality_multiplier = 1.0 + (high_quality_count * 0.1)
        adjusted_percentage = base_percentage * quality_multiplier
    else:
        adjusted_percentage = base_percentage
    
    # Ensure monotonic
    final_percentage = max(current_percentage, adjusted_percentage)
    return min(100.0, final_percentage)

# ===== SENTIMENT ANALYSIS FUNCTIONS =====

async def get_active_bot_for_user(user_id: str) -> str:
    """Get active bot ID for user with enhanced validation"""
    try:
        print(f"Getting active bot for user_id: {user_id}")

        if not user_id:
            print("No user_id provided")
            return None

        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            print(f"No bot mapping found for user_id: {user_id}")
            return None

        # Verify the bot session is still active
        bot_exists = await redis_client.exists(f"bot_id:{bot_id}")
        if not bot_exists:
            print(f"Bot session expired for bot_id: {bot_id}")
            # Clean up stale mapping
            await redis_client.delete(f"user_id:{user_id}")
            return None

        print(f"Found active bot_id: {bot_id} for user_id: {user_id}")
        return bot_id
    except Exception as e:
        print(f"Error getting active bot: {e}")
        return None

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
    """Convert Redis transcript data to TranscriptSegment objects with better error handling"""
    try:
        print(f"Getting transcript segments for bot_id: {bot_id}")

        entries = []

        # Try Redis first (most up-to-date)
        try:
            transcript_entries = await redis_client.lrange(f"transcripts:{bot_id}", 0, -1)
            print(f"Found {len(transcript_entries)} entries in Redis")

            # Redis stores newest first (lpush), so reverse for chronological order
            for entry_json in reversed(transcript_entries):
                try:
                    entry_data = json.loads(entry_json)
                    entries.append(entry_data)
                except json.JSONDecodeError as e:
                    print(f"Failed to parse transcript entry: {e}")
                    continue
        except Exception as e:
            print(f"Error accessing Redis, falling back to memory: {e}")
            # Fallback to memory storage
            if bot_id in transcript_storage and transcript_storage[bot_id]:
                entries = transcript_storage[bot_id]
                print(f"Found {len(entries)} entries in memory storage")

        if not entries:
            print(f"No transcript entries found for bot_id: {bot_id}")
            return []

        segments = []
        base_time = datetime.now()

        for i, entry in enumerate(entries):
            try:
                # Create proper timestamp
                if 'timestamp' in entry:
                    try:
                        segment_time = datetime.fromisoformat(entry['timestamp'].replace('Z', '+00:00'))
                    except ValueError:
                        segment_time = base_time + timedelta(seconds=i * 3)
                else:
                    segment_time = base_time + timedelta(seconds=i * 3)

                segment = TranscriptSegment(
                    id=i,
                    start=i * 3.0,  # 3 second intervals
                    end=(i + 1) * 3.0,
                    text=entry.get("text", ""),
                    language="en",
                    created_at=segment_time.isoformat(),
                    speaker=entry.get("speaker", "Unknown"),
                    absolute_start_time=segment_time.isoformat(),
                    absolute_end_time=(segment_time + timedelta(seconds=3)).isoformat()
                )
                segments.append(segment)
            except Exception as e:
                print(f"Error creating segment {i}: {e}")
                continue

        print(f"Successfully created {len(segments)} segments for bot_id: {bot_id}")
        return segments
    except Exception as e:
        print(f"Error converting Redis transcript to segments: {e}")
        return []

async def should_run_periodic_analysis(bot_id: str, interval_seconds: int = 30) -> bool:
    """
    Checks if a periodic analysis should be run for a bot using Redis.
    Returns True if the interval has passed, False otherwise.
    """
    last_analysis_key = f"last_analysis_ts:{bot_id}"
    current_time = datetime.now(timezone.utc).timestamp()

    last_analysis_time = await redis_client.get(last_analysis_key)

    if last_analysis_time and (current_time - float(last_analysis_time)) < interval_seconds:
        return False # Not time yet

    # It's time, update the timestamp and return True
    await redis_client.setex(last_analysis_key, interval_seconds + 10, str(current_time))
    return True

async def run_and_persist_analysis(bot_id: str):
    """
    Fetches the latest segments, runs the full sentiment analysis,
    and persists the results to Supabase.
    """
    print(f"Running periodic analysis for bot_id: {bot_id}")
    try:
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            print(f"No segments found for bot {bot_id}, skipping analysis.")
            return

        # The analyzer's full sentiment method
        analysis_result = await analyzer.analyze_full_sentiment(redis_client, bot_id, segments, bot_id)

        # The existing persistence function
        await persist_analysis_data(bot_id, analysis_result)
        print(f"Successfully ran and persisted analysis for bot_id: {bot_id}")

    except Exception as e:
        print(f"Error during periodic analysis for bot {bot_id}: {e}")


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

    # Replace the existing _is_duplicate_alert method with this enhanced version:
    async def _is_duplicate_alert(self, redis_client, bot_id: str, phrase: str, speaker: str, timestamp: str) -> bool:
        """Check if this exact alert was already sent for this meeting session"""
        # Check for exact duplicate alerts for the entire meeting
        meeting_alerts_key = f"meeting_alerts:{bot_id}"

        try:
            existing_alerts = await redis_client.get(meeting_alerts_key)
            if existing_alerts:
                alerts_list = json.loads(existing_alerts)

                # Check for exact duplicate (same phrase + same speaker)
                alert_signature = f"{phrase.lower()}:{speaker}"
                if alert_signature in alerts_list:
                    return True

                # Add this alert to the list
                alerts_list.append(alert_signature)
            else:
                alerts_list = [f"{phrase.lower()}:{speaker}"]

            # Store updated list (expires when bot session ends)
            await redis_client.setex(meeting_alerts_key, 86400, json.dumps(alerts_list))
            return False

        except Exception as e:
            print(f"Error checking duplicate alert: {e}")
            return False

    async def analyze_critical_alerts(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> List[CriticalAlert]:
        """Analyze transcript for critical alert triggers with optimized processing"""

        # Check if we have processed alerts recently to avoid delays
        last_alert_check_key = f"last_alert_check:{bot_id}"
        last_check = await redis_client.get(last_alert_check_key)
        current_time = datetime.now().timestamp()

        # Only check every 5 seconds to reduce processing load
        if last_check and (current_time - float(last_check)) < 5:
            cached_alerts = await self._get_cached_alerts(redis_client, bot_id)
            return cached_alerts or []

        # Update last check time
        await redis_client.setex(last_alert_check_key, 10, str(current_time))

        # Only process recent segments (last 10) for efficiency
        recent_segments = segments[-10:] if len(segments) > 10 else segments
        alerts = []

        for segment in recent_segments:
            if segment.speaker and 'spiked' in segment.speaker.lower():
                continue

            text = segment.text.lower()

            for severity, patterns in CRITICAL_TRIGGERS.items():
                for pattern in patterns:
                    matches = re.finditer(pattern, text, re.IGNORECASE)
                    for match in matches:
                        phrase = match.group()
                        speaker = segment.speaker or "Unknown"
                        timestamp = segment.absolute_start_time

                        # Quick duplicate check
                        if await self._is_duplicate_alert(redis_client, bot_id, phrase, speaker, timestamp):
                            continue

                        alert_counter = await self._increment_alert_counter(redis_client, bot_id)
                        alert_type = "negative" if "negative" in severity else "positive"

                        # Fast suggestion lookup
                        suggestions = ALERT_SUGGESTIONS.get(severity, ["Consider your response carefully"])
                        suggestion = suggestions[0]  # Take first suggestion for speed

                        # Minimal context for performance
                        start_idx = max(0, match.start() - 30)
                        end_idx = min(len(text), match.end() + 30)
                        context = text[start_idx:end_idx]

                        alert = CriticalAlert(
                            id=f"alert_{alert_counter}_{int(current_time)}",
                            timestamp=timestamp,
                            phrase=phrase,
                            severity=severity,
                            alert_type=alert_type,
                            context=context,
                            speaker=speaker,
                            suggestion=suggestion
                        )
                        alerts.append(alert)

        # Cache results for quick retrieval
        if alerts:
            await self._cache_alerts(redis_client, bot_id, alerts)

        return sorted(alerts, key=lambda x: x.timestamp, reverse=True)

    async def _get_cached_alerts(self, redis_client, bot_id: str) -> List[CriticalAlert]:
        """Get cached alerts"""
        try:
            cache_key = f"cached_alerts:{bot_id}"
            cached_json = await redis_client.get(cache_key)
            if cached_json:
                alert_dicts = json.loads(cached_json)
                return [CriticalAlert(**alert_dict) for alert_dict in alert_dicts]
        except Exception as e:
            print(f"Error getting cached alerts: {e}")
        return []

    async def _cache_alerts(self, redis_client, bot_id: str, alerts: List[CriticalAlert]):
        """Cache alerts for quick retrieval"""
        try:
            cache_key = f"cached_alerts:{bot_id}"
            alert_dicts = [alert.dict() for alert in alerts]
            await redis_client.setex(cache_key, 15, json.dumps(alert_dicts))  # 15 second cache
        except Exception as e:
            print(f"Error caching alerts: {e}")

    async def analyze_buying_signals(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> Dict[str, Any]:
        """Analyze transcript for buying signals with persistent cumulative scoring"""

        if not segments:
            # Return cached data if no new segments
            cached_result = await self._get_cached_buying_signals(redis_client, bot_id)
            return cached_result if cached_result else self._get_empty_buying_signals()

        # Check for cached results to maintain persistence
        cache_key = f"buying_signals_persistent:{bot_id}"
        cached_data = await self._get_cached_buying_signals(redis_client, bot_id)

        # Get the last processed segment ID to avoid reprocessing
        last_processed_key = f"buying_signals_last_processed:{bot_id}"
        last_processed_id = await redis_client.get(last_processed_key)
        last_processed_id = int(last_processed_id) if last_processed_id else 0

        # Filter to only new segments
        new_segments = [s for s in segments if s.id and s.id > last_processed_id]

        if not new_segments and cached_data:
            print(f"No new segments to process, returning cached data with {cached_data.get('total_score', 0)} points")
            return cached_data

        print(f"Processing {len(new_segments)} new segments for buying signals")

        # Start with existing data or initialize
        if cached_data:
            total_score = cached_data.get("total_score", 0)
            signals_by_type = cached_data.get("signals_by_type", {})
            all_signals = cached_data.get("recent_signals", [])
            signal_count = cached_data.get("signal_count", 0)
        else:
            total_score = 0
            signals_by_type = {}
            all_signals = []
            signal_count = 0

        # Process only new segments
        new_signals_found = 0
        for segment in new_segments:
            if segment.speaker and 'spiked' in segment.speaker.lower():
                continue

            text = segment.text.lower()

            # Check for negative signals that should reduce score
            negative_patterns = [
                r"\b(not interested|cancel|stop|abort|too expensive|can't afford)\b",
                r"\b(wrong solution|bad fit|doesn't work|not what we need)\b"
            ]

            for pattern in negative_patterns:
                if re.search(pattern, text, re.IGNORECASE):
                    # Reduce score for negative signals
                    reduction = 10
                    total_score = max(0, total_score - reduction)
                    print(f"Negative signal detected, reduced score by {reduction}")
                    continue

            # Look for positive buying signals
            for signal_type, config in BUYING_SIGNAL_PATTERNS.items():
                for pattern in config["patterns"]:
                    matches = re.finditer(pattern, text, re.IGNORECASE)
                    for match in matches:
                        points = config["points"]

                        signal = {
                            "phrase": match.group(),
                            "timestamp": segment.absolute_start_time,
                            "speaker": segment.speaker or "Unknown",
                            "signal_type": signal_type,
                            "points": points,
                            "confidence": 0.8
                        }

                        # Add to totals (cumulative)
                        total_score += points
                        signals_by_type[signal_type] = signals_by_type.get(signal_type, 0) + points
                        all_signals.append(signal)
                        new_signals_found += 1
                        signal_count += 1

                        print(f"New buying signal: {match.group()} (+{points} points, total: {total_score})")

        # Determine trend based on recent activity
        if new_signals_found > 0:
            trend = "increasing"
        elif len(new_segments) > 5 and new_signals_found == 0:
            trend = "stable"
        else:
            trend = cached_data.get("trend", "neutral") if cached_data else "neutral"

        # Keep only recent signals (last 20)
        recent_signals = sorted(all_signals, key=lambda x: x["timestamp"], reverse=True)[:20]

        result = {
            "total_score": total_score,
            "signals_by_type": signals_by_type,
            "trend": trend,
            "recent_signals": recent_signals,
            "signal_count": signal_count,
            "analysis_method": "persistent_cumulative",
            "new_signals_this_cycle": new_signals_found
        }

        # Cache the persistent result
        await redis_client.setex(cache_key, 3600, json.dumps(result))

        # Update last processed segment ID
        if segments:
            max_segment_id = max(s.id for s in segments if s.id)
            await redis_client.setex(last_processed_key, 3600, str(max_segment_id))

        print(f"Buying signals analysis complete: {total_score} total points, {new_signals_found} new signals")
        return result

    async def _get_cached_buying_signals(self, redis_client, bot_id: str) -> Dict[str, Any]:
        """Get cached buying signals data"""
        try:
            cache_key = f"buying_signals_persistent:{bot_id}"
            cached_json = await redis_client.get(cache_key)
            if cached_json:
                return json.loads(cached_json)
        except Exception as e:
            print(f"Error getting cached buying signals: {e}")
        return None

    def _get_empty_buying_signals(self) -> Dict[str, Any]:
        """Return empty buying signals structure"""
        return {
            "total_score": 0,
            "signals_by_type": {},
            "trend": "neutral",
            "recent_signals": [],
            "signal_count": 0,
            "analysis_method": "persistent_cumulative"
        }

    async def _process_llm_buying_signals(self, llm_data: dict, segments: List[TranscriptSegment], fallback_signals: dict) -> Dict[str, Any]:
        """Process LLM-detected buying signals into expected format"""
        signals_by_type = defaultdict(int)
        recent_signals = []
        total_score = 0

        # Process LLM-detected signals
        for signal_data in llm_data.get("signals", []):
            try:
                # Map to our BuyingSignal format
                signal = BuyingSignal(
                    phrase=signal_data.get("phrase", "")[:100],
                    timestamp=segments[-1].absolute_start_time if segments else datetime.now().isoformat(),
                    speaker=signal_data.get("speaker", "Unknown"),
                    signal_type=signal_data.get("category", "GENERAL").lower(),
                    points=min(25, max(5, signal_data.get("points", 10))),  # Clamp between 5-25
                    confidence=min(1.0, max(0.1, signal_data.get("confidence", 5) / 10.0))  # Convert to 0-1
                )

                recent_signals.append(signal)
                signals_by_type[signal.signal_type] += signal.points
                total_score += signal.points

            except Exception as e:
                print(f"Error processing LLM signal: {e}")
                continue

        # Determine trend
        trend = llm_data.get("trend_analysis", "neutral")
        if trend not in ["increasing", "decreasing", "stable"]:
            trend = "neutral"

        # Combine with fallback if LLM found fewer signals
        if len(recent_signals) < 2 and fallback_signals.get("signal_count", 0) > 0:
            # Merge fallback signals
            fallback_recent = fallback_signals.get("recent_signals", [])
            for fb_signal in fallback_recent[:3]:  # Take top 3 fallback signals
                recent_signals.append(fb_signal)
                if isinstance(fb_signal, dict):
                    signals_by_type[fb_signal.get("signal_type", "general")] += fb_signal.get("points", 5)
                    total_score += fb_signal.get("points", 5)

        return {
            "total_score": total_score,
            "signals_by_type": dict(signals_by_type),
            "trend": trend,
            "recent_signals": [s.dict() if hasattr(s, 'dict') else s for s in recent_signals[-10:]],  # Last 10 signals
            "signal_count": len(recent_signals),
            "llm_summary": llm_data.get("summary", "Buying signals detected"),
            "analysis_method": "llm_enhanced"
        }

    async def _analyze_buying_signals_patterns(self, redis_client, bot_id: str, segments: List[TranscriptSegment]) -> Dict[str, Any]:
        """Fallback pattern-based buying signal detection (original method)"""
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
                        confidence = 0.7  # Lower confidence for pattern matching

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

        # Simple trend analysis for fallback
        recent_signals = signals[-5:] if len(signals) > 5 else signals
        trend = "neutral"
        if len(recent_signals) >= 3:
            trend = "increasing"
        elif len(signals) > 0 and len(recent_signals) < 2:
            trend = "decreasing"

        return {
            "total_score": total_score,
            "signals_by_type": dict(signals_by_type),
            "trend": trend,
            "recent_signals": [s.dict() for s in signals[-10:]],
            "signal_count": len(signals),
            "analysis_method": "pattern_based"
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
        """Analyze engagement scores for each participant"""
        speakers = set(s.speaker for s in segments if s.speaker and 'spiked' not in s.speaker.lower())
        total_duration = sum(s.end - s.start for s in segments)
        total_words = sum(len(s.text.split()) for s in segments)
        engagement_scores = []
        for speaker in speakers:
            speaker_segments = [s for s in segments if s.speaker == speaker]
            speaking_time = sum(s.end - s.start for s in speaker_segments)
            speaking_percentage = (speaking_time / total_duration * 100) if total_duration > 0 else 0
            words_spoken = sum(len(s.text.split()) for s in speaker_segments)
            engagement_scores.append(ParticipantEngagement(
                speaker=speaker,
                speaking_time_seconds=speaking_time,
                speaking_percentage=speaking_percentage,
                total_words=words_spoken,
                segment_count=len(speaker_segments)
            ))
        return engagement_scores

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

            # Calculate engagement duration (time between first and last message)
            speaker_segments = [s for s in segments if s.speaker == speaker]
            engagement_duration = 0.0
            if speaker_segments:
                first_time = min(s.start for s in speaker_segments)
                last_time = max(s.end for s in speaker_segments)
                engagement_duration = last_time - first_time

            # Get last interaction time
            last_interaction_time = speaker_segments[-1].absolute_start_time if speaker_segments else ""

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
                engagement_duration=engagement_duration,
                buying_signals_count=buying_signals_count,
                concerns_count=concerns_count,
                sentiment_score=sentiment_data["sentiment_score"],
                concerns_list=sentiment_data["concerns"],
                buying_signals_details=[],
                concerns_details=[],
                action_needed=action_needed,
                last_activity=sentiment_data["last_activity"],
                last_interaction_time=last_interaction_time
            )

            participant_cards.append(participant_card)

        color_priority = {"red": 0, "yellow": 1, "green": 2}
        participant_cards.sort(key=lambda x: x.speaking_percentage, reverse=True)

        return participant_cards

    async def call_chat_api_for_medpic(question: str, transcript: str) -> str:
        """Call the chat API for MEDPIC analysis"""
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    CHAT_API_URL,
                    headers={"Content-Type": "application/json"},
                    json={
                        "question": question,
                        "transcript": transcript,
                        "chat_history": []
                    }
                )
                response.raise_for_status()
                return response.json()  # Assuming it returns the summary directly
        except Exception as e:
            print(f"Chat API call failed: {e}")
            return "Analysis temporarily unavailable"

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
}

CRITICAL INSTRUCTION: 
For "discussed" to be true, there must be EXPLICIT evidence in the text. 
If a category has not been mentioned yet, set "discussed": false and leave qna_pairs empty.
Do not hallucinate or guess. If uncertain, default to false."""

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
# Ensure 'discussed' is strictly boolean
            is_discussed = bool(category_data.get("discussed", False))
            qna_pairs = category_data.get("qna_pairs", [])
            
            # Double check: If marked discussed but no evidence provided, revert to false
            if is_discussed and not qna_pairs:
                is_discussed = False

            category = MedpicCategory(
                discussed=is_discussed,
                percentage_of_meeting=10.0 if is_discussed else 0.0,
                total_discussion_seconds=total_duration * 0.1 if is_discussed else 0.0,
                total_qna_count=len(qna_pairs)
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

            setattr(progress, category_name, category)

        return progress

    async def cleanup_old_custom_goals_data(bot_id: str):
        """Clean up old non-cumulative custom goals data"""
        try:
            # Remove old cache keys
            old_keys = [
                f"stable_custom_goals:{bot_id}",
                f"custom_goals_last_segments:{bot_id}",
                f"custom_goal_index:{bot_id}:*"  # Pattern for all goal indices
            ]

            for key_pattern in old_keys:
                if "*" in key_pattern:
                    # Handle pattern keys
                    keys = await redis_client.keys(key_pattern)
                    if keys:
                        await redis_client.delete(*keys)
                else:
                    # Handle single keys
                    await redis_client.delete(key_pattern)

            print(f"Cleaned up old custom goals data for bot: {bot_id}")
        except Exception as e:
            print(f"Error cleaning up old data: {e}")

    async def analyze_full_sentiment(self, redis_client, bot_id: str, segments: List[TranscriptSegment], meeting_id: str = "active") -> SentimentAnalysisResponse:
        """Run complete sentiment analysis including custom goals and tracked tasks"""
        
        # Get user_id from bot mapping
        user_id = await redis_client.get(f"bot_id:{bot_id}")
        
        # Existing analysis
        critical_alerts = await self.analyze_critical_alerts(redis_client, bot_id, segments)
        buying_signals = await self.analyze_buying_signals(redis_client, bot_id, segments)
        participant_cards = await self.analyze_participant_cards(redis_client, bot_id, segments)
        medpic_progress = await self.analyze_medpic_progress(redis_client, bot_id, segments, meeting_id)
        
        # Custom goals analysis
        custom_goals_progress = []
        if user_id:
            try:
                user_goals = await get_user_meeting_goals(user_id)
                if user_goals:
                    custom_goals_progress = await analyze_custom_goals_progress(
                        redis_client, bot_id, segments, user_goals
                    )
            except Exception as e:
                print(f"Error analyzing custom goals: {e}")
        
        # NEW: Tracked tasks analysis
        tracked_tasks_progress = []
        if user_id:
            try:
                # Get selected tasks from DB
                result = supabase.table("tracked_tasks")\
                    .select("*, integration_tasks(*)")\
                    .eq("user_id", user_id)\
                    .eq("is_tracked", True)\
                    .execute()
                
                if result.data:
                    tasks = [item["integration_tasks"] for item in result.data]
                    tracked_tasks_progress = await analyze_tracked_tasks_progress(
                        redis_client, bot_id, segments, tasks
                    )
                    print(f"Analyzed {len(tracked_tasks_progress)} tracked tasks")
            except Exception as e:
                print(f"Error analyzing tracked tasks: {e}")
        
        return SentimentAnalysisResponse(
            critical_alerts=critical_alerts,
            buying_signals=buying_signals,
            participant_cards=participant_cards,
            engagement_scores=[],
            medpic_progress=medpic_progress,
            custom_goals_progress=custom_goals_progress,
            tracked_tasks_progress=tracked_tasks_progress,  # ADD THIS
            last_updated=datetime.now().isoformat()
        )

    async def _manage_alert_visibility(self, redis_client, bot_id: str, alert: CriticalAlert):
        """Manage alert visibility and lifecycle"""
        alert_key = f"alert_visibility:{bot_id}:{alert.id}"

        # Set alert as visible for 1 minutes
        await redis_client.setex(alert_key, 60, json.dumps({
            "alert_id": alert.id,
            "created_at": alert.timestamp,
            "acknowledged": alert.acknowledged,
            "visible": True
        }))

        # Track all alerts for this meeting
        meeting_alerts_key = f"meeting_all_alerts:{bot_id}"
        existing_alerts = await redis_client.get(meeting_alerts_key)
        if existing_alerts:
            all_alerts = json.loads(existing_alerts)
        else:
            all_alerts = []

        all_alerts.append(alert.dict())
        await redis_client.setex(meeting_alerts_key, 86400, json.dumps(all_alerts))

    async def get_visible_alerts(self, redis_client, bot_id: str) -> List[CriticalAlert]:
        """Get currently visible alerts that haven't been acknowledged or expired"""
        try:
            pattern = f"alert_visibility:{bot_id}:*"
            keys = await redis_client.keys(pattern)

            visible_alerts = []
            for key in keys:
                alert_data = await redis_client.get(key)
                if alert_data:
                    alert_info = json.loads(alert_data)
                    if alert_info.get("visible", False) and not alert_info.get("acknowledged", False):
                        # Get full alert data from meeting alerts
                        meeting_alerts_key = f"meeting_all_alerts:{bot_id}"
                        all_alerts_data = await redis_client.get(meeting_alerts_key)
                        if all_alerts_data:
                            all_alerts = json.loads(all_alerts_data)
                            for alert_dict in all_alerts:
                                if alert_dict["id"] == alert_info["alert_id"]:
                                    visible_alerts.append(CriticalAlert(**alert_dict))
                                    break

            return visible_alerts
        except Exception as e:
            print(f"Error getting visible alerts: {e}")
            return []

# Move this function to global scope so it is available everywhere
async def call_chat_api_for_medpic(question: str, transcript: str) -> str:
    """Call the chat API for MEDPIC analysis"""
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                CHAT_API_URL,
                headers={"Content-Type": "application/json"},
                json={
                    "question": question,
                    "transcript": transcript,
                    "chat_history": []
                }
            )
            response.raise_for_status()
            result = response.json()

            # Handle different response formats
            if isinstance(result, dict):
                # Try common keys that might contain the response
                return result.get('response', result.get('answer', result.get('text', str(result))))
            elif isinstance(result, str):
                return result
            else:
                return str(result)

    except Exception as e:
        print(f"Chat API call failed: {e}")
        return "Analysis temporarily unavailable"

# Initialize sentiment analyzer
analyzer = SentimentAnalyzer()
acknowledged_alerts = set()

# ===== RECALL API ENDPOINTS =====

@app.post("/start")
async def start_recall(
    request: Request,
    meeting_url: Optional[str] = Form(None),
    user_id: str = Depends(get_user_id_from_token)
):
    try:
        if not meeting_url:
            try:
                form = await request.form()
                meeting_url = form.get("meeting_url")
            except Exception:
                pass

        if not meeting_url:
            try:
                body = await request.json()
                if isinstance(body, dict):
                    meeting_url = body.get("meeting_url")
            except Exception:
                pass

        if not meeting_url:
            raise HTTPException(
                status_code=422,
                detail={
                    "error": "missing_meeting_url",
                    "message": "meeting_url is required in form-data or JSON body.",
                    "type": "ValidationError"
                }
            )

        print(f"Starting bot for user {user_id} with URL: {meeting_url}")

        # Clean up any existing bot sessions for this user
        if redis_client:
            existing_bot_id = await redis_client.get(f"user_id:{user_id}")
            if existing_bot_id:
                print(f"Cleaning up existing bot session: {existing_bot_id}")
                await redis_client.delete(f"bot_id:{existing_bot_id}")
                await redis_client.delete(f"user_id:{user_id}")
        else:
            existing_bot_id = user_bot_mapping.get(user_id)
            if existing_bot_id:
                print(f"Cleaning up existing bot session (memory): {existing_bot_id}")
                bot_user_mapping.pop(existing_bot_id, None)
                user_bot_mapping.pop(user_id, None)

        payload = {
            "meeting_url": meeting_url,
            "bot_name": "SpikedAI",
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

        print(f"Sending to Recall API: {payload}")
        resp = requests.post("https://us-west-2.recall.ai/api/v1/bot/", headers=headers, json=payload)

        print(f"Recall API response status: {resp.status_code}")
        print(f"Recall API response: {resp.text}")

        resp.raise_for_status()

        bot_data = resp.json()
        bot_id = bot_data['id']
        print(f"Successfully created bot: {bot_id}")

        # ==== MODIFICATION: Create initial meeting log in Supabase ====
        try:
            platform = "Unknown"
            if "zoom" in meeting_url: platform = "Zoom"
            elif "meet.google.com" in meeting_url: platform = "Google Meet"
            elif "teams.microsoft.com" in meeting_url: platform = "Microsoft Teams"

            initial_log_data = {
                "bot_id": bot_id,
                "user_id": user_id,
                "meeting_url": meeting_url,
                "platform": platform,
                "meeting_started_at": datetime.now(timezone.utc).isoformat(),
            }

            response = supabase.table("meeting_logs").upsert(
                initial_log_data, on_conflict="bot_id"
            ).execute()

            if not response.data:
                print(f"Error: Failed to create initial meeting log for bot {bot_id}")
            else:
                log_id = response.data[0]['id']
                if redis_client:
                    await redis_client.setex(f"log_id:{bot_id}", 86400, log_id)
                print(f"Successfully created initial meeting log with ID {log_id} for bot {bot_id}")

        except Exception as db_error:
            print(f"DATABASE ERROR on start_recall: {db_error}")
            # Log the error but allow the bot to start so the meeting is not interrupted.
        # ==== END MODIFICATION ====

        # Store user-bot mapping in both memory and Redis with proper expiry
        user_bot_mapping[user_id]=bot_id
        bot_user_mapping[bot_id] = user_id
        if redis_client:
            await redis_client.setex(f"user_id:{user_id}", 86400, bot_id)  # 24 hours
            await redis_client.setex(f"bot_id:{bot_id}", 86400, user_id)   # 24 hours

        # Initialize storage structures
        if bot_id not in transcript_storage:
            transcript_storage[bot_id] = []
        if bot_id not in question_storage:
            question_storage[bot_id] = []
        if bot_id not in question_history:
            question_history[bot_id] = []
        if bot_id not in transcript_queue:
            transcript_queue[bot_id] = []
        if bot_id not in question_queue:
            question_queue[bot_id] = []

        print(f"Initialized storage for bot_id: {bot_id}")
        print(f"Returning bot_id: {bot_id}")

        print("getting custom domains")
        ## custom domains
        response = supabase.table("user_configs").select("*").eq("user_id", user_id).execute()

        config = response.data[0] if response.data and len(response.data) > 0 else {}

        company_name = config.get("company_name") or os.getenv("COMPANY_NAME", "Company")
        products = config.get("products") or "products"
        domain = config.get("meeting_domains") or "your domain"
        client_company = config.get("client_company", "")
        seller_name = config.get("seller_name", "")
        client_names = config.get("client_names", "")

        print("(debug)Custom domains for this meeting: ", domain)
        custom_prompt = generate_dynamic_prompt(
            company_name=company_name,
            products=products,
            domain=domain,
            client_company=client_company,
            seller_name=seller_name,
            client_names=client_names
        )
        ques_dect_prompt[user_id] = custom_prompt
        print("(debug)", ques_dect_prompt[user_id])

        return {"id": bot_id, "status": "created"}

    except requests.exceptions.RequestException as e:
        print(f"Recall API error: {e}")
        raise HTTPException(status_code=500, detail=f"Recall API error: {str(e)}")
    except Exception as e:
        print(f"Unexpected error: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")

@app.post("/webhook/recall/transcript")
async def receive(event: Request, background_tasks: BackgroundTasks):
    body = await event.json()

    bot_id = body["data"]["bot"]["id"]
    print(f"Received transcript webhook for bot_id: {bot_id}")

    try:
        if redis_client is None:
            print("Error: redis_client is not initialized.")
            return {"ok": False, "error": "Redis client not initialized"}
        user_id = await redis_client.get(f"bot_id:{bot_id}")
        if not user_id:
            print(f"No user mapping found for bot_id: {bot_id}")
            return {"ok": False, "error": "Bot not found"}
    except Exception as e:
        print(f"Error getting user mapping: {e}")
        return {"ok": False, "error": "Redis error"}

    speaker = body["data"]["data"]["participant"].get("name", "Unknown")
    text = " ".join(w["text"] for w in body["data"]["data"]["words"])

    if not text.strip():
        print("Empty transcript text, skipping")
        return {"ok": True}

    transcript_entry = {
        "speaker": speaker,
        "text": text,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "bot_id": bot_id
    }

    await store_transcript_entry(bot_id, transcript_entry)

    if bot_id not in transcript_queue:
        transcript_queue[bot_id] = []
    transcript_queue[bot_id].append(transcript_entry)

    # Trigger periodic analysis automatically from the backend every 30s
    if await should_run_periodic_analysis(bot_id, interval_seconds=30):
        background_tasks.add_task(run_and_persist_analysis, bot_id)

    # Persist the individual transcript segment
    background_tasks.add_task(persist_transcript_segment, bot_id, body)

    # Process question in background
    background_tasks.add_task(process_question, body, bot_id, user_id)
    return {"ok": True}

# Add this new function
async def store_transcript_entry(bot_id: str, entry: dict):
    """Store transcript entry atomically in both memory and Redis"""
    try:
        # Store in memory
        if bot_id not in transcript_storage:
            transcript_storage[bot_id] = []
        transcript_storage[bot_id].append(entry)

        # Keep only last 500 items in memory
        if len(transcript_storage[bot_id]) > 500:
            transcript_storage[bot_id] = transcript_storage[bot_id][-500:]

        # Store in Redis
        if redis_client is not None:
            await redis_client.lpush(f"transcripts:{bot_id}", json.dumps(entry))
            await redis_client.expire(f"transcripts:{bot_id}", 86400)  # 24 hour expiry
            print(f"Stored transcript entry for bot_id: {bot_id}")
        else:
            print("Error: redis_client is not initialized.")
    except Exception as e:
        print(f"Error storing transcript entry: {e}")

client_connections = {}

@app.get("/transcripts/{bot_id}")
async def transcripts(request: Request, bot_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Stream only NEW transcript entries to each client"""
    # Clean bot_id of any URL encoding or quotes
    clean_bot_id = bot_id.strip('"').strip("'")
    print(f"Transcripts endpoint: raw bot_id='{bot_id}', clean bot_id='{clean_bot_id}'")

    # Validate bot access
    if not await validate_bot_access(clean_bot_id, user_id):
        print(f"Access denied: user_id={user_id}, clean_bot_id={clean_bot_id}")
        raise HTTPException(status_code=403, detail="Access denied to this bot session")

    client_id = f"{clean_bot_id}_{user_id}_{datetime.now().timestamp()}"

    if client_id not in client_connections:
        client_connections[client_id] = len(transcript_queue.get(clean_bot_id, []))

    async def gen():
        try:
            while True:
                if await request.is_disconnected():
                    break

                client_idx = client_connections[client_id]
                queue = transcript_queue.get(clean_bot_id, [])

                while client_idx < len(queue):
                    item = queue[client_idx]
                    yield f"data: {json.dumps(item)}\n\n"
                    client_idx += 1

                client_connections[client_id] = client_idx
                await asyncio.sleep(0.1)

        except Exception as e:
            print(f"EventSource connection error: {e}")
        finally:
            if client_id not in client_cleanup_tasks:
                client_cleanup_tasks[client_id] = asyncio.create_task(
                    cleanup_client_connection(client_id, "transcript")
                )

    return StreamingResponse(gen(), media_type="text/event-stream")

@app.get("/questions/{bot_id}")
async def questions(request: Request, bot_id: str, user_id: str = Depends(get_user_id_from_token)):
    # Clean bot_id of any URL encoding or quotes
    clean_bot_id = bot_id.strip('"').strip("'")
    print(f"Questions endpoint: raw bot_id='{bot_id}', clean bot_id='{clean_bot_id}'")

    # Validate bot access
    if not await validate_bot_access(clean_bot_id, user_id):
        print(f"Access denied: user_id={user_id}, clean_bot_id={clean_bot_id}")
        raise HTTPException(status_code=403, detail="Access denied to this bot session")

    client_id = f"{clean_bot_id}_{user_id}_{datetime.now().timestamp()}"

    if client_id not in question_client_connections:
        question_client_connections[client_id] = len(question_queue.get(clean_bot_id, []))

    async def gen():
        try:
            while True:
                if await request.is_disconnected():
                    break

                client_idx = question_client_connections[client_id]
                queue = question_queue.get(clean_bot_id, [])

                while client_idx < len(queue):
                    item = queue[client_idx]
                    yield f"data: {json.dumps(item)}\n\n"
                    client_idx += 1

                question_client_connections[client_id] = client_idx
                await asyncio.sleep(0.1)

        except Exception as e:
            print(f"Question EventSource error: {e}")
        finally:
            if client_id not in client_cleanup_tasks:
                client_cleanup_tasks[client_id] = asyncio.create_task(
                    cleanup_client_connection(client_id, "question")
                )

    return StreamingResponse(gen(), media_type="text/event-stream")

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

async def cleanup_bot_data_enhanced(bot_id: str, user_id: str):
    """Enhanced cleanup for bot data and sentiment analysis"""
    try:
        # Clean up memory storage
        storage_keys = [transcript_storage, question_storage, question_history, transcript_queue, question_queue]
        for storage in storage_keys:
            if bot_id in storage:
                del storage[bot_id]

        # Clean up Redis data
        redis_keys_to_clear = [
            f"transcripts:{bot_id}",
            f"sentiment_alert_counter:{bot_id}",
            f"sentiment_recent_alerts:{bot_id}",
            f"medpic_progress:{bot_id}",
            f"buying_signals:{bot_id}",
            f"meeting_alerts:{bot_id}",
            f"meeting_all_alerts:{bot_id}",
            f"bot_id:{bot_id}",
            f"user_id:{user_id}",
            f"log_id:{bot_id}",
            f"processed_events:{bot_id}",
        ]

        # Clear MEDPIC indices (they use pattern)
        medpic_pattern = f"medpic_index:{bot_id}:*"
        if redis_client is not None:
            medpic_keys = await redis_client.keys(medpic_pattern)
            redis_keys_to_clear.extend(medpic_keys)
        else:
            print("Error: redis_client is not initialized. Cannot clear MEDPIC keys.")

        # Clear alert visibility keys
        alert_pattern = f"alert_visibility:{bot_id}:*"
        if redis_client is not None:
            alert_keys = await redis_client.keys(alert_pattern)
            redis_keys_to_clear.extend(alert_keys)
        else:
            print("Error: redis_client is not initialized. Cannot clear alert visibility keys.")

        # Batch delete Redis keys
        if redis_keys_to_clear and redis_client is not None:
            pipe = redis_client.pipeline()
            for key in redis_keys_to_clear:
                pipe.delete(key)
            await pipe.execute()
        elif redis_client is None:
            print("Error: redis_client is not initialized. Cannot clear Redis keys.")

        print(f"Enhanced cleanup completed for bot: {bot_id}, cleared {len(redis_keys_to_clear)} Redis keys")
    except Exception as e:
        print(f"Error in enhanced cleanup: {e}")

@app.post("/remove-bot/{bot_id}")
async def remove_bot(bot_id: str, user_id: str = Depends(get_user_id_from_token)):
    url = f"{BASE_URL}/api/v1/bot/{bot_id}/leave_call/"
    headers = {
        "Authorization": f"Token {RECALL_API_KEY}",
        "Content-Type": "application/json"
    }

    try:
        # Finalize meeting log before removing bot
        await finalize_meeting_log(bot_id)

        async with httpx.AsyncClient() as client:
            response = await client.post(url, headers=headers, json={})

        if response.status_code == 200:
            # Enhanced cleanup
            await cleanup_bot_data_enhanced(bot_id, user_id)
            return response.json()
        raise HTTPException(status_code=response.status_code, detail=response.text)
    except Exception as e:
        print(f"Error removing bot: {e}")
        # Still try to cleanup even if API call fails
        await cleanup_bot_data_enhanced(bot_id, user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ===== MEETING DATA ENDPOINTS =====

@app.post("/api/process-template")
async def process_template(
    request: ProcessTemplateRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Generic LLM template processing endpoint"""
    try:
        messages = [
            {"role": "user", "content": request.prompt}
        ]
        
        response = await query_groq(messages)
        
        return {"response": response}
        
    except Exception as e:
        print(f"Error in process_template: {e}")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Template processing failed: {str(e)}"
        )

# ✅ NEW ENDPOINT FOR ON-DEMAND SUMMARY GENERATION
@app.post("/meetings/{meeting_id}/generate-summary", response_model=SummaryResponse, tags=["Meetings"])
async def generate_meeting_summary(meeting_id: UUID, user_id: str = Depends(get_user_id_from_token)):
    """
    Generates and saves an AI summary for a meeting if one doesn't already exist.
    """
    try:
        # 1. Fetch the meeting log and verify ownership
        log_response = supabase.table("meeting_logs").select("ai_generated_summary, user_id").eq("id", str(meeting_id)).single().execute()

        if not log_response.data:
            raise HTTPException(status_code=404, detail="Meeting not found.")

        if log_response.data.get('user_id') != user_id:
            raise HTTPException(status_code=403, detail="You do not have permission to access this meeting.")

        # 2. If summary exists, return it immediately
        existing_summary = log_response.data.get("ai_generated_summary")
        if existing_summary:
            print(f"Returning existing summary for meeting {meeting_id}")
            return SummaryResponse(summary=existing_summary)

        # 3. If no summary, fetch the full transcript
        print(f"No summary found for {meeting_id}. Generating a new one.")
        transcript_response = supabase.table("log_transcripts").select("speaker_name, text_segment").eq("log_id", str(meeting_id)).order("start_offset_seconds").execute()

        if not transcript_response.data:
            raise HTTPException(status_code=404, detail="No transcript found for this meeting to generate a summary.")

        # 4. Format transcript and generate summary with LLM
        full_transcript = "\n".join([f"{seg['speaker_name']}: {seg['text_segment']}" for seg in transcript_response.data])

        messages = [
            {"role": "system", "content": SUMMARY_SYSTEM_PROMPT},
            {"role": "user", "content": f"Please summarize the following meeting transcript:\n\n{full_transcript}"}
        ]
        new_summary = await query_groq(messages)

        if "Analysis unavailable" in new_summary:
             raise HTTPException(status_code=503, detail="AI summary generation service is temporarily unavailable.")

        # 5. Save the new summary to the database
        update_response = supabase.table("meeting_logs").update({"ai_generated_summary": new_summary}).eq("id", str(meeting_id)).execute()

        if hasattr(update_response, 'error') and update_response.error:
            # Log error but still return the summary to the user
            print(f"Error saving summary for meeting {meeting_id}: {update_response.error}")

        # 6. Return the newly generated summary
        return SummaryResponse(summary=new_summary)

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error generating summary for meeting {meeting_id}: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="An internal error occurred while generating the summary.")

# ===== SENTIMENT ANALYSIS ENDPOINTS =====

@app.post("/sentiment/medpic/{category}/analyze")
async def analyze_medpic_category(category: str, user_id: str = Depends(get_user_id_from_token)):
    """Analyze a specific MEDPIC category using chat API"""
    try:
        if category not in MEDPIC_QUESTIONS:
            raise HTTPException(status_code=400, detail="Invalid MEDPIC category")

        bot_id = await get_active_bot_for_user(user_id)
        if not bot_id:
            raise HTTPException(status_code=404, detail="No active bot session")

        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"summary": "No transcript available yet", "discussed": False}

        # Build full transcript
        transcript = "\n".join([f"{s.speaker}: {s.text}" for s in segments if s.speaker])

        # Get question for this category
# Get question for this category
        base_question = MEDPIC_QUESTIONS[category]
        
        # Add strict instruction to the question
        question = f"{base_question} If this topic has NOT been discussed in the transcript, your response must start with the exact phrase 'NOT DISCUSSED'. Do not make up information."

        # Call chat API
        summary = await call_chat_api_for_medpic(question, transcript)

        # Stricter logic for "discussed"
        summary_text = str(summary).strip()
        
        is_not_discussed = (
            "NOT DISCUSSED" in summary_text.upper() or 
            "not discussed" in summary_text.lower() or
            "no specific" in summary_text.lower() or
            "not mentioned" in summary_text.lower() or 
            len(summary_text) < 15
        )
        
        discussed = not is_not_discussed

        return {
            "category": category,
            "summary": summary,
            "discussed": discussed,
            "analyzed_at": datetime.now().isoformat()
        }

    except Exception as e:
        print(f"Error analyzing MEDPIC category {category}: {e}")
        raise HTTPException(status_code=500, detail="Analysis failed")


@app.get("/sentiment/analysis", response_model=SentimentAnalysisResponse, tags=["Sentiment Analysis"])
async def get_sentiment_analysis(background_tasks: BackgroundTasks, user_id: str = Depends(get_user_id_from_token)):
    """Get comprehensive sentiment analysis and trigger periodic DB updates."""
    try:
        print(f"Getting sentiment analysis for user_id: {user_id}")

        bot_id = await get_active_bot_for_user(user_id)
        if not bot_id:
            print(f"No active bot found for user_id: {user_id}")
            return SentimentAnalysisResponse(
                critical_alerts=[],
                buying_signals={"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0},
                participant_cards=[],
                engagement_scores=[],
                medpic_progress=MedpicProgress(),
                last_updated=datetime.now().isoformat()
            )

        print(f"Found active bot_id: {bot_id}")

        if not await validate_bot_access(bot_id, user_id):
            print(f"Bot access validation failed for user_id: {user_id}, bot_id: {bot_id}")
            raise HTTPException(status_code=403, detail="Access denied to this bot session")

        segments = await get_transcript_segments_from_redis(bot_id)

        if not segments:
            print(f"No transcript data available for bot_id: {bot_id}")
            return SentimentAnalysisResponse(
                critical_alerts=[],
                buying_signals={"total_score": 0, "signals_by_type": {}, "trend": "neutral", "recent_signals": [], "signal_count": 0},
                participant_cards=[],
                engagement_scores=[],
                medpic_progress=MedpicProgress(),
                last_updated=datetime.now().isoformat()
            )

        print(f"Analyzing {len(segments)} segments for bot_id: {bot_id}")
        result = await analyzer.analyze_full_sentiment(redis_client, bot_id, segments, bot_id)
        print(f"Sentiment analysis completed for bot_id: {bot_id}")

        # Trigger background task to save analysis data to Supabase
        background_tasks.add_task(persist_analysis_data, bot_id, result)

        return result
    except Exception as e:
        print(f"Error in sentiment analysis: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@app.get("/sentiment/participants")
async def get_participant_cards_only(user_id: str = Depends(get_user_id_from_token)):
    """Get only participant status cards with proper validation"""
    try:
        print(f"Getting participant cards for user_id: {user_id}")

        bot_id = await get_active_bot_for_user(user_id)
        if not bot_id:
            print(f"No active bot found for user_id: {user_id}")
            return {"participant_cards": []}

        if not await validate_bot_access(bot_id, user_id):
            print(f"Bot access validation failed")
            return {"participant_cards": []}

        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            print(f"No transcript segments found for bot_id: {bot_id}")
            return {"participant_cards": []}

        participant_cards = await analyzer.analyze_participant_cards(redis_client, bot_id, segments)
        print(f"Generated {len(participant_cards)} participant cards")
        return {"participant_cards": participant_cards}
    except Exception as e:
        print(f"Error getting participant cards: {str(e)}")
        return {"participant_cards": []}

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
        # Handle both bot_id and meeting_id formats
        bot_id = meeting_id

        # If meeting_id doesn't look like a bot_id, try to resolve it
        if not meeting_id.startswith('bot_'):
            # Try to get bot_id from user mapping
            user_bot_id = await redis_client.get(f"user_id:{user_id}")
            if user_bot_id:
                bot_id = user_bot_id
            else:
                raise HTTPException(status_code=404, detail=f"No active bot found for meeting {meeting_id}")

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

        # Store the updated index in Redis
        await redis_client.setex(f"medpic_index:{bot_id}:{category}", 3600, str(new_index))

        return {"current_index": new_index, "total_count": total_count}
    except Exception as e:
        print(f"Error navigating MEDPIC: {str(e)}")
        return {"message": f"Error navigating MEDPIC: {str(e)}", "current_index": 0}

@app.get("/sentiment/tracked-tasks")
async def get_tracked_tasks_progress(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked Jira tasks progress"""
    try:
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"tracked_tasks_progress": []}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"tracked_tasks_progress": []}
        
        # Get tracked tasks
        result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()



        if not result.data:
            print(f"❌ No tracked tasks found in database")
            return {"tracked_tasks_progress": []}

        tasks = [item["integration_tasks"] for item in result.data]

        
        
        for i, task in enumerate(tasks):
            print(f"  Task {i+1}: key={task.get('task_key')}, project={task.get('project_key')}, title={task.get('title')}")

       
        

        tracked_tasks_progress = await analyze_tracked_tasks_progress(
            redis_client, bot_id, segments, tasks
        )

 
        for i, progress in enumerate(tracked_tasks_progress):
            task_info = progress.task if hasattr(progress, 'task') else progress.get('task', {})
            task_key = task_info.task_key if hasattr(task_info, 'task_key') else task_info.get('task_key', 'unknown')
            evidences = progress.evidences if hasattr(progress, 'evidences') else progress.get('evidences', [])
            print(f"  Progress {i+1}: task_key={task_key}, evidences={len(evidences)}")
       

        # Serialize
        serialized_progress = []
        for progress in tracked_tasks_progress:
            progress_dict = progress.dict() if hasattr(progress, 'dict') else progress.model_dump()
            serialized_progress.append(progress_dict)

        return {"tracked_tasks_progress": serialized_progress}
        
    except Exception as e:
        print(f"Error getting tracked tasks progress: {e}")
        return {"tracked_tasks_progress": []}

@app.post("/sentiment/tracked-tasks/{task_key}/navigate/{direction}")
async def navigate_tracked_task_evidence(
    task_key: str,
    direction: str,
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Navigate through task evidence"""
    try:
        body = await request.json() if request.headers.get("content-type") == "application/json" else {}
        current_index = body.get("current_index", 0)
        
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"message": "No active bot", "current_index": current_index}
        
        segments = await get_transcript_segments_from_redis(bot_id)
        result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()
        
        tasks = [item["integration_tasks"] for item in result.data]
        progress_list = await analyze_tracked_tasks_progress(redis_client, bot_id, segments, tasks)
        
        target_progress = None
        for progress in progress_list:
            if progress.task.task_key == task_key:
                target_progress = progress
                break
        
        if not target_progress or not target_progress.evidences:
            return {"message": "No evidences found", "current_index": 0, "total_count": 0}
        
        total_count = len(target_progress.evidences)
        new_index = current_index
        
        if direction == "next" and current_index < total_count - 1:
            new_index = current_index + 1
        elif direction == "prev" and current_index > 0:
            new_index = current_index - 1
        
        new_index = max(0, min(new_index, total_count - 1))
        
        return {
            "current_index": new_index,
            "total_count": total_count,
            "current_evidence": target_progress.evidences[new_index] if target_progress.evidences else None,
            "status": "success"
        }
        
    except Exception as e:
        print(f"Error navigating task evidence: {e}")
        return {"message": str(e), "current_index": current_index or 0, "status": "error"}

@app.post("/sentiment/alerts/{alert_id}/acknowledge")
async def acknowledge_alert(alert_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Acknowledge a critical alert"""
    try:
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"message": "No active meeting found", "alert_id": alert_id}

        # Mark alert as acknowledged in Redis
        alert_key = f"alert_visibility:{bot_id}:{alert_id}"
        alert_data = await redis_client.get(alert_key)

        if alert_data:
            alert_info = json.loads(alert_data)
            alert_info["acknowledged"] = True
            alert_info["acknowledged_at"] = datetime.now().isoformat()
            await redis_client.setex(alert_key, 300, json.dumps(alert_info))

        # Also update in global acknowledged set for backwards compatibility
        acknowledged_alerts.add(alert_id)

        return {"message": "Alert acknowledged", "alert_id": alert_id, "acknowledged_at": datetime.now().isoformat()}
    except Exception as e:
        return {"message": f"Error acknowledging alert: {str(e)}", "alert_id": alert_id}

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
                "participants_count": len(result.engagement_scores),
                "buying_signals_score": result.buying_signals.total_score if result.buying_signals else 0
            }
        }
    except Exception as e:
        return {
            "status": "error",
            "message": f"Sentiment analysis error: {str(e)}",
            "user_has_active_bot": bool(await redis_client.get(f"user_id:{user_id}") if redis_client else None)
        }

@app.post("/sentiment/participant/{speaker}/detailed-recommendation")
async def get_detailed_recommendation(speaker: str, participant_data: dict, user_id: str = Depends(get_user_id_from_token)):
    """Generate detailed LLM-based recommendation for specific participant"""
    try:
        print(f"Getting detailed recommendation for speaker: {speaker}, user_id: {user_id}")

        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            print(f"No bot_id found for user_id: {user_id}")
            return {"recommendation": "No active meeting session found. Please ensure your meeting bot is connected."}

        print(f"Found bot_id: {bot_id}")
        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            print(f"No transcript segments found for bot_id: {bot_id}")
            return {"recommendation": "No conversation data available yet. Start the conversation to get recommendations."}

        print(f"Found {len(segments)} segments")

        # Get recent participant segments
        participant_segments = [s for s in segments[-50:] if s.speaker == speaker]
        if not participant_segments:
            return {"recommendation": f"No recent conversation from {speaker}. Encourage them to share their thoughts."}

        recent_transcript = "\n".join([f"{s.speaker}: {s.text}" for s in participant_segments[-10:]])

        print(f"Generating recommendation for {speaker} with {len(participant_segments)} segments")

        system_prompt = f"""Generate a specific 2-line actionable recommendation for this sales participant:

Participant: {speaker}
Status: {participant_data.get('status', 'unknown')}
Speaking Time: {participant_data.get('speaking_percentage', 0):.1f}%
Buying Signals: {participant_data.get('buying_signals_count', 0)}
Concerns: {participant_data.get('concerns_count', 0)}

Based on their conversation patterns, provide:
Line 1: One specific immediate action to take with this participant
Line 2: Why this action will be effective based on their current behavior

Be specific and actionable, not generic. Focus on what the sales rep should do RIGHT NOW."""

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Recent conversation from {speaker}:\n{recent_transcript}\n\nGenerate specific 2-line recommendation:"}
        ]

        recommendation = await query_groq(messages)

        if not recommendation or len(recommendation.strip()) < 10:
            recommendation = f"Focus on engaging {speaker} more actively. Ask them direct questions about their specific needs and timeline."

        print(f"Generated recommendation: {recommendation[:100]}...")
        return {"recommendation": recommendation}

    except Exception as e:
        print(f"Error generating recommendation for {speaker}: {e}")
        import traceback
        traceback.print_exc()
        return {"recommendation": f"Unable to generate recommendation at this time. Try engaging {speaker} with direct questions about their priorities."}

@app.get("/sentiment/participant/{speaker}/buying-signals-details")
async def get_buying_signals_details(speaker: str, user_id: str = Depends(get_user_id_from_token)):
    """Get detailed buying signals for specific participant"""
    try:
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"details": []}

        segments = await get_transcript_segments_from_redis(bot_id)
        participant_segments = [s for s in segments if s.speaker == speaker]

        details = []
        for segment in participant_segments:
            text = segment.text.lower()
            for signal_type, config in BUYING_SIGNAL_PATTERNS.items():
                for pattern in config["patterns"]:
                    matches = re.finditer(pattern, text, re.IGNORECASE)
                    for match in matches:
                        details.append({
                            "phrase": match.group(),
                            "signal_type": signal_type.replace('_', ' ').title(),
                            "timestamp": segment.absolute_start_time,
                            "points": config["points"],
                            "context": segment.text,  # Add full context
                            "speaker": speaker
                        })

        print(f"Found {len(details)} buying signal details for {speaker}")
        return {"details": details}
    except Exception as e:
        print(f"Error getting buying signal details for {speaker}: {e}")
        return {"details": []}

@app.get("/sentiment/participant/{speaker}/concerns-details")
async def get_concerns_details(speaker: str, user_id: str = Depends(get_user_id_from_token)):
    """Get detailed concerns for specific participant"""
    try:
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"details": []}

        segments = await get_transcript_segments_from_redis(bot_id)
        participant_segments = [s for s in segments if s.speaker == speaker]

        details = []
        for segment in participant_segments:
            text = segment.text.lower()
            for severity, patterns in CRITICAL_TRIGGERS.items():
                if "negative" in severity:
                    for pattern in patterns:
                        matches = re.finditer(pattern, text, re.IGNORECASE)
                        for match in matches:
                            start_idx = max(0, match.start() - 30)
                            end_idx = min(len(text), match.end() + 30)
                            context = text[start_idx:end_idx]
                            details.append({
                                "phrase": match.group(),
                                "context": context,
                                "full_text": segment.text,  # Add full segment text
                                "severity": severity.replace('_', ' ').title(),
                                "timestamp": segment.absolute_start_time,
                                "speaker": speaker
                            })

        print(f"Found {len(details)} concern details for {speaker}")
        return {"details": details}
    except Exception as e:
        print(f"Error getting concern details for {speaker}: {e}")
        return {"details": []}

@app.get("/sentiment/custom-goals")
async def get_custom_goals_progress_only(user_id: str = Depends(get_user_id_from_token)):
    """Get stable custom goals progress"""
    try:
        print(f"Getting stable custom goals progress for user: {user_id}")

        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"custom_goals_progress": []}

        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"custom_goals_progress": []}

        user_goals = await get_user_meeting_goals(user_id)
        if not user_goals:
            return {"custom_goals_progress": []}

        # Use stable analysis function
        custom_goals_progress = await get_stable_custom_goals_progress(
            redis_client, bot_id, segments, user_goals
        )

        # Serialize for JSON response
        serialized_progress = []
        for progress in custom_goals_progress:
            try:
                progress_dict = progress.dict() if hasattr(progress, 'dict') else progress.model_dump()
                serialized_progress.append(progress_dict)
            except Exception as e:
                print(f"Error serializing progress: {e}")
                continue

        print(f"Returning {len(serialized_progress)} stable progress entries")
        return {"custom_goals_progress": serialized_progress}

    except Exception as e:
        print(f"Error in stable custom goals: {e}")
        return {"custom_goals_progress": []}

@app.post("/sentiment/custom-goals/{goal_id}/navigate/{direction}")
async def navigate_custom_goal_evidence(
    goal_id: str,
    direction: str,
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """SIMPLIFIED navigation - no backend state changes needed for navigation"""
    try:
        # Get request body for current state
        body = await request.json() if request.headers.get("content-type") == "application/json" else {}
        current_index = body.get("current_index", 0)

        bot_id = await redis_client.get(f"user_id:{user_id}")
        if not bot_id:
            return {"message": "No active bot found", "current_index": current_index}

        # Get current progress to validate bounds
        segments = await get_transcript_segments_from_redis(bot_id)
        user_goals = await get_user_meeting_goals(user_id)
        goal_progress_list = await analyze_custom_goals_progress(redis_client, bot_id, segments, user_goals)

        target_progress = None
        for progress in goal_progress_list:
            if progress.goal.id == goal_id:
                target_progress = progress
                break

        if not target_progress or not target_progress.evidences:
            return {"message": "No evidences found", "current_index": 0, "total_count": 0}

        total_count = len(target_progress.evidences)

        # Calculate new index with bounds checking
        new_index = current_index
        if direction == "next" and current_index < total_count - 1:
            new_index = current_index + 1
        elif direction == "prev" and current_index > 0:
            new_index = current_index - 1

        # Ensure new_index is within bounds
        new_index = max(0, min(new_index, total_count - 1))

        print(f"Custom goal {goal_id} navigation: {current_index} -> {new_index} (direction: {direction})")

        return {
            "current_index": new_index,
            "total_count": total_count,
            "previous_index": current_index,
            "direction": direction,
            "current_evidence": target_progress.evidences[new_index] if target_progress.evidences else None,
            "status": "success"
        }

    except Exception as e:
        print(f"Error navigating custom goal evidence: {e}")
        return {"message": f"Error: {str(e)}", "current_index": current_index or 0, "status": "error"}

@app.get("/debug/bot-status/{user_id}")
async def debug_bot_status(user_id: str):
    """Debug endpoint to check bot session status"""
    try:
        # Check Redis mappings
        bot_id = await redis_client.get(f"user_id:{user_id}")
        if bot_id:
            stored_user = await redis_client.get(f"bot_id:{bot_id}")
            transcript_count = await redis_client.llen(f"transcripts:{bot_id}")
            memory_count = len(transcript_storage.get(bot_id, []))
        else:
            stored_user = None
            transcript_count = 0
            memory_count = 0

        return {
            "user_id": user_id,
            "bot_id": bot_id,
            "stored_user": stored_user,
            "redis_transcript_count": transcript_count,
            "memory_transcript_count": memory_count,
            "mappings_valid": bot_id and stored_user == user_id,
            "storage_initialized": bot_id in transcript_storage if bot_id else False
        }
    except Exception as e:
        return {"error": str(e)}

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
    return html
#=====CUSTOM GOAL ENDPOINTS=====
@app.get("/meetingGoals", response_model=List[MeetingGoal])
async def get_meeting_goals(user_id: str = Depends(get_user_id_from_token)):
    """Get all meeting goals for the authenticated user"""
    try:
        goals = await get_user_meeting_goals(user_id)
        return goals
    except Exception as e:
        print(f"Error in get_meeting_goals: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch meeting goals")

@app.post("/meetingGoals", response_model=MeetingGoal)
async def create_meeting_goal(
    goal_data: MeetingGoalCreate,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create a new meeting goal"""
    try:
        new_goal = await create_meeting_goal_in_db(user_id, goal_data)
        return new_goal
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error in create_meeting_goal: {e}")
        raise HTTPException(status_code=500, detail="Failed to create meeting goal")

@app.put("/meetingGoals/{goal_id}", response_model=MeetingGoal)
async def update_meeting_goal(
    goal_id: str,
    updates: MeetingGoalUpdate,
    user_id: str = Depends(get_user_id_from_token)
):
    """Update an existing meeting goal"""
    try:
        updated_goal = await update_meeting_goal_in_db(goal_id, user_id, updates)
        if not updated_goal:
            raise HTTPException(status_code=404, detail="Meeting goal not found")
        return updated_goal
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error in update_meeting_goal: {e}")
        raise HTTPException(status_code=500, detail="Failed to update meeting goal")

@app.post("/sentiment/custom-goals/{goal_id}/analyze")
async def analyze_custom_goal(goal_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Analyze a specific custom goal using chat API"""
    try:
        bot_id = await get_active_bot_for_user(user_id)
        if not bot_id:
            raise HTTPException(status_code=404, detail="No active bot session")

        # Get the goal details
        user_goals = await get_user_meeting_goals(user_id)
        goal = next((g for g in user_goals if g.id == goal_id), None)

        if not goal:
            raise HTTPException(status_code=404, detail="Goal not found")

        segments = await get_transcript_segments_from_redis(bot_id)
        if not segments:
            return {"summary": "No transcript available yet", "is_achieved": False}

        # Build full transcript
        transcript = "\n".join([f"{s.speaker}: {s.text}" for s in segments if s.speaker])

        # Create concise question based on goal
        question = f"""Based on this meeting transcript, provide a concise 3-4 line summary analyzing progress towards this goal:

Goal: {goal.goal_description}
Evaluation Criteria: {goal.evaluation_criteria}

In your summary, briefly cover:
- Was this goal discussed? (Yes/No)
- Key evidence or quotes related to this goal
- Overall achievement status

Keep the response under 100 words and avoid lengthy explanations."""

        # Call chat API
        summary = await call_chat_api_for_medpic(question, transcript)

        # Determine if achieved based on response
        summary_text = str(summary).strip()
        is_achieved = bool(summary_text and len(summary_text) > 50 and
                          any(word in summary_text.lower() for word in ["achieved", "completed", "accomplished", "addressed", "discussed"]) and
                          "not achieved" not in summary_text.lower() and
                          "not discussed" not in summary_text.lower() and
                          "analysis temporarily unavailable" not in summary_text.lower())

        return {
            "goal_id": goal_id,
            "summary": summary,
            "is_achieved": is_achieved,
            "analyzed_at": datetime.now().isoformat()
        }

    except Exception as e:
        print(f"Error analyzing custom goal {goal_id}: {e}")
        raise HTTPException(status_code=500, detail="Analysis failed")



@app.delete("/meetingGoals/{goal_id}")
async def delete_meeting_goal(
    goal_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Delete a meeting goal"""
    try:
        success = await delete_meeting_goal_from_db(goal_id, user_id)
        if not success:
            raise HTTPException(status_code=404, detail="Meeting goal not found")
        return {"message": "Meeting goal deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error in delete_meeting_goal: {e}")

        raise HTTPException(status_code=500, detail="Failed to delete meeting goal")


# ==============================================================================
# TASK EXTRACTION FROM SUMMARIES - API Endpoints
# ==============================================================================

from task_endpoints import (
    extract_action_items_endpoint,
    create_tasks_from_action_items_endpoint,
    extract_and_create_tasks_endpoint
)
from task_extraction import TaskExtractionRequest, TaskCreationRequest


@app.post("/api/tasks/extract-action-items")
async def extract_action_items_route(
    request: TaskExtractionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    Extract action items and tasks from a meeting transcript or summary using AI.
    
    Request body:
    {
        "transcript": "string (required) - The meeting transcript or summary",
        "meeting_context": "string (optional) - Additional context about the meeting",
        "extract_assignees": true,
        "default_priority": "Medium",
        "default_due_days": 7
    }
    
    Response:
    {
        "action_items": [
            {
                "title": "Task title",
                "description": "Task description",
                "assignee": "Person name or null",
                "priority": "High/Medium/Low",
                "due_date": "YYYY-MM-DD or null",
                "category": "technical/follow-up/decision/research/administrative"
            }
        ],
        "summary": "Summary of extracted items",
        "total_count": 5,
        "extraction_timestamp": "2025-01-03T12:00:00"
    }
    """
    return await extract_action_items_endpoint(request, user_id)


@app.post("/api/tasks/create-from-action-items")
async def create_tasks_from_action_items_route(
    request: TaskCreationRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    Create tasks in Jira/HubSpot/Salesforce from extracted action items.
    
    Request body:
    {
        "action_items": [
            {
                "title": "Task title",
                "description": "Task description",
                "assignee": "Person name or null",
                "priority": "High/Medium/Low",
                "due_date": "YYYY-MM-DD or null",
                "category": "technical"
            }
        ],
        "integration_type": "salesforce|hubspot|jira",
        "project_key": "PROJ (for Jira)",
        "deal_id": "opportunity_id (for Salesforce/HubSpot)",
        "auto_track": true
    }
    
    Response:
    {
        "message": "Created X of Y tasks in Salesforce",
        "integration_type": "salesforce",
        "created_tasks": [...],
        "failed_tasks": [...],
        "success_count": 3,
        "failure_count": 0,
        "auto_tracked": true
    }
    """
    return await create_tasks_from_action_items_endpoint(request, user_id)


class ExtractAndCreateTasksRequest(BaseModel):
    """Request model for extract-and-create endpoint"""
    transcript: str
    integration_type: str
    project_key: Optional[str] = None
    deal_id: Optional[str] = None
    meeting_context: Optional[str] = None
    default_priority: str = "Medium"
    default_due_days: int = 7
    auto_track: bool = True


@app.post("/api/tasks/extract-and-create")
async def extract_and_create_tasks_route(
    request: ExtractAndCreateTasksRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    One-step endpoint: Extract action items from transcript/summary AND create tasks.
    
    This combines extraction and creation in a single call.
    
    Request body:
    {
        "transcript": "The meeting summary or transcript",
        "integration_type": "salesforce|hubspot|jira",
        "deal_id": "opportunity_id (for Salesforce/HubSpot)",
        "project_key": "PROJ (for Jira)",
        "meeting_context": "Additional context (optional)",
        "default_priority": "Medium",
        "default_due_days": 7,
        "auto_track": true
    }
    
    Response:
    {
        "extraction": {
            "summary": "Summary of extracted items",
            "total_items": 5,
            "timestamp": "2025-01-03T12:00:00"
        },
        "creation": {
            "message": "Created X tasks in Salesforce",
            "created_tasks": [...],
            "failed_tasks": [...],
            "success_count": 3,
            "failure_count": 0
        },
        "status": "success"
    }
    """
    return await extract_and_create_tasks_endpoint(
        transcript=request.transcript,
        integration_type=request.integration_type,
        project_key=request.project_key,
        deal_id=request.deal_id,
        meeting_context=request.meeting_context,
        default_priority=request.default_priority,
        default_due_days=request.default_due_days,
        auto_track=request.auto_track,
        user_id=user_id
    )