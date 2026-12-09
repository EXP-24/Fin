"""PostgreSQL persistence (SQLAlchemy 2.0).

Holds the durable, queryable state: sessions, documents, and the full chat
history. Vector data lives in Qdrant; the original uploads + normalized Markdown
live on disk (see ``files.py``). Short-term conversational memory lives in Redis.

The ``Database`` class exposes small task-oriented methods (mirroring the shape
of the routes) so endpoints stay thin and never touch the ORM session directly.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    delete,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    Session,
    mapped_column,
    relationship,
    sessionmaker,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


class Base(DeclarativeBase):
    pass


class UserRow(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="guest")  # guest | member
    # Login identifier: the account's email (lower case). Older accounts may hold a
    # plain username from before email sign-in; they can still log in with it.
    username: Mapped[str | None] = mapped_column(String(254), unique=True, index=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)  # NULL: Google-only account
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True, index=True, nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class AuthSessionRow(Base):
    __tablename__ = "auth_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class SessionRow(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(12), primary_key=True, default=_new_id)
    owner_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    documents: Mapped[list["DocumentRow"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    messages: Mapped[list["MessageRow"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )


class DocumentRow(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(12), primary_key=True, default=_new_id)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    filename: Mapped[str] = mapped_column(String(512))
    kind: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(12), default="processing")
    progress: Mapped[int] = mapped_column(Integer, default=0)  # 0-100, indexing %
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    chars: Mapped[int] = mapped_column(Integer, default=0)
    source: Mapped[str] = mapped_column(String(16), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    session: Mapped[SessionRow] = relationship(back_populates="documents")


class MessageRow(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(12))
    content: Mapped[str] = mapped_column(Text)
    citations: Mapped[list] = mapped_column(JSONB, default=list)
    mode: Mapped[str | None] = mapped_column(String(16), nullable=True)  # assistant answer branch
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    session: Mapped[SessionRow] = relationship(back_populates="messages")


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


class Database:
    """Thin repository over a SQLAlchemy engine."""

    def __init__(self, url: str) -> None:
        # Larger pool than the default (5 + 10): concurrent uploads each emit
        # throttled progress writes while chat + status polling also need
        # connections, so the default pool can be exhausted under load.
        kw: dict = {"pool_pre_ping": True, "future": True}
        if url.startswith("postgresql"):
            kw |= {"pool_size": 20, "max_overflow": 20, "pool_recycle": 1800}
        self.engine = create_engine(url, **kw)
        self._Session = sessionmaker(self.engine, expire_on_commit=False)

    def create_all(self) -> None:
        Base.metadata.create_all(self.engine)
        # Idempotent add for databases created before `progress` existed
        # (create_all never ALTERs existing tables).
        with self.engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE documents "
                "ADD COLUMN IF NOT EXISTS progress INTEGER NOT NULL DEFAULT 0"
            )
            # Pre-guest databases: `status` is missing and username/password were NOT NULL.
            conn.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'member'"
            )
            conn.exec_driver_sql("ALTER TABLE users ALTER COLUMN username DROP NOT NULL")
            conn.exec_driver_sql("ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL")
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(64)")
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT")
            conn.exec_driver_sql("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)")
            # Email sign-in (usernames grow to email length) and Google sign-in.
            conn.exec_driver_sql("ALTER TABLE users ALTER COLUMN username TYPE VARCHAR(254)")
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(64)")
            conn.exec_driver_sql("ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(120)")
            conn.exec_driver_sql("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_google_sub ON users (google_sub)")
            conn.exec_driver_sql("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS mode VARCHAR(16)")
            # Legacy sessions stay unowned (NULL); NEVER assign them to the first guest.
            conn.exec_driver_sql(
                "ALTER TABLE sessions "
                "ADD COLUMN IF NOT EXISTS owner_user_id VARCHAR(32) "
                "REFERENCES users(id)"
            )
            conn.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_sessions_owner_user_id "
                "ON sessions (owner_user_id)"
            )

    # ------------------------------------------------------------- guest identities
    def create_guest(self, token_hash: str, expires_at: datetime) -> str:
        with self._Session.begin() as s:
            user = UserRow(status="guest")
            s.add(user)
            s.flush()
            s.add(AuthSessionRow(user_id=user.id, token_hash=token_hash, expires_at=expires_at))
            return user.id

    def resolve_user(self, token_hash: str) -> str | None:
        """User id behind a live auth token (guest or registered member)."""
        with self._Session() as s:
            return s.scalar(
                select(AuthSessionRow.user_id).join(UserRow).where(
                    AuthSessionRow.token_hash == token_hash,
                    AuthSessionRow.expires_at > _now(),
                )
            )

    def issue_token(self, user_id: str, token_hash: str, expires_at: datetime) -> None:
        with self._Session.begin() as s:
            s.execute(delete(AuthSessionRow).where(AuthSessionRow.expires_at <= _now()))
            s.add(AuthSessionRow(user_id=user_id, token_hash=token_hash, expires_at=expires_at))

    def revoke_token(self, token_hash: str) -> None:
        with self._Session.begin() as s:
            s.execute(delete(AuthSessionRow).where(AuthSessionRow.token_hash == token_hash))

    def get_user(self, user_id: str) -> dict | None:
        with self._Session() as s:
            u = s.get(UserRow, user_id)
            if u is None:
                return None
            return self._user_dict(u)

    @staticmethod
    def _user_dict(u: UserRow) -> dict:
        return {
            "id": u.id, "status": u.status, "username": u.username,
            "display_name": u.display_name,
            "has_password": bool(u.password_hash), "google": bool(u.google_sub),
        }

    def get_credentials(self, username: str) -> dict | None:
        with self._Session() as s:
            u = s.scalar(select(UserRow).where(UserRow.username == username))
            if u is None or not u.password_hash:
                return None
            return {"id": u.id, "username": u.username, "password_hash": u.password_hash}

    def register_member(self, username: str, password_hash: str, guest_user_id: str | None = None) -> dict:
        """Create a member account. A current guest is upgraded in place so the
        sessions they already created stay theirs. Raises IntegrityError if the
        username is taken."""
        with self._Session.begin() as s:
            u = s.get(UserRow, guest_user_id) if guest_user_id else None
            if u is None or u.status != "guest":
                u = UserRow()
                s.add(u)
            u.status, u.username, u.password_hash = "member", username, password_hash
            s.flush()
            return self._user_dict(u)

    def login_google(self, sub: str, email: str, name: str | None,
                     guest_user_id: str | None = None) -> dict:
        """Find or create the member for a verified Google identity.

        Lookup order: the Google account id, then the (Google-verified) email, which
        links Google to an existing email+password account. A new account upgrades
        the current guest in place so their sessions stay theirs."""
        with self._Session.begin() as s:
            u = s.scalar(select(UserRow).where(UserRow.google_sub == sub))
            if u is None:
                u = s.scalar(select(UserRow).where(UserRow.username == email))
                if u is None:
                    u = s.get(UserRow, guest_user_id) if guest_user_id else None
                    if u is None or u.status != "guest":
                        u = UserRow()
                        s.add(u)
                    u.status, u.username = "member", email
                u.google_sub = sub
            if name and not u.display_name:
                u.display_name = name[:120]
            s.flush()
            return self._user_dict(u)

    def session_belongs_to(self, sid: str, user_id: str) -> bool:
        with self._Session() as s:
            return s.scalar(
                select(SessionRow.id).where(
                    SessionRow.id == sid,
                    SessionRow.owner_user_id == user_id,
                )
            ) is not None

    # ------------------------------------------------------------- sessions
    def create_session(self, name: str, description: str, owner_user_id: str) -> dict:
        with self._Session.begin() as s:
            row = SessionRow(name=name.strip(), description=description.strip(), owner_user_id=owner_user_id)
            s.add(row)
            s.flush()
            return {"id": row.id}

    def session_exists(self, sid: str, user_id: str | None = None) -> bool:
        with self._Session() as s:
            row = s.get(SessionRow, sid)
            return row is not None and (user_id is None or row.user_id == user_id)

    def get_summary(self, sid: str) -> dict | None:
        with self._Session() as s:
            row = s.get(SessionRow, sid)
            if row is None:
                return None
            return self._summary(s, row)

    def list_summaries(self, owner_user_id: str) -> list[dict]:
        with self._Session() as s:
            rows = s.scalars(select(SessionRow).where(SessionRow.owner_user_id == owner_user_id).order_by(SessionRow.created_at.desc()))
            return [self._summary(s, r) for r in rows]

    def _summary(self, s: Session, row: SessionRow) -> dict:
        doc_count = s.scalar(
            select(func.count())
            .select_from(DocumentRow)
            .where(DocumentRow.session_id == row.id)
        )
        chunk_sum = s.scalar(
            select(func.coalesce(func.sum(DocumentRow.chunk_count), 0)).where(
                DocumentRow.session_id == row.id
            )
        )
        return {
            "id": row.id,
            "name": row.name,
            "description": row.description,
            "created_at": _iso(row.created_at),
            "document_count": int(doc_count or 0),
            "chunk_count": int(chunk_sum or 0),
        }

    def delete_session(self, sid: str, owner_user_id: str) -> bool:
        with self._Session.begin() as s:
            row = s.get(SessionRow, sid)
            if row is None or row.owner_user_id != owner_user_id:
                return False
            s.delete(row)
            return True

    # --------------------------------------------------------- documents
    def list_documents(self, sid: str) -> list[dict]:
        with self._Session() as s:
            rows = s.scalars(
                select(DocumentRow)
                .where(DocumentRow.session_id == sid)
                .order_by(DocumentRow.uploaded_at.asc())
            )
            return [self._doc_dict(r) for r in rows]

    def get_document(self, sid: str, doc_id: str) -> dict | None:
        with self._Session() as s:
            row = s.get(DocumentRow, doc_id)
            if row is None or row.session_id != sid:
                return None
            return self._doc_dict(row)

    def create_document(self, sid: str, filename: str, kind: str) -> dict:
        with self._Session.begin() as s:
            row = DocumentRow(
                session_id=sid, filename=filename, kind=kind, status="processing"
            )
            s.add(row)
            s.flush()
            return self._doc_dict(row)

    def update_document(self, doc_id: str, **fields: Any) -> dict | None:
        with self._Session.begin() as s:
            row = s.get(DocumentRow, doc_id)
            if row is None:
                return None
            for key, value in fields.items():
                setattr(row, key, value)
            s.flush()
            return self._doc_dict(row)

    def remove_document(self, sid: str, doc_id: str) -> dict | None:
        with self._Session.begin() as s:
            row = s.get(DocumentRow, doc_id)
            if row is None or row.session_id != sid:
                return None
            data = self._doc_dict(row)
            s.delete(row)
            return data

    @staticmethod
    def _doc_dict(row: DocumentRow) -> dict:
        return {
            "id": row.id,
            "filename": row.filename,
            "kind": row.kind,
            "status": row.status,
            "progress": row.progress,
            "chunk_count": row.chunk_count,
            "chars": row.chars,
            "source": row.source,
            "error": row.error,
            "uploaded_at": _iso(row.uploaded_at),
        }

    # -------------------------------------------------------------- chat
    def list_chat(self, sid: str) -> list[dict]:
        with self._Session() as s:
            rows = s.scalars(
                select(MessageRow)
                .where(MessageRow.session_id == sid)
                .order_by(MessageRow.id.asc())
            )
            return [self._msg_dict(r) for r in rows]

    def append_message(
        self, sid: str, role: str, content: str, citations: list | None = None,
        mode: str | None = None,
    ) -> dict:
        with self._Session.begin() as s:
            row = MessageRow(
                session_id=sid, role=role, content=content, citations=citations or [], mode=mode
            )
            s.add(row)
            s.flush()
            return self._msg_dict(row)

    @staticmethod
    def _msg_dict(row: MessageRow) -> dict:
        return {
            "role": row.role,
            "content": row.content,
            "citations": row.citations or [],
            "mode": row.mode,
            "created_at": _iso(row.created_at),
        }
