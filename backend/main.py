import base64
import binascii
import os
import re
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Optional

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from jose import JWTError, jwt
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, create_engine, func, inspect
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

import ai_service

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./textileflow.db")
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
UPLOAD_DIR = Path(__file__).parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
JWT_SECRET = os.getenv("JWT_SECRET", "development-only-change-me")
ALGORITHM = "HS256"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_TYPES = {
    "image/jpeg": (".jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (".webp", lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"),
    "image/gif": (".gif", lambda data: data.startswith((b"GIF87a", b"GIF89a"))),
}
PRODUCT_IMAGES = {
    "saree": "https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=1000&q=85",
    "shirting": "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=1000&q=85",
    "towel": "https://images.unsplash.com/photo-1600369671236-e74521d4b6ad?auto=format&fit=crop&w=1000&q=85",
    "upholstery": "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1000&q=85",
    "curtain": "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1000&q=85",
    "pillow": "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1000&q=85",
    "beddings": "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1000&q=85",
    "default": "https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=1000&q=85",
}
OPEN_STATUSES = ("assigned", "in_progress", "changes_requested")
ALL_STATUSES = (
    "pending_ai_match", "awaiting_marketing_decision", "closed_reused", "assigned",
    "in_progress", "submitted", "in_review", "completed", "changes_requested",
)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(30), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class DesignRequest(Base):
    __tablename__ = "design_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    customer_name: Mapped[str] = mapped_column(String(150))
    product_type: Mapped[str] = mapped_column(String(80))
    fabric: Mapped[str] = mapped_column(String(100))
    gsm: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    colors: Mapped[str] = mapped_column(String(200))
    pattern_style: Mapped[str] = mapped_column(String(120))
    quantity: Mapped[int] = mapped_column(Integer)
    deadline: Mapped[date] = mapped_column(Date)
    description: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(40), index=True)
    assigned_designer_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    revision_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class DesignLibrary(Base):
    __tablename__ = "design_library"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    product_type: Mapped[str] = mapped_column(String(80))
    fabric: Mapped[str] = mapped_column(String(100))
    gsm: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    colors: Mapped[str] = mapped_column(String(200))
    pattern_style: Mapped[str] = mapped_column(String(120))
    tags: Mapped[str] = mapped_column(String(400), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    image_url: Mapped[str] = mapped_column(String(500), default="")
    source_request_id: Mapped[Optional[int]] = mapped_column(ForeignKey("design_requests.id"), nullable=True)


class AIMatchResult(Base):
    __tablename__ = "ai_match_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("design_requests.id"), index=True)
    library_design_id: Mapped[int] = mapped_column(ForeignKey("design_library.id"))
    score: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(Text)


class Submission(Base):
    __tablename__ = "submissions"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("design_requests.id"), index=True)
    designer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    message: Mapped[str] = mapped_column(Text)
    file_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    ai_validation_status: Mapped[str] = mapped_column(String(20))
    ai_missing_items: Mapped[str] = mapped_column(Text, default="[]")
    revision_number: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ReviewComment(Base):
    __tablename__ = "review_comments"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("design_requests.id"))
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(30))
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="open", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class TaskMessage(Base):
    __tablename__ = "task_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("design_requests.id"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recipient_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class UserNotification(Base):
    __tablename__ = "user_notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    request_id: Mapped[Optional[int]] = mapped_column(ForeignKey("design_requests.id"), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(String(300))
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[Optional[int]] = mapped_column(ForeignKey("design_requests.id"), nullable=True, index=True)
    actor_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    actor_role: Mapped[str] = mapped_column(String(30))
    action: Mapped[str] = mapped_column(String(100))
    details: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class LoginBody(BaseModel):
    email: EmailStr
    password: str


