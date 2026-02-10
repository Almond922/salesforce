import json
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
import uuid
import re
from pydantic import BaseModel
from typing import List, Optional, Dict
from datetime import datetime, timedelta
import os
import base64
import hashlib
import secrets
from jira_client import JiraClient, JIRA_OAUTH_CLIENT_ID, JIRA_OAUTH_REDIRECT_URI, JIRA_OAUTH_CLIENT_SECRET
from hubspot_client import HubSpotClient, HUBSPOT_CLIENT_ID, HUBSPOT_REDIRECT_URI
from asana_client import AsanaClient, ASANA_OAUTH_CLIENT_ID, ASANA_OAUTH_CLIENT_SECRET, ASANA_OAUTH_REDIRECT_URI, save_asana_tokens, get_asana_tokens, remove_asana_tokens
from salesforce_client import SalesforceClient, SF_CLIENT_ID, SF_CLIENT_SECRET, SF_CALLBACK, SF_LOGIN_URL
import traceback
import httpx
from dependencies import supabase,supabase_admin, get_user_id_from_token
from postgrest.exceptions import APIError
from dependencies import supabase,supabase_admin, get_user_id_from_token
from postgrest.exceptions import APIError
from task_extraction import (
    TaskExtractionRequest, 
    TaskExtractionResponse, 
    TaskCreationRequest,
    ActionItem,
    extract_action_items_prompt,
    parse_action_items_response,
    enhance_task_with_defaults,
    format_action_items_summary
)
from task_endpoints import (
    extract_action_items_endpoint,
    create_tasks_from_action_items_endpoint,
    extract_and_create_tasks_endpoint
)

router = APIRouter(tags=["Integrations"])


# Register task extraction endpoints
router.add_api_route(
    "/extract-action-items",
    extract_action_items_endpoint,
    methods=["POST"],
    response_model=TaskExtractionResponse,
    summary="Extract action items from transcript",
    description="Analyzes a transcript and extracts action items, tasks, and next steps using AI"
)

router.add_api_route(
    "/create-tasks-from-action-items",
    create_tasks_from_action_items_endpoint,
    methods=["POST"],
    summary="Create tasks from action items",
    description="Creates tasks in Jira/HubSpot/Salesforce from extracted action items"
)

router.add_api_route(
    "/extract-and-create-tasks",
    extract_and_create_tasks_endpoint,
    methods=["POST"],
    summary="Extract and create tasks in one step",
    description="Extracts action items from transcript and immediately creates tasks"
)

# OAuth state tracking for Asana
oauth_states: Dict[str, str] = {}  # state -> user_id

# Salesforce OAuth state tracking
salesforce_oauth_states: Dict[str, Dict[str, str]] = {}

# Local fallback tracking (when Supabase is unavailable)
salesforce_tracked_deals: Dict[str, set] = {}
salesforce_tracked_tasks: Dict[str, List[Dict]] = {}
token_store: Dict[str, str] = {}

# Salesforce PKCE helpers
def _sf_base64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")

def _sf_sha256_bytes(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()

async def _get_salesforce_instance_url(access_token: str) -> Optional[str]:
    """Derive Salesforce instance URL via userinfo endpoint when not stored."""
    if not access_token:
        return None

    login_url = SF_LOGIN_URL or "https://login.salesforce.com"
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{login_url}/services/oauth2/userinfo",
                headers={"Authorization": f"Bearer {access_token}"}
            )

        if resp.status_code != 200:
            return None

        data = resp.json() or {}
        urls = data.get("urls", {}) if isinstance(data, dict) else {}
        rest_url = urls.get("rest") or urls.get("enterprise") or urls.get("metadata")
        if not rest_url:
            return None

        return rest_url.split("/services")[0]
    except Exception:
        return None

def _track_salesforce_deals_locally(user_id: str, deal_ids: List[str]) -> None:
    if user_id not in salesforce_tracked_deals:
        salesforce_tracked_deals[user_id] = set()
    salesforce_tracked_deals[user_id].update(deal_ids)

def _track_salesforce_tasks_locally(user_id: str, tasks: List[Dict]) -> None:
    if user_id not in salesforce_tracked_tasks:
        salesforce_tracked_tasks[user_id] = []
    salesforce_tracked_tasks[user_id].extend(tasks)

# Helper function to get valid Asana tokens with auto-refresh
async def get_valid_asana_tokens(user_id: str) -> Optional[Dict]:
    """Get Asana tokens for user, refreshing if expired (60s buffer)"""
    tokens = get_asana_tokens(user_id)
    if not tokens:
        return None
    
    expires_at = tokens.get("created_at", 0) + max(tokens.get("expires_in", 3600) - 60, 0) * 1000
    if datetime.now().timestamp() * 1000 < expires_at:
        return tokens
    
    # Token expired, refresh it
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://app.asana.com/-/oauth_token",
                data={
                    "grant_type": "refresh_token",
                    "client_id": ASANA_OAUTH_CLIENT_ID,
                    "client_secret": ASANA_OAUTH_CLIENT_SECRET,
                    "refresh_token": tokens.get("refresh_token")
                }
            )
            response.raise_for_status()
            new_tokens = response.json()
            new_tokens["user_id"] = user_id
            save_asana_tokens(new_tokens)
            return get_asana_tokens(user_id)
    except Exception as e:
        print(f"Token refresh failed: {e}")
        return None
    
# Pydantic Models
class HubSpotTaskBatchRequest(BaseModel):
    tasks: List[Dict]
class JiraConnection(BaseModel):
    id: str
    user_id: str
    integration_type: str
    jira_domain: Optional[str]
    cloud_id: Optional[str]
    status: str
    created_at: datetime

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

class TaskSelectionRequest(BaseModel):
    task_keys: List[str]  # Changed from task_ids to task_keys
class HubSpotConnection(BaseModel):
    id: str
    user_id: str
    integration_type: str
    portal_id: Optional[str]
    status: str
    created_at: datetime

class Deal(BaseModel):
    id: Optional[str] = None
    deal_id: str
    deal_name: str
    stage: str
    stage_id: str
    amount: str
    close_date: Optional[str]
    pipeline_id: str
    pipeline_name: str
    contact_name: str
    priority: str

class DealSelectionRequest(BaseModel):
    deal_ids: List[str]

class SalesforceTaskBatchSelectRequest(BaseModel):
    tasks: List[Dict]

# (in integrations.py)

class DealSyncData(BaseModel):
    deal_id: str
    deal_name: str
    ai_summary: str
    achievement_percentage: float

# ADD THIS NEW MODEL
class TaskSyncData(BaseModel):
    task_id: str
    task_title: str
    ai_summary: str
    status: str

# UPDATE THIS MODEL
class HubSpotSyncRequest(BaseModel):
    deals: List[DealSyncData] = []
    tasks: List[TaskSyncData] = [] # Add tasks list

# NEW MODELS FOR TASK CREATION
class TaskCreateRequest(BaseModel):
    title: str
    description: str = ""
    priority: str = "MEDIUM"
    due_date: Optional[str] = None

class TaskCreateBatchRequest(BaseModel):
    tasks: List[TaskCreateRequest]

# ==================== ASANA MODELS ====================
class AsanaConnection(BaseModel):
    id: str
    user_id: str
    integration_type: str
    access_token: str
    status: str
    created_at: datetime

class AsanaTask(BaseModel):
    id: Optional[str] = None
    task_id: str
    title: str
    description: Optional[str]
    completed: bool
    assignee: Optional[str]
    projects: List[str]

class AsanaTaskSelectionRequest(BaseModel):
    task_ids: List[str]

class AsanaSyncData(BaseModel):
    task_id: str
    task_title: str
    ai_summary: str
    completed: bool

class AsanaSyncRequest(BaseModel):
    tasks: List[AsanaSyncData]

class AsanaSyncProgressRequest(BaseModel):
    asana_access_token: str
    task_id: str
    summary: str
class ParsedSummary(BaseModel):
    participants: List[str]
    summary: str
    decisions: List[str]
    next_steps: List[str]
    follow_up_questions: List[str]

class TaskSuggestion(BaseModel):
    title: str
    description: str
    assignee: Optional[str] = None
    due_date: Optional[str] = None
    project: Optional[str] = None
    priority: str = "medium"
    estimated_time: Optional[str] = None  # e.g., "2 hours", "1 day"

class SummaryParseRequest(BaseModel):
    summary_text: str
    user_id: str

class AsanaTaskCreateRequest(BaseModel):
    suggestions: List[TaskSuggestion]
    selected_indices: List[int]
    asana_access_token: str
    project_id: Optional[str] = None

# # Dependency wrapper to avoid circular imports
# async def get_user_id_from_token(request: Request) -> str:
#     from main import get_user_id_from_token as _get_user_id_from_token
#     return await _get_user_id_from_token(request)

async def get_jira_client_with_refresh(user_id: str):
    """Get JiraClient with automatic token refresh on 401"""
    # Remove this line: from backend.main import supabase
    # supabase is already imported at top from dependencies
    
    # Get connection
    result = supabase.table("integration_connections")\
        .select("*")\
        .eq("user_id", user_id)\
        .eq("integration_type", "jira")\
        .single()\
        .execute()
    
    if not result.data:
        raise HTTPException(status_code=404, detail="Jira not connected")
    
    connection_data = result.data
    
    # Check if refresh_token exists
    if not connection_data.get("refresh_token"):
        raise HTTPException(
            status_code=401, 
            detail="Jira session expired. Please reconnect Jira (missing refresh token)."
        )
    
    client = JiraClient(
        access_token=connection_data["access_token"],
        cloud_id=connection_data["cloud_id"]
    )
    
    async def refresh_and_retry():
        """Refresh token and return new client"""
        try:
            token_data = await JiraClient.refresh_access_token(connection_data["refresh_token"])
            
            # Update database with new tokens
            supabase.table("integration_connections")\
                .update({
                    "access_token": token_data["access_token"],
                    "refresh_token": token_data.get("refresh_token", connection_data["refresh_token"]),
                    "token_expires_at": (datetime.now() + timedelta(seconds=token_data.get("expires_in", 3600))).isoformat()
                })\
                .eq("id", connection_data["id"])\
                .execute()
            
            return JiraClient(
                access_token=token_data["access_token"],
                cloud_id=connection_data["cloud_id"]
            )
        except Exception as e:
            print(f"Token refresh failed: {e}")
            raise HTTPException(
                status_code=401,
                detail="Jira session expired. Please reconnect Jira."
            )
    
    return client, refresh_and_retry

# OAuth Endpoints
@router.get("/jira/auth/initiate")
async def initiate_jira_oauth(user_id: str = Depends(get_user_id_from_token)):
    """Redirect user to Atlassian OAuth"""
    try:
        scope = "read:jira-work write:jira-work read:jira-user offline_access"
        state = user_id  # Store user_id in state for callback
        
        # CORRECTED URL CONSTRUCTION
        auth_url = (
            f"https://auth.atlassian.com/authorize"
            f"?audience=api.atlassian.com"
            f"&client_id={JIRA_OAUTH_CLIENT_ID}"
            f"&scope={quote(scope)}"  # <-- URL encode this
            f"&redirect_uri={quote(JIRA_OAUTH_REDIRECT_URI)}"  # <-- and this
            f"&state={state}"
            f"&response_type=code"
            f"&prompt=consent"
        )
        
        return {"auth_url": auth_url, "status": "redirect_ready"}
    except Exception as e:
        print(f"Error initiating OAuth: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to initiate OAuth: {str(e)}")

@router.get("/jira/auth/callback")
async def jira_oauth_callback(code: str, state: str, error: Optional[str] = None, request: Request = None):
    """Handle OAuth callback from Atlassian"""
    try:
        # Check for OAuth errors
        if error:
            print(f"OAuth error: {error}")
            frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
            return RedirectResponse(url=f"{frontend_url}/integrations?error={error}")
        
        user_id = state  # Retrieve user_id from state
        
        # Exchange code for tokens
        print(f"Exchanging code for token for user: {user_id}")
        token_data = await JiraClient.exchange_code_for_token(code)
        access_token = token_data["access_token"]
        refresh_token = token_data["refresh_token"]
        expires_in = token_data["expires_in"]
        
        # Get accessible Jira resources
        print("Fetching accessible Jira resources")
        
        #from here 
        # Get accessible Jira resources
        resources = await JiraClient.get_accessible_resources(access_token)
        if not resources:
            raise HTTPException(status_code=400, detail="No Jira sites accessible")

        # Test each site to find one with working Jira Software
        cloud_id = None
        jira_domain = None

        for resource in resources:
            test_cloud_id = resource["id"]
            test_domain = resource["url"]
            
            print(f"Testing site: {test_domain}")
            
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    test_response = await client.get(
                        f"https://api.atlassian.com/ex/jira/{test_cloud_id}/rest/api/3/myself",
                        headers={"Authorization": f"Bearer {access_token}"}
                    )
                    print(f"  Status: {test_response.status_code}")
                    if test_response.status_code == 200:
                        cloud_id = test_cloud_id
                        jira_domain = test_domain
                        print(f"✓ Found working Jira site: {jira_domain}")
                        break
                    else:
                        print(f"  Response: {test_response.text[:200]}")
                        
            except Exception as e:
                print(f"  Error: {e}")
                continue

        if not cloud_id:
            raise HTTPException(status_code=400, detail="No Jira Software site found with API access")
        
        # Store in database
        
        expires_at = datetime.now() + timedelta(seconds=expires_in)
        
        connection_data = {
            "user_id": user_id,
            "integration_type": "jira",
            "jira_domain": jira_domain,
            "cloud_id": cloud_id,  # Store cloud_id
            "access_token": access_token,
            "refresh_token": refresh_token,
            "expires_at": expires_at.isoformat(),
            "status": "active"
        }
        
        result = supabase.table("integration_connections").upsert(
            connection_data, on_conflict="user_id,integration_type"
        ).execute()
        
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to save connection")
        
        print(f"Successfully saved Jira connection for user: {user_id}")

        # Redirect to Jira dashboard
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/jira?jira=success")

    except HTTPException:
        raise
    except Exception as e:
        print(f"OAuth callback error: {e}")
        traceback.print_exc()
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/jira?jira=success")

