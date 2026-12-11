"""Admin CRUD endpoints — protected by ADMIN_SECRET when configured."""

import logging
import mimetypes
import secrets
import uuid
from typing import Annotated
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest
from urllib.request import urlopen

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.config import get_settings
from app.models.destination import Destination
from app.models.quiz import Quiz, QuizAttempt, QuizOption, QuizQuestion
from app.models.reward import VoucherOffer
from app.schemas.admin import (
    AdminDestinationIn,
    AdminDestinationOut,
    AdminOptionOut,
    AdminQuestionOut,
    AdminQuizIn,
    AdminQuizOut,
    AdminVoucherIn,
    AdminVoucherOut,
    UploadResult,
)

logger = logging.getLogger(__name__)

_ALLOWED_IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "gif", "webp", "avif"}
_MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB


def _verify_admin(request: Request) -> None:
    """Require X-Admin-Secret header when ADMIN_SECRET is configured."""
    secret = get_settings().admin_secret.get_secret_value()
    if secret:
        provided = request.headers.get("X-Admin-Secret", "")
        if not secrets.compare_digest(provided, secret):
            raise HTTPException(401, "Admin access denied.")


router = APIRouter(
    prefix="/api/admin",
    tags=["Admin"],
    dependencies=[Depends(_verify_admin)],
)
DB = Annotated[Session, Depends(get_db)]

# ── helpers ──────────────────────────────────────────────────────────────────

def _list_headers(response: Response, total: int) -> None:
    """React Admin simple-rest expects X-Total-Count and exposed CORS header."""
    response.headers["X-Total-Count"] = str(total)
    response.headers["Access-Control-Expose-Headers"] = "X-Total-Count"


def _sort_col(model, field: str):
    col = getattr(model, field, None)
    return col if col is not None else model.id


# ── Destinations ─────────────────────────────────────────────────────────────

@router.get("/destinations", response_model=list[AdminDestinationOut])
def list_destinations(
    response: Response,
    db: DB,
    _start: int = Query(0, ge=0),
    _end: int = Query(10, ge=1),
    _sort: str = "id",
    _order: str = "ASC",
) -> list[AdminDestinationOut]:
    col = _sort_col(Destination, _sort)
    order = col.asc() if _order.upper() == "ASC" else col.desc()
    total = db.scalar(select(func.count()).select_from(Destination)) or 0
    rows = db.scalars(select(Destination).order_by(order).offset(_start).limit(_end - _start)).all()
    _list_headers(response, total)
    return [AdminDestinationOut.model_validate(r) for r in rows]


@router.get("/destinations/{dest_id}", response_model=AdminDestinationOut)
def get_destination(dest_id: int, db: DB) -> AdminDestinationOut:
    row = db.get(Destination, dest_id)
    if row is None:
        raise HTTPException(404, "Không tìm thấy địa điểm.")
    return AdminDestinationOut.model_validate(row)


@router.post("/destinations", response_model=AdminDestinationOut, status_code=201)
def create_destination(payload: AdminDestinationIn, db: DB) -> AdminDestinationOut:
    with db.begin():
        row = Destination(**payload.model_dump())
        db.add(row)
        db.flush()
        result = AdminDestinationOut.model_validate(row)
    return result


@router.put("/destinations/{dest_id}", response_model=AdminDestinationOut)
def update_destination(dest_id: int, payload: AdminDestinationIn, db: DB) -> AdminDestinationOut:
    with db.begin():
        row = db.get(Destination, dest_id)
        if row is None:
            raise HTTPException(404, "Không tìm thấy địa điểm.")
        for field, val in payload.model_dump().items():
            setattr(row, field, val)
        db.flush()
        result = AdminDestinationOut.model_validate(row)
    return result


@router.delete("/destinations/{dest_id}", response_model=AdminDestinationOut)
def delete_destination(dest_id: int, db: DB) -> AdminDestinationOut:
    with db.begin():
        row = db.get(Destination, dest_id)
        if row is None:
            raise HTTPException(404, "Không tìm thấy địa điểm.")
        result = AdminDestinationOut.model_validate(row)
        db.delete(row)
    return result


# ── Quizzes ───────────────────────────────────────────────────────────────────

def _load_quiz(db: Session, quiz_id: int) -> AdminQuizOut:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(404, "Không tìm thấy quiz.")
    questions = db.scalars(
        select(QuizQuestion).where(QuizQuestion.quiz_id == quiz_id).order_by(QuizQuestion.position)
    ).all()
    q_out = []
    for q in questions:
        options = db.scalars(
            select(QuizOption).where(QuizOption.question_id == q.id).order_by(QuizOption.position)
        ).all()
        q_out.append(
            AdminQuestionOut(
                id=q.id,
                question_text=q.question_text,
                position=q.position,
                explanation=q.explanation,
                options=[AdminOptionOut.model_validate(o) for o in options],
            )
        )
    out = AdminQuizOut.model_validate(quiz)
    out.questions = q_out
    return out


