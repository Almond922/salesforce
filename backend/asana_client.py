import httpx
import os
import json
from typing import List, Dict, Optional, Any
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path
import time

load_dotenv()


ASANA_OAUTH_CLIENT_ID = os.getenv("ASANA_OAUTH_CLIENT_ID")
ASANA_OAUTH_CLIENT_SECRET = os.getenv("ASANA_OAUTH_CLIENT_SECRET")
ASANA_OAUTH_REDIRECT_URI = os.getenv("ASANA_OAUTH_REDIRECT_URI")
APP_ENV = os.getenv("APP_ENV", "development")

# Token storage file path (for development only)
TOKEN_FILE_PATH = Path(__file__).parent.parent / "asana_tokens.json"

# Import supabase client for production token storage
supabase = None
if APP_ENV == "production":
    try:
        from dependencies import supabase as _supabase
        supabase = _supabase
    except Exception as e:
        print(f"[AsanaClient] Could not import supabase: {e}")


def ensure_token_file():
    """Create token file if it doesn't exist"""
    if not TOKEN_FILE_PATH.exists():
        TOKEN_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
        TOKEN_FILE_PATH.write_text(json.dumps({}))


def save_asana_tokens(tokens: Dict[str, Any]) -> bool:
    """
    Save tokens for a specific user (Supabase in production, file in dev)
    """
    user_id = tokens.get("user_id") or tokens.get("userId")
    if not user_id:
        print("No user_id provided in tokens")
        return False
    if APP_ENV == "production" and supabase:
        try:
            # Upsert into integration_connections table
            data = {
                "user_id": user_id,
                "integration_type": "asana",
                "access_token": tokens.get("access_token"),
                "refresh_token": tokens.get("refresh_token"),
                "expires_in": tokens.get("expires_in", 3600),
                "created_at": tokens.get("created_at", int(time.time() * 1000)),
                "status": "active"
            }
            supabase.table("integration_connections").upsert(
                data, on_conflict="user_id,integration_type"
            ).execute()
            return True
        except Exception as e:
            print(f"[AsanaClient] Error saving tokens to Supabase: {e}")
            return False
    else:
        # Development: use file
        try:
            ensure_token_file()
            all_tokens = json.loads(TOKEN_FILE_PATH.read_text())
            all_tokens[user_id] = {
                "access_token": tokens.get("access_token"),
                "refresh_token": tokens.get("refresh_token"),
                "expires_in": tokens.get("expires_in", 3600),
                "created_at": tokens.get("created_at", int(time.time() * 1000)),
                "data": tokens.get("data", {})
            }
            TOKEN_FILE_PATH.write_text(json.dumps(all_tokens, indent=2))
            return True
        except Exception as e:
            print(f"Error saving Asana tokens (dev): {e}")
            return False


def get_asana_tokens(user_id: str) -> Optional[Dict[str, Any]]:
    """
    Get tokens for a specific user (Supabase in production, file in dev)
    """
    if not user_id:
        return None
    if APP_ENV == "production" and supabase:
        try:
            result = supabase.table("integration_connections") \
                .select("*") \
                .eq("user_id", user_id) \
                .eq("integration_type", "asana") \
                .single() \
                .execute()
            if result.data:
                return {
                    "access_token": result.data.get("access_token"),
                    "refresh_token": result.data.get("refresh_token"),
                    "expires_in": result.data.get("expires_in", 3600),
                    "created_at": result.data.get("created_at", int(time.time() * 1000)),
                    "user_id": user_id
                }
            return None
        except Exception as e:
            print(f"[AsanaClient] Error reading tokens from Supabase: {e}")
            return None
    else:
        # Development: use file
        if not TOKEN_FILE_PATH.exists():
            return None
        try:
            all_tokens = json.loads(TOKEN_FILE_PATH.read_text())
            return all_tokens.get(user_id)
        except Exception as e:
            print(f"Error reading Asana tokens (dev): {e}")
            return None