class RequestBody(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    customer_name: str
    product_type: str
    fabric: str
    gsm: Optional[int] = None
    colors: str
    pattern_style: str
    quantity: int = Field(gt=0)
    deadline: date
    description: str


class SubmissionBody(BaseModel):
    message: str = Field(min_length=10)
    file_url: Optional[str] = None
    image_data: Optional[str] = Field(default=None, max_length=7_000_000)
    image_type: Optional[str] = None


class DraftBody(BaseModel):
    message: str = Field(min_length=2, max_length=5000)
    answers: list[str] = Field(default_factory=list, max_length=6)


class ReviewBody(BaseModel):
    action: str
    comment: str = ""


class ReassignBody(BaseModel):
    designer_id: int


class UserBody(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=6)
    role: str


class UserPatch(BaseModel):
    is_active: bool


class ProfileBody(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr


class SupportBody(BaseModel):
    message: str = Field(min_length=5, max_length=5000)


class TaskMessageBody(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    recipient_id: Optional[int] = None


class SupportPatch(BaseModel):
    status: str


bearer = HTTPBearer(auto_error=False)
app = FastAPI(title="TextileFlow API", version="1.0.0")
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if not credentials:
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub", 0))
    except (JWTError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account is inactive or unavailable")
    return user


def require_role(*roles: str):
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Insufficient role")
        return user
    return dependency


marketing_only = require_role("marketing")
designer_only = require_role("designer")
admin_only = require_role("super_admin")


def password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def user_out(user: User) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "is_active": user.is_active}


def request_out(db: Session, request: DesignRequest) -> dict:
    designer = db.get(User, request.assigned_designer_id) if request.assigned_designer_id else None
    creator = db.get(User, request.created_by)
    days_until_deadline = (request.deadline - date.today()).days
    return {
        "id": request.id, "title": request.title, "customer_name": request.customer_name,
        "product_type": request.product_type, "fabric": request.fabric, "gsm": request.gsm,
        "colors": request.colors, "pattern_style": request.pattern_style, "quantity": request.quantity,
        "deadline": request.deadline.isoformat(), "description": request.description,
        "created_by": request.created_by, "creator_name": creator.name if creator else "",
        "status": request.status, "assigned_designer_id": request.assigned_designer_id,
        "assigned_designer_name": designer.name if designer else None,
        "priority": request_priority(request, days_until_deadline),
        "days_until_deadline": days_until_deadline,
        "revision_count": request.revision_count, "created_at": request.created_at.isoformat(),
        "updated_at": request.updated_at.isoformat(),
    }


def request_priority(request: DesignRequest, days_until_deadline: int) -> str:
    if request.status in ("completed", "closed_reused") or not request.assigned_designer_id:
        return "normal"
    return "high" if days_until_deadline <= 3 else "normal"


def redact_customer_quantity(text: str, request: DesignRequest) -> str:
    amounts = {str(request.quantity), f"{request.quantity:,}"}
    amount_pattern = "(?:" + "|".join(re.escape(amount) for amount in sorted(amounts, key=len, reverse=True)) + ")"
    units = r"(?:units?|items?|pieces?|pcs|sets?|pairs?|rolls?|meters?|metres|yards?|sarees?|shirts?|shirting|towels?|curtains?|pillows?|cushions?|beddings?|fabrics?)"
    product = re.escape(request.product_type.rstrip("s"))
    patterns = (
        rf"\b(?:customer\s+)?(?:quantity|qty|order(?:\s+size)?|production\s+run)\s*(?:is|of|:|=)?\s*{amount_pattern}\b(?:\s*{units})?",
        rf"\b{amount_pattern}\s*{units}\b",
        rf"\b{amount_pattern}\s+{product}s?\b",
    )
    for pattern in patterns:
        text = re.sub(pattern, "[production quantity omitted]", text, flags=re.IGNORECASE)
    return text


def designer_request_out(db: Session, request: DesignRequest) -> dict:
    output = request_out(db, request)
    for key in ("customer_name", "quantity", "created_by", "creator_name"):
        output.pop(key, None)
    output["title"] = redact_customer_quantity(output["title"], request)
    output["description"] = redact_customer_quantity(output["description"], request)
    return output


def designer_detail_out(db: Session, request: DesignRequest) -> dict:
    output = serialize_detail(db, request, False)
    for key in ("customer_name", "quantity", "created_by", "creator_name"):
        output.pop(key, None)
    output["title"] = redact_customer_quantity(output["title"], request)
    output["description"] = redact_customer_quantity(output["description"], request)
    for item in output["timeline"]:
        item["details"] = redact_customer_quantity(item["details"], request)
    for item in output["review_comments"]:
        item["comment"] = redact_customer_quantity(item["comment"], request)
    for item in output["submissions"]:
        item["message"] = redact_customer_quantity(item["message"], request)
    return output


def chat_request(request_id: int, user: User, db: Session) -> DesignRequest:
    request = db.get(DesignRequest, request_id)
    if not request:
        raise HTTPException(status_code=404, detail="Task not found")
    if not request.assigned_designer_id:
        raise HTTPException(status_code=409, detail="Chat is available after a designer is assigned")
    is_owner = user.role == "marketing" and request.created_by == user.id
    is_assignee = user.role == "designer" and request.assigned_designer_id == user.id
    is_admin = user.role == "super_admin"
    if not (is_owner or is_assignee or is_admin):
        raise HTTPException(status_code=404, detail="Task not found")
    return request


def task_message_out(db: Session, message: TaskMessage) -> dict:
    sender = db.get(User, message.sender_id)
    recipient = db.get(User, message.recipient_id) if message.recipient_id else None
    return {
        "id": message.id, "request_id": message.request_id,
        "sender_id": message.sender_id, "sender_name": sender.name if sender else "Unknown user",
        "sender_role": sender.role if sender else "",
        "recipient_id": message.recipient_id, "recipient_name": recipient.name if recipient else None,
        "message": message.message, "created_at": message.created_at.isoformat(),
    }


def task_message_for_user(db: Session, message: TaskMessage, request: DesignRequest, user: User) -> dict:
    output = task_message_out(db, message)
    if user.role == "designer":
        output["message"] = redact_customer_quantity(output["message"], request)
    return output


def add_notification(db: Session, user_id: int, request_id: Optional[int], kind: str, message: str):
    db.add(UserNotification(
        user_id=user_id, request_id=request_id, kind=kind, message=message[:300],
    ))


def ensure_deadline_notifications(db: Session, request: DesignRequest):
    if request_priority(request, (request.deadline - date.today()).days) != "high":
        return
    targets = [request.created_by]
    if request.assigned_designer_id:
        targets.append(request.assigned_designer_id)
    existing = {
        row[0] for row in db.query(UserNotification.user_id).filter(
            UserNotification.request_id == request.id,
            UserNotification.kind == "deadline",
            UserNotification.user_id.in_(targets),
        ).all()
    }
    days_until_deadline = (request.deadline - date.today()).days
    due_text = (
        f"overdue by {abs(days_until_deadline)} day(s)" if days_until_deadline < 0
        else "due today" if days_until_deadline == 0
        else f"due in {days_until_deadline} day(s)"
    )
    for user_id in targets:
        if user_id in existing:
            continue
        target = db.get(User, user_id)
        title = redact_customer_quantity(request.title, request) if target and target.role == "designer" else request.title
        add_notification(
            db, user_id, request.id, "deadline",
            f"High priority: {title} is {due_text}.",
        )


def notification_out(notification: UserNotification) -> dict:
    return {
        "id": notification.id, "request_id": notification.request_id,
        "kind": notification.kind, "message": notification.message,
        "is_read": notification.is_read, "created_at": notification.created_at.isoformat(),
    }


def product_image(product_type: str, image_url: Optional[str] = None) -> str:
    if image_url and "placehold.co" not in image_url:
        return image_url
    return PRODUCT_IMAGES.get(product_type.lower(), PRODUCT_IMAGES["default"])


def store_product_image(image_data: Optional[str], image_type: Optional[str]) -> Optional[str]:
    if not image_data:
        if image_type:
            raise HTTPException(status_code=422, detail="An image file is required")
        return None
    if not image_type or image_type not in IMAGE_TYPES:
        raise HTTPException(status_code=422, detail="Use a JPEG, PNG, WebP, or GIF image")
    try:
        image_bytes = base64.b64decode(image_data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="The uploaded image is not valid base64 data")
    if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be no larger than 5 MB")
    extension, is_valid_image = IMAGE_TYPES[image_type]
    if not is_valid_image(image_bytes):
        raise HTTPException(status_code=422, detail="The image contents do not match the selected file type")
    filename = f"{uuid.uuid4().hex}{extension}"
    (UPLOAD_DIR / filename).write_bytes(image_bytes)
    return f"/uploads/{filename}"


def support_ticket_out(db: Session, ticket: SupportTicket) -> dict:
    user = db.get(User, ticket.user_id)
    return {
        "id": ticket.id, "user_id": ticket.user_id,
        "user_name": user.name if user else "Unknown user",
        "user_email": user.email if user else "",
        "user_role": user.role if user else "",
        "message": ticket.message, "status": ticket.status,
        "created_at": ticket.created_at.isoformat(),
    }


def log_action(db: Session, request: DesignRequest, actor: Optional[User], action: str, details: str = ""):
    db.add(ActivityLog(
        request_id=request.id, actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system", action=action, details=details,
    ))


def change_status(db: Session, request: DesignRequest, status_value: str, actor: Optional[User], details: str = ""):
    previous = request.status
    request.status = status_value
    request.updated_at = datetime.utcnow()
    log_action(db, request, actor, "status_changed", f"{previous} → {status_value}. {details}".strip())


def serialize_detail(db: Session, request: DesignRequest, include_matches: bool) -> dict:
    output = request_out(db, request)
    if include_matches:
        matches = db.query(AIMatchResult).filter_by(request_id=request.id).order_by(AIMatchResult.score.desc()).all()
        output["matches"] = []
        for match in matches:
            design = db.get(DesignLibrary, match.library_design_id)
            if design:
                output["matches"].append({
                    "id": design.id, "title": design.title, "product_type": design.product_type,
                    "fabric": design.fabric, "gsm": design.gsm, "colors": design.colors,
                    "pattern_style": design.pattern_style, "description": design.description,
                    "image_url": product_image(design.product_type, design.image_url),
                    "score": match.score, "reason": match.reason,
                })
    output["timeline"] = task_timeline_out(db, request)
    comments = db.query(ReviewComment).filter_by(request_id=request.id).order_by(ReviewComment.created_at.desc()).all()
    output["review_comments"] = [{
        "action": comment.action, "comment": comment.comment,
        "reviewer_name": db.get(User, comment.reviewer_id).name,
        "created_at": comment.created_at.isoformat(),
    } for comment in comments]
    submissions = db.query(Submission).filter_by(request_id=request.id).order_by(Submission.created_at.desc()).all()
    output["submissions"] = [{
        "id": item.id, "designer_name": db.get(User, item.designer_id).name,
        "message": item.message, "file_url": item.file_url,
        "image_url": item.image_url,
        "ai_validation_status": item.ai_validation_status, "ai_missing_items": item.ai_missing_items,
        "revision_number": item.revision_number, "created_at": item.created_at.isoformat(),
    } for item in submissions]
    return output


def activity_details(db: Session, details: str) -> str:
    reassignment = re.search(
        r"Reassigned from designer_id=(\d+|None); to (.+?) \(designer_id=\d+;?\)",
        details,
    )
    if reassignment:
        previous = db.get(User, int(reassignment.group(1))) if reassignment.group(1).isdigit() else None
        previous_name = previous.name if previous else "unassigned"
        return f"Reassigned from {previous_name} to {reassignment.group(2)}."
    details = re.sub(r"\s*\(designer_id=\d+;?\)", "", details)
    details = re.sub(r"\s*designer_id=\d+;?", "", details)
    details = re.sub(r"\s+([,;.])", r"\1", details)
    return re.sub(r"\s{2,}", " ", details).strip()


def task_timeline_out(db: Session, request: DesignRequest) -> list[dict]:
    logs = db.query(ActivityLog).filter_by(request_id=request.id).order_by(
        ActivityLog.created_at, ActivityLog.id,
    ).all()
    return [{
        "id": log.id, "actor_role": log.actor_role,
        "actor_name": db.get(User, log.actor_id).name if log.actor_id and db.get(User, log.actor_id) else "TextileFlow AI",
        "action": log.action, "details": activity_details(db, log.details),
        "created_at": log.created_at.isoformat(),
    } for log in logs]


def assign_least_loaded(db: Session) -> Optional[User]:
    designers = db.query(User).filter_by(role="designer", is_active=True).all()
    if not designers:
        return None
    workloads = {
        designer.id: db.query(DesignRequest).filter(
            DesignRequest.assigned_designer_id == designer.id,
            DesignRequest.status.in_(OPEN_STATUSES),
        ).count() for designer in designers
    }
    last_assigned = {}
    for designer in designers:
        row = db.query(ActivityLog).filter(
            ActivityLog.action.in_(("task_assigned", "task_reassigned")),
            ActivityLog.details.contains(f"designer_id={designer.id};"),
        ).order_by(ActivityLog.created_at.desc()).first()
        last_assigned[designer.id] = row.created_at if row else datetime.min
    return min(designers, key=lambda item: (workloads[item.id], last_assigned[item.id], item.id))


@app.post("/api/auth/login")
def login(body: LoginBody, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == body.email.lower()).first()
    if not user or not user.is_active or not bcrypt.checkpw(body.password.encode(), user.password_hash.encode()):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    token = jwt.encode({"sub": str(user.id), "exp": datetime.utcnow() + timedelta(hours=12)}, JWT_SECRET, algorithm=ALGORITHM)
    return {"access_token": token, "token_type": "bearer", "user": user_out(user)}


@app.get("/api/auth/me")
def me(user: User = Depends(get_current_user)):
    return user_out(user)


@app.put("/api/profile")
def update_profile(
    body: ProfileBody, user: User = Depends(require_role("marketing", "designer")),
    db: Session = Depends(get_db),
):
    name = body.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Name must contain at least two non-space characters")
    email = body.email.lower()
    existing = db.query(User).filter(
        func.lower(User.email) == email, User.id != user.id,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email is already in use")
    user.name = name
    user.email = email
    db.commit()
    db.refresh(user)
    return user_out(user)


@app.get("/api/notifications")
def notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "marketing":
        requests = db.query(DesignRequest).filter_by(created_by=user.id).all()
    elif user.role == "designer":
        requests = db.query(DesignRequest).filter_by(assigned_designer_id=user.id).all()
    else:
        requests = []
    for request in requests:
        ensure_deadline_notifications(db, request)
    if requests:
        db.commit()
    items = db.query(UserNotification).filter_by(user_id=user.id).order_by(
        UserNotification.created_at.desc(), UserNotification.id.desc(),
    ).limit(25).all()
    unread_count = db.query(UserNotification).filter_by(user_id=user.id, is_read=False).count()
    return {"items": [notification_out(item) for item in items], "unread_count": unread_count}


@app.post("/api/notifications/{notification_id}/read")
def read_notification(
    notification_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    item = db.get(UserNotification, notification_id)
    if not item or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="Notification not found")
    item.is_read = True
    db.commit()
    return notification_out(item)


@app.get("/api/admin/inbox")
def admin_inbox(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    request_ids = [row[0] for row in db.query(TaskMessage.request_id).distinct().all()]
    conversations = []
    for request_id in request_ids:
        request = db.get(DesignRequest, request_id)
        if not request or not request.assigned_designer_id:
            continue
        messages = db.query(TaskMessage).filter_by(request_id=request_id).order_by(
            TaskMessage.created_at.desc(), TaskMessage.id.desc(),
        ).all()
        if not messages:
            continue
        designer = db.get(User, request.assigned_designer_id)
        sales_owner = db.get(User, request.created_by)
        latest = messages[0]
        sender = db.get(User, latest.sender_id)
        conversations.append({
            "request_id": request.id, "task_name": request.title,
            "task_status": request.status, "designer_name": designer.name if designer else "",
            "sales_name": sales_owner.name if sales_owner else "",
            "message_count": len(messages), "last_message": latest.message,
            "last_sender_name": sender.name if sender else "Unknown user",
            "last_message_at": latest.created_at.isoformat(),
        })
    conversations.sort(key=lambda item: item["last_message_at"], reverse=True)
    return conversations


@app.post("/api/support")
def create_support_ticket(body: SupportBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket = SupportTicket(user_id=user.id, message=body.message.strip())
    db.add(ticket)
    admins = db.query(User).filter_by(role="super_admin", is_active=True).all()
    for admin in admins:
        add_notification(db, admin.id, None, "support", f"New help-desk request from {user.name}.")
    db.commit()
    db.refresh(ticket)
    return support_ticket_out(db, ticket)


@app.get("/api/support")
def my_support_tickets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(SupportTicket).filter_by(user_id=user.id).order_by(SupportTicket.created_at.desc()).all()
    return [support_ticket_out(db, ticket) for ticket in rows]


@app.get("/api/design-library")
def design_library(user: User = Depends(require_role("marketing", "super_admin")), db: Session = Depends(get_db)):
    designs = db.query(DesignLibrary).order_by(DesignLibrary.id.desc()).all()
    visible = []
    seen_requests = set()
    for design in designs:
        if design.source_request_id:
            request = db.get(DesignRequest, design.source_request_id)
            if not request or request.status != "completed" or request.id in seen_requests:
                continue
            seen_requests.add(request.id)
        visible.append({
            "id": design.id, "title": design.title, "product_type": design.product_type,
            "fabric": design.fabric, "gsm": design.gsm, "colors": design.colors,
            "pattern_style": design.pattern_style, "description": design.description,
            "image_url": product_image(design.product_type, design.image_url),
        })
    return visible


@app.get("/api/designer/designs")
def designer_designs(user: User = Depends(designer_only), db: Session = Depends(get_db)):
    rows = db.query(DesignLibrary, DesignRequest).join(
        DesignRequest, DesignLibrary.source_request_id == DesignRequest.id,
    ).filter(
        DesignRequest.assigned_designer_id == user.id,
        DesignRequest.status == "completed",
    ).order_by(DesignLibrary.id.desc()).all()
    designs = []
    seen_requests = set()
    for design, request in rows:
        if request.id in seen_requests:
            continue
        seen_requests.add(request.id)
        submission = db.query(Submission).filter_by(
            request_id=request.id, designer_id=user.id, ai_validation_status="pass",
        ).order_by(Submission.created_at.desc()).first()
        designs.append({
            "id": design.id, "title": redact_customer_quantity(design.title, request),
            "product_type": design.product_type, "fabric": design.fabric, "gsm": design.gsm,
            "colors": design.colors, "pattern_style": design.pattern_style,
            "description": redact_customer_quantity(submission.message if submission else design.description, request),
            "image_url": product_image(design.product_type, design.image_url),
            "status": request.status, "revision_number": request.revision_count,
            "created_at": request.updated_at.isoformat(),
        })
    return designs


@app.post("/api/requests")
def create_request(body: RequestBody, user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    request = DesignRequest(**body.model_dump(), created_by=user.id, status="pending_ai_match")
    db.add(request)
    db.flush()
    log_action(db, request, user, "request_created", "Design request submitted by marketing.")
    db.flush()
    library = db.query(DesignLibrary).all()
    ai_request = request_out(db, request)
    matches = ai_service.match_designs(ai_request, [{
        "id": row.id, "title": row.title, "product_type": row.product_type, "fabric": row.fabric,
        "gsm": row.gsm, "colors": row.colors, "pattern_style": row.pattern_style, "tags": row.tags,
    } for row in library])
    for match in matches:
        if match["score"] >= 60:
            db.add(AIMatchResult(request_id=request.id, **match))
    kept = [match for match in matches if match["score"] >= 60]
    log_action(db, request, user, "ai_matching_completed", f"AI matching returned {len(kept)} qualifying matches.")
    change_status(db, request, "awaiting_marketing_decision", None, "AI matching is complete.")
    db.commit()
    db.refresh(request)
    return serialize_detail(db, request, True)


@app.get("/api/requests")
def marketing_requests(user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    rows = db.query(DesignRequest).filter_by(created_by=user.id).order_by(DesignRequest.created_at.desc()).all()
    return [request_out(db, row) for row in rows]


@app.get("/api/requests/{request_id}")
def marketing_request(request_id: int, user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    if not request or request.created_by != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    return serialize_detail(db, request, True)


@app.get("/api/requests/{request_id}/messages")
def task_messages(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    request = chat_request(request_id, user, db)
    messages = db.query(TaskMessage).filter_by(request_id=request_id).order_by(TaskMessage.created_at, TaskMessage.id).all()
    visible = [
        message for message in messages
        if user.role == "super_admin" or message.recipient_id is None
        or message.recipient_id == user.id or message.sender_id == user.id
    ]
    return [task_message_for_user(db, message, request, user) for message in visible]


@app.post("/api/requests/{request_id}/messages")
def send_task_message(
    request_id: int, body: TaskMessageBody,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    request = chat_request(request_id, user, db)
    if request.status == "completed":
        raise HTTPException(status_code=409, detail="This task conversation is closed")
    content = body.message.strip()
    if not content:
        raise HTTPException(status_code=422, detail="Message cannot be empty")
    recipient_id = None
    if user.role == "super_admin":
        if body.recipient_id not in (request.created_by, request.assigned_designer_id):
            raise HTTPException(status_code=422, detail="Choose the task's sales owner or assigned designer")
        recipient_id = body.recipient_id
    elif body.recipient_id is not None:
        raise HTTPException(status_code=403, detail="Only admins can send direct task messages")
    message = TaskMessage(
        request_id=request_id, sender_id=user.id, recipient_id=recipient_id, message=content,
    )
    db.add(message)
    if user.role == "marketing":
        if not request.assigned_designer_id:
            raise HTTPException(status_code=409, detail="A designer must be assigned before messaging")
        add_notification(db, request.assigned_designer_id, request.id, "message", "New message on an assigned task.")
    elif user.role == "designer":
        add_notification(db, request.created_by, request.id, "message", "New message from the assigned designer.")
    else:
        add_notification(
            db, recipient_id, request.id, "message",
            "New direct message from the super admin on your task.",
        )
    db.commit()
    db.refresh(message)
    return task_message_for_user(db, message, request, user)


@app.get("/api/requests/{request_id}/timeline")
def task_timeline(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "super_admin":
        request = db.get(DesignRequest, request_id)
        if not request:
            raise HTTPException(status_code=404, detail="Task not found")
    else:
        request = chat_request(request_id, user, db)
    timeline = task_timeline_out(db, request)
    if user.role == "designer":
        for item in timeline:
            item["details"] = redact_customer_quantity(item["details"], request)
    return timeline


@app.post("/api/requests/{request_id}/reuse")
def reuse_request(request_id: int, user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    if not request or request.created_by != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status != "awaiting_marketing_decision":
        raise HTTPException(status_code=409, detail="Request is not awaiting a decision")
    matches = db.query(AIMatchResult).filter_by(request_id=request_id).count()
    if not matches:
        raise HTTPException(status_code=409, detail="No existing designs can be reused")
    change_status(db, request, "closed_reused", user, "Marketing accepted an existing library design.")
    db.commit()
    return request_out(db, request)


@app.post("/api/requests/{request_id}/send-to-design")
def send_to_design(request_id: int, user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    if not request or request.created_by != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status != "awaiting_marketing_decision":
        raise HTTPException(status_code=409, detail="Request is not awaiting a decision")
    designer = assign_least_loaded(db)
    if not designer:
        raise HTTPException(status_code=409, detail="No active designers are available")
    request.assigned_designer_id = designer.id
    log_action(db, request, user, "task_assigned", f"Automatically assigned to {designer.name} (designer_id={designer.id};)")
    add_notification(
        db, designer.id, request.id, "assignment",
        f"New task assigned: {redact_customer_quantity(request.title, request)}",
    )
    change_status(db, request, "assigned", user, "Sent to the design team.")
    db.commit()
    return request_out(db, request)


@app.post("/api/requests/{request_id}/review")
def review_request(request_id: int, body: ReviewBody, user: User = Depends(marketing_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    if not request or request.created_by != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status != "in_review":
        raise HTTPException(status_code=409, detail="Request is not awaiting review")
    if body.action not in ("approved", "change_requested"):
        raise HTTPException(status_code=422, detail="Action must be approved or change_requested")
    if body.action == "change_requested" and not body.comment.strip():
        raise HTTPException(status_code=422, detail="A comment is required when requesting changes")
    db.add(ReviewComment(request_id=request.id, reviewer_id=user.id, action=body.action, comment=body.comment.strip()))
    if request.assigned_designer_id:
        add_notification(
            db, request.assigned_designer_id, request.id, "task_update",
            "Marketing approved the design." if body.action == "approved" else "Marketing requested changes to the design.",
        )
    if body.action == "approved":
        change_status(db, request, "completed", user, "Marketing approved the submitted design.")
        latest_submission = db.query(Submission).filter_by(request_id=request.id).order_by(Submission.created_at.desc()).first()
        existing_design = db.query(DesignLibrary).filter_by(source_request_id=request.id).first()
        if not existing_design:
            db.add(DesignLibrary(
                title=request.title, product_type=request.product_type, fabric=request.fabric, gsm=request.gsm,
                colors=request.colors, pattern_style=request.pattern_style,
                tags=f"{request.customer_name}, completed, {request.product_type}",
                description=f"{request.description} Designer submission: {latest_submission.message if latest_submission else ''}",
                image_url=latest_submission.image_url if latest_submission and latest_submission.image_url else product_image(request.product_type),
                source_request_id=request.id,
            ))
            log_action(db, request, user, "design_added_to_library", "Approved design added to the reusable Design Library.")
    else:
        request.revision_count += 1
        change_status(db, request, "changes_requested", user, f"Marketing requested changes: {body.comment.strip()}")
    db.commit()
    return serialize_detail(db, request, True)


@app.get("/api/tasks")
def tasks(user: User = Depends(designer_only), db: Session = Depends(get_db)):
    rows = db.query(DesignRequest).filter(
        DesignRequest.assigned_designer_id == user.id,
        DesignRequest.status.in_(("assigned", "in_progress", "changes_requested", "submitted", "in_review", "completed")),
    ).order_by(DesignRequest.updated_at.desc()).all()
    return [designer_request_out(db, row) for row in rows]


def get_assigned_task(request_id: int, user: User, db: Session) -> DesignRequest:
    request = db.get(DesignRequest, request_id)
    if not request or request.assigned_designer_id != user.id:
        raise HTTPException(status_code=404, detail="Task not found")
    return request


@app.get("/api/tasks/{request_id}")
def task_detail(request_id: int, user: User = Depends(designer_only), db: Session = Depends(get_db)):
    request = get_assigned_task(request_id, user, db)
    detail = designer_detail_out(db, request)
    if request.status in ("assigned", "in_progress", "changes_requested"):
        checklist = ai_service.validate_request(detail)
        log_action(db, request, user, "ai_request_validation", "Generated designer checklist and ambiguity questions.")
        db.commit()
        detail["checklist"] = checklist["checklist"]
        detail["ambiguities"] = checklist["ambiguities"]
    else:
        detail["checklist"] = []
        detail["ambiguities"] = []
    return detail


@app.post("/api/tasks/{request_id}/draft")
def draft_task_submission(
    request_id: int, body: DraftBody, user: User = Depends(designer_only), db: Session = Depends(get_db),
):
    request = get_assigned_task(request_id, user, db)
    if request.status != "in_progress":
        raise HTTPException(status_code=409, detail="Start work before drafting a submission")
    result = ai_service.draft_submission(designer_request_out(db, request), body.message, body.answers)
    log_action(db, request, user, "ai_submission_drafted", "Prepared an interactive designer submission draft.")
    db.commit()
    return result


@app.post("/api/tasks/{request_id}/start")
def start_task(request_id: int, user: User = Depends(designer_only), db: Session = Depends(get_db)):
    request = get_assigned_task(request_id, user, db)
    if request.status not in ("assigned", "changes_requested"):
        raise HTTPException(status_code=409, detail="Task cannot be started in its current state")
    change_status(db, request, "in_progress", user, "Designer started work.")
    db.commit()
    return designer_request_out(db, request)


@app.post("/api/tasks/{request_id}/submit")
def submit_task(request_id: int, body: SubmissionBody, user: User = Depends(designer_only), db: Session = Depends(get_db)):
    request = get_assigned_task(request_id, user, db)
    if request.status != "in_progress":
        raise HTTPException(status_code=409, detail="Task must be in progress before submission")
    detail = designer_detail_out(db, request)
    checklist = ai_service.validate_request(detail)["checklist"]
    log_action(db, request, user, "ai_request_validation", "Generated requirements checklist for submission validation.")
    validation = ai_service.validate_submission(detail, checklist, body.message)
    image_url = store_product_image(body.image_data, body.image_type)
    submission = Submission(
        request_id=request.id, designer_id=user.id, message=body.message.strip(),
        file_url=body.file_url, image_url=image_url, ai_validation_status=validation["status"],
        ai_missing_items=__import__("json").dumps({
            "missing_items": validation["missing_items"], "questions": validation["questions"],
        }), revision_number=request.revision_count,
    )
    db.add(submission)
    log_action(db, request, user, "ai_submission_validation", f"AI validated submission: {validation['status']}.")
    if validation["status"] == "pass":
        change_status(db, request, "submitted", user, "Submission passed text-based AI validation.")
        change_status(db, request, "in_review", user, "Submission forwarded to the marketing reviewer.")
        add_notification(
            db, request.created_by, request.id, "task_update",
            "A designer submitted work for your review.",
        )
    else:
        log_action(db, request, user, "submission_validation_failed", "Submission was saved but not forwarded.")
    db.commit()
    return {"validation": validation, "submission": {
        "id": submission.id, "ai_validation_status": submission.ai_validation_status,
    }, "request": designer_request_out(db, request)}


@app.get("/api/admin/support")
def admin_support_tickets(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    tickets = db.query(SupportTicket).order_by(SupportTicket.created_at.desc()).all()
    return [support_ticket_out(db, ticket) for ticket in tickets]


@app.patch("/api/admin/support/{ticket_id}")
def update_support_ticket(
    ticket_id: int, body: SupportPatch, user: User = Depends(admin_only), db: Session = Depends(get_db),
):
    if body.status not in ("open", "resolved"):
        raise HTTPException(status_code=422, detail="Status must be open or resolved")
    ticket = db.get(SupportTicket, ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Support request not found")
    ticket.status = body.status
    db.commit()
    return support_ticket_out(db, ticket)


@app.get("/api/admin/stats")
def admin_stats(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    requests = db.query(DesignRequest).all()
    by_status = {state: sum(row.status == state for row in requests) for state in ALL_STATUSES}
    complete = [row for row in requests if row.status == "completed"]
    turnaround = [
        (row.updated_at - row.created_at).total_seconds() / 86400 for row in complete
    ]
    reused = by_status["closed_reused"]
    created_daily, completed_daily = {}, {}
    for row in requests:
        day = row.created_at.date().isoformat()
        created_daily[day] = created_daily.get(day, 0) + 1
        if row.status == "completed":
            day = row.updated_at.date().isoformat()
            completed_daily[day] = completed_daily.get(day, 0) + 1
    days = sorted(set(created_daily) | set(completed_daily))
    return {
        "total_requests": len(requests), "reused_count": reused,
        "saved_percent": round(reused / max(len(requests), 1) * 100, 1),
        "in_progress": by_status["in_progress"] + by_status["assigned"] + by_status["changes_requested"],
        "awaiting_review": by_status["in_review"], "completed": by_status["completed"],
        "average_turnaround_days": round(sum(turnaround) / len(turnaround), 1) if turnaround else 0,
        "average_revisions": round(sum(row.revision_count for row in requests) / max(len(requests), 1), 1),
        "by_status": by_status,
        "daily": [{"date": day, "created": created_daily.get(day, 0), "completed": completed_daily.get(day, 0)} for day in days],
    }


@app.get("/api/admin/workload")
def admin_workload(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    designers = db.query(User).filter_by(role="designer").order_by(User.name).all()
    return [{
        "designer_id": designer.id, "designer_name": designer.name, "is_active": designer.is_active,
        "open_tasks": db.query(DesignRequest).filter(
            DesignRequest.assigned_designer_id == designer.id, DesignRequest.status.in_(OPEN_STATUSES),
        ).count(),
        "changes_requested": db.query(DesignRequest).filter_by(
            assigned_designer_id=designer.id, status="changes_requested",
        ).count(),
        "completed_tasks": db.query(DesignRequest).filter_by(
            assigned_designer_id=designer.id, status="completed",
        ).count(),
    } for designer in designers]


@app.get("/api/admin/requests")
def admin_requests(
    status_filter: Optional[str] = None, designer_id: Optional[int] = None,
    creator_id: Optional[int] = None, date_from: Optional[date] = None,
    date_to: Optional[date] = None, user: User = Depends(admin_only), db: Session = Depends(get_db),
):
    query = db.query(DesignRequest)
    if status_filter:
        query = query.filter(DesignRequest.status == status_filter)
    if designer_id:
        query = query.filter(DesignRequest.assigned_designer_id == designer_id)
    if creator_id:
        query = query.filter(DesignRequest.created_by == creator_id)
    if date_from:
        query = query.filter(DesignRequest.created_at >= datetime.combine(date_from, datetime.min.time()))
    if date_to:
        query = query.filter(DesignRequest.created_at < datetime.combine(date_to + timedelta(days=1), datetime.min.time()))
    return [request_out(db, row) for row in query.order_by(DesignRequest.created_at.desc()).all()]


@app.get("/api/admin/requests/{request_id}")
def admin_request_detail(request_id: int, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    return serialize_detail(db, request, True)


@app.post("/api/admin/requests/{request_id}/reassign")
def reassign(request_id: int, body: ReassignBody, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    request = db.get(DesignRequest, request_id)
    designer = db.get(User, body.designer_id)
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    if not designer or designer.role != "designer" or not designer.is_active:
        raise HTTPException(status_code=422, detail="Choose an active designer")
    previous = request.assigned_designer_id
    previous_designer = db.get(User, previous) if previous else None
    request.assigned_designer_id = designer.id
    log_action(db, request, user, "task_reassigned", f"Reassigned from designer_id={previous}; to {designer.name} (designer_id={designer.id};)")
    if previous != designer.id:
        add_notification(
            db, designer.id, request.id, "assignment",
            f"New task assigned: {redact_customer_quantity(request.title, request)}",
        )
        if previous_designer:
            add_notification(db, previous_designer.id, request.id, "task_update", "This task was reassigned.")
    if request.status in ("awaiting_marketing_decision", "pending_ai_match", "closed_reused"):
        change_status(db, request, "assigned", user, "Admin assigned this request.")
    db.commit()
    return request_out(db, request)


@app.get("/api/admin/users")
def admin_users(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [user_out(row) for row in db.query(User).order_by(User.role, User.name).all()]


@app.post("/api/admin/users")
def create_user(body: UserBody, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    if body.role not in ("marketing", "designer"):
        raise HTTPException(status_code=422, detail="Role must be marketing or designer")
    if db.query(User).filter(func.lower(User.email) == body.email.lower()).first():
        raise HTTPException(status_code=409, detail="Email already exists")
    new_user = User(name=body.name, email=body.email.lower(), password_hash=password_hash(body.password), role=body.role)
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return user_out(new_user)


@app.patch("/api/admin/users/{user_id}")
def update_user(user_id: int, body: UserPatch, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == "super_admin":
        raise HTTPException(status_code=403, detail="Admin accounts cannot be deactivated here")
    target.is_active = body.is_active
    db.commit()
    return user_out(target)


@app.post("/api/admin/insights")
def insights(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    stats = admin_stats(user, db)
    workload = admin_workload(user, db)
    busiest = max(workload, key=lambda row: row["open_tasks"], default=None)
    stats["busiest_designer"] = busiest["designer_name"] if busiest and busiest["open_tasks"] else None
    summary = ai_service.generate_insights(stats)
    db.add(ActivityLog(
        request_id=None, actor_id=user.id, actor_role=user.role,
        action="ai_insights_generated", details="Generated aggregate workflow insights.",
    ))
    db.commit()
    return {"summary": summary}


def seed_database(db: Session):
    if db.query(User).count():
        return
    users = [
        User(name="System Admin", email="admin@ccds.com", password_hash=password_hash("admin123"), role="super_admin"),
        User(name="Aarav Sharma", email="sales1@ccds.com", password_hash=password_hash("sales123"), role="marketing"),
        User(name="Meera Patel", email="sales2@ccds.com", password_hash=password_hash("sales123"), role="marketing"),
    ]
    users += [
        User(name=name, email=f"designer{i}@ccds.com", password_hash=password_hash("design123"), role="designer")
        for i, name in enumerate(("Isha Kapoor", "Rohan Mehta", "Ananya Rao", "Kabir Singh"), 1)
    ]
    db.add_all(users)
    db.flush()
    designs = [
        ("Monsoon Paisley Saree", "saree", "silk", 90, "indigo, teal", "paisley", "heritage, festive"),
        ("Mango Bloom Saree", "saree", "cotton silk", 110, "mustard, coral", "floral", "botanical, summer"),
        ("Classic Stripe Shirting", "shirting", "cotton", 120, "blue, white", "stripes", "formal, crisp"),
        ("Indigo Check Shirting", "shirting", "cotton", 140, "indigo, cream", "checks", "casual, indigo"),
        ("Hotel Terry Towel", "towel", "cotton terry", 500, "white", "jacquard border", "hotel, absorbent"),
        ("Coastal Stripe Towel", "towel", "cotton terry", 450, "aqua, white", "stripes", "beach, resort"),
        ("Lotus Upholstery", "upholstery", "linen blend", 320, "sage, blush", "floral", "durable, botanical"),
        ("Geometric Jacquard Upholstery", "upholstery", "poly cotton", 360, "charcoal, gold", "jacquard", "geometric, premium"),
        ("Sheer Garden Curtain", "curtain", "voile", 80, "ivory, green", "floral", "sheer, garden"),
        ("Block Print Curtain", "curtain", "cotton", 180, "terracotta, cream", "block print", "earthy, handcraft"),
        ("Royal Paisley Saree", "saree", "banarasi silk", 130, "maroon, gold", "paisley jacquard", "wedding, ornate"),
        ("Minimal Office Shirting", "shirting", "poplin cotton", 115, "sky blue", "micro checks", "office, minimal"),
        ("Spa Waffle Towel", "towel", "organic cotton", 380, "sand, white", "waffle", "spa, organic"),
        ("Botanical Linen Upholstery", "upholstery", "linen", 290, "olive, cream", "leaf print", "natural, botanical"),
        ("Textured Blackout Curtain", "curtain", "polyester", 240, "slate, navy", "textured solid", "blackout, modern"),
    ]
    library = [DesignLibrary(
        title=row[0], product_type=row[1], fabric=row[2], gsm=row[3],
        colors=row[4], pattern_style=row[5], tags=row[6],
        description=f"{row[5].capitalize()} textile in {row[4]} for {row[1]} applications.",
        image_url=PRODUCT_IMAGES.get(row[1], PRODUCT_IMAGES["default"]),
    ) for row in designs]
    db.add_all(library)
    db.flush()
    today = date.today()
    sample_data = [
        ("Coastal Resort Towel Set", "Bluewater Resorts", "towel", "cotton terry", 450, "aqua, white", "stripes", 800, today + timedelta(days=21), "Soft absorbent pool towels with a durable woven stripe.", 2, "awaiting_marketing_decision", None),
        ("Indigo Check Shirt Fabric", "Northstar Apparel", "shirting", "cotton", 140, "indigo, cream", "checks", 500, today + timedelta(days=30), "Contemporary checks for a premium casual shirt collection.", 2, "assigned", 4),
        ("Botanical Lounge Collection", "Fern & Form", "upholstery", "linen blend", 320, "sage, blush", "floral", 300, today + timedelta(days=14), "Durable upholstery with a soft botanical repeat.", 3, "in_review", 5),
        ("Festive Paisley Saree", "Aarna Textiles", "saree", "silk", 110, "maroon, gold", "paisley", 250, today - timedelta(days=5), "Festive silk saree with refined paisley border detail.", 3, "completed", 6),
    ]
    seeded_requests = []
    for data in sample_data:
        title, customer, product, fabric, gsm, colors, style, qty, deadline, desc, creator, state, designer = data
        row = DesignRequest(
            title=title, customer_name=customer, product_type=product, fabric=fabric, gsm=gsm,
            colors=colors, pattern_style=style, quantity=qty, deadline=deadline, description=desc,
            created_by=creator, status=state, assigned_designer_id=designer,
            revision_count=1 if state == "completed" else 0,
        )
        db.add(row)
        seeded_requests.append(row)
    db.flush()
    for row in seeded_requests:
        log_action(db, row, None, "request_created", "Seeded demo request.")
        if row.status != "pending_ai_match":
            log_action(db, row, None, "ai_matching_completed", "Seeded demo AI matching activity.")
        if row.id == seeded_requests[0].id:
            db.add(AIMatchResult(
                request_id=row.id, library_design_id=6, score=92,
                reason="Matching cotton terry construction, coastal stripes, and aqua-white palette.",
            ))
            db.add(AIMatchResult(
                request_id=row.id, library_design_id=5, score=68,
                reason="Similar hotel-grade cotton terry construction and absorbent finish.",
            ))
        if row.assigned_designer_id:
            log_action(db, row, None, "task_assigned", f"Seed task assignment (designer_id={row.assigned_designer_id};)")
        if row.status == "in_review":
            db.add(Submission(
                request_id=row.id, designer_id=row.assigned_designer_id,
                message="Created a durable sage and blush floral linen-blend repeat for 300 units. The 320 GSM upholstery fabric, botanical pattern, requested colors, and customer brief are all addressed.",
                file_url=None, image_url=PRODUCT_IMAGES["upholstery"],
                ai_validation_status="pass", ai_missing_items="[]", revision_number=0,
            ))
            log_action(db, row, None, "status_changed", "assigned → in_progress → submitted → in_review. Seeded submission.")
        elif row.status == "completed":
            db.add(Submission(
                request_id=row.id, designer_id=row.assigned_designer_id,
                message="Designed the requested maroon and gold silk paisley saree with a refined festive border; all 250 units meet the stated requirements.",
                file_url=None, image_url=PRODUCT_IMAGES["saree"],
                ai_validation_status="pass", ai_missing_items="[]", revision_number=1,
            ))
            log_action(db, row, None, "status_changed", "completed. Seeded approved request.")
        elif row.status == "assigned":
            log_action(db, row, None, "status_changed", "awaiting_marketing_decision → assigned. Seeded task.")
    db.commit()


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    if "image_url" not in {column["name"] for column in inspect(engine).get_columns("submissions")}:
        with engine.begin() as connection:
            connection.exec_driver_sql("ALTER TABLE submissions ADD COLUMN image_url VARCHAR(1000)")
    if "recipient_id" not in {column["name"] for column in inspect(engine).get_columns("task_messages")}:
        with engine.begin() as connection:
            connection.exec_driver_sql("ALTER TABLE task_messages ADD COLUMN recipient_id INTEGER REFERENCES users(id)")
    with SessionLocal() as db:
        seed_database(db)


@app.get("/api/health")
def health():
    return {"status": "ok"}
