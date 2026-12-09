"""Guest + registered-member auth sharing one revocable, DB-backed cookie.

A visitor starts as a guest. Registering upgrades that same user row in place
(sessions they created stay theirs); logging in switches to an existing member.
Members sign in with email + password or with Google (a verified Google ID token).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import AliasChoices, BaseModel, Field, field_validator
from sqlalchemy.exc import IntegrityError

from .config import get_settings

from .db import Database
from .deps import get_db

router = APIRouter(prefix="/api/auth", tags=["auth"])
COOKIE_NAME = "finai_guest"
LIFETIME_SECONDS = 60 * 60 * 24 * 90  # 90 days; expired guests remain stored, not accessible.


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _csrf_token(auth_token: str) -> str:
    # Bound to a random HttpOnly token. Not a substitute for XSS prevention.
    return _sha256("finai-csrf:v1:" + auth_token)


def _resolve(request: Request, db: Database) -> tuple[str | None, str | None]:
    auth_token = request.cookies.get(COOKIE_NAME)
    if not auth_token or len(auth_token) > 256:
        return None, None
    return db.resolve_user(_sha256(auth_token)), auth_token


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=256 * 1024 * 1024)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, salt, expected = encoded.split("$")
        if algorithm != "scrypt":
            return False
        actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**17, r=8, p=1, maxmem=256 * 1024 * 1024)
        return hmac.compare_digest(actual.hex(), expected)
    except (ValueError, TypeError):
        return False


_attempts: dict[str, list[float]] = {}
_lock = threading.Lock()


def limit_attempts(request: Request) -> None:
    """At most 10 register/login attempts per minute per client address."""
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _lock:
        for ip in list(_attempts):
            _attempts[ip] = [t for t in _attempts[ip] if now - t < 60]
            if not _attempts[ip]:
                del _attempts[ip]
        recent = _attempts.setdefault(key, [])
        if len(recent) >= 10:
            raise HTTPException(429, "Quá nhiều lần thử. Vui lòng đợi một phút.", headers={"Retry-After": "60"})
        recent.append(now)


_EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


class LoginCredentials(BaseModel):
    # "email"; "username" is still accepted so accounts from before email sign-in work.
    email: str = Field(min_length=3, max_length=254, validation_alias=AliasChoices("email", "username"))
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize(cls, value: str) -> str:
        return value.strip().lower()


class RegisterCredentials(BaseModel):
    email: str = Field(min_length=3, max_length=254, validation_alias=AliasChoices("email", "username"))
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not _EMAIL_RE.fullmatch(value):
            raise ValueError("Email không hợp lệ.")
        return value


class GoogleCredential(BaseModel):
    credential: str = Field(min_length=20, max_length=4096)  # Google Identity Services ID token


def _identity(user_id: str, token: str, db: Database) -> dict:
    user = db.get_user(user_id) or {"status": "guest", "username": None}
    return {
        "user_id": user_id, "status": user["status"],
        "username": user["username"],          # the email for accounts created by email/Google
        "email": user["username"] if user.get("username") and "@" in user["username"] else None,
        "display_name": user.get("display_name"),
        "has_password": user.get("has_password", False),
        "google": user.get("google", False),
        "csrf_token": _csrf_token(token),
    }


def _start_session(user_id: str, request: Request, response: Response, db: Database) -> str:
    """Issue a fresh token for user_id (revoking the caller's old one) and set the cookie."""
    old = request.cookies.get(COOKIE_NAME)
    if old and len(old) <= 256:
        db.revoke_token(_sha256(old))
    token = secrets.token_urlsafe(32)
    db.issue_token(user_id, _sha256(token), datetime.now(timezone.utc) + timedelta(seconds=LIFETIME_SECONDS))
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=os.getenv("FINAI_COOKIE_SECURE", "false").lower() == "true",
        samesite="lax",
        path="/",
        max_age=LIFETIME_SECONDS,
    )
    response.headers["Cache-Control"] = "no-store"
    return token