@router.get("/jira/connection")
async def get_jira_connection(user_id: str = Depends(get_user_id_from_token)):
    """Get user's Jira connection status"""
    
    
    try:
        result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .execute()
    
        if not result.data or len(result.data) == 0:
            return {"connected": False}
        
        connection = result.data[0]
        
        return {
            "connected": True,
            "jira_domain": connection.get("jira_domain"),
            "cloud_id": connection.get("cloud_id"),
            "status": connection.get("status"),
            "created_at": connection.get("created_at")
        }
    except Exception as e:
        print(f"Error checking connection: {e}")
        return {"connected": False}

@router.get("/jira/tasks")
async def get_jira_tasks(all: bool = False,
                         user_id: str = Depends(get_user_id_from_token)):
    """Fetch and cache user's Jira tasks"""


    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Get connection for caching
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .execute()

        if not conn_result.data or len(conn_result.data) == 0:
            raise HTTPException(status_code=404, detail="Jira not connected")

        connection = conn_result.data[0]

        # Fetch tasks with retry on 401
        print(f"Fetching tasks for cloud_id: {client.cloud_id}")
        try:
            tasks_by_project = await client.get_current_user_tasks()
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print("Token expired, refreshing and retrying...")
                try:
                    # WRAP THIS IN A TRY/EXCEPT BLOCK
                    client = await refresh_and_retry()
                    tasks_by_project = await client.get_current_user_tasks()
                except Exception as refresh_error:
                    print(f"Critical: Refresh token is also invalid. User must re-login. Error: {refresh_error}")
                    # Optional: Update DB to set status='disconnected' here
                    raise HTTPException(status_code=401, detail="Jira session expired. Please reconnect Jira.")
            else:
                raise
        
        # Cache tasks in DB
        for project_key, project_data in tasks_by_project.items():
            for task in project_data["tasks"]:
                task_record = {
                    "connection_id": connection["id"],
                    "task_key": task["task_key"],
                    "title": task["title"],
                    "description": task.get("description", ""),
                    "status": task["status"],
                    "project_key": task["project_key"],
                    "project_name": task["project_name"],
                    "due_date": task.get("due_date"),
                    "assignee": task["assignee"],
                    "synced_at": datetime.now().isoformat()
                }
                
                supabase.table("integration_tasks").upsert(
                    task_record, on_conflict="connection_id,task_key"
                ).execute()
        
        print(f"Successfully cached {sum(len(p['tasks']) for p in tasks_by_project.values())} tasks")
        return tasks_by_project
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch tasks: {str(e)}")

