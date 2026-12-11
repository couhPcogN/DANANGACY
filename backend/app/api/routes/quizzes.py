from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Response, status

from app.api.dependencies import get_authenticated_user_uid, get_quiz_service
from app.schemas.quiz import (
    QuizAnswerFeedback,
    QuizRead,
    QuizSubmitAnswer,
    QuizSubmitRequest,
    QuizSubmitResult,
)
from app.services.quiz_service import QuizService

router = APIRouter(prefix="/quizzes", tags=["Quizzes"])


def get_optional_quiz_user_uid(
    authorization: Annotated[str | None, Header()] = None,
) -> str | None:
    if authorization is None:
        return None
    return get_authenticated_user_uid(authorization)


@router.get("", response_model=list[QuizRead])
def list_quizzes(
    response: Response,
    service: Annotated[QuizService, Depends(get_quiz_service)],
    owner_uid: Annotated[str | None, Depends(get_optional_quiz_user_uid)],
    destination_id: Annotated[int | None, Query(description="Lọc theo ID địa điểm di sản")] = None,
) -> list[QuizRead]:
    """Lấy danh sách các bài trắc nghiệm di sản đang hoạt động."""
    response.headers["Cache-Control"] = "private, no-store"
    return service.list_active_quizzes(destination_id=destination_id, owner_uid=owner_uid)


@router.get("/{quiz_id}", response_model=QuizRead)
def get_quiz(
    quiz_id: int,
    response: Response,
    service: Annotated[QuizService, Depends(get_quiz_service)],
    owner_uid: Annotated[str | None, Depends(get_optional_quiz_user_uid)],
) -> QuizRead:
    """Lấy thông tin chi tiết và bộ câu hỏi trắc nghiệm di sản."""
    response.headers["Cache-Control"] = "private, no-store"
    return service.get_quiz_detail(quiz_id=quiz_id, owner_uid=owner_uid)


@router.post(
    "/{quiz_id}/check-answer",
    response_model=QuizAnswerFeedback,
    dependencies=[Depends(get_authenticated_user_uid)],
)
def check_answer(
    quiz_id: int,
    payload: QuizSubmitAnswer,
    service: Annotated[QuizService, Depends(get_quiz_service)],
) -> QuizAnswerFeedback:
    return service.check_answer(quiz_id=quiz_id, answer=payload)


@router.post("/{quiz_id}/submit", response_model=QuizSubmitResult, status_code=status.HTTP_200_OK)
def submit_quiz(
    quiz_id: int,
    payload: QuizSubmitRequest,
    user_uid: Annotated[str, Depends(get_authenticated_user_uid)],
    service: Annotated[QuizService, Depends(get_quiz_service)],
) -> QuizSubmitResult:
    """Nộp bài trắc nghiệm, chấm điểm và tự động tích lũy điểm thưởng di sản."""
    return service.submit_quiz(owner_uid=user_uid, quiz_id=quiz_id, answers=payload.answers)
