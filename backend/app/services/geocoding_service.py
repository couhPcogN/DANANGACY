import hashlib
import ipaddress
import logging
import threading
import unicodedata
import uuid
from typing import Any

from fastapi import Request
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import GeocodingRateLimitError, GeocodingUnavailableError
from app.core.security import decode_access_token
from app.repositories.geocoding_repository import GeocodingRepository
from app.schemas.geocoding import PlaceSearchResult
from app.services.geocoding_providers import (
    DisabledGeocodingProvider,
    GeocodingProvider,
    NominatimGeocodingProvider,
    UpstreamRateLimitError,
)

logger = logging.getLogger(__name__)


class _InFlightSlot:
    def __init__(self) -> None:
        self.event = threading.Event()
        self.result: tuple[list[PlaceSearchResult], bool, str] | None = None
        self.error: BaseException | None = None


class InFlightSingleflight:
    """In-process deduplication for concurrent identical queries."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._inflight: dict[str, _InFlightSlot] = {}

    def acquire(self, key: str) -> tuple[_InFlightSlot, bool]:
        with self._lock:
            existing = self._inflight.get(key)
            if existing is not None:
                return existing, False
            slot = _InFlightSlot()
            self._inflight[key] = slot
            return slot, True

    def release(self, key: str, slot: _InFlightSlot) -> None:
        with self._lock:
            if self._inflight.get(key) is slot:
                del self._inflight[key]
            slot.event.set()


_SHARED_SINGLEFLIGHT = InFlightSingleflight()


def build_geocoding_provider(settings: Settings) -> GeocodingProvider:
    if not settings.geocoding_enabled or settings.geocoding_provider.strip().lower() == "disabled":
        return DisabledGeocodingProvider()
    provider_name = settings.geocoding_provider.strip().lower()
    if provider_name == "nominatim":
        return NominatimGeocodingProvider(
            upstream_url=settings.geocoding_upstream_url,
            user_agent=settings.geocoding_user_agent,
            timeout_seconds=settings.geocoding_timeout_seconds,
            max_response_bytes=settings.geocoding_max_response_bytes,
            country_code=settings.geocoding_country_code,
        )
    raise GeocodingUnavailableError(f"Geocoding provider '{provider_name}' không được hỗ trợ.")


def _parse_trusted_networks(
    cidrs: list[str],
) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for raw in cidrs:
        item = raw.strip()
        if not item:
            continue
        try:
            networks.append(ipaddress.ip_network(item, strict=False))
        except ValueError:
            continue
    return networks


def _is_trusted_proxy(
    ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address,
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network],
) -> bool:
    return any(ip_obj in net for net in networks)


def _hash_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> str:
    return f"ip:{hashlib.sha256(ip_obj.compressed.encode('utf-8')).hexdigest()[:24]}"


def resolve_client_identity(request: Request, settings: Settings) -> str:
    """Resolve authenticated UID or verified client IP without trusting spoofed headers."""
    auth_header = request.headers.get("authorization", "")
    if auth_header:
        scheme, _, token = auth_header.partition(" ")
        token = token.strip()
        if scheme.lower() == "bearer" and token:
            try:
                uid = decode_access_token(token, settings)
                return f"user:{uid}"
            except Exception:
                # Never create a per-token bucket from unauthenticated/forged tokens.
                pass

    direct_ip: ipaddress.IPv4Address | ipaddress.IPv6Address | None = None
    if request.client and request.client.host:
        try:
            direct_ip = ipaddress.ip_address(request.client.host.strip())
        except ValueError:
            direct_ip = None

    if settings.geocoding_trust_proxy_headers and direct_ip is not None:
        trusted_nets = _parse_trusted_networks(settings.geocoding_trusted_proxy_cidrs)
        if trusted_nets and _is_trusted_proxy(direct_ip, trusted_nets):
            xff = request.headers.get("x-forwarded-for", "")
            if xff:
                # Walk right-to-left: strip trusted proxy hops; stop at first untrusted peer.
                hops = [part.strip() for part in reversed(xff.split(",")) if part.strip()]
                for hop in hops:
                    try:
                        hop_ip = ipaddress.ip_address(hop)
                    except ValueError:
                        return "fallback:unknown"
                    if not _is_trusted_proxy(hop_ip, trusted_nets):
                        return _hash_ip(hop_ip)
                return "fallback:unknown"

    if direct_ip is not None:
        return _hash_ip(direct_ip)

    return "fallback:unknown"


class GeocodingService:
    def __init__(
        self,
        session: Session,
        *,
        settings: Settings | None = None,
        provider: GeocodingProvider | None = None,
        singleflight: InFlightSingleflight | None = None,
    ) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.repository = GeocodingRepository(session)
        self._provider = provider
        self._singleflight = singleflight or _SHARED_SINGLEFLIGHT

    def _get_provider(self) -> GeocodingProvider:
        if self._provider is not None:
            return self._provider
        return build_geocoding_provider(self.settings)

    def _build_cache_key(self, provider_name: str, normalized_query: str) -> str:
        scope = self.settings.geocoding_country_code.strip().lower() or "vn"
        canonical = unicodedata.normalize("NFC", " ".join(normalized_query.strip().split())).lower()
        raw = f"{provider_name}:{scope}:{canonical}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def search(
        self,
        normalized_query: str,
        *,
        limit: int = 5,
        client_key: str = "fallback:unknown",
    ) -> tuple[list[PlaceSearchResult], bool, str]:
        if not self.settings.geocoding_enabled:
            raise GeocodingUnavailableError("Dịch vụ tìm kiếm địa điểm bên ngoài đang tạm tắt.")

        provider = self._get_provider()
        if provider.provider_name == "disabled":
            raise GeocodingUnavailableError("Dịch vụ tìm kiếm địa điểm bên ngoài đang tạm tắt.")

        cache_key = self._build_cache_key(provider.provider_name, normalized_query)
        query_tag = cache_key[:12]

        try:
            self.repository.check_and_increment_client_limit(
                client_key,
                limit_per_minute=self.settings.geocoding_client_rate_limit_per_minute,
                max_entries=self.settings.geocoding_client_limit_max_entries,
            )
            cached = self.repository.get_cached_results(cache_key)
        except SQLAlchemyError as exc:
            logger.warning(
                "Geocoding DB error during pre-check (%s): %s", query_tag, type(exc).__name__
            )
            raise GeocodingUnavailableError(
                "Hệ thống điều phối tìm kiếm tạm thời không khả dụng."
            ) from exc

        if cached is not None:
            logger.info("Geocoding cache hit (%s)", query_tag)
            items = [PlaceSearchResult(**item) for item in cached[:limit]]
            return items, True, provider.attribution

        slot, is_leader = self._singleflight.acquire(cache_key)
        if not is_leader:
            slot.event.wait(timeout=self.settings.geocoding_timeout_seconds + 2.0)
            if slot.error is not None:
                raise slot.error
            if slot.result is not None:
                res_items, _, attr = slot.result
                return res_items[:limit], True, attr
            raise GeocodingUnavailableError("Yêu cầu tìm kiếm đồng thời chưa hoàn tất.")

        try:
            result = self._execute_outbound_search(
                provider=provider,
                normalized_query=normalized_query,
                cache_key=cache_key,
                query_tag=query_tag,
            )
            slot.result = result
            return result[0][:limit], result[1], result[2]
        except BaseException as exc:
            slot.error = exc
            raise
        finally:
            self._singleflight.release(cache_key, slot)

    def _execute_outbound_search(
        self,
        *,
        provider: GeocodingProvider,
        normalized_query: str,
        cache_key: str,
        query_tag: str,
    ) -> tuple[list[PlaceSearchResult], bool, str]:
        owner_id = uuid.uuid4().hex
        try:
            self.repository.acquire_outbound_slot(
                provider.provider_name,
                owner_id,
                min_interval_ms=self.settings.geocoding_min_interval_ms,
            )
        except SQLAlchemyError as exc:
            logger.warning("Geocoding DB acquire failed (%s): %s", query_tag, type(exc).__name__)
            raise GeocodingUnavailableError(
                "Không thể xác minh quyền truy vấn dịch vụ bản đồ."
            ) from exc

        advance_pacing = True
        cooldown_seconds: int | None = None
        disable_provider = False
        try:
            # Re-check cache after acquiring outbound ownership (helps across instances).
            try:
                cached = self.repository.get_cached_results(cache_key)
            except SQLAlchemyError as exc:
                logger.warning(
                    "Geocoding DB cache re-check failed (%s): %s", query_tag, type(exc).__name__
                )
                raise GeocodingUnavailableError("Không thể kiểm tra bộ nhớ đệm tìm kiếm.") from exc

            if cached is not None:
                advance_pacing = False
                logger.info("Geocoding post-acquire cache hit (%s)", query_tag)
                return [PlaceSearchResult(**item) for item in cached], True, provider.attribution

            # Re-verify shared kill-switch right before outbound HTTP (handles mid-acquire disable).
            try:
                if not self.repository.is_runtime_enabled(provider.provider_name):
                    advance_pacing = False
                    raise GeocodingUnavailableError(
                        "Dịch vụ tìm kiếm địa điểm bên ngoài đang tạm tắt."
                    )
            except SQLAlchemyError as exc:
                advance_pacing = False
                raise GeocodingUnavailableError(
                    "Không thể xác minh trạng thái dịch vụ bản đồ."
                ) from exc

            raw_items: list[dict[str, Any]] = provider.search(normalized_query, limit=5)
            ttl = (
                self.settings.geocoding_cache_ttl_seconds
                if raw_items
                else self.settings.geocoding_negative_cache_ttl_seconds
            )
            try:
                self.repository.upsert_cache_results(
                    cache_key,
                    provider_name=provider.provider_name,
                    results=raw_items,
                    ttl_seconds=ttl,
                    max_entries=self.settings.geocoding_cache_max_entries,
                )
            except SQLAlchemyError as exc:
                # Cache write failure must not discard valid results; log error type only.
                logger.warning(
                    "Geocoding cache write failed (%s): %s", query_tag, type(exc).__name__
                )

            logger.info("Geocoding upstream success (%s, count=%d)", query_tag, len(raw_items))
            return [PlaceSearchResult(**item) for item in raw_items], False, provider.attribution
        except UpstreamRateLimitError as exc:
            if exc.overflow_disable:
                disable_provider = True
                logger.warning(
                    "Geocoding upstream 429 overflow; disabling provider (%s)", query_tag
                )
                raise GeocodingUnavailableError(
                    "Dịch vụ bản đồ yêu cầu tạm ngừng quá giới hạn an toàn."
                ) from exc
            cooldown_seconds = exc.retry_after
            logger.warning(
                "Geocoding upstream 429 (%s, retry_after=%ds)", query_tag, exc.retry_after
            )
            raise GeocodingRateLimitError(
                "Dịch vụ bản đồ đang giới hạn tốc độ truy vấn. Vui lòng thử lại sau.",
                retry_after=exc.retry_after if exc.retry_after is not None else 1,
            ) from exc
        finally:
            try:
                self.repository.release_outbound_slot(
                    provider.provider_name,
                    owner_id,
                    min_interval_ms=self.settings.geocoding_min_interval_ms,
                    advance_pacing=advance_pacing,
                    cooldown_seconds=cooldown_seconds,
                    disable_provider=disable_provider,
                )
            except SQLAlchemyError as exc:
                # Fail-closed: leave active_owner_id in DB rather than silently clearing on DB loss.
                logger.error("Geocoding DB release failed (%s): %s", query_tag, type(exc).__name__)
