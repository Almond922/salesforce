import httpx
import os
from datetime import datetime, timedelta
from typing import Optional, Dict, List
from dotenv import load_dotenv

load_dotenv()

HUBSPOT_CLIENT_ID = os.getenv("HUBSPOT_CLIENT_ID")
HUBSPOT_CLIENT_SECRET = os.getenv("HUBSPOT_CLIENT_SECRET")
HUBSPOT_REDIRECT_URI = os.getenv("HUBSPOT_REDIRECT_URI")

class HubSpotClient:
    def __init__(self, access_token: str):
        self.access_token = access_token
        self.base_url = "https://api.hubapi.com"
    
    async def get_all_owners(self) -> Dict[str, str]:
        """Fetch all owners from HubSpot and return a map of ID -> Full Name"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            try:
                # Fetch owners (limit 100 should cover most teams, pagination can be added if needed)
                response = await client.get(
                    f"{self.base_url}/crm/v3/owners",
                    headers=headers,
                    params={"limit": 100, "archived": "false"}
                )
                
                if response.status_code != 200:
                    print(f"Warning: Could not fetch owners: {response.status_code}")
                    return {}
                
                data = response.json()
                owner_map = {}
                
                for owner in data.get("results", []):
                    # Construct full name
                    first = owner.get("firstName", "")
                    last = owner.get("lastName", "")
                    full_name = f"{first} {last}".strip()
                    
                    # Fallback to email if name is missing
                    if not full_name:
                        full_name = owner.get("email", "Unknown User")
                        
                    owner_map[owner["id"]] = full_name
                    
                return owner_map
            except Exception as e:
                print(f"Error fetching owners: {e}")
                return {}

# In hubspot_client.py

    async def update_task_description(self, task_id: str, new_description: str) -> Dict:
        """Update the description (body) of a specific task with OVERRIDE logic"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            # 1. Get current body
            get_response = await client.get(
                f"{self.base_url}/crm/v3/objects/tasks/{task_id}",
                headers=headers,
                params={"properties": "hs_task_body"}
            )
            
            current_body = ""
            if get_response.status_code == 200:
                current_body = get_response.json().get("properties", {}).get("hs_task_body") or ""

            # 2. Define the marker for SpikedAI updates
            marker = "<br><hr><h3>✨ SpikedAI Latest Update</h3>"
            
            # 3. Override Logic: If marker exists, keep text BEFORE it and append new. 
            # If not, append marker + new.
            if marker in current_body:
                clean_body = current_body.split(marker)[0]
                updated_body = f"{clean_body}{marker}{new_description}"
            else:
                updated_body = f"{current_body}{marker}{new_description}"

            response = await client.patch(
                f"{self.base_url}/crm/v3/objects/tasks/{task_id}",
                headers=headers,
                json={
                    "properties": {
                        "hs_task_body": updated_body
                    }
                }
            )
            
            if response.status_code != 200:
                print(f"Error updating task description: {response.text}")
                
            response.raise_for_status()
            return response.json()

            
    async def get_tasks_associated_with_deal(self, deal_id: str) -> List[Dict]:
        """Fetch tasks associated with a specific deal, including Assignee Names"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            # 1. Start fetching owners in parallel (or just await it first for simplicity)
            owner_map = await self.get_all_owners()

            # 2. Search for tasks
            search_payload = {
                "filterGroups": [
                    {
                        "filters": [
                            {
                                "propertyName": "associations.deal",
                                "operator": "EQ",
                                "value": deal_id
                            },
                            {
                                "propertyName": "hs_task_status",
                                "operator": "NEQ",
                                "value": "COMPLETED"
                            }
                        ]
                    }
                ],
                "properties": [
                    "hs_task_subject",
                    "hs_task_body",
                    "hs_task_status",
                    "hs_task_priority",
                    "hs_timestamp",
                    "hubspot_owner_id"
                ]
            }

            response = await client.post(
                f"{self.base_url}/crm/v3/objects/tasks/search",
                headers=headers,
                json=search_payload
            )
            
            if response.status_code != 200:
                print(f"❌ ERROR SEARCHING TASKS for Deal {deal_id}: {response.status_code}")
                return []
                
            data = response.json()
            tasks = []
            
            for item in data.get("results", []):
                props = item.get("properties", {})
                owner_id = props.get("hubspot_owner_id")
                
                # Resolve name using the map we fetched
                assignee_name = owner_map.get(owner_id, "Unassigned") if owner_id else "Unassigned"

                tasks.append({
                    "task_id": item["id"],
                    "title": props.get("hs_task_subject", "Untitled Task"),
                    "description": props.get("hs_task_body", ""),
                    "status": props.get("hs_task_status", "WAITING"),
                    "priority": props.get("hs_task_priority", "LOW"),
                    "due_date": props.get("hs_timestamp"),
                    "assignee_id": owner_id, 
                    "assignee_name": assignee_name, # <--- Added this field
                    "deal_id": deal_id 
                })
                
            return tasks
    
    async def create_task_note(self, task_id: str, note_content: str) -> Dict:
        """Create a note specifically associated with a Task"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            note_response = await client.post(
                f"{self.base_url}/crm/v3/objects/notes",
                headers=headers,
                json={
                    "properties": {
                        "hs_note_body": note_content,
                        "hs_timestamp": str(int(datetime.now().timestamp() * 1000))
                    }
                }
            )
            note_response.raise_for_status()
            note_data = note_response.json()
            note_id = note_data["id"]
            
            assoc_response = await client.put(
                f"{self.base_url}/crm/v4/objects/notes/{note_id}/associations/tasks/{task_id}",
                headers=headers,
                json=[
                    {
                        "associationCategory": "HUBSPOT_DEFINED",
                        "associationTypeId": 202 
                    }
                ]
            )
            
            if assoc_response.status_code not in [200, 201, 204]:
                 print(f"Task Association failed: {assoc_response.text}")
            
            return note_data
    
    async def get_current_user_deals(self) -> Dict[str, Dict]:
        """Fetch all deals for the authenticated user, grouped by pipeline"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            # [ADD] Fetch owners map first to resolve IDs to Names
            owner_map = await self.get_all_owners()

            user_response = await client.get(
                f"{self.base_url}/oauth/v1/access-tokens/{self.access_token}",
                headers=headers
            )
            user_response.raise_for_status()
            user_data = user_response.json()
            user_id = user_data.get("user_id")
            
            deals_response = await client.post(
                f"{self.base_url}/crm/v3/objects/deals/search",
                headers=headers,
                json={
                    "filterGroups": [
                        # Group 1: You are the Primary Owner
                        {
                            "filters": [
                                {
                                    "propertyName": "hubspot_owner_id",
                                    "operator": "EQ",
                                    "value": str(user_id)
                                },
                                {
                                    "propertyName": "hs_is_closed",
                                    "operator": "EQ",
                                    "value": "false"
                                }
                            ]
                        },
                        
                       
                    ],
                    "properties": [
                        "dealname",
                        "dealstage",
                        "amount",
                        "closedate",
                        "pipeline",
                        "hubspot_owner_id",
                        "hs_priority",      # [ADD] Request Priority
                        
                    ],
                    "limit": 100
                }
            )
            deals_response.raise_for_status()
            deals_data = deals_response.json()
            
            pipelines_response = await client.get(
                f"{self.base_url}/crm/v3/pipelines/deals",
                headers=headers
            )
            pipelines_response.raise_for_status()
            pipelines_data = pipelines_response.json()
            
            pipeline_map = {}
            stage_map = {}
            for pipeline in pipelines_data.get("results", []):
                pipeline_id = pipeline["id"]
                pipeline_map[pipeline_id] = pipeline["label"]
                for stage in pipeline.get("stages", []):
                    stage_map[stage["id"]] = {
                        "label": stage["label"],
                        "pipeline": pipeline_id
                    }
            
            deals_by_pipeline = {}
            for deal in deals_data.get("results", []):
                properties = deal.get("properties", {})
                deal_id = deal["id"]
                
                pipeline_id = properties.get("pipeline", "default")
                pipeline_name = pipeline_map.get(pipeline_id, "Default Pipeline")
                
                stage_id = properties.get("dealstage", "")
                stage_info = stage_map.get(stage_id, {"label": "Unknown Stage"})
                
                contact_name = "No contact"
                try:
                    associations_response = await client.get(
                        f"{self.base_url}/crm/v3/objects/deals/{deal_id}/associations/contacts",
                        headers=headers
                    )
                    if associations_response.status_code == 200:
                        associations_data = associations_response.json()
                        if associations_data.get("results"):
                            contact_id = associations_data["results"][0]["id"]
                            contact_response = await client.get(
                                f"{self.base_url}/crm/v3/objects/contacts/{contact_id}",
                                headers=headers,
                                params={"properties": "firstname,lastname,email"}
                            )
                            if contact_response.status_code == 200:
                                contact_data = contact_response.json()
                                contact_props = contact_data.get("properties", {})
                                firstname = contact_props.get("firstname", "")
                                lastname = contact_props.get("lastname", "")
                                contact_name = f"{firstname} {lastname}".strip() or contact_props.get("email", "Unknown")
                except Exception as e:
                    print(f"Error fetching contact for deal {deal_id}: {e}")
                
                # [ADD] Resolve Owner Name and Priority
                owner_id = properties.get("hubspot_owner_id")
                owner_name = owner_map.get(owner_id, "Unknown Owner") if owner_id else "Unassigned"
                priority = properties.get("hs_priority", "Low")
                
                deal_obj = {
                    "deal_id": deal_id,
                    "deal_name": properties.get("dealname", "Untitled Deal"),
                    "stage": stage_info["label"],
                    "stage_id": stage_id,
                    "amount": properties.get("amount", "0"),
                    "close_date": properties.get("closedate"),
                    "pipeline_id": pipeline_id,
                    "pipeline_name": pipeline_name,
                    "contact_name": contact_name,
                    "owner_name": owner_name,        # [ADD] Added field
                    "priority": priority             # [ADD] Added field (keep as raw string, frontend handles formatting)
                }
                
                if pipeline_id not in deals_by_pipeline:
                    deals_by_pipeline[pipeline_id] = {
                        "pipeline_name": pipeline_name,
                        "deals": []
                    }
                deals_by_pipeline[pipeline_id]["deals"].append(deal_obj)
            
            return deals_by_pipeline
    
    async def create_engagement_note(self, deal_id: str, note_content: str) -> Dict:
        """Create an engagement note for a deal with MEDPIC analysis"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            try:
                note_response = await client.post(
                    f"{self.base_url}/crm/v3/objects/notes",
                    headers=headers,
                    json={
                        "properties": {
                            "hs_note_body": note_content,
                            "hs_timestamp": str(int(datetime.now().timestamp() * 1000))
                        }
                    }
                )
                
                note_response.raise_for_status()
                note_data = note_response.json()
                note_id = note_data["id"]
                
                association_response = await client.put(
                    f"{self.base_url}/crm/v4/objects/notes/{note_id}/associations/deals/{deal_id}",
                    headers=headers,
                    json=[
                        {
                            "associationCategory": "HUBSPOT_DEFINED",
                            "associationTypeId": 214 
                        }
                    ]
                )
                
                association_response.raise_for_status()
                return note_data
                
            except httpx.HTTPStatusError as e:
                print(f"HTTP error creating note: {e}")
                raise
            except Exception as e:
                print(f"Unexpected error creating note: {e}")
                raise
    
    async def create_task_for_deal(
        self,
        deal_id: str,
        title: str,
        description: str = "",
        priority: str = "MEDIUM",
        due_date: Optional[str] = None,
        owner_id: Optional[str] = None
    ) -> Dict:
        """Create a task in HubSpot and associate it with a deal"""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json"
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            # 1. Calculate due date if not provided (7 days from now)
            if not due_date:
                due_timestamp = int((datetime.now() + timedelta(days=7)).timestamp() * 1000)
            else:
                # Parse the date string and convert to timestamp
                due_datetime = datetime.fromisoformat(due_date.replace('Z', '+00:00'))
                due_timestamp = int(due_datetime.timestamp() * 1000)

            # 2. Get current user as default owner if not provided
            if not owner_id:
                user_response = await client.get(
                    f"{self.base_url}/oauth/v1/access-tokens/{self.access_token}",
                    headers=headers
                )
                user_response.raise_for_status()
                owner_id = str(user_response.json().get("user_id"))

            # 3. Create the task
            task_payload = {
                "properties": {
                    "hs_task_subject": title,
                    "hs_task_body": description,
                    "hs_task_status": "NOT_STARTED",
                    "hs_task_priority": priority.upper(),
                    "hs_timestamp": str(due_timestamp),
                    "hubspot_owner_id": owner_id,
                    "hs_task_type": "TODO"
                }
            }

            task_response = await client.post(
                f"{self.base_url}/crm/v3/objects/tasks",
                headers=headers,
                json=task_payload
            )
            task_response.raise_for_status()
            task_data = task_response.json()
            task_id = task_data["id"]

            print(f"✓ Created task {task_id}: {title}")

            # 4. Associate task with deal
            assoc_response = await client.put(
                f"{self.base_url}/crm/v4/objects/tasks/{task_id}/associations/deals/{deal_id}",
                headers=headers,
                json=[
                    {
                        "associationCategory": "HUBSPOT_DEFINED",
                        "associationTypeId": 216  # Task to Deal association
                    }
                ]
            )

            if assoc_response.status_code not in [200, 201, 204]:
                print(f"Warning: Task created but association failed: {assoc_response.text}")
            else:
                print(f"✓ Associated task {task_id} with deal {deal_id}")

            return {
                "task_id": task_id,
                "title": title,
                "status": "success"
            }

    @staticmethod
    async def exchange_code_for_token(code: str) -> Dict:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://api.hubapi.com/oauth/v1/token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": HUBSPOT_CLIENT_ID,
                    "client_secret": HUBSPOT_CLIENT_SECRET,
                    "redirect_uri": HUBSPOT_REDIRECT_URI,
                    "code": code
                }
            )
            response.raise_for_status()
            return response.json()
    
    @staticmethod
    async def refresh_access_token(refresh_token: str) -> Dict:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://api.hubapi.com/oauth/v1/token",
                data={
                    "grant_type": "refresh_token",
                    "client_id": HUBSPOT_CLIENT_ID,
                    "client_secret": HUBSPOT_CLIENT_SECRET,
                    "refresh_token": refresh_token
                }
            )
            response.raise_for_status()
            return response.json()
    @staticmethod
    async def get_account_info(access_token: str) -> Dict:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.hubapi.com/oauth/v1/access-tokens/{access_token}"
            )
            response.raise_for_status()
            return response.json()