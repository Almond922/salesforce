import os
import asyncio
from fastapi import Request, HTTPException
from supabase import Client, create_client
import redis.asyncio as redis
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Initialize clients
supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_KEY")
if not supabase_url or not supabase_key:
    raise ValueError("SUPABASE_URL and SUPABASE_KEY must be set.")
supabase: Client = create_client(supabase_url, supabase_key)

# Redis client will be initialized in lifespan
redis_client = None

APP_ENV = os.getenv("APP_ENV", "development")
DEFAULT_TEST_USER_ID = "fd3ff615-b248-4e8f-84f1-ff458bf30d48"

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

def set_redis_client(client):
    """Set the redis client after it's initialized in lifespan"""
    global redis_client
    redis_client = client