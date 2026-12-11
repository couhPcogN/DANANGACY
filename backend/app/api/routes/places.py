from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.api.dependencies import get_geocoding_service
from app.schemas.geocoding import (
    PlaceSearchResult,
    validate_place_search_limit,
    validate_place_search_query,
)
from app.services.geocoding_service import GeocodingService, resolve_client_identity

router = APIRouter(prefix="/places", tags=["Places"])
Service = Annotated[GeocodingService, Depends(get_geocoding_service)]


@router.get(
    "/search",
    response_model=list[PlaceSearchResult],
    summary="Tìm kiếm địa điểm công cộng qua backend proxy",
    description=(
        "Tra cứu địa điểm tại Việt Nam (ưu tiên Đà Nẵng) với rate limit và cache phía server."
    ),
)
def search_places(
    request: Request,
    response: Response,
    service: Service,
    q: str | None = None,
    limit: str | None = "5",
) -> list[PlaceSearchResult]:
    """Search public places via compliant server-side geocoding proxy."""
    cleaned_query = validate_place_search_query(q)
    valid_limit = validate_place_search_limit(limit)
    client_key = resolve_client_identity(request, service.settings)

    results, cache_hit, attribution = service.search(
        cleaned_query,
        limit=valid_limit,
        client_key=client_key,
    )
    response.headers["X-Geocoding-Attribution"] = attribution.replace("©", "(c)")
    response.headers["X-Geocoding-Cache"] = "HIT" if cache_hit else "MISS"
    response.headers["Cache-Control"] = "no-store"
    return results
