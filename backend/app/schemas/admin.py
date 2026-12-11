from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# ── Destination ──────────────────────────────────────────────────────────────

class AdminDestinationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    description: str | None = None
    environment: str
    category: str | None = None
    area: str | None = None
    address: str | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    estimated_visit_minutes: int | None = None
    image_urls: list[str] = []
    status: str
    created_at: datetime
    updated_at: datetime


class AdminDestinationIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    slug: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None
    environment: str = "OUTDOOR"
    category: str | None = Field(default=None, max_length=50)
    area: str | None = Field(default=None, max_length=150)
    address: str | None = Field(default=None, max_length=300)
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    estimated_visit_minutes: int | None = None
    image_urls: list[str] = []
    status: str = "PUBLISHED"

    @field_validator("environment")
    @classmethod
    def validate_environment(cls, v: str) -> str:
        if v not in ("INDOOR", "OUTDOOR", "MIXED"):
            raise ValueError("environment phải là INDOOR, OUTDOOR hoặc MIXED.")
        return v

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        if v not in ("DRAFT", "PUBLISHED", "ARCHIVED"):
            raise ValueError("status phải là DRAFT, PUBLISHED hoặc ARCHIVED.")
        return v

    @field_validator("latitude")
    @classmethod
    def validate_latitude(cls, v: Decimal | None) -> Decimal | None:
        if v is not None and not (-90 <= v <= 90):
            raise ValueError("latitude phải trong khoảng -90 đến 90.")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_longitude(cls, v: Decimal | None) -> Decimal | None:
        if v is not None and not (-180 <= v <= 180):
            raise ValueError("longitude phải trong khoảng -180 đến 180.")
        return v

    @field_validator("estimated_visit_minutes")
    @classmethod
    def validate_visit_minutes(cls, v: int | None) -> int | None:
        if v is not None and v <= 0:
            raise ValueError("estimated_visit_minutes phải lớn hơn 0.")
        return v


# ── Quiz ─────────────────────────────────────────────────────────────────────

class AdminOptionIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    option_text: str
    position: int
    is_correct: bool = False


class AdminQuestionIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    question_text: str
    position: int
    explanation: str | None = None
    options: list[AdminOptionIn] = []

    @model_validator(mode="after")
    def validate_options(self) -> "AdminQuestionIn":
        if self.options and (len(self.options) < 2 or len(self.options) > 4):
            raise ValueError("Mỗi câu hỏi cần có từ 2 đến 4 lựa chọn.")
        correct = sum(1 for o in self.options if o.is_correct)
        if self.options and correct != 1:
            raise ValueError("Mỗi câu hỏi phải có đúng 1 đáp án đúng.")
        return self


class AdminQuizIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    destination_id: int
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    pass_score: int = Field(default=3, ge=0, le=5)
    reward_points: int = Field(default=50, ge=0)
    status: str = "DRAFT"
    questions: list[AdminQuestionIn] = []


class AdminOptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    option_text: str
    position: int
    is_correct: bool


class AdminQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    question_text: str
    position: int
    explanation: str | None = None
    options: list[AdminOptionOut] = []


class AdminQuizOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    destination_id: int
    title: str
    description: str | None = None
    pass_score: int
    reward_points: int
    status: str
    created_at: datetime
    updated_at: datetime
    questions: list[AdminQuestionOut] = []


# ── Voucher ───────────────────────────────────────────────────────────────────

class AdminVoucherIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: str = Field(min_length=1, max_length=180)
    description: str | None = None
    merchant_name: str | None = Field(default=None, max_length=160)
    points_cost: int = Field(gt=0)
    total_stock: int = Field(ge=0)
    valid_from: datetime
    valid_until: datetime
    status: str = "DRAFT"

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        if v not in ("DRAFT", "PUBLISHED", "ARCHIVED"):
            raise ValueError("status phải là DRAFT, PUBLISHED hoặc ARCHIVED.")
        return v

    @model_validator(mode="after")
    def validate_dates(self) -> "AdminVoucherIn":
        if self.valid_until <= self.valid_from:
            raise ValueError("valid_until phải sau valid_from.")
        return self


class AdminVoucherOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str | None = None
    merchant_name: str | None = None
    points_cost: int
    total_stock: int
    remaining_stock: int
    valid_from: datetime
    valid_until: datetime
    status: str
    created_at: datetime
    updated_at: datetime


# ── Upload ────────────────────────────────────────────────────────────────────

class UploadResult(BaseModel):
    url: str