def remove_asana_tokens(user_id: str) -> bool:
    """
    Remove tokens for a specific user (Supabase in production, file in dev)
    """
    if not user_id:
        return False
    if APP_ENV == "production" and supabase:
        try:
            supabase.table("integration_connections") \
                .delete() \
                .eq("user_id", user_id) \
                .eq("integration_type", "asana") \
                .execute()
            return True
        except Exception as e:
            print(f"[AsanaClient] Error removing tokens from Supabase: {e}")
            return False
    else:
        # Development: use file
        if not TOKEN_FILE_PATH.exists():
            return False
        try:
            all_tokens = json.loads(TOKEN_FILE_PATH.read_text())
            if user_id in all_tokens:
                del all_tokens[user_id]
                TOKEN_FILE_PATH.write_text(json.dumps(all_tokens, indent=2))
                return True
            return False
        except Exception as e:
            print(f"Error removing Asana tokens (dev): {e}")
            return False

class AsanaClient:
    def __init__(self, access_token: str):
        self.access_token = access_token
        self.base_url = "https://app.asana.com/api/1.0"

    def _headers(self):
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }

    @staticmethod
    async def exchange_code_for_token(code: str) -> Dict:
        """Exchange authorization code for access token"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://app.asana.com/-/oauth_token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": ASANA_OAUTH_CLIENT_ID,
                    "client_secret": ASANA_OAUTH_CLIENT_SECRET,
                    "redirect_uri": ASANA_OAUTH_REDIRECT_URI,
                    "code": code
                }
            )
            response.raise_for_status()
            return response.json()

    async def get_tasks(self) -> Dict[str, Dict]:
        """
        Fetch current user's tasks organized by project
        """
        tasks_by_project = {}

        async with httpx.AsyncClient(timeout=30.0) as client:
            # Get current user info
            user_res = await client.get(
                f"{self.base_url}/users/me",
                headers=self._headers()
            )
            if user_res.status_code != 200:
                print(f"❌ Failed to get user info: {user_res.status_code}")
                return tasks_by_project

            user_data = user_res.json().get("data", {})
            user_id = user_data.get("gid")
            workspaces = user_data.get("workspaces", [])
            
            if not workspaces:
                print("❌ No workspaces found for user")
                return tasks_by_project
            
            workspace_id = workspaces[0].get("gid")
            print(f"🔍 Fetching tasks for user {user_id} in workspace {workspace_id}")

            # Get assigned tasks - use workspace parameter instead of completed_since
            tasks_res = await client.get(
                f"{self.base_url}/tasks",
                headers=self._headers(),
                params={
                    "assignee": user_id,
                    "workspace": workspace_id,
                    "opt_fields": "gid,name,notes,completed,due_on,assignee.name,projects.name",
                    "limit": 100
                }
            )
            
            print(f"🔍 Tasks API response: {tasks_res.status_code}")

            if tasks_res.status_code != 200:
                error_text = tasks_res.text
                print(f"❌ Failed to fetch tasks: {tasks_res.status_code} - {error_text}")
                return tasks_by_project

            tasks_data = tasks_res.json().get("data", [])
            print(f"✅ Found {len(tasks_data)} tasks")
            
            for task in tasks_data:
                task_id = task.get("gid")
                title = task.get("name", "Untitled")
                description = task.get("notes", "")
                completed = task.get("completed", False)
                due_on = task.get("due_on")  # Include due date
                assignee_data = task.get("assignee") or {}
                assignee = assignee_data.get("name", "Unassigned") if assignee_data else "Unassigned"
                projects = [p.get("name", "Unknown") for p in task.get("projects", [])]
                
                # Organize by first project or use "Unassigned"
                project_name = projects[0] if projects else "Unassigned"
                
                if project_name not in tasks_by_project:
                    tasks_by_project[project_name] = {
                        "project_name": project_name,
                        "tasks": []
                    }
                
                tasks_by_project[project_name]["tasks"].append({
                    "task_id": task_id,
                    "gid": task_id,  # Also include gid for frontend compatibility
                    "title": title,
                    "name": title,  # Also include name for frontend compatibility
                    "description": description,
                    "notes": description,  # Also include notes for frontend compatibility
                    "completed": completed,
                    "due_on": due_on,  # Include due date
                    "assignee": assignee,
                    "projects": projects
                })

        return tasks_by_project

    async def get_tasks_by_ids(self, task_ids: List[str]) -> List[Dict]:
        tasks = []

        async with httpx.AsyncClient(timeout=30.0) as client:
            for task_id in task_ids:
                res = await client.get(
                    f"{self.base_url}/tasks/{task_id}",
                    headers=self._headers(),
                    params={
                        "opt_fields": "gid,name,notes,completed,due_on,assignee.name,projects.name"
                    }
                )

                if res.status_code != 200:
                    continue

                data = res.json().get("data", {})
                assignee_data = data.get("assignee") or {}
                tasks.append({
                    "task_id": task_id,
                    "gid": task_id,
                    "title": data.get("name"),
                    "name": data.get("name"),
                    "description": data.get("notes", ""),
                    "notes": data.get("notes", ""),
                    "completed": data.get("completed"),
                    "due_on": data.get("due_on"),
                    "assignee": assignee_data.get("name") if assignee_data else "Unassigned",
                    "projects": [p["name"] for p in data.get("projects", [])]
                })

        return tasks

    async def update_task_notes(self, task_id: str, ai_summary: str):
        """
        Append / override AI summary inside task notes
        """
        marker = "\n\n---\n✨ SpikedAI Meeting Update\n"

        async with httpx.AsyncClient(timeout=30.0) as client:
            # Get existing notes
            get_res = await client.get(
                f"{self.base_url}/tasks/{task_id}",
                headers=self._headers(),
                params={"opt_fields": "notes"}
            )

            existing_notes = ""
            if get_res.status_code == 200:
                existing_notes = get_res.json()["data"].get("notes", "")

            if marker in existing_notes:
                clean_notes = existing_notes.split(marker)[0]
            else:
                clean_notes = existing_notes

            updated_notes = f"{clean_notes}{marker}{ai_summary}"

            await client.put(
                f"{self.base_url}/tasks/{task_id}",
                headers=self._headers(),
                json={"data": {"notes": updated_notes}}
            )
    
    async def create_task(self, task_data: Dict) -> Dict:
        """Create a new task in Asana"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/tasks",
                headers=self._headers(),
                json={"data": task_data}
            )
            response.raise_for_status()
            return response.json().get("data", {})

    async def get_user_info(self) -> Dict:
        """Get current user info including workspace and GID"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/users/me",
                headers=self._headers()
            )
            response.raise_for_status()
            return response.json().get("data", {})

    async def create_task_batch(self, tasks: List[Dict]) -> tuple[List[Dict], List[Dict]]:
        """
        Create multiple tasks
        Returns: (created_tasks, failed_tasks)
        """
        created_tasks = []
        failed_tasks = []
        
        try:
            user_info = await self.get_user_info()
            workspace_id = user_info.get("workspaces", [{}])[0].get("gid")
            user_gid = user_info.get("gid")
            
            async with httpx.AsyncClient(timeout=30.0) as client:
                for task in tasks:
                    try:
                        task_payload = {
                            "name": task.get("name") or task.get("title", ""),
                            "notes": task.get("notes") or task.get("description", ""),
                            "due_on": task.get("due_on") or task.get("due_date"),
                            "workspace": workspace_id,
                            "assignee": user_gid
                        }
                        
                        response = await client.post(
                            f"{self.base_url}/tasks",
                            headers=self._headers(),
                            json={"data": task_payload}
                        )
                        response.raise_for_status()
                        created_tasks.append(response.json().get("data", {}))
                    except Exception as e:
                        failed_tasks.append({
                            "task": task.get("name") or task.get("title", ""),
                            "error": str(e)
                        })
        except Exception as e:
            print(f"Error in batch creation: {e}")
        
        return created_tasks, failed_tasks

    async def get_projects(self) -> List[Dict]:
        """Fetch all projects for the user's workspace"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                # Get workspace ID first
                user_res = await client.get(
                    f"{self.base_url}/users/me",
                    headers=self._headers()
                )
                if user_res.status_code != 200:
                    print(f"❌ Failed to get user info: {user_res.status_code}")
                    return []
                
                user_data = user_res.json().get("data", {})
                workspaces = user_data.get("workspaces", [])
                if not workspaces:
                    print("❌ No workspaces found")
                    return []
                
                workspace_id = workspaces[0].get("gid")
                print(f"🔍 Fetching projects for workspace {workspace_id}")
                
                # Get projects
                projects_res = await client.get(
                    f"{self.base_url}/projects",
                    headers=self._headers(),
                    params={
                        "workspace": workspace_id,
                        "opt_fields": "gid,name,notes,created_at,due_date,current_status,owner.name,public,archived,team.name",
                        "limit": 100
                    }
                )
                
                if projects_res.status_code != 200:
                    print(f"❌ Failed to fetch projects: {projects_res.status_code} - {projects_res.text}")
                    return []
                
                projects = projects_res.json().get("data", [])
                print(f"✅ Found {len(projects)} projects")
                return projects
        except Exception as e:
            print(f"❌ Error in get_projects: {e}")
            return []

    async def get_project_details(self, project_id: str) -> Dict:
        """Get details for a specific project"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    f"{self.base_url}/projects/{project_id}",
                    headers=self._headers(),
                    params={
                        "opt_fields": "gid,name,notes,created_at,due_date,current_status,owner.name,public,archived,team.name"
                    }
                )
                if response.status_code != 200:
                    print(f"❌ Failed to fetch project details: {response.status_code}")
                    return {}
                return response.json().get("data", {})
        except Exception as e:
            print(f"❌ Error in get_project_details: {e}")
            return {}

    async def get_project_members(self, project_id: str) -> List[Dict]:
        """Get members of a specific project"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    f"{self.base_url}/projects/{project_id}/members",
                    headers=self._headers(),
                    params={"opt_fields": "gid,name,email"}
                )
                if response.status_code != 200:
                    print(f"❌ Failed to fetch project members: {response.status_code}")
                    return []
                return response.json().get("data", [])
        except Exception as e:
            print(f"❌ Error in get_project_members: {e}")
            return []

    async def get_project_tasks(self, project_id: str) -> List[Dict]:
        """Get tasks in a specific project"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    f"{self.base_url}/projects/{project_id}/tasks",
                    headers=self._headers(),
                    params={
                        "opt_fields": "gid,name,notes,completed,due_on,assignee.name",
                        "limit": 100
                    }
                )
                if response.status_code != 200:
                    print(f"❌ Failed to fetch project tasks: {response.status_code}")
                    return []
                
                tasks = response.json().get("data", [])
                # Normalize task data
                normalized = []
                for t in tasks:
                    assignee_data = t.get("assignee") or {}
                    normalized.append({
                        "gid": t.get("gid"),
                        "name": t.get("name"),
                        "notes": t.get("notes", ""),
                        "completed": t.get("completed", False),
                        "due_on": t.get("due_on"),
                        "assignee": {"name": assignee_data.get("name", "Unassigned")} if assignee_data else None
                    })
                return normalized
        except Exception as e:
            print(f"❌ Error in get_project_tasks: {e}")
            return []

    async def create_project(self, name: str, notes: str = "", due_date: Optional[str] = None, public: bool = False) -> Dict:
        """Create a new personal project"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                user_res = await client.get(
                    f"{self.base_url}/users/me",
                    headers=self._headers()
                )
                if user_res.status_code != 200:
                    print(f"❌ Failed to get user info: {user_res.status_code}")
                    return {}
                
                workspace_id = user_res.json().get("data", {}).get("workspaces", [{}])[0].get("gid")
                
                project_data = {
                    "name": name,
                    "notes": notes,
                    "workspace": workspace_id,
                    "public": public
                }
                if due_date:
                    project_data["due_date"] = due_date
                
                response = await client.post(
                    f"{self.base_url}/projects",
                    headers=self._headers(),
                    json={"data": project_data}
                )
                if response.status_code not in [200, 201]:
                    print(f"❌ Failed to create project: {response.status_code} - {response.text}")
                    return {}
                return response.json().get("data", {})
        except Exception as e:
            print(f"❌ Error in create_project: {e}")
            return {}

    async def update_project(self, project_id: str, **kwargs) -> Dict:
        """Update a project"""
        try:
            data = {}
            for key in ["name", "notes", "due_date", "archived"]:
                if key in kwargs:
                    data[key] = kwargs[key]
            
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.put(
                    f"{self.base_url}/projects/{project_id}",
                    headers=self._headers(),
                    json={"data": data}
                )
                if response.status_code != 200:
                    print(f"❌ Failed to update project: {response.status_code}")
                    return {}
                return response.json().get("data", {})
        except Exception as e:
            print(f"❌ Error in update_project: {e}")
            return {}

    async def delete_project(self, project_id: str) -> bool:
        """Delete a project"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.delete(
                    f"{self.base_url}/projects/{project_id}",
                    headers=self._headers()
                )
                return response.status_code == 200
        except Exception as e:
            print(f"❌ Error in delete_project: {e}")
            return False

    async def add_project_members(self, project_id: str, members: List[str]) -> Dict:
        """Add members to a project"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/projects/{project_id}/addMembers",
                headers=self._headers(),
                json={"data": {"members": members}}
            )
            response.raise_for_status()
            return response.json().get("data", {})

    async def add_task_to_project(self, project_id: str, task_gid: str) -> Dict:
        """Add an existing task to a project"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            # Get project sections
            sections_res = await client.get(
                f"{self.base_url}/projects/{project_id}/sections",
                headers=self._headers()
            )
            sections = sections_res.json().get("data", [])
            
            if sections:
                section_id = sections[0].get("gid")
                response = await client.post(
                    f"{self.base_url}/sections/{section_id}/addTask",
                    headers=self._headers(),
                    json={"data": {"task": task_gid}}
                )
                response.raise_for_status()
                return response.json().get("data", {})
            return {}

    async def update_task(self, task_id: str, **kwargs) -> Dict:
        """Update a task"""
        try:
            data = {}
            for key in ["name", "notes", "due_on", "completed"]:
                if key in kwargs:
                    data[key] = kwargs[key]
            
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.put(
                    f"{self.base_url}/tasks/{task_id}",
                    headers=self._headers(),
                    json={"data": data}
                )
                if response.status_code != 200:
                    print(f"❌ Failed to update task: {response.status_code}")
                    return {}
                return response.json().get("data", {})
        except Exception as e:
            print(f"❌ Error in update_task: {e}")
            return {}

    async def delete_task(self, task_id: str) -> bool:
        """Delete a task"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.delete(
                    f"{self.base_url}/tasks/{task_id}",
                    headers=self._headers()
                )
                return response.status_code == 200
        except Exception as e:
            print(f"❌ Error in delete_task: {e}")
            return False

    async def get_filtered_tasks(self, project_id: Optional[str] = None, assignee: str = "me", 
                                  completed: Optional[bool] = None, limit: int = 100) -> List[Dict]:
        """Get filtered tasks with advanced filtering"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                user_res = await client.get(
                    f"{self.base_url}/users/me",
                    headers=self._headers()
                )
                if user_res.status_code != 200:
                    print(f"❌ Failed to get user info: {user_res.status_code}")
                    return []
                
                user_data = user_res.json().get("data", {})
                workspace_id = user_data.get("workspaces", [{}])[0].get("gid")
                user_gid = user_data.get("gid")
                
                params = {
                    "opt_fields": "gid,name,notes,completed,due_on,assignee.name,projects.name",
                    "limit": limit
                }
                
                if project_id:
                    params["project"] = project_id
                else:
                    params["workspace"] = workspace_id
                    if assignee == "me":
                        params["assignee"] = user_gid
                    else:
                        params["assignee"] = assignee
                
                response = await client.get(
                    f"{self.base_url}/tasks",
                    headers=self._headers(),
                    params=params
                )
                
                if response.status_code != 200:
                    print(f"❌ Failed to fetch filtered tasks: {response.status_code}")
                    return []
                
                tasks = response.json().get("data", [])
                
                # Filter by completed status if specified
                if completed is not None:
                    tasks = [t for t in tasks if t.get("completed") == completed]
                
                print(f"✅ Filtered tasks: {len(tasks)} results")
                return tasks
        except Exception as e:
            print(f"❌ Error in get_filtered_tasks: {e}")
            return []

    async def get_calendar_tasks(self, start_date: Optional[str] = None, end_date: Optional[str] = None) -> Dict:
        """Get tasks grouped by date for calendar view"""
        tasks_by_date = {}
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                user_res = await client.get(
                    f"{self.base_url}/users/me",
                    headers=self._headers()
                )
                if user_res.status_code != 200:
                    print(f"❌ Failed to get user info: {user_res.status_code}")
                    return {"tasksByDate": tasks_by_date}
                
                user_data = user_res.json().get("data", {})
                workspace_id = user_data.get("workspaces", [{}])[0].get("gid")
                user_gid = user_data.get("gid")
                
                params = {
                    "workspace": workspace_id,
                    "assignee": user_gid,
                    "opt_fields": "gid,name,notes,completed,due_on,assignee.name,projects.name",
                    "limit": 100
                }
                
                response = await client.get(
                    f"{self.base_url}/tasks",
                    headers=self._headers(),
                    params=params
                )
                
                if response.status_code != 200:
                    print(f"❌ Failed to fetch calendar tasks: {response.status_code}")
                    return {"tasksByDate": tasks_by_date}
                
                # Group by date and filter by date range
                for task in response.json().get("data", []):
                    due_on = task.get("due_on")
                    if due_on:
                        date_key = due_on.split("T")[0]
                        # Filter by date range if provided
                        if start_date and date_key < start_date:
                            continue
                        if end_date and date_key > end_date:
                            continue
                        if date_key not in tasks_by_date:
                            tasks_by_date[date_key] = []
                        tasks_by_date[date_key].append(task)
                
                print(f"✅ Found tasks for {len(tasks_by_date)} dates")
                return {"tasksByDate": tasks_by_date}
        except Exception as e:
            print(f"❌ Error in get_calendar_tasks: {e}")
            return {"tasksByDate": tasks_by_date}

    async def get_task_stats(self) -> Dict:
        """Get task statistics and analytics"""
        default_stats = {
            "totals": {"all": 0, "completed": 0, "overdue": 0, "pending": 0},
            "completionRate": 0,
            "byProject": {},
            "byDay": {}
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                user_res = await client.get(
                    f"{self.base_url}/users/me",
                    headers=self._headers()
                )
                if user_res.status_code != 200:
                    print(f"❌ Failed to get user info: {user_res.status_code}")
                    return default_stats
                
                user_data = user_res.json().get("data", {})
                workspace_id = user_data.get("workspaces", [{}])[0].get("gid")
                user_gid = user_data.get("gid")
                
                response = await client.get(
                    f"{self.base_url}/tasks",
                    headers=self._headers(),
                    params={
                        "workspace": workspace_id,
                        "assignee": user_gid,
                        "opt_fields": "name,completed,due_on,projects.name",
                        "limit": 100
                    }
                )
                
                if response.status_code != 200:
                    print(f"❌ Failed to fetch tasks for stats: {response.status_code}")
                    return default_stats
                
                tasks = response.json().get("data", [])
                today = datetime.now().date()
                
                completed_count = 0
                overdue_count = 0
                by_project = {}
                by_day = {}
                
                for t in tasks:
                    is_completed = t.get("completed", False)
                    if is_completed:
                        completed_count += 1
                    
                    # Check overdue - due_on is format "YYYY-MM-DD"
                    due_on = t.get("due_on")
                    if due_on and not is_completed:
                        try:
                            due_date = datetime.strptime(due_on, "%Y-%m-%d").date()
                            if due_date < today:
                                overdue_count += 1
                            # Count by day
                            if due_on not in by_day:
                                by_day[due_on] = 0
                            by_day[due_on] += 1
                        except ValueError:
                            pass
                    
                    # Count by project
                    projects = t.get("projects", [])
                    project_name = projects[0].get("name", "Unassigned") if projects else "Unassigned"
                    if project_name not in by_project:
                        by_project[project_name] = {"total": 0, "completed": 0}
                    by_project[project_name]["total"] += 1
                    if is_completed:
                        by_project[project_name]["completed"] += 1
                
                total = len(tasks)
                pending = total - completed_count
                completion_rate = round((completed_count / total * 100) if total > 0 else 0)
                
                print(f"✅ Stats: {total} total, {completed_count} completed, {overdue_count} overdue")
                
                return {
                    "totals": {
                        "all": total,
                        "completed": completed_count,
                        "overdue": overdue_count,
                        "pending": pending
                    },
                    "completionRate": completion_rate,
                    "byProject": by_project,
                    "byDay": by_day
                }
        except Exception as e:
            print(f"❌ Error in get_task_stats: {e}")
            return default_stats

    async def add_task_comment(self, task_id: str, text: str) -> Dict:
        """Add a comment to a task"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(
                    f"{self.base_url}/tasks/{task_id}/stories",
                    headers=self._headers(),
                    json={"data": {"text": text}}
                )
                if response.status_code not in [200, 201]:
                    print(f"❌ Failed to add comment: {response.status_code}")
                    return {}
                return response.json().get("data", {})
        except Exception as e:
            print(f"❌ Error in add_task_comment: {e}")
            return {}

    async def get_task_comments(self, task_id: str) -> List[Dict]:
        """Get comments for a task"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    f"{self.base_url}/tasks/{task_id}/stories",
                    headers=self._headers(),
                    params={
                        "opt_fields": "gid,text,created_at,created_by.name,resource_subtype"
                    }
                )
                if response.status_code != 200:
                    print(f"❌ Failed to get comments: {response.status_code}")
                    return []
                
                stories = response.json().get("data", [])
                return [s for s in stories if s.get("resource_subtype") == "comment_added"]
        except Exception as e:
            print(f"❌ Error in get_task_comments: {e}")
            return []

    async def upload_task_attachment(self, task_id: str, file_data: bytes, filename: str, mime_type: str) -> Dict:
        """Upload a file attachment to a task"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            files = {
                "file": (filename, file_data, mime_type)
            }
            response = await client.post(
                f"{self.base_url}/tasks/{task_id}/attachments",
                headers={"Authorization": f"Bearer {self.access_token}"},
                files=files
            )
            response.raise_for_status()
            return response.json().get("data", {})

    async def get_task_attachments(self, task_id: str) -> List[Dict]:
        """Get attachments for a task"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(
                    f"{self.base_url}/tasks/{task_id}/attachments",
                    headers=self._headers(),
                    params={"opt_fields": "gid,name,download_url,view_url,host,created_at,size"}
                )
                if response.status_code != 200:
                    print(f"❌ Failed to get attachments: {response.status_code}")
                    return []
                return response.json().get("data", [])
        except Exception as e:
            print(f"❌ Error in get_task_attachments: {e}")
            return []

    async def delete_attachment(self, attachment_id: str) -> bool:
        """Delete an attachment"""
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.delete(
                    f"{self.base_url}/attachments/{attachment_id}",
                    headers=self._headers()
                )
                return response.status_code == 200
        except Exception as e:
            print(f"❌ Error in delete_attachment: {e}")
            return False

    async def sync_summaries(self, tasks: List[Dict]) -> tuple[List[Dict], List[Dict]]:
        """
        Sync AI summaries to task notes
        Expects list of: {task_id, task_title, ai_summary}
        Returns: (updated_tasks, failed_tasks)
        """
        updated_tasks = []
        failed_tasks = []
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            for task in tasks:
                try:
                    task_id = task.get("task_id")
                    ai_summary = task.get("ai_summary")
                    
                    if not task_id or not ai_summary:
                        continue
                    
                    # Get existing notes
                    get_res = await client.get(
                        f"{self.base_url}/tasks/{task_id}",
                        headers=self._headers(),
                        params={"opt_fields": "name,notes"}
                    )
                    
                    existing_notes = ""
                    if get_res.status_code == 200:
                        existing_notes = get_res.json().get("data", {}).get("notes", "")
                    
                    # Append summary
                    marker = "\n\n---\n📊 AI SUMMARY:\n"
                    if marker in existing_notes:
                        updated_notes = existing_notes.split(marker)[0] + marker + ai_summary
                    else:
                        updated_notes = existing_notes + marker + ai_summary
                    
                    # Update task
                    await client.put(
                        f"{self.base_url}/tasks/{task_id}",
                        headers=self._headers(),
                        json={"data": {"notes": updated_notes}}
                    )
                    
                    updated_tasks.append({
                        "task_id": task_id,
                        "task_title": task.get("task_title"),
                        "status": "synced",
                        "synced_at": datetime.now().isoformat()
                    })
                    
                except Exception as e:
                    failed_tasks.append({
                        "task_id": task.get("task_id"),
                        "task_title": task.get("task_title"),
                        "error": str(e)
                    })
        
        return updated_tasks, failed_tasks

