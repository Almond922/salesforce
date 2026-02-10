# task_endpoints.py
"""
API endpoints for task extraction and creation from transcripts
"""

from fastapi import Depends, HTTPException
from typing import Optional
from datetime import datetime
import traceback

from task_extraction import (
    TaskExtractionRequest, 
    TaskExtractionResponse, 
    TaskCreationRequest,
    extract_action_items_prompt,
    parse_action_items_response,
    enhance_task_with_defaults,
    format_action_items_summary
)
from dependencies import get_user_id_from_token, supabase
from hubspot_client import HubSpotClient
from salesforce_client import SalesforceClient


# ==============================================================================
# TASK EXTRACTION FROM TRANSCRIPT - Helper Functions
# ==============================================================================

async def get_jira_client_with_refresh(user_id: str):
    """Helper function to get Jira client - import from integrations"""
    from integrations import get_jira_client_with_refresh as _get_jira_client
    return await _get_jira_client(user_id)


# ==============================================================================
# TASK EXTRACTION FROM TRANSCRIPT - API Endpoints
# ==============================================================================

async def extract_action_items_endpoint(
    request: TaskExtractionRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    Extract action items and tasks from a meeting transcript using AI.
    
    This endpoint analyzes a transcript (or summary) and identifies:
    - Action items and next steps
    - Task assignments
    - Follow-up items
    - Decisions requiring implementation
    
    Returns a structured list of action items that can be used to create tasks
    in Jira, HubSpot, or other platforms.
    """
    try:
        # Import query_groq from main
        from main import query_groq
        
        # Generate prompt for LLM
        prompt = extract_action_items_prompt(
            transcript=request.transcript,
            context=request.meeting_context
        )
        
        # Query LLM for action items
        messages = [{"role": "user", "content": prompt}]
        llm_response = await query_groq(messages)
        
        # Parse response into ActionItem objects
        action_items = parse_action_items_response(llm_response)
        
        # Enhance with defaults
        enhanced_items = []
        for item in action_items:
            enhanced = enhance_task_with_defaults(
                item,
                default_due_days=request.default_due_days,
                default_priority=request.default_priority
            )
            enhanced_items.append(enhanced)
        
        # Generate summary
        summary = format_action_items_summary(enhanced_items)
        
        return TaskExtractionResponse(
            action_items=enhanced_items,
            summary=summary,
            total_count=len(enhanced_items),
            extraction_timestamp=datetime.now().isoformat()
        )
        
    except Exception as e:
        print(f"Error extracting action items: {e}")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to extract action items: {str(e)}"
        )


async def create_tasks_from_action_items_endpoint(
    request: TaskCreationRequest,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    Create tasks in the specified integration (Jira/HubSpot/Salesforce) from extracted action items.
    
    This endpoint takes a list of action items and creates corresponding tasks
    in the user's connected integration platform. It can optionally auto-track
    the created tasks for progress monitoring.
    """
    try:
        integration_type = request.integration_type.lower()
        created_tasks = []
        failed_tasks = []
        
        if integration_type == "jira":
            # Validate project_key is provided
            if not request.project_key:
                raise HTTPException(
                    status_code=400,
                    detail="project_key is required for Jira task creation"
                )
            
            # Get Jira client
            client, refresh_and_retry = await get_jira_client_with_refresh(user_id)
            
            # Get connection info for tracking
            conn_result = supabase.table("integration_connections")\
                .select("*")\
                .eq("user_id", user_id)\
                .eq("integration_type", "jira")\
                .single()\
                .execute()
            
            if not conn_result.data:
                raise HTTPException(status_code=404, detail="Jira connection not found")
            
            connection_id = conn_result.data["id"]
            
            # Create each task in Jira
            for item in request.action_items:
                try:
                    # Map priority
                    jira_priority = item.priority if item.priority else "Medium"
                    
                    # Create issue
                    result = await client.create_issue(
                        project_key=request.project_key,
                        summary=item.title,
                        description=item.description or f"Created from meeting action items.\n\nAssignee: {item.assignee or 'Unassigned'}",
                        issue_type="Task",
                        priority=jira_priority
                    )
                    
                    task_key = result.get("key")
                    task_id = result.get("id")
                    
                    # Auto-track if requested
                    if request.auto_track:
                        now = datetime.now().isoformat()
                        tracking_data = {
                            "connection_id": connection_id,
                            "task_key": task_key,
                            "task_id": task_id,
                            "title": item.title,
                            "project_key": request.project_key,
                            "status": "To Do",
                            "priority": jira_priority,
                            "assignee": item.assignee,
                            "created_at": now,
                            "updated_at": now,
                            "metadata": {
                                "auto_tracked": True,
                                "created_from_ai": True,
                                "category": item.category,
                                "due_date": item.due_date
                            }
                        }
                        supabase.table("integration_tasks").insert(tracking_data).execute()
                    
                    created_tasks.append({
                        "task_key": task_key,
                        "task_id": task_id,
                        "title": item.title,
                        "url": result.get("self"),
                        "original_action_item": item.dict()
                    })
                    
                except Exception as e:
                    print(f"Error creating Jira task '{item.title}': {e}")
                    failed_tasks.append({
                        "title": item.title,
                        "error": str(e)
                    })
        
        elif integration_type == "hubspot":
            # Validate deal_id is provided
            if not request.deal_id:
                raise HTTPException(
                    status_code=400,
                    detail="deal_id is required for HubSpot task creation"
                )
            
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
            
            # Create each task in HubSpot
            for item in request.action_items:
                try:
                    # Map priority (HubSpot uses different format)
                    hubspot_priority = item.priority.upper() if item.priority else "MEDIUM"
                    
                    result = await client.create_task_for_deal(
                        deal_id=request.deal_id,
                        title=item.title,
                        description=item.description or "",
                        priority=hubspot_priority,
                        due_date=item.due_date
                    )
                    
                    created_tasks.append({
                        "task_id": result.get("id"),
                        "title": item.title,
                        "url": f"https://app.hubspot.com/contacts/{conn_result.data.get('portal_id')}/task/{result.get('id')}",
                        "original_action_item": item.dict()
                    })
                    
                except Exception as e:
                    print(f"Error creating HubSpot task '{item.title}': {e}")
                    failed_tasks.append({
                        "title": item.title,
                        "error": str(e)
                    })
        
        elif integration_type == "salesforce":
            # Validate opportunity_id is provided
            if not request.deal_id:
                raise HTTPException(
                    status_code=400,
                    detail="deal_id (opportunity_id) is required for Salesforce task creation"
                )
            
            # Get Salesforce connection
            conn_result = supabase.table("integration_connections")\
                .select("*")\
                .eq("user_id", user_id)\
                .eq("integration_type", "salesforce")\
                .single()\
                .execute()
            
            if not conn_result.data:
                raise HTTPException(status_code=404, detail="Salesforce connection not found")
            
            access_token = conn_result.data["access_token"]
            instance_url = conn_result.data.get("instance_url")
            
            if not instance_url:
                raise HTTPException(status_code=400, detail="Salesforce instance URL not found")
            
            client = SalesforceClient(access_token, instance_url)
            
            # Get connection ID for tracking
            connection_id = conn_result.data["id"]
            
            # Create each task in Salesforce
            for item in request.action_items:
                try:
                    # Map priority to Salesforce format
                    # Salesforce priorities: High, Normal, Low
                    sf_priority = "High" if item.priority == "High" else \
                                  "Low" if item.priority == "Low" else "Normal"
                    
                    # Create task in Salesforce
                    result = await client.create_task_for_opportunity(
                        opportunity_id=request.deal_id,
                        title=item.title,
                        description=item.description or f"Created from meeting action items.\n\nAssignee: {item.assignee or 'Unassigned'}",
                        priority=sf_priority,
                        due_date=item.due_date
                    )
                    
                    task_id = result.get("task_id")
                    
                    # Auto-track if requested
                    if request.auto_track:
                        now = datetime.now().isoformat()
                        tracking_data = {
                            "connection_id": connection_id,
                            "task_key": task_id,  # Salesforce uses task ID as key
                            "task_id": task_id,
                            "title": item.title,
                            "project_key": "SF",  # Salesforce identifier
                            "status": "Not Started",
                            "priority": sf_priority,
                            "assignee": item.assignee,
                            "created_at": now,
                            "updated_at": now,
                            "metadata": {
                                "auto_tracked": True,
                                "created_from_ai": True,
                                "category": item.category,
                                "due_date": item.due_date,
                                "opportunity_id": request.deal_id
                            }
                        }
                        supabase.table("integration_tasks").insert(tracking_data).execute()
                    
                    created_tasks.append({
                        "task_key": task_id,
                        "task_id": task_id,
                        "title": item.title,
                        "url": f"{instance_url}/{task_id}",
                        "original_action_item": item.dict()
                    })
                    
                except Exception as e:
                    print(f"Error creating Salesforce task '{item.title}': {e}")
                    traceback.print_exc()
                    failed_tasks.append({
                        "title": item.title,
                        "error": str(e)
                    })
        
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported integration type: {integration_type}. Use 'jira', 'hubspot', or 'salesforce'"
            )
        
        return {
            "message": f"Created {len(created_tasks)} of {len(request.action_items)} tasks in {integration_type.title()}",
            "integration_type": integration_type,
            "created_tasks": created_tasks,
            "failed_tasks": failed_tasks,
            "success_count": len(created_tasks),
            "failure_count": len(failed_tasks),
            "auto_tracked": request.auto_track
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error creating tasks from action items: {e}")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create tasks: {str(e)}"
        )


