from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import HTMLResponse

from app.api.dependencies import get_auth_service, get_authenticated_user_uid
from app.schemas.auth import (
    GoogleLinkRequired,
    GoogleOAuthPollRequest,
    GoogleOAuthStartResponse,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserProfileUpdate,
    UserRead,
)
from app.services.auth_service import AuthService
from app.services.google_oauth_service import complete_google, poll_google, start_google

router = APIRouter(prefix="/auth", tags=["Auth"])
Service = Annotated[AuthService, Depends(get_auth_service)]
UserUid = Annotated[str, Depends(get_authenticated_user_uid)]


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, service: Service) -> TokenResponse:
    """Đăng ký tài khoản người dùng mới và trả về access token."""
    return service.register(payload)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, service: Service) -> TokenResponse:
    """Đăng nhập bằng email và mật khẩu, trả về access token."""
    return service.login(payload)


@router.post("/google/start", response_model=GoogleOAuthStartResponse)
def google_start(response: Response) -> GoogleOAuthStartResponse:
    response.headers["Cache-Control"] = "no-store"
    return start_google()


@router.get("/google/callback", response_class=HTMLResponse)
def google_callback(
    state: Annotated[str, Query(max_length=100)] = "",
    code: Annotated[str | None, Query(max_length=4096)] = None,
    error: Annotated[str | None, Query(max_length=200)] = None,
) -> HTMLResponse:
    success = complete_google(state, code, error)
    message = (
        "Đã xác thực với Google. Hãy quay lại DANANGACY để hoàn tất đăng nhập."
        if success
        else "Phiên Google không thành công. Hãy quay lại DANANGACY và thử lại."
    )
    return HTMLResponse(
        f'<!doctype html><html lang="vi"><meta charset="utf-8"><title>DANANGACY</title>'
        f"<h1>DANANGACY</h1><p>{message}</p></html>",
        status_code=200 if success else 400,
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        },
    )


@router.post("/google/poll", response_model=TokenResponse | GoogleLinkRequired | None)
def google_poll(
    payload: GoogleOAuthPollRequest, service: Service, response: Response
) -> TokenResponse | GoogleLinkRequired | None:
    response.headers["Cache-Control"] = "no-store"
    return poll_google(payload, service.login_google)


@router.get("/me", response_model=UserRead)
def get_current_user_profile(uid: UserUid, service: Service) -> UserRead:
    """Lấy thông tin tài khoản đang đăng nhập."""
    return service.get_profile(uid)


@router.patch("/profile", response_model=UserRead)
def update_profile(uid: UserUid, payload: UserProfileUpdate, service: Service) -> UserRead:
    """Cập nhật thông tin cá nhân của người dùng đang đăng nhập."""
    return service.update_profile(uid, payload)
