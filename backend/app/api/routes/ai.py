import hashlib
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.config import get_settings
from app.repositories.destination_repository import DestinationRepository
from app.schemas.ai import AIHeritageRequest, AIPromptRequest, AIResponse, AISuggestRequest, AISuggestResponse
from app.services.gemini_service import GeminiService

router = APIRouter(prefix="/ai", tags=["AI"])
service = GeminiService()

_RATE_LIMIT_WINDOW_SECONDS = 60.0
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
_rate_lock = Lock()


def reset_ai_rate_limiter() -> None:
    """Clear in-memory AI rate limit buckets (used in tests)."""
    with _rate_lock:
        _rate_buckets.clear()


def enforce_ai_rate_limit(request: Request) -> None:
    """Apply a per-client sliding window rate limit on AI endpoints."""
    settings = get_settings()
    auth_header = request.headers.get("authorization", "")
    if auth_header:
        client_key = "auth:" + hashlib.sha256(auth_header.encode("utf-8")).hexdigest()[:16]
    else:
        host = request.client.host if request.client else "unknown"
        client_key = f"ip:{host}"

    now = time.monotonic()
    cutoff = now - _RATE_LIMIT_WINDOW_SECONDS
    with _rate_lock:
        bucket = _rate_buckets[client_key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= settings.ai_rate_limit_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Bạn đang gửi quá nhiều yêu cầu AI. Vui lòng thử lại sau ít phút.",
            )
        bucket.append(now)


@router.post(
    "/generate",
    response_model=AIResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
    summary="Sinh nội dung với Gemini Flash",
    description="Gửi câu hỏi hoặc chỉ dẫn tới Google Gemini và nhận kết quả phản hồi.",
)
def generate_content(payload: AIPromptRequest) -> AIResponse:
    """Tạo nội dung từ Gemini API qua backend proxy."""
    data = service.generate(payload.prompt, payload.system_instruction)
    return AIResponse(**data)


@router.post(
    "/heritage-guide",
    response_model=AIResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
    summary="Thuyết minh di sản Đà Nẵng",
    description="Sử dụng Gemini để thuyết minh điểm đến di sản và đưa ra mẹo hữu ích.",
)
def heritage_guide(payload: AIHeritageRequest) -> AIResponse:
    """Thuyết minh di sản Đà Nẵng bằng Gemini API qua backend proxy."""
    data = service.explain_heritage(payload.destination_name, payload.slug)
    return AIResponse(**data)


@router.post(
    "/suggest-itinerary",
    response_model=AISuggestResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
    summary="Gợi ý lịch trình AI",
    description="Dùng Gemini để gợi ý lịch trình dựa trên sở thích và nhịp độ của người dùng.",
)
def suggest_itinerary(
    payload: AISuggestRequest,
    db: Session = Depends(get_db),
) -> AISuggestResponse:
    repo = DestinationRepository(db)
    dests = repo.list(limit=50)
    dest_dicts = [
        {
            "slug": d.slug,
            "name": d.name,
            "category": d.category or "Tổng hợp",
            "environment": d.environment,
            "estimated_minutes": d.estimated_visit_minutes or 60,
            "lat": float(d.latitude) if d.latitude is not None else None,
            "lon": float(d.longitude) if d.longitude is not None else None,
        }
        for d in dests
        if d.status == "PUBLISHED"
    ]
    if not dest_dicts:
        raise HTTPException(503, "Chưa có địa điểm nào được công bố.")
    result = service.suggest_itinerary(
        destinations=dest_dicts,
        preferences=payload.preferences,
        pace=payload.pace,
        duration=payload.duration,
    )
    return AISuggestResponse(**result)