async def extract_and_create_tasks_endpoint(
    transcript: str,
    integration_type: str,
    project_key: Optional[str] = None,
    deal_id: Optional[str] = None,
    meeting_context: Optional[str] = None,
    default_priority: str = "Medium",
    default_due_days: int = 7,
    auto_track: bool = True,
    user_id: str = Depends(get_user_id_from_token)
):
    """
    One-step endpoint: Extract action items from transcript AND create tasks.
    
    This is a convenience endpoint that combines extraction and creation.
    It analyzes the transcript, extracts action items, and immediately creates
    them as tasks in the specified integration.
    """
    try:
        # Step 1: Extract action items
        extraction_request = TaskExtractionRequest(
            transcript=transcript,
            meeting_context=meeting_context,
            extract_assignees=True,
            default_priority=default_priority,
            default_due_days=default_due_days
        )
        
        extraction_response = await extract_action_items_endpoint(
            request=extraction_request,
            user_id=user_id
        )
        
        # Step 2: Create tasks from extracted items
        if extraction_response.action_items:
            creation_request = TaskCreationRequest(
                action_items=extraction_response.action_items,
                integration_type=integration_type,
                project_key=project_key,
                deal_id=deal_id,
                auto_track=auto_track
            )
            
            creation_response = await create_tasks_from_action_items_endpoint(
                request=creation_request,
                user_id=user_id
            )
            
            return {
                "extraction": {
                    "summary": extraction_response.summary,
                    "total_items": extraction_response.total_count,
                    "timestamp": extraction_response.extraction_timestamp
                },
                "creation": creation_response,
                "status": "success"
            }
        else:
            return {
                "extraction": {
                    "summary": "No action items found in the transcript",
                    "total_items": 0,
                    "timestamp": extraction_response.extraction_timestamp
                },
                "creation": {
                    "message": "No tasks created (no action items found)",
                    "created_tasks": [],
                    "failed_tasks": [],
                    "success_count": 0,
                    "failure_count": 0
                },
                "status": "no_items_found"
            }
        
    except Exception as e:
        print(f"Error in extract-and-create workflow: {e}")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to extract and create tasks: {str(e)}"
        )