@router.get("/quizzes", response_model=list[AdminQuizOut])
def list_quizzes(
    response: Response,
    db: DB,
    _start: int = Query(0, ge=0),
    _end: int = Query(10, ge=1),
    _sort: str = "id",
    _order: str = "ASC",
) -> list[AdminQuizOut]:
    col = _sort_col(Quiz, _sort)
    order = col.asc() if _order.upper() == "ASC" else col.desc()
    total = db.scalar(select(func.count()).select_from(Quiz)) or 0
    rows = db.scalars(select(Quiz).order_by(order).offset(_start).limit(_end - _start)).all()
    _list_headers(response, total)
    return [_load_quiz(db, r.id) for r in rows]


@router.get("/quizzes/{quiz_id}", response_model=AdminQuizOut)
def get_quiz(quiz_id: int, db: DB) -> AdminQuizOut:
    return _load_quiz(db, quiz_id)


@router.post("/quizzes", response_model=AdminQuizOut, status_code=201)
def create_quiz(payload: AdminQuizIn, db: DB) -> AdminQuizOut:
    with db.begin():
        quiz = Quiz(
            destination_id=payload.destination_id,
            title=payload.title,
            description=payload.description,
            pass_score=payload.pass_score,
            reward_points=payload.reward_points,
            status=payload.status,
        )
        db.add(quiz)
        db.flush()
        for q_data in payload.questions:
            question = QuizQuestion(
                quiz_id=quiz.id,
                question_text=q_data.question_text,
                position=q_data.position,
                explanation=q_data.explanation,
            )
            db.add(question)
            db.flush()
            for o_data in q_data.options:
                db.add(
                    QuizOption(
                        question_id=question.id,
                        option_text=o_data.option_text,
                        position=o_data.position,
                        is_correct=o_data.is_correct,
                    )
                )
        quiz_id = quiz.id
    return _load_quiz(db, quiz_id)


@router.put("/quizzes/{quiz_id}", response_model=AdminQuizOut)
def update_quiz(quiz_id: int, payload: AdminQuizIn, db: DB) -> AdminQuizOut:
    with db.begin():
        quiz = db.get(Quiz, quiz_id)
        if quiz is None:
            raise HTTPException(404, "Không tìm thấy quiz.")
        # Always safe to update metadata
        quiz.destination_id = payload.destination_id
        quiz.title = payload.title
        quiz.description = payload.description
        quiz.pass_score = payload.pass_score
        quiz.reward_points = payload.reward_points
        quiz.status = payload.status
        if payload.questions:
            submitted_count = db.scalar(
                select(func.count()).select_from(QuizAttempt).where(
                    QuizAttempt.quiz_id == quiz_id,
                    QuizAttempt.status == "SUBMITTED",
                )
            ) or 0
            if submitted_count > 0:
                raise HTTPException(
                    409,
                    f"Quiz đang có {submitted_count} lượt làm bài đã nộp. "
                    "Chỉ được cập nhật tiêu đề, điểm thưởng và trạng thái để bảo toàn lịch sử.",
                )
            # Safe to replace questions when no submitted attempts
            for q in db.scalars(
                select(QuizQuestion).where(QuizQuestion.quiz_id == quiz_id)
            ).all():
                db.delete(q)
            db.flush()
            for q_data in payload.questions:
                question = QuizQuestion(
                    quiz_id=quiz_id,
                    question_text=q_data.question_text,
                    position=q_data.position,
                    explanation=q_data.explanation,
                )
                db.add(question)
                db.flush()
                for o_data in q_data.options:
                    db.add(
                        QuizOption(
                            question_id=question.id,
                            option_text=o_data.option_text,
                            position=o_data.position,
                            is_correct=o_data.is_correct,
                        )
                    )
    return _load_quiz(db, quiz_id)


@router.delete("/quizzes/{quiz_id}", response_model=AdminQuizOut)
def delete_quiz(quiz_id: int, db: DB) -> AdminQuizOut:
    with db.begin():
        quiz = db.get(Quiz, quiz_id)
        if quiz is None:
            raise HTTPException(404, "Không tìm thấy quiz.")
        attempt_count = db.scalar(
            select(func.count()).select_from(QuizAttempt).where(QuizAttempt.quiz_id == quiz_id)
        ) or 0
        if attempt_count > 0:
            raise HTTPException(
                409, f"Không thể xóa: quiz đang có {attempt_count} lượt làm bài."
            )
        # Build return value inside the same transaction before deletion
        questions = db.scalars(
            select(QuizQuestion)
            .where(QuizQuestion.quiz_id == quiz_id)
            .order_by(QuizQuestion.position)
        ).all()
        q_out = []
        for q in questions:
            options = db.scalars(
                select(QuizOption)
                .where(QuizOption.question_id == q.id)
                .order_by(QuizOption.position)
            ).all()
            q_out.append(
                AdminQuestionOut(
                    id=q.id,
                    question_text=q.question_text,
                    position=q.position,
                    explanation=q.explanation,
                    options=[AdminOptionOut.model_validate(o) for o in options],
                )
            )
        out = AdminQuizOut.model_validate(quiz)
        out.questions = q_out
        db.delete(quiz)
    return out