@router.post("/jira/tasks/select")
async def select_tasks_for_tracking(
    selection: TaskSelectionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Mark tasks for meeting tracking"""
    
    
    try:
        # Clear previous selections for this user
        supabase.table("tracked_tasks").delete().eq("user_id", user_id).execute()
        
        # Get connection to find task IDs from task_keys
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Jira connection not found")
        
        connection_id = conn_result.data["id"]
        
        # Get task IDs from task_keys
        tasks_result = supabase.table("integration_tasks")\
            .select("id, task_key")\
            .eq("connection_id", connection_id)\
            .in_("task_key", selection.task_keys)\
            .execute()
        
        if not tasks_result.data:
            raise HTTPException(status_code=404, detail="No matching tasks found")
        
        # Add new selections
        tracked_records = []
        for task in tasks_result.data:
            tracked_records.append({
                "user_id": user_id,
                "task_id": task["id"],
                "is_tracked": True
            })
        
        if tracked_records:
            supabase.table("tracked_tasks").insert(tracked_records).execute()
        
        print(f"Selected {len(tracked_records)} tasks for tracking")
        return {
            "message": f"Selected {len(tracked_records)} tasks for tracking",
            "task_count": len(tracked_records)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error selecting tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select tasks: {str(e)}")

@router.get("/jira/selected-tasks")
async def get_selected_tasks(user_id: str = Depends(get_user_id_from_token)):
    """Get tasks selected for tracking"""
    
    
    try:
        result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()
        
        if not result.data:
            return []
        
        return [item["integration_tasks"] for item in result.data]
        
    except Exception as e:
        print(f"Error getting selected tasks: {e}")
        return []

@router.get("/jira/selected-tasks-summary")
async def get_selected_tasks_summary(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked Jira tasks summary - USER ISOLATED"""
    
    
    try:
        # Step 1: Get THIS user's Jira connection ONLY
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .execute()
        
        if not conn_result.data or len(conn_result.data) == 0:
            return {"tasks": [], "selected_count": 0}
        
        connection_id = conn_result.data[0]["id"]
        
        # Step 2: Get tracked tasks ONLY for THIS user's Jira connection
        result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .eq("integration_tasks.connection_id", connection_id)\
            .execute()
        
        tasks = []
        for item in result.data or []:
            task = item["integration_tasks"]
            if task:  # Ensure task exists
                tasks.append({
                    "task_key": task["task_key"],
                    "title": task["title"],
                    "status": task["status"],
                    "project_name": task.get("project_name", "Unknown"),
                    "due_date": task.get("due_date"),
                    "assignee": task.get("assignee", "Unassigned")
                })
        
        print(f"✓ Fetched {len(tasks)} Jira tasks for user {user_id}")
        return {"tasks": tasks, "selected_count": len(tasks)}
        
    except Exception as e:
        print(f"Error getting Jira task summary: {e}")
        import traceback
        traceback.print_exc()
        return {"tasks": [], "selected_count": 0}

@router.get("/jira/debug/config")
async def debug_oauth_config():
    """Debug endpoint - REMOVE IN PRODUCTION"""
    return {
        "client_id": JIRA_OAUTH_CLIENT_ID[:10] + "..." if JIRA_OAUTH_CLIENT_ID else "NOT SET",
        "redirect_uri": JIRA_OAUTH_REDIRECT_URI,
        "client_secret_set": bool(JIRA_OAUTH_CLIENT_SECRET)
    }

@router.delete("/jira/tasks/{task_key}/untrack")
async def untrack_task(task_key: str, user_id: str = Depends(get_user_id_from_token)):
    """Remove a task from tracking"""
    
    
    try:
        # Get connection and task
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Jira connection not found")
        
        connection_id = conn_result.data["id"]
        
        # Get task ID
        task_result = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("task_key", task_key)\
            .single()\
            .execute()
        
        if not task_result.data:
            raise HTTPException(status_code=404, detail="Task not found")
        
        # Delete from tracked_tasks
        supabase.table("tracked_tasks")\
            .delete()\
            .eq("user_id", user_id)\
            .eq("task_id", task_result.data["id"])\
            .execute()
        
        print(f"Untracked task {task_key} for user {user_id}")
        return {"message": f"Task {task_key} removed from tracking"}
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error untracking task: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to untrack task: {str(e)}")


@router.post("/jira/sync-progress")
async def sync_progress_to_jira(user_id: str = Depends(get_user_id_from_token)):
    """Sync meeting progress to Jira as comments - works with or without active meeting"""
    from main import redis_client

    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Get tracked tasks (filter for JIRA tasks only)
        tracked_result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks!inner(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()

        if not tracked_result.data:
            return {"message": "No tasks to sync", "synced_tasks": []}

        # Filter for JIRA tasks only (tasks with project_key containing hyphen like SPIK-2)
        jira_tasks = [
            item for item in tracked_result.data
            if item.get("integration_tasks") and
            "-" in item["integration_tasks"].get("task_key", "") and
            item["integration_tasks"].get("project_key") != "HSTASK"
        ]

        if not jira_tasks:
            return {"message": "No JIRA tasks to sync", "synced_tasks": []}

        # Try to get bot_id for active meeting data (optional)
        bot_id = await redis_client.get(f"user_id:{user_id}")

        sync_results = []

        for item in jira_tasks:
            task = item["integration_tasks"]
            task_key = task["task_key"]

            try:
                achievement_pct = 0
                evidences = []
                ai_summary = None

                # Try to get progress from Redis if there's an active meeting
                if bot_id:
                    progress_key = f"tracked_task_cumulative:{bot_id}:{task_key}"
                    progress_data = await redis_client.get(progress_key)

                    if progress_data:
                        progress = json.loads(progress_data)
                        achievement_pct = progress.get("achievement_percentage", 0)
                        evidences = progress.get("evidences", [])

                # Get AI summary from task metadata if available
                metadata = task.get("metadata") or {}
                if isinstance(metadata, str):
                    import json as json_module
                    metadata = json_module.loads(metadata)
                ai_summary = metadata.get("ai_analysis") if metadata else None

                # ===== BUILD COMPLETE COMMENT =====
                comment_lines = [
                    f"📊 SpikedAI Update - {datetime.now().strftime('%Y-%m-%d %H:%M')}",
                    "",
                    f"**Task:** {task['title']}",
                    ""
                ]

                # Add AI Summary if available
                if ai_summary:
                    comment_lines.append("**AI Analysis:**")
                    comment_lines.append(ai_summary)
                    comment_lines.append("")

                # Add meeting progress if available
                if bot_id and (achievement_pct > 0 or evidences):
                    comment_lines.append(f"**Meeting Progress:** {achievement_pct:.0f}%")
                    comment_lines.append(f"**Evidence Count:** {len(evidences)}")
                    comment_lines.append("")

                    # Add status
                    if achievement_pct >= 80:
                        status = "Completed"
                    elif achievement_pct >= 40:
                        status = "Discussed"
                    elif achievement_pct >= 20:
                        status = "Mentioned"
                    else:
                        status = "Not Discussed"

                    comment_lines.append(f"**Status:** {status}")
                    comment_lines.append("")

                    # Add evidence points if available
                    if evidences:
                        comment_lines.append("**Key Discussion Points:**")
                        for i, evidence in enumerate(evidences, 1):
                            speaker = evidence.get("primary_speaker", "Unknown")
                            text = evidence.get("text", "").strip()
                            comment_lines.append(f"{i}. {speaker}: {text}")
                        comment_lines.append("")
                elif not ai_summary:
                    # If no AI summary and no meeting data, provide generic update
                    comment_lines.append("Task tracked in SpikedAI. Updates will be synced here.")
                    comment_lines.append("")

                comment_lines.append(f"_Synced at {datetime.now().strftime('%I:%M %p')}_")

                comment_text = "\n".join(comment_lines)

                # Post to Jira with retry on 401
                try:
                    await client.post_comment(task_key, comment_text)
                except httpx.HTTPStatusError as e:
                    if e.response.status_code == 401:
                        print(f"Token expired while syncing {task_key}, refreshing...")
                        client = await refresh_and_retry()
                        await client.post_comment(task_key, comment_text)
                    else:
                        raise

                sync_results.append({
                    "task_key": task_key,
                    "title": task['title'],
                    "status": "success",
                    "achievement": f"{achievement_pct:.0f}%" if achievement_pct > 0 else "N/A",
                    "evidence_count": len(evidences) if evidences else 0
                })

            except Exception as e:
                print(f"Error syncing task {task_key}: {e}")
                traceback.print_exc()
                sync_results.append({
                    "task_key": task_key,
                    "status": "failed",
                    "error": str(e)
                })
        
        return {
            "message": f"Synced {len(sync_results)} tasks",
            "synced_tasks": sync_results
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing progress: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync progress: {str(e)}")

@router.get("/jira/tasks/{task_key}/subtasks")
async def get_jira_task_subtasks(task_key: str, user_id: str = Depends(get_user_id_from_token)):
    """Fetch subtasks for a given Jira task"""


    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Fetch subtasks with retry on 401
        try:
            subtasks = await client.get_subtasks_for_task(task_key)
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print("Token expired while fetching subtasks, refreshing...")
                client = await refresh_and_retry()
                subtasks = await client.get_subtasks_for_task(task_key)
            else:
                raise

        return {"subtasks": subtasks}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching subtasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch subtasks: {str(e)}")

@router.post("/jira/projects/{project_key}/tasks/create")
async def create_jira_task(
    project_key: str,
    task_data: TaskCreateRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create a new task in a Jira project"""
    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Create the issue with retry on 401
        try:
            result = await client.create_issue(
                project_key=project_key,
                summary=task_data.title,
                description=task_data.description,
                issue_type="Task",
                priority=task_data.priority
            )
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print("Token expired while creating task, refreshing...")
                client = await refresh_and_retry()
                result = await client.create_issue(
                    project_key=project_key,
                    summary=task_data.title,
                    description=task_data.description,
                    issue_type="Task",
                    priority=task_data.priority
                )
            else:
                raise

        return {
            "message": "Task created successfully",
            "task_key": result.get("key"),
            "task_id": result.get("id"),
            "url": result.get("self")
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating task: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create task: {str(e)}")

@router.post("/jira/projects/{project_key}/tasks/create-batch")
async def create_jira_tasks_batch(
    project_key: str,
    request: TaskCreateBatchRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create multiple tasks in a Jira project and automatically track them"""
    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Get connection info
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .single()\
            .execute()

        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Jira connection not found")

        connection_id = conn_result.data["id"]

        # Verify user has access to this project
        try:
            projects = await client.get_projects()
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print("Token expired while fetching projects, refreshing...")
                client = await refresh_and_retry()
                projects = await client.get_projects()
            else:
                raise

        project_exists = any(p["key"] == project_key for p in projects)
        if not project_exists:
            raise HTTPException(status_code=403, detail="Project not found or access denied")

        # Create tasks
        created_tasks = []
        failed_tasks = []

        for task_data in request.tasks:
            try:
                # Create the issue
                try:
                    result = await client.create_issue(
                        project_key=project_key,
                        summary=task_data.title,
                        description=task_data.description or "",
                        issue_type="Task",
                        priority=task_data.priority or "Medium"
                    )
                except httpx.HTTPStatusError as e:
                    if e.response.status_code == 401:
                        print("Token expired while creating task, refreshing...")
                        client = await refresh_and_retry()
                        result = await client.create_issue(
                            project_key=project_key,
                            summary=task_data.title,
                            description=task_data.description or "",
                            issue_type="Task",
                            priority=task_data.priority or "Medium"
                        )
                    else:
                        raise

                task_key = result.get("key")
                task_id = result.get("id")

                # Auto-track this task in the database
                now = datetime.now().isoformat()
                tracking_data = {
                    "connection_id": connection_id,
                    "task_key": task_key,
                    "task_id": task_id,
                    "title": task_data.title,
                    "project_key": project_key,
                    "status": "To Do",
                    "priority": task_data.priority or "Medium",
                    "assignee": task_data.assignee if hasattr(task_data, 'assignee') else None,
                    "created_at": now,
                    "updated_at": now,
                    "metadata": {
                        "auto_tracked": True,
                        "created_from_ai": True
                    }
                }

                supabase.table("integration_tasks").insert(tracking_data).execute()

                created_tasks.append({
                    "task_key": task_key,
                    "task_id": task_id,
                    "title": task_data.title,
                    "url": result.get("self")
                })

            except Exception as e:
                print(f"Error creating task '{task_data.title}': {e}")
                failed_tasks.append({
                    "title": task_data.title,
                    "error": str(e)
                })

        return {
            "message": f"Created {len(created_tasks)} of {len(request.tasks)} tasks",
            "created_tasks": created_tasks,
            "failed_tasks": failed_tasks,
            "success_count": len(created_tasks),
            "failure_count": len(failed_tasks)
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create tasks: {str(e)}")

@router.post("/jira/tasks/{task_key}/sync")
async def sync_single_jira_task(task_key: str, user_id: str = Depends(get_user_id_from_token)):
    """Sync a single Jira task's progress to Jira as a comment"""
    from main import redis_client

    try:
        # Get Jira client with automatic token refresh
        client, refresh_and_retry = await get_jira_client_with_refresh(user_id)

        # Get connection for task lookup
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .single()\
            .execute()

        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Jira connection not found")

        connection_id = conn_result.data["id"]

        # Get the task from DB to verify it's tracked
        task_result = supabase.table("integration_tasks")\
            .select("*")\
            .eq("connection_id", connection_id)\
            .eq("task_key", task_key)\
            .single()\
            .execute()

        if not task_result.data:
            raise HTTPException(status_code=404, detail="Task not found in tracked tasks")

        task = task_result.data

        # Get bot_id to fetch progress from Redis
        bot_id = await redis_client.get(f"user_id:{user_id}")

        if not bot_id:
            raise HTTPException(status_code=400, detail="No active meeting session found")

        # Get progress from Redis
        progress_key = f"tracked_task_cumulative:{bot_id}:{task_key}"
        progress_data = await redis_client.get(progress_key)

        if not progress_data:
            raise HTTPException(status_code=404, detail="No progress data found for this task")

        progress = json.loads(progress_data)
        achievement_pct = progress.get("achievement_percentage", 0)
        evidences = progress.get("evidences", [])

        # Build comment
        comment_lines = [
            f"📊 Meeting Progress Update - {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            "",
            f"✅ Achievement: {achievement_pct:.0f}%",
            f"📝 Evidence Count: {len(evidences)}",
            ""
        ]

        # Add status
        if achievement_pct >= 80:
            status = "Completed"
        elif achievement_pct >= 40:
            status = "Discussed"
        elif achievement_pct >= 20:
            status = "Mentioned"
        else:
            status = "Not Discussed"

        comment_lines.append(f"**Status:** {status}")
        comment_lines.append("")

        # Build analysis summary
        if evidences:
            if achievement_pct >= 80:
                analysis_intro = f"The task '{task['title']}' ({task_key}) was extensively discussed in the meeting."
            elif achievement_pct >= 40:
                analysis_intro = f"The task '{task['title']}' ({task_key}) was discussed in the meeting."
            elif achievement_pct >= 20:
                analysis_intro = f"The task '{task['title']}' ({task_key}) was mentioned in the meeting."
            else:
                analysis_intro = f"The task '{task['title']}' ({task_key}) was briefly referenced."

            # Extract key points
            key_mentions = []
            for evidence in evidences[:3]:
                speaker = evidence.get("primary_speaker", "Unknown")
                text = evidence.get("text", "").strip()
                key_mentions.append(f"{speaker} mentioned that {text}")

            analysis_summary = analysis_intro + " " + " ".join(key_mentions)

            if len(evidences) > 3:
                analysis_summary += f" Additional discussion points were also captured ({len(evidences) - 3} more items)."

            comment_lines.append(f"**Analysis:** {analysis_summary}")
            comment_lines.append("")

        # Add ALL evidence points
        if evidences:
            comment_lines.append("**Key Discussion Points:**")
            for i, evidence in enumerate(evidences, 1):
                speaker = evidence.get("primary_speaker", "Unknown")
                text = evidence.get("text", "").strip()
                comment_lines.append(f"{i}. {speaker}: {text}")

            comment_lines.append("")

        comment_lines.append(f"_Generated at {datetime.now().strftime('%I:%M %p')}_")

        comment_text = "\n".join(comment_lines)

        # Post to Jira with retry on 401
        try:
            await client.post_comment(task_key, comment_text)
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print(f"Token expired while syncing task {task_key}, refreshing...")
                client = await refresh_and_retry()
                await client.post_comment(task_key, comment_text)
            else:
                raise

        return {
            "message": f"Successfully synced task {task_key} to Jira",
            "task_key": task_key,
            "status": "success",
            "achievement": f"{achievement_pct:.0f}%",
            "evidence_count": len(evidences)
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing single task: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync task: {str(e)}")

# Hubspot Routes

@router.get("/hubspot/auth/initiate")
async def initiate_hubspot_oauth(user_id: str = Depends(get_user_id_from_token)):
    """Redirect user to HubSpot OAuth"""
    try:
        # HubSpot OAuth scopes for deals and contacts
        scopes = [
            "crm.objects.deals.read",
            "crm.objects.deals.write",
            "crm.objects.contacts.read",
            "crm.objects.contacts.write",  # Added
            "crm.objects.companies.read",  # Added (Tasks often require this visibility)
            "crm.schemas.deals.read",
            "crm.objects.owners.read",
            "crm.objects.companies.write"
        ]
        scope = " ".join(scopes)
        state = user_id  # Store user_id in state for callback
        
        auth_url = (
            f"https://app.hubspot.com/oauth/authorize"
            f"?client_id={HUBSPOT_CLIENT_ID}"
            f"&redirect_uri={quote(HUBSPOT_REDIRECT_URI)}"
            f"&scope={quote(scope)}"
            f"&state={state}"
        )
        
        return {"auth_url": auth_url, "status": "redirect_ready"}
    except Exception as e:
        print(f"Error initiating HubSpot OAuth: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to initiate OAuth: {str(e)}")

@router.get("/hubspot/auth/callback")
async def hubspot_oauth_callback(code: str, state: str, error: Optional[str] = None):
    """Handle OAuth callback from HubSpot"""
    try:
        if error:
            print(f"HubSpot OAuth error: {error}")
            frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
            return RedirectResponse(url=f"{frontend_url}/integrations/hubspot?error={error}")
        
        user_id = state
        
        # Exchange code for tokens
        print(f"Exchanging code for token for user: {user_id}")
        token_data = await HubSpotClient.exchange_code_for_token(code)
        access_token = token_data["access_token"]
        refresh_token = token_data["refresh_token"]
        expires_in = token_data["expires_in"]
        
        # Get account info (portal_id)
        print("Fetching HubSpot account info")
        account_info = await HubSpotClient.get_account_info(access_token)
        portal_id = str(account_info.get("hub_id"))
        
        if not portal_id:
            raise HTTPException(status_code=400, detail="Could not retrieve portal ID")
        
        # Store in database
        
        expires_at = datetime.now() + timedelta(seconds=expires_in)
        
        connection_data = {
            "user_id": user_id,
            "integration_type": "hubspot",
            "portal_id": portal_id,
            "access_token": access_token,
            "refresh_token": refresh_token,
            "expires_at": expires_at.isoformat(),
            "status": "active"
        }
        
        result = supabase.table("integration_connections").upsert(
            connection_data, on_conflict="user_id,integration_type"
        ).execute()
        
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to save connection")
        
        print(f"Successfully saved HubSpot connection for user: {user_id}")
        
        # Redirect to HubSpot dashboard
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/hubspot?connected=true")   
    except HTTPException:
        raise
    except Exception as e:
        print(f"HubSpot OAuth callback error: {e}")
        traceback.print_exc()
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/hubspot?error=connection_failed")

@router.get("/hubspot/connection")
async def get_hubspot_connection(user_id: str = Depends(get_user_id_from_token)):
    """Get user's HubSpot connection status"""
    
    
    try:
        result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .execute()
        
        if not result.data or len(result.data) == 0:
            return {"connected": False}
        
        connection = result.data[0]
        
        return {
            "connected": True,
            "portal_id": connection.get("portal_id"),
            "status": connection.get("status"),
            "created_at": connection.get("created_at")
        }
    except Exception as e:
        print(f"Error checking HubSpot connection: {e}")
        return {"connected": False}

@router.get("/hubspot/deals")
async def get_hubspot_deals(user_id: str = Depends(get_user_id_from_token)):
    """Fetch all deals for the user"""
    
    
    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection = conn_result.data
        access_token = connection["access_token"]
        
        # Fetch deals from HubSpot
        client = HubSpotClient(access_token)
        deals_by_pipeline = await client.get_current_user_deals()
        
        return deals_by_pipeline
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching HubSpot deals: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch deals: {str(e)}")

@router.post("/hubspot/deals/select")
async def select_deals_for_tracking(
    request: DealSelectionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Save selected deals for tracking during meetings"""
    
    
    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("id, access_token")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection_id = conn_result.data["id"]
        access_token = conn_result.data["access_token"]
        
        # Clear all previously tracked deals for this connection
        # This ensures we don't accumulate old deals
        existing_deals = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("project_name", "HubSpot Deal")\
            .execute()
        
        if existing_deals.data:
            deal_ids = [d["id"] for d in existing_deals.data]
            supabase.table("tracked_tasks")\
                .delete()\
                .eq("user_id", user_id)\
                .in_("task_id", deal_ids)\
                .execute()
        
        # Fetch full deal details from HubSpot
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }
        
        saved_deals = []
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            for deal_id in request.deal_ids:
                # Get deal details including NEW properties
                response = await http_client.get(
                    f"https://api.hubapi.com/crm/v3/objects/deals/{deal_id}",
                    headers=headers,
                    params={
                        "properties": "dealname,dealstage,amount,closedate,pipeline,hubspot_owner_id,hs_priority"
                    }
                )
                response.raise_for_status()
                deal_data = response.json()
                properties = deal_data.get("properties", {})
                
                # Store in integration_tasks table
                # We store the priority and owner info in the generic fields if needed, 
                # but primarily we rely on the task_key (deal_id) to fetch fresh data later.
                deal_record = {
                    "connection_id": connection_id,
                    "task_key": deal_id,
                    "title": properties.get("dealname", "Untitled Deal"),
                    "description": f"Stage: {properties.get('dealstage', 'Unknown')}", # Can store more metadata here if needed
                    "status": properties.get("dealstage", "Unknown"),
                    "project_key": properties.get("pipeline", "default"),
                    "project_name": "HubSpot Deal",
                    "due_date": properties.get("closedate"),
                    "assignee": user_id
                }
                
                # Upsert deal
                deal_result = supabase.table("integration_tasks").upsert(
                    deal_record, on_conflict="connection_id,task_key"
                ).execute()
                
                if deal_result.data:
                    deal_db_id = deal_result.data[0]["id"]
                    
                    # Add to tracked_tasks
                    tracked_record = {
                        "user_id": user_id,
                        "task_id": deal_db_id,
                        "is_tracked": True
                    }
                    
                    supabase.table("tracked_tasks").upsert(
                        tracked_record, on_conflict="user_id,task_id"
                    ).execute()
                    
                    saved_deals.append(deal_id)
        
        return {
            "message": f"Successfully selected {len(saved_deals)} deals for tracking",
            "deal_ids": saved_deals
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error selecting deals: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select deals: {str(e)}")

@router.delete("/hubspot/deals/{deal_id}/untrack")
async def untrack_deal(deal_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Remove a deal from tracking"""
    
    
    try:
        # Get connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection_id = conn_result.data["id"]
        
        # Get deal DB ID
        deal_result = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("task_key", deal_id)\
            .single()\
            .execute()
        
        if not deal_result.data:
            raise HTTPException(status_code=404, detail="Deal not found")
        
        # Delete from tracked_tasks
        supabase.table("tracked_tasks")\
            .delete()\
            .eq("user_id", user_id)\
            .eq("task_id", deal_result.data["id"])\
            .execute()
        
        return {"message": f"Deal {deal_id} removed from tracking"}
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error untracking deal: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to untrack deal: {str(e)}")

# (in integrations.py)
@router.post("/hubspot/sync-progress")
async def sync_progress_to_hubspot(
    sync_request: HubSpotSyncRequest, 
    user_id: str = Depends(get_user_id_from_token)
):
    """Sync meeting MEDPIC analysis AND Task updates to HubSpot"""
    
    
    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection = conn_result.data
        access_token = connection["access_token"]
        
        if not sync_request.deals and not sync_request.tasks:
            return {"message": "No deals or tasks to sync", "synced_items": []}
            
        sync_results = []
        client = HubSpotClient(access_token)
        
        # 1. SYNC DEALS
        for deal_data in sync_request.deals:
            deal_id = deal_data.deal_id
            deal_name = deal_data.deal_name
            summary_text = deal_data.ai_summary
            achievement_pct = deal_data.achievement_percentage

            try:
                # If no summary was provided, use a default message
                if not summary_text or summary_text == 'Generating MEDPIC analysis...':
                    summary_text = "No AI summary was generated for this deal."

                # Prepare HTML content (safe from f-string backslash errors)
                summary_html = summary_text.replace("\n", "<br>").replace(chr(13), '').replace(r'\\n', '<br>')

                # Build the Note
                note_lines = [
                    f"<h2>📊 SpikedAI Updates</h2>",
                    f"<p><strong>Deal:</strong> {deal_name}</p>",
                    f"<p><strong>MEDPIC Achievement:</strong> {achievement_pct:.0f}%</p>",
                    "<hr>",
                    "<h3>AI Summary Note</h3>",
                    f"<p>{summary_html}</p>", 
                    "<hr>",
                    f"<p><small><em>Automatically generated by SpikedAI at {datetime.now().strftime('%I:%M %p')}</em></small></p>"
                ]
                
                note_html = "\n".join(note_lines)
                
                # Create note in HubSpot
                print(f"Syncing Deal {deal_id}...")
                try:
                    result = await client.create_engagement_note(deal_id, note_html)
                except httpx.HTTPStatusError as e:
                    # Handle expired token
                    if e.response.status_code == 401:
                        # ... (Token refresh logic is handled here in your full file, 
                        # but for brevity, assume the client helper handles 401 or we catch it here)
                        # If you implemented the refresh logic in previous steps, keep it here.
                        # For now, we'll raise to keep this snippet clean and focused on logic.
                        raise 

                sync_results.append({
                    "id": deal_id,
                    "name": deal_name,
                    "type": "deal",
                    "status": "success",
                    "note_id": result.get("id")
                })
                    
            except Exception as e:
                print(f"Error syncing deal {deal_id}: {e}")
                sync_results.append({
                    "id": deal_id,
                    "name": deal_name,
                    "type": "deal",
                    "status": "failed",
                    "error": str(e)
                })

        # 2. SYNC TASKS
        for task_data in sync_request.tasks:
            try:
                print(f"Syncing Task {task_data.task_id}...")
                
                # Format the Note for the Task
                # Prepare HTML content first
                # AFTER (Plain text):
                task_description_text = (
                    f"SpikedAI Updates\n"
                    
                    
                    f"{task_data.ai_summary}\n\n"
                    f"--- Synced at {datetime.now().strftime('%Y-%m-%d %I:%M %p')} ---"
                )

                # Send to HubSpot using the new method we added to HubSpotClient
                print(f"Updating description for Task {task_data.task_id}...")
                await client.update_task_description(task_data.task_id, task_description_text)
                

                
                sync_results.append({
                    "id": task_data.task_id,
                    "name": task_data.task_title,
                    "type": "task",
                    "status": "success"
                })
                
            except Exception as e:
                print(f"Error syncing task {task_data.task_id}: {e}")
                sync_results.append({
                    "id": task_data.task_id,
                    "name": task_data.task_title,
                    "type": "task",
                    "status": "failed",
                    "error": str(e)
                })

        return {
            "message": f"Sync complete. Processed {len(sync_results)} items.",
            "synced_items": sync_results
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing to HubSpot: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync progress: {str(e)}")

@router.get("/hubspot/deals/tracked")
async def get_tracked_deals_summary(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked HubSpot deals summary with FRESH data from HubSpot"""
    
    
    try:
        # Step 1: Get THIS user's HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("id, access_token")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .execute()
        
        if not conn_result.data or len(conn_result.data) == 0:
            return {"deals": [], "count": 0}
        
        connection_data = conn_result.data[0]
        connection_id = connection_data["id"]
        access_token = connection_data["access_token"]
        
        # Step 2: Get tracked deal IDs from DB
        # We join tracked_tasks -> integration_tasks to get the 'task_key' (which is the deal_id)
        result = supabase.table("tracked_tasks")\
            .select("integration_tasks!fk_tracked_tasks_integration_tasks(task_key)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .eq("integration_tasks.connection_id", connection_id)\
            .eq("integration_tasks.project_name", "HubSpot Deal")\
            .execute()
        
        tracked_ids = set()
        for item in result.data or []:
            if item.get("integration_tasks"):
                tracked_ids.add(item["integration_tasks"]["task_key"])
        
        if not tracked_ids:
            return {"deals": [], "count": 0}

        # Step 3: Fetch FRESH data from HubSpot using the Client
        # This ensures we get the latest Stage, Amount, Owner Name, and Priority
        client = HubSpotClient(access_token)
        
        # We fetch all user deals (which now includes owner name resolution)
        # and filter them in memory. This is efficient enough for typical deal counts.
        all_deals_map = await client.get_current_user_deals()
        
        tracked_deals_data = []
        for pipeline_data in all_deals_map.values():
            for deal in pipeline_data["deals"]:
                if deal["deal_id"] in tracked_ids:
                    # Construct the deal object matching the frontend expectations
                    tracked_deals_data.append({
                        "deal_id": deal["deal_id"],
                        "deal_name": deal["deal_name"],
                        "stage": deal["stage"],
                        "amount": deal["amount"],
                        "pipeline": deal["pipeline_name"],
                        "close_date": deal["close_date"],
                        "owner_name": deal.get("owner_name", "Unassigned"), # New Field
                        "priority": deal.get("priority", "Low"),            # New Field
                        "metadata": { 
                            # Adding metadata wrapper if frontend expects it for amount/close_date
                            "amount": deal["amount"],
                            "close_date": deal["close_date"]
                        }
                    })
        
        print(f"✓ Fetched {len(tracked_deals_data)} fresh HubSpot deals for user {user_id}")
        return {"deals": tracked_deals_data, "count": len(tracked_deals_data)}
        
    except Exception as e:
        print(f"Error fetching tracked deals: {e}")
        traceback.print_exc()
        return {"deals": [], "count": 0}

@router.get("/goals/all")
async def get_all_tracked_goals(user_id: str = Depends(get_user_id_from_token)):
    """Get ALL tracked goals (Jira + HubSpot) - UNIFIED ENDPOINT"""
    
    
    try:
        all_goals = []
        
        # Get Jira connection
        jira_conn = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .execute()
        
        if jira_conn.data and len(jira_conn.data) > 0:
            jira_connection_id = jira_conn.data[0]["id"]
            
            # Get Jira tasks
            jira_result = supabase.table("tracked_tasks")\
                .select("*, integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
                .eq("user_id", user_id)\
                .eq("is_tracked", True)\
                .eq("integration_tasks.connection_id", jira_connection_id)\
                .execute()
            
            for item in jira_result.data or []:
                task = item["integration_tasks"]
                if task:
                    all_goals.append({
                        "id": task["task_key"],
                        "title": task["title"],
                        "status": task["status"],
                        "type": "jira",
                        "icon": "📋",
                        "metadata": {
                            "project": task.get("project_name", "Unknown"),
                            "due_date": task.get("due_date"),
                            "assignee": task.get("assignee", "Unassigned")
                        }
                    })
        
        # Get HubSpot connection
        hubspot_conn = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .execute()
        
        if hubspot_conn.data and len(hubspot_conn.data) > 0:
            hubspot_connection_id = hubspot_conn.data[0]["id"]
            
            # Get HubSpot deals
            hubspot_result = supabase.table("tracked_tasks")\
                .select("*, integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
                .eq("user_id", user_id)\
                .eq("is_tracked", True)\
                .eq("integration_tasks.connection_id", hubspot_connection_id)\
                .execute()
            
            for item in hubspot_result.data or []:
                task = item["integration_tasks"]
                if task:
                    all_goals.append({
                        "id": task["task_key"],
                        "title": task["title"],
                        "status": task["status"],
                        "type": "hubspot",
                        "icon": "💼",
                        "metadata": {
                            "amount": task.get("description", "$0"),
                            "pipeline": task.get("project_name", "Default"),
                            "close_date": task.get("due_date")
                        }
                    })
        
        print(f"✓ Fetched {len(all_goals)} total goals for user {user_id}")
        return {
            "goals": all_goals,
            "total_count": len(all_goals),
            "jira_count": sum(1 for g in all_goals if g["type"] == "jira"),
            "hubspot_count": sum(1 for g in all_goals if g["type"] == "hubspot")
        }
        
    except Exception as e:
        print(f"Error fetching all goals: {e}")
        import traceback
        traceback.print_exc()
        return {"goals": [], "total_count": 0, "jira_count": 0, "hubspot_count": 0}

@router.get("/hubspot/tasks/tracked")
async def get_tracked_hubspot_tasks_summary(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked HubSpot TASKS summary"""

    
    try:
        # Step 1: Get THIS user's HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .execute()
        
        if not conn_result.data:
            return {"tasks": [], "count": 0}
        
        connection_id = conn_result.data[0]["id"]
        
        # Step 2: Get tracked tasks linked to this connection
        result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .eq("integration_tasks.connection_id", connection_id)\
            .execute()
        
        tasks = []
        for item in result.data or []:
            task = item["integration_tasks"]
            if task and task.get("project_key") == "HSTASK": # Ensure it's a task, not a deal
                tasks.append({
                    "task_key": task["task_key"], # This matches the ID from HubSpot
                    "title": task["title"],
                    "status": task["status"]
                })
        
        return {"tasks": tasks, "count": len(tasks)}
        
    except Exception as e:
        print(f"Error fetching tracked HubSpot tasks: {e}")
        return {"tasks": [], "count": 0}
        
@router.get("/jira/tasks/tracked")
async def get_tracked_jira_tasks_summary(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked Jira tasks summary with FRESH data from Jira - USER ISOLATED"""
    

    try:
        # Step 1: Get THIS user's Jira connection with credentials
        conn_result = supabase.table("integration_connections")\
            .select("id, access_token, cloud_id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "jira")\
            .execute()

        if not conn_result.data or len(conn_result.data) == 0:
            return {"tasks": [], "count": 0}

        connection_data = conn_result.data[0]
        connection_id = connection_data["id"]
        access_token = connection_data["access_token"]
        cloud_id = connection_data.get("cloud_id")

        if not cloud_id:
            # Fallback to DB data if cloud_id is missing
            print("Warning: cloud_id missing, falling back to DB data")
            result = supabase.table("tracked_tasks")\
                .select("*, integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
                .eq("user_id", user_id)\
                .eq("is_tracked", True)\
                .eq("integration_tasks.connection_id", connection_id)\
                .execute()

            tasks = []
            for item in result.data or []:
                task = item["integration_tasks"]
                if task:
                    tasks.append({
                        "task_key": task["task_key"],
                        "title": task["title"],
                        "status": task["status"],
                        "description": task.get("description"),
                        "project_key": task.get("project_key", ""),
                        "project_name": task.get("project_name", "Unknown"),
                        "due_date": task.get("due_date"),
                        "assignee": task.get("assignee", "Unassigned"),
                        "priority": task.get("priority", "Medium")
                    })
            return {"tasks": tasks, "count": len(tasks)}

        # Step 2: Get tracked task keys from DB
        result = supabase.table("tracked_tasks")\
            .select("integration_tasks!fk_tracked_tasks_integration_tasks(task_key, title)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .eq("integration_tasks.connection_id", connection_id)\
            .execute()

        tracked_keys = set()
        task_titles = {}  # Cache titles for reference
        for item in result.data or []:
            if item.get("integration_tasks"):
                task_key = item["integration_tasks"]["task_key"]
                tracked_keys.add(task_key)
                task_titles[task_key] = item["integration_tasks"]["title"]

        if not tracked_keys:
            return {"tasks": [], "count": 0}

        # Step 3: Fetch FRESH data from Jira using the Client with token refresh
        client = JiraClient(access_token, cloud_id)

        # Fetch current user's tasks grouped by project with retry on 401
        try:
            all_tasks_map = await client.get_current_user_tasks()
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                print("Token expired while fetching tracked tasks, refreshing...")
                # Refresh token
                token_data = await JiraClient.refresh_access_token(connection_data["refresh_token"])
                new_access_token = token_data["access_token"]
                new_refresh_token = token_data.get("refresh_token", connection_data["refresh_token"])
                expires_in = token_data.get("expires_in", 3600)

                # Update DB
                supabase.table("integration_connections")\
                    .update({
                        "access_token": new_access_token,
                        "refresh_token": new_refresh_token,
                        "expires_at": (datetime.now() + timedelta(seconds=expires_in)).isoformat()
                    })\
                    .eq("id", connection_id)\
                    .execute()

                # Retry with new token
                client = JiraClient(new_access_token, cloud_id)
                all_tasks_map = await client.get_current_user_tasks()
            else:
                raise

        # Filter for only tracked tasks and include fresh data
        tracked_tasks_data = []
        for project_data in all_tasks_map.values():
            for task in project_data["tasks"]:
                if task["task_key"] in tracked_keys:
                    # Include subtasks if they exist
                    subtasks = task.get("subtasks", [])

                    tracked_tasks_data.append({
                        "task_key": task["task_key"],
                        "title": task["title"],
                        "status": task["status"],
                        "description": task.get("description", ""),
                        "project_key": task["project_key"],
                        "project_name": task["project_name"],
                        "due_date": task.get("due_date"),
                        "assignee": task.get("assignee", "Unassigned"),
                        "priority": task.get("priority", "Medium"),
                        "subtasks": subtasks  # Include subtasks
                    })

        print(f"✓ Fetched {len(tracked_tasks_data)} fresh Jira tasks for user {user_id}")
        return {"tasks": tracked_tasks_data, "count": len(tracked_tasks_data)}

    except Exception as e:
        print(f"Error fetching tracked Jira tasks: {e}")
        import traceback
        traceback.print_exc()
        return {"tasks": [], "count": 0}

# (in integrations.py)

# 1. Endpoint to fetch tasks for a specific deal
@router.get("/hubspot/deals/{deal_id}/tasks")
async def get_hubspot_deal_tasks(
    deal_id: str, 
    user_id: str = Depends(get_user_id_from_token)
):
    """Fetch tasks associated with a specific HubSpot deal"""
    
    
    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
            
        client = HubSpotClient(conn_result.data["access_token"])
        tasks = await client.get_tasks_associated_with_deal(deal_id)
        
        return {"tasks": tasks}
        
    except Exception as e:
        print(f"Error fetching deal tasks: {e}")
        return {"tasks": []}

# Endpoint to fetch tasks for a specific Salesforce opportunity
@router.get("/salesforce/opportunities/{opportunity_id}/tasks")
async def get_salesforce_opportunity_tasks(
    opportunity_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Fetch tasks associated with a specific Salesforce opportunity"""
    from salesforce_client import SalesforceClient
    
    try:
        # Get Salesforce connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()
        
        if not conn_result.data and token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        elif not conn_result.data:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")
        else:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")
        
        client = SalesforceClient(access_token, instance_url)
        tasks = await client.get_tasks_for_opportunity(opportunity_id)
        
        return {"tasks": tasks}
        
    except Exception as e:
        print(f"Error fetching opportunity tasks: {e}")
        return {"tasks": []}

# 2. Endpoint to SELECT (Track) a specific HubSpot task
@router.post("/hubspot/tasks/select")
async def select_hubspot_task_for_tracking(
    task_data: Dict, # Expects { "task_id": "...", "title": "...", "deal_id": "...", ... }
    user_id: str = Depends(get_user_id_from_token)
):
    """Add a HubSpot task to the tracking list"""
    
    
    try:
        # Get connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
            
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection_id = conn_result.data["id"]
        
        # 1. Save to integration_tasks table (We reuse this table for HubSpot tasks too)
        # We prefix the project_key with 'HSTASK' to distinguish it easily in UI if needed
        task_record = {
            "connection_id": connection_id,
            "task_key": task_data["task_id"], 
            "title": task_data["title"],
            "description": task_data.get("description", ""),
            "status": task_data.get("status", "OPEN"),
            "project_key": "HSTASK", 
            "project_name": "HubSpot CRM", 
            "due_date": task_data.get("due_date"),
            "assignee": user_id
        }
        
        # Upsert task
        task_db_result = supabase.table("integration_tasks").upsert(
            task_record, on_conflict="connection_id,task_key"
        ).execute()
        
        if task_db_result.data:
            db_id = task_db_result.data[0]["id"]
            
            # 2. Add to tracked_tasks
            tracked_record = {
                "user_id": user_id,
                "task_id": db_id,
                "is_tracked": True
            }
            
            supabase.table("tracked_tasks").upsert(
                tracked_record, on_conflict="user_id,task_id"
            ).execute()
            
            return {"message": "Task selected for tracking", "status": "success"}
            
    except Exception as e:
        print(f"Error selecting HubSpot task: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/hubspot/tasks/select-batch")
async def select_hubspot_tasks_batch(
    request: HubSpotTaskBatchRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Batch select multiple HubSpot tasks for tracking"""
    
    
    try:
        # Get connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
            
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection_id = conn_result.data["id"]
        
        # ADD THIS: Clear all previously tracked HubSpot tasks for this connection
        # This ensures we don't accumulate old tasks
        existing_tasks = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("project_key", "HSTASK")\
            .execute()
        
        if existing_tasks.data:
            task_ids = [t["id"] for t in existing_tasks.data]
            supabase.table("tracked_tasks")\
                .delete()\
                .eq("user_id", user_id)\
                .in_("task_id", task_ids)\
                .execute()
        
        saved_count = 0
        
        for task_data in request.tasks:
            # Upsert integration_task
            task_record = {
                "connection_id": connection_id,
                "task_key": task_data["task_id"], 
                "title": task_data["title"],
                "description": task_data.get("description", ""),
                "status": task_data.get("status", "OPEN"),
                "project_key": "HSTASK", 
                "project_name": "HubSpot CRM", 
                "due_date": task_data.get("due_date"),
                "assignee": user_id 
            }
            
            task_db_result = supabase.table("integration_tasks").upsert(
                task_record, on_conflict="connection_id,task_key"
            ).execute()
            
            if task_db_result.data:
                db_id = task_db_result.data[0]["id"]
                # Upsert tracked_task
                supabase.table("tracked_tasks").upsert(
                    {
                        "user_id": user_id,
                        "task_id": db_id,
                        "is_tracked": True
                    }, on_conflict="user_id,task_id"
                ).execute()
                saved_count += 1
                
        return {"message": f"Successfully tracked {saved_count} tasks", "count": saved_count}
            
    except Exception as e:
        print(f"Error batch selecting HubSpot tasks: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/hubspot/tasks/{task_id}/untrack")
async def untrack_hubspot_task(task_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Remove a HubSpot task from tracking"""
    
    
    try:
        # Get connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")
        
        connection_id = conn_result.data["id"]
        
        # Get task DB ID
        task_result = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("task_key", task_id)\
            .single()\
            .execute()
        
        if not task_result.data:
            raise HTTPException(status_code=404, detail="Task not found")
        
        task_db_id = task_result.data["id"]
        
        # Remove from tracked_tasks
        supabase.table("tracked_tasks")\
            .delete()\
            .eq("user_id", user_id)\
            .eq("task_id", task_db_id)\
            .execute()
        
        return {"message": "Task untracked successfully"}
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error untracking task: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/hubspot/deals/{deal_id}/tasks/create-batch")
async def create_tasks_for_deal(
    deal_id: str,
    request: TaskCreateBatchRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create multiple tasks for a specific HubSpot deal"""
    

    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()

        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")

        access_token = conn_result.data["access_token"]
        client = HubSpotClient(access_token)

        # Verify user has access to this deal
        deals = await client.get_current_user_deals()
        deal_exists = False
        for pipeline_data in deals.values():
            if any(d["deal_id"] == deal_id for d in pipeline_data["deals"]):
                deal_exists = True
                break

        if not deal_exists:
            raise HTTPException(status_code=403, detail="Deal not found or access denied")

        # Create tasks
        created_tasks = []
        failed_tasks = []

        for task_data in request.tasks:
            try:
                result = await client.create_task_for_deal(
                    deal_id=deal_id,
                    title=task_data.title,
                    description=task_data.description,
                    priority=task_data.priority,
                    due_date=task_data.due_date
                )
                created_tasks.append(result)
            except Exception as e:
                print(f"Error creating task '{task_data.title}': {e}")
                failed_tasks.append({
                    "title": task_data.title,
                    "error": str(e)
                })

        return {
            "message": f"Created {len(created_tasks)} of {len(request.tasks)} tasks",
            "created_tasks": created_tasks,
            "failed_tasks": failed_tasks,
            "success_count": len(created_tasks),
            "failure_count": len(failed_tasks)
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create tasks: {str(e)}")

# ==============================================================================
# SALESFORCE & HUBSPOT TASK CREATION
# ==============================================================================

class SalesforceTaskRequest(BaseModel):
    opportunity_id: str
    subject: str
    description: str = ""
    priority: str = "Normal"
    due_date: Optional[str] = None
    status: str = "Not Started"

class HubSpotTaskRequest(BaseModel):
    deal_id: str
    subject: str
    body: str = ""
    priority: str = "MEDIUM"
    due_date: Optional[str] = None
    task_type: str = "TODO"

@router.post("/salesforce/create-task")
async def create_salesforce_task(
    request: SalesforceTaskRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create a single task for a Salesforce opportunity"""
    from salesforce_client import SalesforceClient
    
    try:
        # Get Salesforce connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if not conn_result.data and token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        elif not conn_result.data:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")
        else:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")
        
        client = SalesforceClient(access_token, instance_url)

        # Create the task
        result = await client.create_task_for_opportunity(
            opportunity_id=request.opportunity_id,
            title=request.subject,
            description=request.description,
            priority=request.priority,
            due_date=request.due_date
        )

        return {
            "success": True,
            "task_id": result["task_id"],
            "message": f"Task '{request.subject}' created successfully"
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating Salesforce task: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create task: {str(e)}")

@router.get("/salesforce/connection")
async def get_salesforce_connection(
    user_id: str = Depends(get_user_id_from_token)
):
    """Get Salesforce connection details"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if conn_result.data:
            connection = conn_result.data[0]
            return {
                "connected": True,
                "instance_url": connection.get("instance_url"),
                "access_token": connection.get("access_token")
            }

        if token_store:
            return {
                "connected": True,
                "instance_url": token_store.get("instance_url"),
                "access_token": token_store.get("access_token")
            }

        return {"connected": False}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Salesforce connection: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to get connection: {str(e)}")


@router.get("/salesforce/deals")
async def get_salesforce_deals(user_id: str = Depends(get_user_id_from_token)):
    """Fetch Salesforce opportunities for the user"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if conn_result.data:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")
        elif token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        else:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")

        query = """
            SELECT Id, Name, StageName, Amount, CloseDate, Owner.Name
            FROM Opportunity
            WHERE Name LIKE '%Spiked%' OR Name LIKE '%Integration%'
            ORDER BY CloseDate DESC
            LIMIT 200
        """

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{instance_url}/services/data/v59.0/query",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"q": query}
            )
            response.raise_for_status()

        data = response.json()
        deals = [
            {
                "deal_id": rec.get("Id"),
                "deal_name": rec.get("Name"),
                "stage": rec.get("StageName"),
                "amount": str(rec.get("Amount", 0) or 0),
                "close_date": rec.get("CloseDate"),
                "priority": None,
                "owner_name": (rec.get("Owner") or {}).get("Name")
            }
            for rec in data.get("records", [])
        ]

        return {"deals": deals}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Salesforce deals: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch deals: {str(e)}")


@router.get("/salesforce/deals/{deal_id}/tasks")
async def get_salesforce_deal_tasks(
    deal_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Fetch tasks associated with a specific Salesforce opportunity"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if conn_result.data:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")
        elif token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        else:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")

        client = SalesforceClient(access_token, instance_url)
        tasks = await client.get_tasks_for_opportunity(deal_id)

        formatted_tasks = [
            {
                "task_id": t.get("task_id"),
                "title": t.get("title"),
                "description": t.get("description"),
                "status": t.get("status"),
                "priority": t.get("priority"),
                "due_date": t.get("due_date"),
                "assignee_id": t.get("assignee_id"),
                "assignee_name": t.get("assignee_name"),
                "deal_id": deal_id
            }
            for t in tasks
        ]

        return {"tasks": formatted_tasks}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Salesforce deal tasks: {e}")
        traceback.print_exc()
        return {"tasks": []}


@router.post("/salesforce/deals/select")
async def select_salesforce_deals_for_tracking(
    request: DealSelectionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Save selected Salesforce deals for tracking"""
    try:
        connection_row = None
        try:
            conn_result = supabase.table("integration_connections")\
                .select("id, access_token")\
                .eq("user_id", user_id)\
                .eq("integration_type", "salesforce")\
                .execute()
            connection_row = (conn_result.data or [None])[0]
        except Exception as e:
            print(f"Supabase connection lookup failed (Salesforce): {e}")

        if not connection_row and token_store:
            connection_row = {
                "id": None,
                "access_token": token_store.get("access_token")
            }

        if not connection_row:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        connection_id = connection_row.get("id")
        access_token = connection_row.get("access_token")
        instance_url = connection_row.get("instance_url") if isinstance(connection_row, dict) else None
        if not instance_url and token_store:
            instance_url = token_store.get("instance_url")

        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")

        if connection_id:
            try:
                existing_deals = supabase.table("integration_tasks")\
                    .select("id")\
                    .eq("connection_id", connection_id)\
                    .eq("project_name", "Salesforce Deal")\
                    .execute()

                if existing_deals.data:
                    existing_ids = [d["id"] for d in existing_deals.data]
                    supabase.table("tracked_tasks")\
                        .delete()\
                        .eq("user_id", user_id)\
                        .in_("task_id", existing_ids)\
                        .execute()
            except Exception as e:
                print(f"Supabase cleanup failed (Salesforce deals): {e}")

        if not request.deal_ids:
            return {"message": "No deals selected", "deal_ids": []}

        id_list = ", ".join([f"'{deal_id}'" for deal_id in request.deal_ids])
        query = f"""
            SELECT Id, Name, StageName, Amount, CloseDate, Owner.Name
            FROM Opportunity
            WHERE Id IN ({id_list})
        """

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{instance_url}/services/data/v59.0/query",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"q": query}
            )
            response.raise_for_status()

        data = response.json()
        saved_deals = []

        records = data.get("records", [])
        for rec in records:
            deal_id = rec.get("Id")
            if not deal_id:
                continue

            if connection_id:
                try:
                    deal_record = {
                        "connection_id": connection_id,
                        "task_key": deal_id,
                        "title": rec.get("Name", "Untitled Deal"),
                        "description": f"Stage: {rec.get('StageName', 'Unknown')}",
                        "status": rec.get("StageName", "Unknown"),
                        "project_key": "salesforce",
                        "project_name": "Salesforce Deal",
                        "due_date": rec.get("CloseDate"),
                        "assignee": (rec.get("Owner") or {}).get("Name") or user_id
                    }

                    deal_result = supabase.table("integration_tasks").upsert(
                        deal_record, on_conflict="connection_id,task_key"
                    ).execute()

                    if deal_result.data:
                        deal_db_id = deal_result.data[0]["id"]
                        tracked_record = {
                            "user_id": user_id,
                            "task_id": deal_db_id,
                            "is_tracked": True
                        }
                        supabase.table("tracked_tasks").upsert(
                            tracked_record, on_conflict="user_id,task_id"
                        ).execute()
                        saved_deals.append(deal_id)
                except Exception as e:
                    print(f"Supabase upsert failed (Salesforce deal {deal_id}): {e}")
            else:
                saved_deals.append(deal_id)

        if not connection_id:
            _track_salesforce_deals_locally(user_id, saved_deals)
            return {
                "message": f"Successfully selected {len(saved_deals)} deals for tracking",
                "deal_ids": saved_deals,
                "tracked_locally": True
            }

        return {
            "message": f"Successfully selected {len(saved_deals)} deals for tracking",
            "deal_ids": saved_deals
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error selecting Salesforce deals: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select deals: {str(e)}")


@router.delete("/salesforce/deals/{deal_id}/untrack")
async def untrack_salesforce_deal(deal_id: str, user_id: str = Depends(get_user_id_from_token)):
    """Remove a Salesforce deal from tracking"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .single()\
            .execute()

        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        connection_id = conn_result.data["id"]

        deal_result = supabase.table("integration_tasks")\
            .select("id")\
            .eq("connection_id", connection_id)\
            .eq("task_key", deal_id)\
            .single()\
            .execute()

        if not deal_result.data:
            raise HTTPException(status_code=404, detail="Deal not found")

        supabase.table("tracked_tasks")\
            .delete()\
            .eq("user_id", user_id)\
            .eq("task_id", deal_result.data["id"])\
            .execute()

        return {"message": f"Deal {deal_id} removed from tracking"}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error untracking Salesforce deal: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to untrack deal: {str(e)}")


@router.get("/salesforce/deals/tracked")
async def get_salesforce_tracked_deals(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked Salesforce deals with fresh data"""
    try:
        connection_id = None
        access_token = None
        try:
            conn_result = supabase.table("integration_connections")\
                .select("id, access_token")\
                .eq("user_id", user_id)\
                .eq("integration_type", "salesforce")\
                .execute()
            if conn_result.data:
                connection_data = conn_result.data[0]
                connection_id = connection_data.get("id")
                access_token = connection_data.get("access_token")
        except Exception as e:
            print(f"Supabase read failed (tracked deals): {e}")

        if not access_token and token_store:
            access_token = token_store.get("access_token")

        instance_url = None
        if token_store:
            instance_url = token_store.get("instance_url")
        if not instance_url:
            instance_url = await _get_salesforce_instance_url(access_token)

        if not access_token or not instance_url:
            return {"deals": [], "count": 0}

        tracked_ids = set()
        if connection_id:
            try:
                result = supabase.table("tracked_tasks")\
                    .select("integration_tasks!fk_tracked_tasks_integration_tasks(task_key)")\
                    .eq("user_id", user_id)\
                    .eq("is_tracked", True)\
                    .eq("integration_tasks.connection_id", connection_id)\
                    .eq("integration_tasks.project_name", "Salesforce Deal")\
                    .execute()

                for item in result.data or []:
                    if item.get("integration_tasks"):
                        tracked_ids.add(item["integration_tasks"]["task_key"])
            except Exception as e:
                print(f"Supabase tracked deals lookup failed: {e}")

        if not tracked_ids and user_id in salesforce_tracked_deals:
            tracked_ids = set(salesforce_tracked_deals[user_id])

        if not tracked_ids:
            return {"deals": [], "count": 0}

        id_list = ", ".join([f"'{deal_id}'" for deal_id in tracked_ids])
        query = f"""
            SELECT Id, Name, StageName, Amount, CloseDate, Owner.Name
            FROM Opportunity
            WHERE Id IN ({id_list})
            ORDER BY CloseDate DESC
        """

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{instance_url}/services/data/v59.0/query",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"q": query}
            )
            response.raise_for_status()

        data = response.json()
        deals = [
            {
                "deal_id": rec.get("Id"),
                "deal_name": rec.get("Name"),
                "stage": rec.get("StageName"),
                "amount": str(rec.get("Amount", 0) or 0),
                "close_date": rec.get("CloseDate"),
                "priority": None,
                "owner_name": (rec.get("Owner") or {}).get("Name")
            }
            for rec in data.get("records", [])
        ]

        return {"deals": deals, "count": len(deals)}

    except Exception as e:
        print(f"Error fetching tracked Salesforce deals: {e}")
        traceback.print_exc()
        return {"deals": [], "count": 0}


@router.post("/salesforce/tasks/select-batch")
async def select_salesforce_tasks_batch(
    request: SalesforceTaskBatchSelectRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Select Salesforce tasks for tracking in batch"""
    try:
        connection_id = None
        try:
            conn_result = supabase.table("integration_connections")\
                .select("id")\
                .eq("user_id", user_id)\
                .eq("integration_type", "salesforce")\
                .single()\
                .execute()
            if conn_result.data:
                connection_id = conn_result.data.get("id")
        except Exception as e:
            print(f"Supabase connection lookup failed (tasks batch): {e}")

        if not connection_id:
            _track_salesforce_tasks_locally(user_id, request.tasks)
            return {"success": True, "tracked": len(request.tasks), "tracked_locally": True}
        selected_count = 0

        for task in request.tasks:
            task_id = task.get("task_id")
            if not task_id:
                continue

            deal_id = task.get("deal_id") or task.get("opportunity_id") or "salesforce"
            task_record = {
                "connection_id": connection_id,
                "task_key": task_id,
                "title": task.get("title", "Untitled Task"),
                "description": task.get("description", ""),
                "status": task.get("status", "Not Started"),
                "project_key": deal_id,
                "project_name": "Salesforce Task",
                "due_date": task.get("due_date"),
                "assignee": task.get("assignee_name") or task.get("assignee_id") or user_id,
                "priority": task.get("priority", "Normal")
            }

            try:
                task_result = supabase.table("integration_tasks").upsert(
                    task_record, on_conflict="connection_id,task_key"
                ).execute()

                if task_result.data:
                    task_db_id = task_result.data[0]["id"]
                    tracked_record = {
                        "user_id": user_id,
                        "task_id": task_db_id,
                        "is_tracked": True
                    }
                    supabase.table("tracked_tasks").upsert(
                        tracked_record, on_conflict="user_id,task_id"
                    ).execute()
                    selected_count += 1
            except Exception as e:
                print(f"Supabase upsert failed (Salesforce task {task_id}): {e}")

        return {"success": True, "tracked": selected_count}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error selecting Salesforce tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select tasks: {str(e)}")


@router.get("/salesforce/tasks/tracked")
async def get_salesforce_tracked_tasks(user_id: str = Depends(get_user_id_from_token)):
    """Get tracked Salesforce tasks"""
    try:
        connection_id = None
        try:
            conn_result = supabase.table("integration_connections")\
                .select("id")\
                .eq("user_id", user_id)\
                .eq("integration_type", "salesforce")\
                .execute()
            if conn_result.data:
                connection_id = conn_result.data[0]["id"]
        except Exception as e:
            print(f"Supabase connection lookup failed (tracked tasks): {e}")

        if not connection_id and user_id in salesforce_tracked_tasks:
            return {"tasks": salesforce_tracked_tasks[user_id]}

        if not connection_id:
            return {"tasks": []}

        result = supabase.table("tracked_tasks")\
            .select("integration_tasks!fk_tracked_tasks_integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .eq("integration_tasks.connection_id", connection_id)\
            .eq("integration_tasks.project_name", "Salesforce Task")\
            .execute()

        tasks = []
        for item in result.data or []:
            task = item.get("integration_tasks")
            if not task:
                continue
            tasks.append({
                "task_id": task.get("task_key"),
                "title": task.get("title"),
                "description": task.get("description"),
                "status": task.get("status"),
                "priority": task.get("priority"),
                "due_date": task.get("due_date"),
                "assignee_name": task.get("assignee"),
                "deal_id": task.get("project_key")
            })

        return {"tasks": tasks}

    except Exception as e:
        print(f"Error fetching tracked Salesforce tasks: {e}")
        traceback.print_exc()
        return {"tasks": []}


@router.post("/salesforce/tasks/sync-analyses")
async def sync_salesforce_task_analyses(
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Sync task analyses back to Salesforce"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if conn_result.data:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")
        elif token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        else:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")

        body = await request.json()
        tasks = body.get("tasks", [])

        client = SalesforceClient(access_token, instance_url)
        results = []

        for task in tasks:
            task_id = task.get("task_id")
            analysis = task.get("analysis", "")
            if not task_id or not analysis:
                results.append({"task_id": task_id, "status": "skipped"})
                continue

            try:
                await client.update_task_description(task_id, analysis)
                results.append({"task_id": task_id, "status": "synced"})
            except Exception:
                results.append({"task_id": task_id, "status": "failed"})

        return {"success": True, "results": results}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing Salesforce task analyses: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync analyses: {str(e)}")


@router.post("/salesforce/sync-progress")
async def sync_salesforce_progress(
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Sync AI summaries to Salesforce opportunities"""
    try:
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "salesforce")\
            .limit(1)\
            .execute()

        if conn_result.data:
            connection = conn_result.data[0]
            access_token = connection.get("access_token")
            instance_url = connection.get("instance_url")
        elif token_store:
            access_token = token_store.get("access_token")
            instance_url = token_store.get("instance_url")
        else:
            raise HTTPException(status_code=404, detail="Salesforce connection not found")

        if not access_token or not instance_url:
            raise HTTPException(status_code=400, detail="Salesforce connection missing instance_url")

        body = await request.json()
        deals = body.get("deals", [])

        synced_items = []

        async with httpx.AsyncClient(timeout=30.0) as client:
            for deal in deals:
                deal_id = deal.get("deal_id")
                deal_name = deal.get("deal_name")
                ai_summary = deal.get("ai_summary")

                if not deal_id or not ai_summary:
                    continue

                update_resp = await client.patch(
                    f"{instance_url}/services/data/v59.0/sobjects/Opportunity/{deal_id}",
                    headers={
                        "Authorization": f"Bearer {access_token}",
                        "Content-Type": "application/json"
                    },
                    json={"Description": f"AI Meeting Summary:\n\n{ai_summary}"}
                )

                if update_resp.status_code == 204:
                    synced_items.append({"deal_id": deal_id, "deal_name": deal_name, "status": "synced"})
                else:
                    synced_items.append({"deal_id": deal_id, "deal_name": deal_name, "status": "failed"})

        return {"success": True, "synced_items": synced_items}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing Salesforce progress: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync progress: {str(e)}")

@router.post("/hubspot/create-task")
async def create_hubspot_task(
    request: HubSpotTaskRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create a single task for a HubSpot deal"""
    
    try:
        # Get HubSpot connection
        conn_result = supabase.table("integration_connections")\
            .select("*")\
            .eq("user_id", user_id)\
            .eq("integration_type", "hubspot")\
            .single()\
            .execute()

        if not conn_result.data:
            raise HTTPException(status_code=404, detail="HubSpot connection not found")

        access_token = conn_result.data["access_token"]
        client = HubSpotClient(access_token)

        # Create the task
        result = await client.create_task_for_deal(
            deal_id=request.deal_id,
            title=request.subject,
            description=request.body,
            priority=request.priority,
            due_date=request.due_date
        )

        return {
            "success": True,
            "task_id": result.get("task_id") or result.get("id"),
            "message": f"Task '{request.subject}' created successfully",
            "url": result.get("url")
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating HubSpot task: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create task: {str(e)}")

# ==============================================================================
# SALESFORCE OAUTH
# ==============================================================================

@router.get("/salesforce/auth/initiate")
async def initiate_salesforce_oauth(user_id: str = Depends(get_user_id_from_token)):
    """Return Salesforce OAuth URL (PKCE)"""
    if not SF_CLIENT_ID or not SF_CALLBACK or not SF_LOGIN_URL:
        raise HTTPException(status_code=500, detail="Salesforce OAuth env vars missing")

    pkce_verifier = _sf_base64url_encode(secrets.token_bytes(32))
    challenge = _sf_base64url_encode(_sf_sha256_bytes(pkce_verifier.encode("utf-8")))
    state = secrets.token_hex(16)

    salesforce_oauth_states[state] = {
        "user_id": user_id,
        "pkce_verifier": pkce_verifier
    }

    auth_url = (
        f"{SF_LOGIN_URL}/services/oauth2/authorize"
        f"?response_type=code"
        f"&client_id={SF_CLIENT_ID}"
        f"&redirect_uri={quote(SF_CALLBACK)}"
        f"&scope=openid%20api%20refresh_token"
        f"&code_challenge={challenge}"
        f"&code_challenge_method=S256"
        f"&state={state}"
    )

    return {"auth_url": auth_url, "status": "redirect_ready"}


@router.get("/auth/salesforce/callback")
async def salesforce_oauth_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None
):
    """Handle Salesforce OAuth callback"""
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")

    if error:
        return RedirectResponse(url=f"{frontend_url}/integrations/salesforce?connected=false&error={quote(error)}")

    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing code or state")

    state_data = salesforce_oauth_states.pop(state, None)
    if not state_data:
        raise HTTPException(status_code=400, detail="Invalid state")

    pkce_verifier = state_data.get("pkce_verifier")
    user_id = state_data.get("user_id")

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            token_resp = await client.post(
                f"{SF_LOGIN_URL}/services/oauth2/token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": SF_CLIENT_ID,
                    "client_secret": SF_CLIENT_SECRET,
                    "redirect_uri": SF_CALLBACK,
                    "code": code,
                    "code_verifier": pkce_verifier
                }
            )

        if token_resp.status_code != 200:
            print("Salesforce token exchange failed", token_resp.text)
            return RedirectResponse(url=f"{frontend_url}/integrations/salesforce?connected=false")

        tokens = token_resp.json()

        token_store.clear()
        token_store.update(tokens)

        if supabase:
            expires_in = tokens.get("expires_in", 3600)
            expires_at = (datetime.now() + timedelta(seconds=expires_in)).isoformat()
            connection_data = {
                "user_id": user_id,
                "integration_type": "salesforce",
                "access_token": tokens.get("access_token"),
                "refresh_token": tokens.get("refresh_token"),
                "instance_url": tokens.get("instance_url"),
                "expires_at": expires_at,
                "status": "active"
            }
            conn_table = supabase_admin or supabase
            try:
                conn_table.table("integration_connections").upsert(
                    connection_data, on_conflict="user_id,integration_type"
                ).execute()
            except APIError as api_err:
                if api_err.args and isinstance(api_err.args[0], dict) and api_err.args[0].get("code") == "PGRST204":
                    connection_data.pop("instance_url", None)
                    conn_table.table("integration_connections").upsert(
                        connection_data, on_conflict="user_id,integration_type"
                    ).execute()
                else:
                    raise

        return RedirectResponse(url=f"{frontend_url}/integrations/salesforce?connected=true")

    except HTTPException:
        raise
    except Exception as e:
        print(f"Salesforce OAuth callback error: {e}")
        traceback.print_exc()
        return RedirectResponse(url=f"{frontend_url}/integrations/salesforce?connected=false")

# ASANA INTEGRATION ENDPOINTS
# ==============================================================================

@router.get("/asana/auth/initiate")
async def initiate_asana_oauth(user_id: str = Depends(get_user_id_from_token)):
    """Redirect user to Asana OAuth - Protected endpoint"""
    try:
        # Generate state and store mapping
        state = str(uuid.uuid4())
        oauth_states[state] = user_id
        
        # Asana uses 'default' scope for standard API access
        auth_url = (
            f"https://app.asana.com/-/oauth_authorize"
            f"?client_id={ASANA_OAUTH_CLIENT_ID}"
            f"&redirect_uri={quote(ASANA_OAUTH_REDIRECT_URI)}"
            f"&state={state}"
            f"&response_type=code"
        )
        
        return {"auth_url": auth_url, "status": "redirect_ready"}
    except Exception as e:
        print(f"Error initiating Asana OAuth: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to initiate OAuth: {str(e)}")


@router.get("/asana/auth/callback")
async def asana_oauth_callback(code: str, state: str, error: Optional[str] = None):
    """Handle OAuth callback from Asana - Public endpoint"""
    try:
        # Check for OAuth errors
        if error:
            print(f"OAuth error: {error}")
            frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
            return RedirectResponse(url=f"{frontend_url}/integrations/asana?error={error}")
        
        # Get user_id from state
        user_id = oauth_states.get(state)
        if not user_id:
            return RedirectResponse(url=f"{os.getenv('FRONTEND_URL', 'https://spikedai.vercel.app')}/integrations?error=invalid_state")
        
        # Exchange code for token
        print(f"Exchanging code for token for user: {user_id}")
        token_data = await AsanaClient.exchange_code_for_token(code)
        access_token = token_data.get("access_token")
        refresh_token = token_data.get("refresh_token")
        
        if not access_token:
            raise Exception("No access token in response")
        
        # Save tokens to file system
        tokens_to_save = {
            "user_id": user_id,
            "access_token": access_token,
            "refresh_token": refresh_token,
            "expires_in": token_data.get("expires_in", 3600),
            "created_at": int(__import__("time").time() * 1000)
        }
        save_asana_tokens(tokens_to_save)
        
        # Also store in Supabase for record keeping (if available)
        if supabase:
            try:
                connection_data = {
                    "user_id": user_id,
                    "integration_type": "asana",
                    "access_token": access_token,
                    "refresh_token": refresh_token,
                    "status": "active"
                }
                
                supabase.table("integration_connections").upsert(
                    connection_data, on_conflict="user_id,integration_type"
                ).execute()
            except Exception as db_err:
                print(f"⚠️ Could not save to Supabase: {db_err}")
        
        # Clean up state
        oauth_states.pop(state, None)
        
        print(f"✅ Successfully saved Asana connection for user: {user_id}")
        
        # Redirect to frontend
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/asana?success=true")
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Asana OAuth callback error: {e}")
        traceback.print_exc()
        frontend_url = os.getenv("FRONTEND_URL", "https://spikedai.vercel.app")
        return RedirectResponse(url=f"{frontend_url}/integrations/asana?error=connection_failed")


@router.get("/asana/connection")
async def get_asana_connection(user_id: str = Depends(get_user_id_from_token)):
    """Get user's Asana connection status"""
    try:
        # First check if we have tokens saved locally
        tokens = await get_valid_asana_tokens(user_id)
        if tokens:
            return {
                "connected": True,
                "status": "active",
                "created_at": tokens.get("created_at")
            }
        
        # If no local tokens, check Supabase if available
        if supabase:
            result = supabase.table("integration_connections")\
                .select("*")\
                .eq("user_id", user_id)\
                .eq("integration_type", "asana")\
                .execute()
            
            if result.data and len(result.data) > 0:
                connection = result.data[0]
                return {
                    "connected": True,
                    "status": connection.get("status"),
                    "created_at": connection.get("created_at")
                }
        
        return {"connected": False}
    except Exception as e:
        print(f"Error checking Asana connection: {e}")
        return {"connected": False}


@router.get("/asana/api/check-connection")
async def check_asana_connection(user_id: str = Depends(get_user_id_from_token)):
    """Check if Asana is connected and tokens are valid"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            return {"connected": False, "error": "Asana not connected"}
        
        # Try to make a simple API call to verify tokens work
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    "https://app.asana.com/api/1.0/users/me",
                    headers={"Authorization": f"Bearer {tokens['access_token']}"}
                )
                if response.status_code == 200:
                    return {"connected": True}
                else:
                    return {"connected": False, "error": "Invalid Asana token"}
        except Exception as e:
            return {"connected": False, "error": str(e)}
        
    except Exception as e:
        print(f"Check connection failed: {e}")
        return {"connected": False, "error": "Failed to check connection"}

@router.get("/asana/tasks")
async def get_asana_tasks(user_id: str = Depends(get_user_id_from_token)):
    """Fetch and cache user's Asana tasks"""
    try:
        # First try to get tokens from local storage
        tokens = await get_valid_asana_tokens(user_id)
        
        if tokens:
            access_token = tokens["access_token"]
        elif supabase:
            # Fall back to Supabase if local tokens not available
            conn_result = supabase.table("integration_connections")\
                .select("*")\
                .eq("user_id", user_id)\
                .eq("integration_type", "asana")\
                .execute()
            
            if not conn_result.data or len(conn_result.data) == 0:
                raise HTTPException(status_code=404, detail="Asana not connected")
            
            connection = conn_result.data[0]
            access_token = connection["access_token"]
        else:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(access_token)
        tasks_by_project = await client.get_tasks()
        
        # Cache tasks in Supabase (only if supabase is available)
        if supabase:
            try:
                conn_result = supabase.table("integration_connections")\
                    .select("id")\
                    .eq("user_id", user_id)\
                    .eq("integration_type", "asana")\
                    .execute()
                
                if conn_result.data:
                    connection_id = conn_result.data[0]["id"]
                    for project_name, project_data in tasks_by_project.items():
                        for task in project_data.get("tasks", []):
                            task_record = {
                                "connection_id": connection_id,
                                "task_id": task["task_id"],
                                "title": task["title"],
                                "description": task.get("description", ""),
                                "completed": task.get("completed", False),
                                "assignee": task.get("assignee", ""),
                                "project_name": project_name,
                                "task_key": task["task_id"],
                                "project_key": "ASANA"
                            }
                            
                            supabase.table("integration_tasks").upsert(
                                task_record, on_conflict="connection_id,task_id"
                            ).execute()
                print(f"✅ Cached {sum(len(p.get('tasks', [])) for p in tasks_by_project.values())} Asana tasks")
            except Exception as cache_err:
                print(f"⚠️ Could not cache tasks to Supabase: {cache_err}")
        else:
            print(f"⚠️ Supabase not available, returning tasks without caching")
        
        return tasks_by_project
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to fetch tasks: {str(e)}")


@router.post("/asana/tasks/select")
async def select_asana_tasks_for_tracking(
    selection: AsanaTaskSelectionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Mark Asana tasks for meeting tracking"""
    try:
        if not supabase:
            # Without Supabase, just return success (tasks tracked in-memory or not at all)
            print(f"⚠️ Supabase not available, skipping task selection persistence")
            return {
                "message": f"Selected {len(selection.task_ids)} tasks for tracking (local mode)",
                "selected_count": len(selection.task_ids)
            }
        
        # Clear previous selections for this user
        supabase.table("tracked_tasks").delete()\
            .eq("user_id", user_id)\
            .eq("integration_type", "asana")\
            .execute()
        
        # Get connection
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "asana")\
            .single()\
            .execute()
        
        if not conn_result.data:
            raise HTTPException(status_code=404, detail="Asana connection not found")
        
        connection_id = conn_result.data["id"]
        
        # Get task IDs from the task_ids list
        tasks_result = supabase.table("integration_tasks")\
            .select("id, task_id")\
            .eq("connection_id", connection_id)\
            .in_("task_id", selection.task_ids)\
            .execute()
        
        if not tasks_result.data:
            raise HTTPException(status_code=404, detail="No tasks found")
        
        # Store selections in tracked_tasks
        tracked_count = 0
        for task in tasks_result.data:
            tracking_record = {
                "user_id": user_id,
                "integration_type": "asana",
                "task_id": task["id"],
                "connection_id": connection_id,
                "is_tracked": True,
                "selected_at": datetime.now().isoformat()
            }
            supabase.table("tracked_tasks").insert(tracking_record).execute()
            tracked_count += 1
        
        print(f"✅ Selected {tracked_count} Asana tasks for tracking")
        return {
            "message": f"Selected {tracked_count} tasks for tracking",
            "selected_count": tracked_count
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error selecting Asana tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to select tasks: {str(e)}")

@router.get("/asana/tasks/tracked")
async def get_asana_tracked_tasks(user_id: str = Depends(get_user_id_from_token)):
    """Get currently tracked Asana tasks for a user"""
    try:
        if not supabase:
            print(f"⚠️ Supabase not available, returning empty tracked tasks")
            return {"tasks": []}
        
        # Get Asana connection for this user
        conn_result = supabase.table("integration_connections")\
            .select("id")\
            .eq("user_id", user_id)\
            .eq("integration_type", "asana")\
            .execute()
        
        if not conn_result.data:
            return {"tasks": []}
        
        # Get all tracked tasks from this connection
        tracked_result = supabase.table("tracked_tasks")\
            .select("*, integration_tasks(*)")\
            .eq("user_id", user_id)\
            .eq("is_tracked", True)\
            .execute()
        
        if not tracked_result.data:
            return {"tasks": []}
        
        # Filter for Asana tasks and format response
        tasks = []
        for item in tracked_result.data:
            conn = item.get("integration_connections", {})
            if conn.get("integration_type") == "asana":
                task = item.get("integration_tasks", {})
                tasks.append({
                    "task_key": task.get("task_key"),
                    "title": task.get("title"),
                    "description": task.get("description", ""),
                    "completed": task.get("completed", False),
                    "status": "completed" if task.get("completed") else "pending",
                    "project_name": task.get("project_name"),
                    "assignee": task.get("assignee"),
                    "connection_id": item.get("connection_id")
                })
        
        return {"tasks": tasks}
        
    except Exception as e:
        print(f"Error fetching tracked Asana tasks: {e}")
        traceback.print_exc()
        return {"tasks": []}

@router.post("/asana/sync")
async def sync_summary_to_asana(payload: AsanaSyncProgressRequest):
    client = AsanaClient(payload.asana_access_token)

    await client.update_task_notes(
        task_id=payload.task_id,
        ai_summary=payload.summary
    )

    return {"status": "synced"}

@router.post("/asana/sync-progress")
async def sync_asana_progress(
    sync_data: AsanaSyncRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Sync meeting summary to Asana task notes"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        # Sync summaries
        updated_tasks, failed_tasks = await client.sync_summaries(
            [t.dict() for t in sync_data.tasks]
        )
        
        print(f"✅ Synced {len(updated_tasks)} Asana tasks")
        
        return {
            "message": f"Synced {len(updated_tasks)} of {len(sync_data.tasks)} tasks",
            "updated_tasks": updated_tasks,
            "failed_tasks": failed_tasks if failed_tasks else None,
            "success_count": len(updated_tasks),
            "failure_count": len(failed_tasks)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error syncing Asana progress: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to sync progress: {str(e)}")

# Add these new endpoints to integrations.py router

@router.post("/asana/parse-summary")
async def parse_meeting_summary(
    request: SummaryParseRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Parse meeting summary and suggest Asana tasks"""
    try:
        # LLM prompt to extract structured data
        parse_prompt = f"""
        You are an expert meeting analyst. Extract structured information from this meeting summary and suggest actionable Asana tasks.
        
        MEETING SUMMARY:
        {request.summary_text}
        
        Extract the following in JSON format:
        
        1. participants: List of participant names
        2. summary: One paragraph summary of the discussion
        3. decisions: List of decisions made (bullet points)
        4. next_steps: List of action items/next steps (bullet points)
        5. follow_up_questions: List of questions that need follow-up (bullet points)
        6. suggested_tasks: List of 3-5 suggested Asana tasks based on the meeting
        
        For each suggested task, include:
        - title: Clear, actionable task title
        - description: Detailed description including context from meeting
        - assignee: Suggested assignee if mentioned, otherwise null
        - due_date: Suggested due date if mentioned (YYYY-MM-DD format), otherwise null
        - project: Suggested project/category if mentioned, otherwise null
        - priority: "high", "medium", or "low"
        - estimated_time: Estimated time to complete (e.g., "1 hour", "2 days")
        
        Focus on creating actionable, specific tasks that can be directly created in Asana.
        Return ONLY valid JSON.
        """
        
        messages = [{"role": "user", "content": parse_prompt}]
        
        # Import here to avoid circular imports
        from main import query_groq
        llm_response = await query_groq(messages)
        
        # Parse JSON from LLM response
        try:
            json_match = re.search(r'\{.*\}', llm_response, re.DOTALL)
            if json_match:
                parsed_data = json.loads(json_match.group())
            else:
                # Try to extract JSON from markdown
                json_match = re.search(r'```json\n(.*?)\n```', llm_response, re.DOTALL)
                if json_match:
                    parsed_data = json.loads(json_match.group(1))
                else:
                    parsed_data = {}
        except Exception as e:
            print(f"JSON parsing error: {e}")
            parsed_data = {}
            
        # Default structure if parsing fails
        if not parsed_data:
            parsed_data = {
                "participants": [],
                "summary": request.summary_text[:500] if request.summary_text else "",
                "decisions": [],
                "next_steps": [],
                "follow_up_questions": [],
                "suggested_tasks": []
            }
            
        return {
            "parsed": {
                "participants": parsed_data.get("participants", []),
                "summary": parsed_data.get("summary", ""),
                "decisions": parsed_data.get("decisions", []),
                "next_steps": parsed_data.get("next_steps", []),
                "follow_up_questions": parsed_data.get("follow_up_questions", [])
            },
            "suggested_tasks": [
                {
                    "title": task.get("title", f"Task from meeting"),
                    "description": task.get("description", "Generated from meeting summary"),
                    "assignee": task.get("assignee"),
                    "due_date": task.get("due_date"),
                    "project": task.get("project"),
                    "priority": task.get("priority", "medium"),
                    "estimated_time": task.get("estimated_time", "1 hour")
                }
                for task in parsed_data.get("suggested_tasks", [])
            ]
        }
        
    except Exception as e:
        print(f"Error parsing summary: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to parse summary: {str(e)}")

@router.post("/asana/create-tasks")
async def create_asana_tasks_from_suggestions(
    request: AsanaTaskCreateRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create selected tasks in Asana"""
    try:
        client = AsanaClient(request.asana_access_token)
        created_tasks = []
        failed_tasks = []
        
        for idx in request.selected_indices:
            if idx < len(request.suggestions):
                task_suggestion = request.suggestions[idx]
                
                try:
                    # Prepare task data
                    task_data = {
                        "name": task_suggestion.title,
                        "notes": task_suggestion.description,
                        "assignee": "me",  # Default to current user
                        "due_on": task_suggestion.due_date,
                    }
                    
                    # Add project if specified
                    if request.project_id:
                        task_data["projects"] = [request.project_id]
                    
                    # Override assignee if specified in suggestion
                    if task_suggestion.assignee:
                        # In a real implementation, you'd need to map assignee name to Asana user ID
                        # For now, we'll use "me" or you could implement user lookup
                        pass
                    
                    # Create task in Asana using your existing asana_client
                    async with httpx.AsyncClient(timeout=30.0) as http_client:
                        response = await http_client.post(
                            f"{client.base_url}/tasks",
                            headers=client._headers(),
                            json={"data": task_data}
                        )
                        
                        if response.status_code == 201:
                            task_data = response.json()["data"]
                            created_tasks.append({
                                "id": task_data["gid"],
                                "name": task_data["name"],
                                "url": task_data.get("permalink_url", f"https://app.asana.com/0/0/{task_data['gid']}/f")
                            })
                            print(f"✅ Created task: {task_data['name']}")
                        else:
                            error_detail = response.text
                            try:
                                error_json = response.json()
                                error_detail = error_json.get("errors", [{}])[0].get("message", response.text)
                            except:
                                pass
                            failed_tasks.append({
                                "index": idx,
                                "title": task_suggestion.title,
                                "error": f"HTTP {response.status_code}: {error_detail}"
                            })
                            print(f"❌ Failed to create task {task_suggestion.title}: {response.status_code} - {error_detail}")
                            
                except Exception as task_error:
                    failed_tasks.append({
                        "index": idx,
                        "title": task_suggestion.title,
                        "error": str(task_error)
                    })
                    print(f"❌ Failed to create task {task_suggestion.title}: {task_error}")
        
        return {
            "message": f"Created {len(created_tasks)} tasks, failed {len(failed_tasks)}",
            "created_tasks": created_tasks,
            "failed_tasks": failed_tasks if failed_tasks else None
        }
        
    except Exception as e:
        print(f"Error creating Asana tasks: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create tasks: {str(e)}")    

@router.get("/asana/user-projects")
async def get_asana_user_projects(
    user_id: str = Depends(get_user_id_from_token)
):
    """Get user's Asana projects for dropdown selection"""
    try:
        # First try to get tokens from local storage
        tokens = await get_valid_asana_tokens(user_id)
        
        if tokens:
            access_token = tokens["access_token"]
        elif supabase:
            # Fall back to Supabase if local tokens not available
            conn_result = supabase.table("integration_connections")\
                .select("*")\
                .eq("user_id", user_id)\
                .eq("integration_type", "asana")\
                .execute()
            
            if not conn_result.data or len(conn_result.data) == 0:
                raise HTTPException(status_code=404, detail="Asana not connected")
            
            connection = conn_result.data[0]
            access_token = connection["access_token"]
        else:
            raise HTTPException(status_code=404, detail="Asana not connected")
        client = AsanaClient(access_token)
        
        # Fetch user's projects
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            # First get user info
            user_res = await http_client.get(
                f"{client.base_url}/users/me",
                headers=client._headers()
            )
            if user_res.status_code != 200:
                return {"projects": []}
            
            user_data = user_res.json().get("data", {})
            workspace_id = user_data.get("workspaces", [{}])[0].get("gid") if user_data.get("workspaces") else None
            
            if not workspace_id:
                return {"projects": []}
            
            # Get projects
            projects_res = await http_client.get(
                f"{client.base_url}/projects",
                headers=client._headers(),
                params={
                    "workspace": workspace_id,
                    "opt_fields": "gid,name,archived",
                    "limit": 50
                }
            )
            
            if projects_res.status_code != 200:
                return {"projects": []}
            
            projects_data = projects_res.json().get("data", [])
            
            # Filter out archived projects
            active_projects = [
                {
                    "id": proj.get("gid"),
                    "name": proj.get("name", "Unnamed Project"),
                    "archived": proj.get("archived", False)
                }
                for proj in projects_data if not proj.get("archived", False)
            ]
            
            return {"projects": active_projects}
            
    except Exception as e:
        print(f"Error fetching Asana projects: {e}")
        return {"projects": []}


# ==============================================================================
# ADDITIONAL ASANA API ENDPOINTS
# ==============================================================================

@router.get("/asana/api/projects/{project_id}")
async def get_asana_project_details(
    project_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Get details for a specific Asana project"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.get(
                f"{client.base_url}/projects/{project_id}",
                headers=client._headers(),
                params={
                    "opt_fields": "gid,name,notes,created_at,due_date,current_status,owner,public,archived,team"
                }
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch project")
            
            data = response.json().get("data", {})
            return {
                "gid": data.get("gid"),
                "name": data.get("name"),
                "notes": data.get("notes", ""),
                "created_at": data.get("created_at"),
                "due_date": data.get("due_date"),
                "current_status": data.get("current_status"),
                "owner": data.get("owner"),
                "public": data.get("public", False),
                "archived": data.get("archived", False),
                "team": data.get("team")
            }
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana project details: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch project: {str(e)}")


@router.get("/asana/api/projects/{project_id}/tasks")
async def get_asana_project_tasks(
    project_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Get tasks for a specific Asana project"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.get(
                f"{client.base_url}/projects/{project_id}/tasks",
                headers=client._headers(),
                params={
                    "opt_fields": "gid,name,notes,completed,due_on,assignee.name",
                    "limit": 100
                }
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch project tasks")
            
            tasks_data = response.json().get("data", [])
            
            tasks = []
            for task in tasks_data:
                assignee_data = task.get("assignee") or {}
                tasks.append({
                    "gid": task.get("gid"),
                    "name": task.get("name"),
                    "notes": task.get("notes", ""),
                    "completed": task.get("completed", False),
                    "due_on": task.get("due_on"),
                    "assignee": assignee_data.get("name") if assignee_data else None
                })
            
            return {"tasks": tasks}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana project tasks: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch project tasks: {str(e)}")


@router.get("/asana/api/projects/{project_id}/members")
async def get_asana_project_members(
    project_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Get members for a specific Asana project"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            # Get project members (followers)
            response = await http_client.get(
                f"{client.base_url}/projects/{project_id}",
                headers=client._headers(),
                params={
                    "opt_fields": "members.name,members.email"
                }
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch project members")
            
            data = response.json().get("data", {})
            members_data = data.get("members", [])
            
            members = []
            for member in members_data:
                members.append({
                    "gid": member.get("gid"),
                    "name": member.get("name"),
                    "email": member.get("email")
                })
            
            return {"members": members}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana project members: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch project members: {str(e)}")


@router.get("/asana/api/tasks/{task_id}/comments")
async def get_asana_task_comments(
    task_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Get comments/stories for a specific Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.get(
                f"{client.base_url}/tasks/{task_id}/stories",
                headers=client._headers(),
                params={
                    "opt_fields": "gid,text,created_at,created_by.name,type"
                }
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch comments")
            
            stories_data = response.json().get("data", [])
            
            # Filter for comments only
            comments = []
            for story in stories_data:
                if story.get("type") == "comment":
                    created_by = story.get("created_by") or {}
                    comments.append({
                        "gid": story.get("gid"),
                        "text": story.get("text", ""),
                        "created_at": story.get("created_at"),
                        "created_by": created_by.get("name") if created_by else None
                    })
            
            return {"comments": comments}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana task comments: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch comments: {str(e)}")


@router.post("/asana/api/tasks/{task_id}/comments")
async def add_asana_task_comment(
    task_id: str,
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Add a comment to an Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        body = await request.json()
        text = body.get("text", "")
        
        if not text:
            raise HTTPException(status_code=400, detail="Comment text is required")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.post(
                f"{client.base_url}/tasks/{task_id}/stories",
                headers=client._headers(),
                json={"data": {"text": text}}
            )
            
            if response.status_code not in [200, 201]:
                raise HTTPException(status_code=response.status_code, detail="Failed to add comment")
            
            return {"success": True, "message": "Comment added"}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error adding Asana task comment: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to add comment: {str(e)}")


@router.get("/asana/api/tasks/{task_id}/attachments")
async def get_asana_task_attachments(
    task_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Get attachments for a specific Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.get(
                f"{client.base_url}/tasks/{task_id}/attachments",
                headers=client._headers(),
                params={
                    "opt_fields": "gid,name,download_url,view_url,created_at"
                }
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch attachments")
            
            attachments_data = response.json().get("data", [])
            
            attachments = []
            for att in attachments_data:
                attachments.append({
                    "gid": att.get("gid"),
                    "name": att.get("name"),
                    "download_url": att.get("download_url"),
                    "view_url": att.get("view_url"),
                    "created_at": att.get("created_at")
                })
            
            return {"attachments": attachments}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching Asana task attachments: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch attachments: {str(e)}")


@router.post("/asana/api/tasks")
async def create_asana_task(
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Create a new Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        body = await request.json()
        
        client = AsanaClient(tokens["access_token"])
        
        # Get workspace for the user
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            user_res = await http_client.get(
                f"{client.base_url}/users/me",
                headers=client._headers()
            )
            if user_res.status_code != 200:
                raise HTTPException(status_code=401, detail="Failed to get user info")
            
            user_data = user_res.json().get("data", {})
            workspaces = user_data.get("workspaces", [])
            if not workspaces:
                raise HTTPException(status_code=400, detail="No workspace found")
            
            workspace_id = workspaces[0].get("gid")
            
            # Build task data
            task_data = {
                "name": body.get("name", "New Task"),
                "workspace": workspace_id
            }
            
            if body.get("notes"):
                task_data["notes"] = body["notes"]
            if body.get("due_on"):
                task_data["due_on"] = body["due_on"]
            if body.get("projects"):
                task_data["projects"] = body["projects"]
            
            # Create task
            response = await http_client.post(
                f"{client.base_url}/tasks",
                headers=client._headers(),
                json={"data": task_data}
            )
            
            if response.status_code not in [200, 201]:
                raise HTTPException(status_code=response.status_code, detail="Failed to create task")
            
            created_task = response.json().get("data", {})
            return {
                "success": True,
                "task": {
                    "gid": created_task.get("gid"),
                    "name": created_task.get("name")
                }
            }
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating Asana task: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to create task: {str(e)}")


@router.put("/asana/api/tasks/{task_id}")
async def update_asana_task(
    task_id: str,
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Update an Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        body = await request.json()
        
        client = AsanaClient(tokens["access_token"])
        
        # Build update data
        update_data = {}
        if "name" in body:
            update_data["name"] = body["name"]
        if "notes" in body:
            update_data["notes"] = body["notes"]
        if "due_on" in body:
            update_data["due_on"] = body["due_on"]
        if "completed" in body:
            update_data["completed"] = body["completed"]
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.put(
                f"{client.base_url}/tasks/{task_id}",
                headers=client._headers(),
                json={"data": update_data}
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to update task")
            
            updated_task = response.json().get("data", {})
            return {
                "success": True,
                "task": {
                    "gid": updated_task.get("gid"),
                    "name": updated_task.get("name"),
                    "completed": updated_task.get("completed")
                }
            }
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error updating Asana task: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to update task: {str(e)}")


@router.delete("/asana/api/tasks/{task_id}")
async def delete_asana_task(
    task_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Delete an Asana task"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.delete(
                f"{client.base_url}/tasks/{task_id}",
                headers=client._headers()
            )
            
            if response.status_code not in [200, 204]:
                raise HTTPException(status_code=response.status_code, detail="Failed to delete task")
            
            return {"success": True, "message": "Task deleted"}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error deleting Asana task: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to delete task: {str(e)}")


@router.put("/asana/api/projects/{project_id}")
async def update_asana_project(
    project_id: str,
    request: Request,
    user_id: str = Depends(get_user_id_from_token)
):
    """Update an Asana project"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        body = await request.json()
        
        client = AsanaClient(tokens["access_token"])
        
        # Build update data
        update_data = {}
        if "name" in body:
            update_data["name"] = body["name"]
        if "notes" in body:
            update_data["notes"] = body["notes"]
        if "due_date" in body:
            update_data["due_date"] = body["due_date"]
        if "public" in body:
            update_data["public"] = body["public"]
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.put(
                f"{client.base_url}/projects/{project_id}",
                headers=client._headers(),
                json={"data": update_data}
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail="Failed to update project")
            
            updated_project = response.json().get("data", {})
            return {
                "success": True,
                "project": {
                    "gid": updated_project.get("gid"),
                    "name": updated_project.get("name")
                }
            }
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error updating Asana project: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to update project: {str(e)}")


@router.delete("/asana/api/projects/{project_id}")
async def delete_asana_project(
    project_id: str,
    user_id: str = Depends(get_user_id_from_token)
):
    """Delete an Asana project"""
    try:
        tokens = await get_valid_asana_tokens(user_id)
        if not tokens:
            raise HTTPException(status_code=401, detail="Asana not connected")
        
        client = AsanaClient(tokens["access_token"])
        
        async with httpx.AsyncClient(timeout=30.0) as http_client:
            response = await http_client.delete(
                f"{client.base_url}/projects/{project_id}",
                headers=client._headers()
            )
            
            if response.status_code not in [200, 204]:
                raise HTTPException(status_code=response.status_code, detail="Failed to delete project")
            
            return {"success": True, "message": "Project deleted"}
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error deleting Asana project: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to delete project: {str(e)}")








