import ipaddress
import json
import math
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Protocol

from app.core.exceptions import (
    GeocodingTimeoutError,
    GeocodingUnavailableError,
    GeocodingUpstreamError,
)

OSM_ATTRIBUTION = "© OpenStreetMap contributors"
NOMINATIM_ALLOWED_HOSTS = frozenset({"nominatim.openstreetmap.org"})
DA_NANG_VIEWBOX = "107.80,16.25,108.45,15.85"
VIETNAM_LAT_RANGE = (8.0, 23.6)
VIETNAM_LNG_RANGE = (102.0, 109.6)
FORBIDDEN_UA_PREFIXES = ("python-urllib", "python-requests", "httpx", "curl", "wget")


# Operational ceiling (~10 years): representable in Python/PostgreSQL without overflow.
# Values exceeding this or causing OverflowError trigger shared runtime disable (fail-closed).
MAX_COOLDOWN_SECONDS = 315_360_000
MAX_RETRY_AFTER_DIGITS = 15


@dataclass(frozen=True)
class RetryAfterSpec:
    seconds: int | None
    overflow_disable: bool = False


class UpstreamRateLimitError(Exception):
    """Internal signal carrying upstream 429 Retry-After metadata."""

    def __init__(self, retry_after: int | None, *, overflow_disable: bool = False) -> None:
        super().__init__("Upstream rate limit exceeded")
        self.retry_after = retry_after
        self.overflow_disable = overflow_disable


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise GeocodingUpstreamError("Dịch vụ bản đồ không được phép chuyển hướng kết nối.")


def build_ssrf_safe_opener() -> urllib.request.OpenerDirector:
    """Create an HTTP opener that blocks all HTTP redirects."""
    return urllib.request.build_opener(_NoRedirectHandler())


def validate_upstream_url(url: str, allowed_hosts: frozenset[str]) -> str:
    """Enforce HTTPS, allowlisted hostnames, no userinfo, and no IP literals."""
    parsed = urllib.parse.urlsplit(url.strip())
    if parsed.scheme.lower() != "https":
        raise GeocodingUnavailableError("URL dịch vụ geocoding phải sử dụng HTTPS.")
    if parsed.username or parsed.password:
        raise GeocodingUnavailableError("URL dịch vụ geocoding không được chứa thông tin xác thực.")
    if parsed.port not in (None, 443):
        raise GeocodingUnavailableError("Cổng kết nối dịch vụ geocoding không hợp lệ.")
    hostname = (parsed.hostname or "").lower()
    if not hostname or hostname not in allowed_hosts:
        raise GeocodingUnavailableError(
            "Host dịch vụ geocoding không nằm trong danh sách cho phép."
        )
    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        return url.strip()
    raise GeocodingUnavailableError("Không cho phép kết nối trực tiếp qua địa chỉ IP.")


def validate_user_agent(user_agent: str) -> str:
    cleaned = user_agent.strip()
    if len(cleaned) < 8 or any(cleaned.lower().startswith(p) for p in FORBIDDEN_UA_PREFIXES):
        raise GeocodingUnavailableError("User-Agent định danh ứng dụng không hợp lệ.")
    return cleaned


def parse_retry_after_header(value: str | None, *, default: int = 60) -> RetryAfterSpec:
    """Parse RFC 9110 Retry-After (delay-seconds or HTTP-date) safely without shortening valid."""
    if value is None:
        return RetryAfterSpec(seconds=default)
    stripped = value.strip()
    if not stripped:
        return RetryAfterSpec(seconds=default)

    if stripped.isdigit():
        if len(stripped) > MAX_RETRY_AFTER_DIGITS:
            return RetryAfterSpec(seconds=None, overflow_disable=True)
        parsed = int(stripped)
        if parsed == 0:
            return RetryAfterSpec(seconds=0)
        if parsed > MAX_COOLDOWN_SECONDS:
            return RetryAfterSpec(seconds=None, overflow_disable=True)
        try:
            _ = datetime.now(UTC) + timedelta(seconds=parsed)
        except OverflowError:
            return RetryAfterSpec(seconds=None, overflow_disable=True)
        return RetryAfterSpec(seconds=parsed)

    try:
        target = parsedate_to_datetime(stripped)
        if target.tzinfo is None:
            target = target.replace(tzinfo=UTC)
        now = datetime.now(UTC)
        delta_td = target.astimezone(UTC) - now
        delta = math.ceil(delta_td.total_seconds())
        if delta <= 0:
            return RetryAfterSpec(seconds=0)
        if delta > MAX_COOLDOWN_SECONDS:
            return RetryAfterSpec(seconds=None, overflow_disable=True)
        _ = now + timedelta(seconds=delta)
        return RetryAfterSpec(seconds=delta)
    except (TypeError, ValueError, OverflowError):
        return RetryAfterSpec(seconds=default)


def _parse_finite_float(raw: Any) -> float | None:
    if isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        val = float(raw)
    elif isinstance(raw, str):
        try:
            val = float(raw.strip())
        except ValueError:
            return None
    else:
        return None
    return val if math.isfinite(val) else None


