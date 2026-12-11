class ItineraryNotFoundError(Exception):
    def __init__(self) -> None:
        super().__init__("Không tìm thấy lịch trình.")


class InvalidScheduleError(Exception):
    """A schedule violates a business rule."""


class ItineraryConflictError(Exception):
    """The client attempted to edit an outdated itinerary version."""


class AuthenticationError(Exception):
    """Missing, invalid or expired credentials (HTTP 401)."""


class EmailAlreadyRegisteredError(Exception):
    def __init__(self) -> None:
        super().__init__("Email này đã được đăng ký.")


class DestinationNotFoundError(Exception):
    def __init__(self) -> None:
        super().__init__("Không tìm thấy địa điểm.")


class QuizNotFoundError(Exception):
    def __init__(self) -> None:
        super().__init__("Không tìm thấy bài trắc nghiệm di sản.")


class InvalidQuizSubmissionError(Exception):
    def __init__(self, message: str = "Bài nộp trắc nghiệm không hợp lệ.") -> None:
        super().__init__(message)


class VoucherOfferNotFoundError(Exception):
    def __init__(self) -> None:
        super().__init__("Không tìm thấy ưu đãi.")


class InsufficientPointsError(Exception):
    def __init__(self, required: int, current: int) -> None:
        super().__init__(f"Điểm tích lũy không đủ ({current}/{required} điểm).")


class VoucherAlreadyClaimedError(Exception):
    def __init__(self) -> None:
        super().__init__("Bạn đã nhận ưu đãi này trước đó.")


class VoucherOutOfStockError(Exception):
    def __init__(self) -> None:
        super().__init__("Ưu đãi này đã hết lượt đổi.")


class InvalidGeocodingQueryError(Exception):
    """Invalid search query or limit parameter (HTTP 400)."""


class GeocodingRateLimitError(Exception):
    """Inbound or app-wide outbound rate limit / cooldown active (HTTP 429)."""

    def __init__(self, message: str, retry_after: int = 1) -> None:
        super().__init__(message)
        self.retry_after = max(1, retry_after)


class GeocodingUpstreamError(Exception):
    """Upstream geocoding provider returned invalid response or error (HTTP 502)."""


class GeocodingUnavailableError(Exception):
    """Geocoding feature disabled, coordination DB unavailable, or network failure (HTTP 503)."""


class GeocodingTimeoutError(Exception):
    """Upstream geocoding provider timed out (HTTP 504)."""
