from fastapi import FastAPI, HTTPException, status, Depends,Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Any, Optional

import requests
import json

BASE_URL = "https://app.asana.com/api/1.0"

class AsanaClient_mod:
    def __init__(self, api_key: str):
        self.headers = {"Authorization": f"Bearer {api_key}"}

    # -------------------
    # Validate API Key
    # -------------------
    def validate_api_key(self):
        """Validate the API key by attempting to fetch user info"""
        try:
            url = f"{BASE_URL}/users/me"
            response = requests.get(url, headers=self.headers)
            return response.status_code == 200
        except:
            return False

    # -------------------
    # Workspaces
    # -------------------
    def get_workspaces(self):
        url = f"{BASE_URL}/workspaces"
        res = requests.get(url, headers=self.headers).json()
        return [self.format_workspace(ws) for ws in res.get("data", [])]

    def format_workspace(self, ws: dict) -> dict:
        return {
            "workspace_id": ws.get("gid"),
            "name": ws.get("name"),
            "resource_type": ws.get("resource_type")
        }

    # -------------------
    # Projects
    # -------------------
    def get_projects(self, workspace_gid: str):
        url = f"{BASE_URL}/projects?workspace={workspace_gid}"
        res = requests.get(url, headers=self.headers).json()
        return [self.format_project(p) for p in res.get("data", [])]

    def format_project(self, project: dict) -> dict:
        return {
            "project_id": project.get("gid"),
            "name": project.get("name"),
            "resource_type": project.get("resource_type")
        }

    # -------------------
    # Tasks
    # -------------------

    def get_tasks(self, project_gid: str):
        """Fetch all tasks for a given project with full details."""
        url = f"{BASE_URL}/projects/{project_gid}/tasks"
        res = requests.get(url, headers=self.headers).json()

        tasks = []
        for t in res.get("data", []):
            # get full task details by gid
            details = self.get_task_details(t["gid"])
            tasks.append(details)

        return tasks

    def get_task_details(self, task_gid: str):
        """Fetch details for a specific task by gid."""
        url = f"{BASE_URL}/tasks/{task_gid}"
        res = requests.get(url, headers=self.headers).json()
        return self.format_task(res.get("data", {}))

    def format_task(self, task: dict) -> dict:
        """Extract and normalize task details."""

        # Custom fields
        custom_fields = {}
        for field in task.get("custom_fields", []):
            custom_fields[field.get("name")] = field.get("display_value")

        # Assignee
        assignee = None
        if task.get("assignee"):
            assignee = task["assignee"].get("name")

        # Followers
        followers = [f.get("name") for f in task.get("followers", [])]

        # Build filtered dict with only what you want
        filtered_task = {
            "Name": task.get("name"),
            "Assignee": assignee or "Unassigned",
            "Priority": custom_fields.get("Priority", "Not set"),
            "Status": custom_fields.get("Status", "Not set"),
            "Due Date": task.get("due_on") or "No due date",
            "Followers": ", ".join(followers) if followers else None,
            "Notes": task.get("notes") if task.get("notes") else "(empty)",
            "Link": task.get("permalink_url"),
        }

        return filtered_task
    

app = FastAPI(title="Asana RAG Bot API", version="1.0.0")

# CORS middleware to allow frontend access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global variable to store the current client
current_asana_client: Optional[AsanaClient_mod] = None

# Pydantic models
class AuthRequest(BaseModel):
    api_key: str

class TaskCreate(BaseModel):
    name: str
    notes: Optional[str] = ""
    projects: Optional[List[str]] = []
    assignee: Optional[str] = None
    due_on: Optional[str] = None
    start_on: Optional[str] = None

class ChatMessage(BaseModel):
    message: str
    context: Optional[str] = None

class DropRequest(BaseModel):
    selected_items: List[Dict[str, Any]]

class TaskPayload(BaseModel):
    id: str
    name: str
    notes: Optional[str] = None
    priority: Optional[str] = None
    estimated_time: Optional[str] = None

class AddTasksRequest(BaseModel):
    tasks: List[TaskPayload]
    workspace_gid: str
    project_gid: Optional[str] = None

# Dependency to get the current Asana client
async def get_asana_client():
    if current_asana_client is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please authenticate with Asana API key first."
        )
    return current_asana_client

# Health check endpoint
@app.get("/health")
async def health_check():
    return {"status": "healthy", "message": "Asana RAG Bot API is running"}

api=''
# Authentication endpoint
@app.post("/api/asana/auth")
async def authenticate(auth_request: AuthRequest):
    global current_asana_client
    global api
    try:
        client = AsanaClient_mod(auth_request.api_key)
        
        # Validate the API key
        if not client.validate_api_key():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid API key"
            )
        
        current_asana_client = client
        api=auth_request.api_key
        print(api)
        return {"message": "Authentication successful", "status": "authenticated"}
    
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication failed: {str(e)}"
        )

# Asana API endpoints
@app.get("/api/asana/workspaces")
async def get_workspaces(client: AsanaClient_mod = Depends(get_asana_client)):
    try:
        workspaces = client.get_workspaces()
        # print({"blejjj",workspaces})
        return {"data": workspaces}
    

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/asana/projects/{workspace_id}")
async def get_projects(workspace_id: str, client: AsanaClient_mod = Depends(get_asana_client)):
    try:
        projects = client.get_projects(workspace_id)
        print(projects)
        return {"data": projects}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/asana/tasks/{project_id}")
async def get_tasks(project_id: str, client: AsanaClient_mod = Depends(get_asana_client)):
    try:
        tasks = client.get_tasks(project_id)
        print("Tasks:")
        for t in tasks:
            print(t)   # now prints clean filtered tasks
            print("\n\n")

        if not tasks:
            print("⚠️ No tasks found in project.")
        
        return {"data": tasks}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/asana/add-tasks")
async def add_tasks(request: Request):
    data = await request.json()
    print("✅ Received tasks from frontend:")
    for task in data:
        print(task)  # each task is a dict (Name, Assignee, Priority, etc.)

    return {"status": "ok", "count": len(data)}