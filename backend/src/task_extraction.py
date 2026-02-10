# task_extraction.py
"""
Module for extracting action items and tasks from meeting transcripts
and creating them in integrated platforms (Jira, HubSpot, Salesforce)
"""

from typing import List, Dict, Optional
from pydantic import BaseModel
from datetime import datetime, timedelta
import json
import re


class ActionItem(BaseModel):
    """Represents a single action item extracted from a transcript"""
    title: str
    description: str = ""
    assignee: Optional[str] = None
    priority: str = "Medium"
    due_date: Optional[str] = None
    category: Optional[str] = None  # e.g., "technical", "follow-up", "decision"


class TaskExtractionRequest(BaseModel):
    """Request model for extracting tasks from transcript"""
    transcript: str  # Can be full transcript or summary
    meeting_context: Optional[str] = None  # Additional context about the meeting
    extract_assignees: bool = True  # Whether to try to extract assignee names
    default_priority: str = "Medium"
    default_due_days: int = 7  # Default days from now for due date


class TaskExtractionResponse(BaseModel):
    """Response model containing extracted action items"""
    action_items: List[ActionItem]
    summary: str
    total_count: int
    extraction_timestamp: str


class TaskCreationRequest(BaseModel):
    """Request for creating tasks in a specific integration"""
    action_items: List[ActionItem]
    integration_type: str  # "jira", "hubspot", "salesforce"
    project_key: Optional[str] = None  # For Jira
    deal_id: Optional[str] = None  # For HubSpot/Salesforce
    auto_track: bool = True  # Whether to automatically track these tasks


def extract_action_items_prompt(transcript: str, context: Optional[str] = None) -> str:
    """
    Generate a prompt for LLM to extract action items from transcript
    
    Args:
        transcript: The meeting transcript or summary
        context: Optional additional context about the meeting
    
    Returns:
        Formatted prompt for the LLM
    """
    prompt = f"""Analyze the following meeting transcript and extract all action items, tasks, and next steps mentioned.

{"Meeting Context: " + context if context else ""}

Transcript:
{transcript}

Extract all action items and format your response as a JSON array with the following structure:
[
  {{
    "title": "Clear, concise task title (5-10 words)",
    "description": "Detailed description of what needs to be done",
    "assignee": "Name of person responsible (if mentioned, otherwise null)",
    "priority": "High/Medium/Low based on urgency/importance",
    "due_date": "YYYY-MM-DD format if mentioned, otherwise null",
    "category": "Type of task: technical/follow-up/decision/research/administrative"
  }}
]

Guidelines:
1. Look for explicit action items (e.g., "I will...", "We need to...", "Can you...")
2. Identify implicit commitments and next steps
3. Extract follow-up questions that require action
4. Identify decisions that require implementation
5. Note any deadlines or timeframes mentioned
6. If no assignee is mentioned, leave it as null
7. Prioritize based on:
   - High: Urgent, blocking, time-sensitive items
   - Medium: Important but not urgent
   - Low: Nice-to-have, can be deferred

Only return the JSON array, nothing else."""
    
    return prompt


def parse_action_items_response(llm_response: str) -> List[ActionItem]:
    """
    Parse the LLM response and convert to ActionItem objects
    
    Args:
        llm_response: Raw response from LLM
    
    Returns:
        List of ActionItem objects
    """
    # Remove markdown code blocks if present
    cleaned = llm_response.strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    if cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    cleaned = cleaned.strip()
    
    try:
        items_data = json.loads(cleaned)
        action_items = []
        
        for item in items_data:
            # Validate and create ActionItem
            action_item = ActionItem(
                title=item.get("title", "Untitled Task"),
                description=item.get("description", ""),
                assignee=item.get("assignee"),
                priority=item.get("priority", "Medium"),
                due_date=item.get("due_date"),
                category=item.get("category")
            )
            action_items.append(action_item)
        
        return action_items
    
    except json.JSONDecodeError as e:
        print(f"Error parsing LLM response: {e}")
        print(f"Response was: {llm_response}")
        # Return empty list if parsing fails
        return []