# ── Vouchers ──────────────────────────────────────────────────────────────────

@router.get("/vouchers", response_model=list[AdminVoucherOut])
def list_vouchers(
    response: Response,
    db: DB,
    _start: int = Query(0, ge=0),
    _end: int = Query(10, ge=1),
    _sort: str = "id",
    _order: str = "ASC",
) -> list[AdminVoucherOut]:
    col = _sort_col(VoucherOffer, _sort)
    order = col.asc() if _order.upper() == "ASC" else col.desc()
    total = db.scalar(select(func.count()).select_from(VoucherOffer)) or 0
    rows = db.scalars(
        select(VoucherOffer).order_by(order).offset(_start).limit(_end - _start)
    ).all()
    _list_headers(response, total)
    return [AdminVoucherOut.model_validate(r) for r in rows]


@router.get("/vouchers/{voucher_id}", response_model=AdminVoucherOut)
def get_voucher(voucher_id: int, db: DB) -> AdminVoucherOut:
    row = db.get(VoucherOffer, voucher_id)
    if row is None:
        raise HTTPException(404, "Không tìm thấy voucher.")
    return AdminVoucherOut.model_validate(row)


@router.post("/vouchers", response_model=AdminVoucherOut, status_code=201)
def create_voucher(payload: AdminVoucherIn, db: DB) -> AdminVoucherOut:
    with db.begin():
        data = payload.model_dump()
        row = VoucherOffer(**data, remaining_stock=data["total_stock"])
        db.add(row)
        db.flush()
        result = AdminVoucherOut.model_validate(row)
    return result


@router.put("/vouchers/{voucher_id}", response_model=AdminVoucherOut)
def update_voucher(voucher_id: int, payload: AdminVoucherIn, db: DB) -> AdminVoucherOut:
    with db.begin():
        row = db.get(VoucherOffer, voucher_id)
        if row is None:
            raise HTTPException(404, "Không tìm thấy voucher.")
        old_total = row.total_stock
        old_remaining = row.remaining_stock
        for field, val in payload.model_dump().items():
            setattr(row, field, val)
        # Adjust remaining_stock proportionally when total_stock changes
        stock_delta = row.total_stock - old_total
        row.remaining_stock = max(0, min(old_remaining + stock_delta, row.total_stock))
        db.flush()
        result = AdminVoucherOut.model_validate(row)
    return result


@router.delete("/vouchers/{voucher_id}", response_model=AdminVoucherOut)
def delete_voucher(voucher_id: int, db: DB) -> AdminVoucherOut:
    with db.begin():
        row = db.get(VoucherOffer, voucher_id)
        if row is None:
            raise HTTPException(404, "Không tìm thấy voucher.")
        result = AdminVoucherOut.model_validate(row)
        db.delete(row)
    return result


# ── Image upload ──────────────────────────────────────────────────────────────

@router.post("/upload", response_model=UploadResult)
async def upload_image(file: UploadFile) -> UploadResult:
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key.get_secret_value():
        raise HTTPException(503, "Supabase chưa được cấu hình (SUPABASE_URL, SUPABASE_SERVICE_KEY).")

    ext = (file.filename or "file").rsplit(".", 1)[-1].lower()
    if ext not in _ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            415,
            f"Định dạng không hỗ trợ. Chấp nhận: {', '.join(sorted(_ALLOWED_IMAGE_EXTENSIONS))}.",
        )

    content = await file.read()
    if len(content) > _MAX_IMAGE_BYTES:
        raise HTTPException(413, "Ảnh vượt quá 5 MB.")

    filename = f"{uuid.uuid4().hex}.{ext}"
    content_type = file.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"

    bucket = settings.supabase_bucket
    upload_url = f"{settings.supabase_url}/storage/v1/object/{bucket}/{filename}"
    req = UrlRequest(upload_url, data=content, method="POST")
    req.add_header("Authorization", f"Bearer {settings.supabase_service_key.get_secret_value()}")
    req.add_header("Content-Type", content_type)
    req.add_header("x-upsert", "true")

    try:
        with urlopen(req, timeout=15):
            pass
    except (HTTPError, URLError) as exc:
        logger.warning("Supabase upload failed: %s", exc)
        raise HTTPException(502, "Upload ảnh lên Supabase thất bại. Kiểm tra cấu hình.")

    public_url = f"{settings.supabase_url}/storage/v1/object/public/{bucket}/{filename}"
    return UploadResult(url=public_url)