def _is_within_vietnam(lat: float, lng: float) -> bool:
    return (
        VIETNAM_LAT_RANGE[0] <= lat <= VIETNAM_LAT_RANGE[1]
        and VIETNAM_LNG_RANGE[0] <= lng <= VIETNAM_LNG_RANGE[1]
    )


class GeocodingProvider(Protocol):
    provider_name: str
    attribution: str

    def search(self, query: str, *, limit: int = 5) -> list[dict[str, Any]]: ...


class DisabledGeocodingProvider:
    provider_name = "disabled"
    attribution = OSM_ATTRIBUTION

    def search(self, query: str, *, limit: int = 5) -> list[dict[str, Any]]:
        raise GeocodingUnavailableError("Dịch vụ tìm kiếm địa điểm bên ngoài đang tạm tắt.")


class NominatimGeocodingProvider:
    provider_name = "nominatim"
    attribution = OSM_ATTRIBUTION

    def __init__(
        self,
        *,
        upstream_url: str,
        user_agent: str,
        timeout_seconds: float = 4.5,
        max_response_bytes: int = 262144,
        country_code: str = "vn",
        opener: urllib.request.OpenerDirector | None = None,
    ) -> None:
        self.upstream_url = validate_upstream_url(upstream_url, NOMINATIM_ALLOWED_HOSTS)
        self.user_agent = validate_user_agent(user_agent)
        self.timeout_seconds = timeout_seconds
        self.max_response_bytes = max_response_bytes
        self.country_code = country_code.strip().lower() or "vn"
        self.opener = opener or build_ssrf_safe_opener()

    def search(self, query: str, *, limit: int = 5) -> list[dict[str, Any]]:
        bounded_limit = max(1, min(5, limit))
        params = urllib.parse.urlencode(
            {
                "q": query,
                "format": "jsonv2",
                "limit": str(bounded_limit),
                "countrycodes": self.country_code,
                "viewbox": DA_NANG_VIEWBOX,
                "bounded": "0",
                "accept-language": "vi",
                "addressdetails": "0",
            }
        )
        url = f"{self.upstream_url}?{params}"
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": self.user_agent,
                "Accept": "application/json",
            },
            method="GET",
        )

        try:
            with self.opener.open(req, timeout=self.timeout_seconds) as resp:
                raw_bytes = resp.read(self.max_response_bytes + 1)
                if len(raw_bytes) > self.max_response_bytes:
                    raise GeocodingUpstreamError(
                        "Phản hồi từ dịch vụ bản đồ vượt quá giới hạn kích thước."
                    )
                payload = json.loads(raw_bytes.decode("utf-8"))
        except UpstreamRateLimitError:
            raise
        except GeocodingUpstreamError:
            raise
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                spec = parse_retry_after_header(
                    exc.headers.get("Retry-After") if exc.headers else None
                )
                raise UpstreamRateLimitError(
                    spec.seconds, overflow_disable=spec.overflow_disable
                ) from exc
            raise GeocodingUpstreamError(f"Dịch vụ bản đồ trả về mã lỗi HTTP {exc.code}.") from exc
        except TimeoutError as exc:
            raise GeocodingTimeoutError(
                "Hết thời gian chờ phản hồi từ dịch vụ tìm kiếm địa điểm."
            ) from exc
        except urllib.error.URLError as exc:
            if isinstance(exc.reason, TimeoutError):
                raise GeocodingTimeoutError(
                    "Hết thời gian chờ phản hồi từ dịch vụ tìm kiếm địa điểm."
                ) from exc
            raise GeocodingUnavailableError(
                "Không thể kết nối tới dịch vụ tìm kiếm địa điểm."
            ) from exc
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise GeocodingUpstreamError(
                "Phản hồi từ dịch vụ bản đồ không đúng định dạng JSON."
            ) from exc

        if not isinstance(payload, list):
            raise GeocodingUpstreamError("Cấu trúc phản hồi từ dịch vụ bản đồ không hợp lệ.")

        normalized: list[dict[str, Any]] = []
        for item in payload:
            if not isinstance(item, dict):
                raise GeocodingUpstreamError("Phần tử phản hồi từ dịch vụ bản đồ không hợp lệ.")
            name = item.get("display_name") or item.get("name")
            lat = _parse_finite_float(item.get("lat"))
            lng = _parse_finite_float(item.get("lon") if "lon" in item else item.get("lng"))
            if (
                not isinstance(name, str)
                or not name.strip()
                or lat is None
                or lng is None
                or not (-90.0 <= lat <= 90.0)
                or not (-180.0 <= lng <= 180.0)
            ):
                raise GeocodingUpstreamError(
                    "Tọa độ hoặc tên địa điểm từ dịch vụ bản đồ không hợp lệ."
                )

            if not _is_within_vietnam(lat, lng):
                continue

            normalized.append(
                {
                    "displayName": name.strip()[:300],
                    "lat": round(lat, 7),
                    "lng": round(lng, 7),
                    "attribution": self.attribution,
                }
            )
            if len(normalized) >= bounded_limit:
                break

        return normalized