@router.post("/guest")
def init_guest(
    request: Request,
    response: Response,
    db: Database = Depends(get_db),
):
    """Bootstrap/identify: returns the current identity, creating a guest if none."""
    user_id, token = _resolve(request, db)
    if not user_id:
        token = secrets.token_urlsafe(32)
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=LIFETIME_SECONDS)
        user_id = db.create_guest(_sha256(token), expires_at)
        response.set_cookie(
            key=COOKIE_NAME,
            value=token,
            httponly=True,
            secure=os.getenv("FINAI_COOKIE_SECURE", "false").lower() == "true",
            samesite="lax",
            path="/",
            max_age=LIFETIME_SECONDS,
        )
    response.headers["Cache-Control"] = "no-store"
    return _identity(user_id, token, db)


@router.post("/register", status_code=201, dependencies=[Depends(limit_attempts)])
def register(payload: RegisterCredentials, request: Request, response: Response, db: Database = Depends(get_db)):
    guest_id, _ = _resolve(request, db)  # keep the guest's existing sessions
    password_hash = hash_password(payload.password)
    try:
        user = db.register_member(payload.email, password_hash, guest_id)
    except IntegrityError:
        raise HTTPException(409, "Email này đã có tài khoản. Hãy đăng nhập, hoặc dùng Google nếu bạn đã đăng ký bằng Google.") from None
    token = _start_session(user["id"], request, response, db)
    return _identity(user["id"], token, db)


@router.post("/login", dependencies=[Depends(limit_attempts)])
def login(payload: LoginCredentials, request: Request, response: Response, db: Database = Depends(get_db)):
    row = db.get_credentials(payload.email)
    # Same expensive password operation for unknown accounts (no user enumeration by timing).
    if row is None:
        hash_password(payload.password)
        valid = False
    else:
        valid = verify_password(payload.password, row["password_hash"])
    if not valid:
        raise HTTPException(401, "Email hoặc mật khẩu không đúng.")
    token = _start_session(row["id"], request, response, db)
    return _identity(row["id"], token, db)


_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def verify_google_token(credential: str, client_id: str) -> dict:
    """Validate a Google ID token with Google's tokeninfo endpoint.

    Returns the token's claims. Raises HTTPException(401) unless the token was
    issued by Google for THIS app (aud), is unexpired and carries a verified email."""
    try:
        r = httpx.get("https://oauth2.googleapis.com/tokeninfo",
                      params={"id_token": credential}, timeout=10)
    except httpx.HTTPError:
        raise HTTPException(503, "Không kết nối được Google. Vui lòng thử lại.") from None
    if r.status_code != 200:
        raise HTTPException(401, "Phiên đăng nhập Google không hợp lệ.")
    claims = r.json()
    ok = (
        claims.get("aud") == client_id
        and claims.get("iss") in _GOOGLE_ISSUERS
        and int(claims.get("exp", 0)) > time.time()
        and str(claims.get("email_verified")).lower() == "true"
        and claims.get("sub") and claims.get("email")
    )
    if not ok:
        raise HTTPException(401, "Phiên đăng nhập Google không hợp lệ.")
    return claims


@router.get("/config")
def auth_config():
    """What the login page can offer. An empty client id hides Google sign-in."""
    return {"google_client_id": get_settings().google_client_id}


@router.post("/google", dependencies=[Depends(limit_attempts)])
def login_google(payload: GoogleCredential, request: Request, response: Response, db: Database = Depends(get_db)):
    client_id = get_settings().google_client_id
    if not client_id:
        raise HTTPException(404, "Đăng nhập Google chưa được bật trên máy chủ này.")
    claims = verify_google_token(payload.credential, client_id)
    guest_id, _ = _resolve(request, db)
    user = db.login_google(claims["sub"], claims["email"].strip().lower(), claims.get("name"), guest_id)
    token = _start_session(user["id"], request, response, db)
    return _identity(user["id"], token, db)


def current_guest_user_id(
    request: Request,
    db: Database = Depends(get_db),
) -> str:
    user_id, token = _resolve(request, db)
    if not user_id:
        raise HTTPException(status_code=401, detail="Guest session expired; reload page")
    if request.method.upper() not in {"GET", "HEAD", "OPTIONS"}:
        supplied = request.headers.get("X-FinAI-CSRF", "")
        if not hmac.compare_digest(supplied, _csrf_token(token)):
            raise HTTPException(status_code=403, detail="CSRF token missing or invalid")
    return user_id


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Database = Depends(get_db), _user: str = Depends(current_guest_user_id)):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        db.revoke_token(_sha256(token))
    response.delete_cookie(COOKIE_NAME, path="/")
    response.headers["Cache-Control"] = "no-store"
