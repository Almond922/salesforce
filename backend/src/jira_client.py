# jira_client.py

import httpx
import os
from datetime import datetime, timedelta
from typing import Optional, Dict, List
from dotenv import load_dotenv

load_dotenv()

JIRA_OAUTH_CLIENT_ID = os.getenv("JIRA_OAUTH_CLIENT_ID")
JIRA_OAUTH_CLIENT_SECRET = os.getenv("JIRA_OAUTH_CLIENT_SECRET")
JIRA_OAUTH_REDIRECT_URI = os.getenv("JIRA_OAUTH_REDIRECT_URI")

class JiraClient:
    def __init__(self, access_token: str, cloud_id: str):
        self.access_token = access_token
        self.cloud_id = cloud_id
        self.base_url = f"https://api.atlassian.com/ex/jira/{cloud_id}"
    
    async def get_current_user_tasks(self) -> Dict[str, Dict]:
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json"
        }
        
        # Added "priority" to fields
        jql = "(assignee=currentUser() OR assignee IS EMPTY) AND statusCategory!=Done ORDER BY updated DESC"
        fields = ["summary", "description", "status", "project", "duedate", "assignee", "priority", "parent", "issuetype"]
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/rest/api/3/search/jql",
                headers=headers,
                params={
                    "jql": jql,
                    "maxResults": 100,
                    "fields": ",".join(fields)
                }
            )
            response.raise_for_status()
            data = response.json()
                    # Separate parent tasks and subtasks
            parent_tasks = {}
            subtasks_map = {}  # Maps parent_key -> [subtasks]
            
            for issue in data.get("issues", []):
                fields_data = issue.get("fields", {})
                project = fields_data.get("project", {})
                status = fields_data.get("status", {})
                assignee = fields_data.get("assignee")
                priority = fields_data.get("priority") or {}
                issuetype = fields_data.get("issuetype", {})
                parent = fields_data.get("parent")
                
                # Safely extract description
                desc = fields_data.get("description") or {}
                description_text = ""
                if desc and isinstance(desc, dict):
                    try:
                        description_text = desc.get("content", [{}])[0].get("content", [{}])[0].get("text", "")
                    except (IndexError, AttributeError, KeyError):
                        pass
                
                task_obj = {
                    "task_key": issue.get("key", ""),
                    "title": fields_data.get("summary", "Untitled"),
                    "description": description_text,
                    "status": status.get("name", "Unknown"),
                    "project_key": project.get("key", ""),
                    "project_name": project.get("name", "Unknown Project"),
                    "due_date": fields_data.get("duedate"),
                    "assignee": assignee.get("displayName", "Unassigned") if assignee else "Unassigned",
                    "priority": priority.get("name", "Medium")
                }
                
                # Check if it's a subtask
                is_subtask = issuetype.get("subtask", False)
                
                if is_subtask and parent:
                    parent_key = parent.get("key")
                    if parent_key not in subtasks_map:
                        subtasks_map[parent_key] = []
                    subtasks_map[parent_key].append(task_obj)
                else:
                    # It's a parent task
                    task_key = issue.get("key", "")
                    parent_tasks[task_key] = task_obj
            
            # Nest subtasks under parent tasks
            for parent_key, subtasks in subtasks_map.items():
                if parent_key in parent_tasks:
                    parent_tasks[parent_key]["subtasks"] = subtasks
            
            # Group by project
            tasks_by_project = {}
            for task_key, task in parent_tasks.items():
                project_key = task["project_key"]
                if project_key not in tasks_by_project:
                    tasks_by_project[project_key] = {
                        "project_name": task["project_name"],
                        "tasks": []
                    }
                tasks_by_project[project_key]["tasks"].append(task)
            
            return tasks_by_project

    
    async def get_task_by_key(self, task_key: str) -> Dict:
        """Fetch a single task by its key with fresh data from Jira"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json"
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/rest/api/3/issue/{task_key}",
                headers=headers,
                params={
                    "fields": "summary,description,status,project,duedate,assignee,priority,parent,issuetype,subtasks"
                }
            )
            response.raise_for_status()
            issue = response.json()

            fields_data = issue.get("fields", {})
            project = fields_data.get("project", {})
            status = fields_data.get("status", {})
            assignee = fields_data.get("assignee")
            priority = fields_data.get("priority") or {}

            # Extract description
            desc = fields_data.get("description") or {}
            description_text = ""
            if desc and isinstance(desc, dict):
                try:
                    description_text = desc.get("content", [{}])[0].get("content", [{}])[0].get("text", "")
                except (IndexError, AttributeError, KeyError):
                    pass

            return {
                "task_key": issue.get("key", ""),
                "title": fields_data.get("summary", "Untitled"),
                "description": description_text,
                "status": status.get("name", "Unknown"),
                "project_key": project.get("key", ""),
                "project_name": project.get("name", "Unknown Project"),
                "due_date": fields_data.get("duedate"),
                "assignee": assignee.get("displayName", "Unassigned") if assignee else "Unassigned",
                "priority": priority.get("name", "Medium")
            }

    async def get_subtasks_for_task(self, parent_key: str) -> List[Dict]:
        """Fetch subtasks for a given parent task"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json"
        }

        jql = f"parent={parent_key} ORDER BY created ASC"

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/rest/api/3/search/jql",
                headers=headers,
                params={
                    "jql": jql,
                    "maxResults": 50,
                    "fields": "summary,description,status,project,duedate,assignee,priority"
                }
            )
            response.raise_for_status()
            data = response.json()

            subtasks = []
            for issue in data.get("issues", []):
                fields_data = issue.get("fields", {})
                project = fields_data.get("project", {})
                status = fields_data.get("status", {})
                assignee = fields_data.get("assignee")
                priority = fields_data.get("priority") or {}

                desc = fields_data.get("description") or {}
                description_text = ""
                if desc and isinstance(desc, dict):
                    try:
                        description_text = desc.get("content", [{}])[0].get("content", [{}])[0].get("text", "")
                    except (IndexError, AttributeError, KeyError):
                        pass

                subtasks.append({
                    "task_key": issue.get("key", ""),
                    "title": fields_data.get("summary", "Untitled"),
                    "description": description_text,
                    "status": status.get("name", "Unknown"),
                    "project_key": project.get("key", ""),
                    "project_name": project.get("name", "Unknown Project"),
                    "due_date": fields_data.get("duedate"),
                    "assignee": assignee.get("displayName", "Unassigned") if assignee else "Unassigned",
                    "priority": priority.get("name", "Medium")
                })

            return subtasks

    async def post_comment(self, issue_key: str, comment_text: str) -> Dict:
        """Post a comment to a Jira issue"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json",
            "Content-Type": "application/json"
        }

        comment_body = {
            "body": {
                "type": "doc",
                "version": 1,
                "content": [
                    {
                        "type": "paragraph",
                        "content": [
                            {
                                "type": "text",
                                "text": comment_text
                            }
                        ]
                    }
                ]
            }
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/rest/api/3/issue/{issue_key}/comment",
                headers=headers,
                json=comment_body
            )
            response.raise_for_status()
            return response.json()

    async def create_issue(self, project_key: str, summary: str, description: str = "",
                          issue_type: str = "Task", priority: str = "Medium") -> Dict:
        """Create a new issue in Jira"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json",
            "Content-Type": "application/json"
        }

        issue_data = {
            "fields": {
                "project": {
                    "key": project_key
                },
                "summary": summary,
                "description": {
                    "type": "doc",
                    "version": 1,
                    "content": [
                        {
                            "type": "paragraph",
                            "content": [
                                {
                                    "type": "text",
                                    "text": description or "Created from SpikedAI"
                                }
                            ]
                        }
                    ]
                },
                "issuetype": {
                    "name": issue_type
                },
                "priority": {
                    "name": priority
                }
            }
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/rest/api/3/issue",
                headers=headers,
                json=issue_data
            )
            response.raise_for_status()
            return response.json()

    @staticmethod
    async def exchange_code_for_token(code: str) -> Dict:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://auth.atlassian.com/oauth/token",
                json={
                    "grant_type": "authorization_code",
                    "client_id": JIRA_OAUTH_CLIENT_ID,
                    "client_secret": JIRA_OAUTH_CLIENT_SECRET,
                    "code": code,
                    "redirect_uri": JIRA_OAUTH_REDIRECT_URI
                }
            )
            response.raise_for_status()
            return response.json()
    
    @staticmethod
    async def refresh_access_token(refresh_token: str) -> Dict:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://auth.atlassian.com/oauth/token",
                json={
                    "grant_type": "refresh_token",
                    "client_id": JIRA_OAUTH_CLIENT_ID,
                    "client_secret": JIRA_OAUTH_CLIENT_SECRET,
                    "refresh_token": refresh_token
                }
            )
            response.raise_for_status()
            return response.json()
    
    @staticmethod
    async def get_accessible_resources(access_token: str) -> List[Dict]:
        headers = {"Authorization": f"Bearer {access_token}"}
        async with httpx.AsyncClient() as client:
            response = await client.get(
                "https://api.atlassian.com/oauth/token/accessible-resources",
                headers=headers
            )
            response.raise_for_status()
            return response.json()