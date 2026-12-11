import re
import unicodedata

from pydantic import BaseModel, Field

from app.core.exceptions import InvalidGeocodingQueryError

MAX_QUERY_LENGTH = 120
MIN_QUERY_LENGTH = 2
MAX_RESULTS_LIMIT = 5

_SENSITIVE_QUERY_PATTERNS = (
    # Email addresses
    re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE),
    # Bearer / JWT / common API key prefixes
    re.compile(
        r"\b(?:Bearer\s+[A-Za-z0-9._-]+|AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{8,}\.)",
        re.IGNORECASE,
    ),
    # Vietnamese phone numbers (+84 / 0xxx with optional separators)
    re.compile(r"(?:^|[^\d])(?:\+84|0)(?:[\s.-]*\d){8,10}(?:$|[^\d])"),
    # Long numeric personal/account ID sequences (9-15 digits)
    re.compile(r"(?:^|[^\d])\d{9,15}(?:$|[^\d])"),
)


def contains_obvious_sensitive_data(query: str) -> bool:
    """Reject obvious PII/secrets before cache lookup or outbound geocoding."""
    return any(pattern.search(query) for pattern in _SENSITIVE_QUERY_PATTERNS)


class PlaceSearchResult(BaseModel):
    displayName: str = Field(min_length=1, max_length=300)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    attribution: str = Field(min_length=1, max_length=200)


def validate_place_search_query(raw_query: str | None) -> str:
    """Validate and normalize a public place search query without altering diacritics."""
    if raw_query is None:
        raise InvalidGeocodingQueryError("Thiếu từ khóa tìm kiếm địa điểm.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw_query):
        raise InvalidGeocodingQueryError("Từ khóa tìm kiếm chứa ký tự điều khiển không hợp lệ.")
    cleaned = unicodedata.normalize("NFC", " ".join(raw_query.strip().split()))
    if len(cleaned) < MIN_QUERY_LENGTH:
        raise InvalidGeocodingQueryError(
            f"Từ khóa tìm kiếm phải có ít nhất {MIN_QUERY_LENGTH} ký tự."
        )
    if len(cleaned) > MAX_QUERY_LENGTH:
        raise InvalidGeocodingQueryError(
            f"Từ khóa tìm kiếm không được vượt quá {MAX_QUERY_LENGTH} ký tự."
        )
    if not any(ch.isalnum() for ch in cleaned):
        raise InvalidGeocodingQueryError("Từ khóa tìm kiếm phải chứa ký tự chữ hoặc số.")
    if contains_obvious_sensitive_data(cleaned):
        raise InvalidGeocodingQueryError(
            "Từ khóa tìm kiếm không hợp lệ hoặc chứa thông tin nhạy cảm."
        )
    return cleaned


def validate_place_search_limit(raw_limit: str | int | None) -> int:
    """Validate result limit strictly in [1, 5]."""
    if raw_limit is None:
        return MAX_RESULTS_LIMIT
    if isinstance(raw_limit, bool):
        raise InvalidGeocodingQueryError("Tham số limit phải là số nguyên từ 1 đến 5.")
    if isinstance(raw_limit, str):
        stripped = raw_limit.strip()
        if not stripped or (stripped.startswith("-") and not stripped[1:].isdigit()):
            raise InvalidGeocodingQueryError("Tham số limit phải là số nguyên từ 1 đến 5.")
        try:
            value = int(stripped)
        except ValueError as exc:
            raise InvalidGeocodingQueryError("Tham số limit phải là số nguyên từ 1 đến 5.") from exc
    elif isinstance(raw_limit, int):
        value = raw_limit
    else:
        raise InvalidGeocodingQueryError("Tham số limit phải là số nguyên từ 1 đến 5.")

    if value < 1 or value > MAX_RESULTS_LIMIT:
        raise InvalidGeocodingQueryError("Tham số limit phải nằm trong khoảng từ 1 đến 5.")
    return value