def enhance_task_with_defaults(
    action_item: ActionItem, 
    default_due_days: int = 7,
    default_priority: str = "Medium"
) -> ActionItem:
    """
    Enhance action item with default values if not set
    
    Args:
        action_item: The action item to enhance
        default_due_days: Default days from now for due date
        default_priority: Default priority if not set
    
    Returns:
        Enhanced ActionItem
    """
    # Set default priority if not provided
    if not action_item.priority or action_item.priority not in ["High", "Medium", "Low"]:
        action_item.priority = default_priority
    
    # Set default due date if not provided
    if not action_item.due_date:
        due_date = datetime.now() + timedelta(days=default_due_days)
        action_item.due_date = due_date.strftime("%Y-%m-%d")
    
    return action_item


def categorize_priority(description: str, title: str) -> str:
    """
    Attempt to categorize priority based on keywords in title/description
    
    Args:
        description: Task description
        title: Task title
    
    Returns:
        Priority level: "High", "Medium", or "Low"
    """
    text = (title + " " + description).lower()
    
    # High priority keywords
    high_keywords = [
        "urgent", "asap", "critical", "blocker", "immediately", 
        "today", "emergency", "must", "required", "deadline"
    ]
    
    # Low priority keywords
    low_keywords = [
        "nice to have", "optional", "when possible", "if time",
        "consider", "explore", "eventually", "low priority"
    ]
    
    for keyword in high_keywords:
        if keyword in text:
            return "High"
    
    for keyword in low_keywords:
        if keyword in text:
            return "Low"
    
    # Default to Medium
    return "Medium"


def group_tasks_by_category(action_items: List[ActionItem]) -> Dict[str, List[ActionItem]]:
    """
    Group action items by category
    
    Args:
        action_items: List of action items
    
    Returns:
        Dictionary with categories as keys and lists of items as values
    """
    grouped = {}
    
    for item in action_items:
        category = item.category or "Uncategorized"
        if category not in grouped:
            grouped[category] = []
        grouped[category].append(item)
    
    return grouped


def format_action_items_summary(action_items: List[ActionItem]) -> str:
    """
    Create a formatted summary of extracted action items
    
    Args:
        action_items: List of action items
    
    Returns:
        Formatted summary string
    """
    if not action_items:
        return "No action items were identified in the transcript."
    
    summary_parts = [f"Extracted {len(action_items)} action items:\n"]
    
    # Group by priority
    high_priority = [item for item in action_items if item.priority == "High"]
    medium_priority = [item for item in action_items if item.priority == "Medium"]
    low_priority = [item for item in action_items if item.priority == "Low"]
    
    if high_priority:
        summary_parts.append(f"\n🔴 HIGH PRIORITY ({len(high_priority)}):")
        for item in high_priority:
            assignee_str = f" - {item.assignee}" if item.assignee else ""
            due_str = f" (Due: {item.due_date})" if item.due_date else ""
            summary_parts.append(f"  • {item.title}{assignee_str}{due_str}")
    
    if medium_priority:
        summary_parts.append(f"\n🟡 MEDIUM PRIORITY ({len(medium_priority)}):")
        for item in medium_priority:
            assignee_str = f" - {item.assignee}" if item.assignee else ""
            due_str = f" (Due: {item.due_date})" if item.due_date else ""
            summary_parts.append(f"  • {item.title}{assignee_str}{due_str}")
    
    if low_priority:
        summary_parts.append(f"\n🟢 LOW PRIORITY ({len(low_priority)}):")
        for item in low_priority:
            assignee_str = f" - {item.assignee}" if item.assignee else ""
            due_str = f" (Due: {item.due_date})" if item.due_date else ""
            summary_parts.append(f"  • {item.title}{assignee_str}{due_str}")
    
    return "\n".join(summary_parts)
