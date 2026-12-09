import logging
import jwt
from typing import Optional
from fastapi import Request, HTTPException, Security, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

security = HTTPBearer(auto_error=False)

jwks_client = None

def get_jwks_client():
    global jwks_client
    if not jwks_client:
        url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        jwks_client = jwt.PyJWKClient(url)
    return jwks_client

def verify_supabase_jwt(token: str) -> dict:
    """
    Verifies a Supabase JWT token using either HS256 (production) or ES256 (local).
    Raises HTTPException 401 if invalid.

    SECURITY:
    - Signature verification is ALWAYS enabled.
    - Expiry is validated.
    - Never bypass verification for convenience.
    """
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg")

        if alg == "HS256":
            secret = settings.supabase_jwt_secret
            if not secret:
                logger.error("SUPABASE_JWT_SECRET is not configured for HS256 verification.")
                raise HTTPException(status_code=500, detail="Auth configuration error")
            
            return jwt.decode(
                token,
                key=secret,
                algorithms=["HS256"],
                options={"verify_signature": True, "verify_exp": True, "require": ["sub", "exp"]},
            )
        elif alg == "ES256":
            client = get_jwks_client()
            signing_key = client.get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                key=signing_key.key,
                algorithms=["ES256"],
                options={"verify_signature": True, "verify_exp": True, "require": ["sub", "exp"]},
            )
        else:
            logger.warning(f"Unsupported JWT algorithm: {alg}")
            raise HTTPException(status_code=401, detail="Unsupported token algorithm")

    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except jwt.InvalidTokenError as e:
        logger.warning(f"Invalid JWT: {e}")
        raise HTTPException(status_code=401, detail="Invalid token")
    except Exception as e:
        logger.exception(f"Error decoding JWT: {e}")
        raise HTTPException(status_code=401, detail="Authentication failed")

def get_current_user(credentials: Optional[HTTPAuthorizationCredentials] = Security(security)) -> dict:
    """
    FastAPI dependency to require a valid Supabase JWT token.
    Returns the decoded token payload (containing sub/user_id).
    """
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
        
    token = credentials.credentials
    user_payload = verify_supabase_jwt(token)
    return user_payload

from sqlalchemy.ext.asyncio import AsyncSession
from database import get_db
from sqlalchemy import select
from models.policyholder import Policyholder
import uuid

async def get_current_policyholder(
    payload: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
) -> Policyholder:
    auth_user_id_str = payload.get("sub")
    if not auth_user_id_str:
        raise HTTPException(status_code=401, detail="Invalid token payload (missing sub)")
    try:
        auth_user_id = uuid.UUID(auth_user_id_str)
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid sub format")
    
    # 1. Look up existing policyholder
    ph = await db.scalar(select(Policyholder).where(Policyholder.auth_user_id == auth_user_id))
    
    # 2. Create if not exists (Idempotent profile creation)
    if not ph:
        user_meta = payload.get("user_metadata", {})
        display_name = user_meta.get("full_name") or user_meta.get("name") or None
        
        ph = Policyholder(
            auth_user_id=auth_user_id,
            display_name=display_name,
            phone_verified=False
        )
        db.add(ph)
        await db.flush()
        
    # Idempotently ensure Wallet exists
    from models.wallet import Wallet
    w = await db.scalar(select(Wallet).where(Wallet.policyholder_id == ph.id))
    if not w:
        w = Wallet(
            policyholder_id=ph.id,
            balance_paise=0,
            currency="INR",
            status="ACTIVE"
        )
        db.add(w)
        await db.flush()
        
    return ph
