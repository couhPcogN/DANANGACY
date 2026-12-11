import json
import logging
import math
import re
import urllib.error
import urllib.request
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger(__name__)

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

HERITAGE_FALLBACKS: dict[str, str] = {
    "cham": (
        "Bảo tàng Điêu khắc Chăm Đà Nẵng sở hữu bộ sưu tập điêu khắc Champa cổ tinh xảo "
        "và độc bản lớn nhất thế giới, thành lập từ năm 1915."
    ),
    "son-tra": (
        "Bán đảo Sơn Trà là khu bảo tồn thiên nhiên kỳ vĩ với chùa Linh Ứng uy nghiêm "
        "và là môi trường sống của loài Voọc chà vá chân nâu."
    ),
    "ngu-hanh-son": (
        "Ngũ Hành Sơn là quần thể 5 ngọn núi đá cẩm thạch kỳ vĩ chứa đựng nhiều hang động "
        "huyền bí và chùa chiền cổ kính linh thiêng."
    ),
    "cau-rong": (
        "Cầu Rồng vắt ngang sông Hàn là công trình biểu tượng của Đà Nẵng hiện đại với màn "
        "trình diễn phun lửa và nước ấn tượng vào cuối tuần."
    ),
    "bao-tang-dn": (
        "Bảo tàng Đà Nẵng phản ánh chân thực tiến trình lịch sử, văn hóa dân gian và ký ức "
        "đấu tranh hào hùng của mảnh đất xứ Quảng."
    ),
}


class GeminiService:
    def __init__(self) -> None:
        self.settings = get_settings()

    def generate(self, prompt: str, system_instruction: str | None = None) -> dict[str, Any]:
        api_key = self.settings.gemini_api_key.get_secret_value()
        model = self.settings.gemini_model.strip() or "gemini-2.5-flash"
        endpoint = f"{GEMINI_API_BASE}/{model}:generateContent"
        if not api_key:
            return {
                "success": False,
                "text": self._get_fallback_text(prompt),
                "source": "local-fallback",
                "message": "GEMINI_API_KEY chưa được thiết lập trong cấu hình.",
            }

        full_prompt = f"{system_instruction}\n\n{prompt}" if system_instruction else prompt
        payload = json.dumps({"contents": [{"parts": [{"text": full_prompt}]}]}).encode("utf-8")
        req = urllib.request.Request(
            f"{endpoint}?key={api_key}",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                candidates = data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    if parts and "text" in parts[0]:
                        return {
                            "success": True,
                            "text": parts[0]["text"].strip(),
                            "source": model,
                        }
        except urllib.error.HTTPError as exc:
            if exc.code == 402:
                return {
                    "success": False,
                    "text": self._get_fallback_text(prompt),
                    "source": "local-fallback",
                    "message": "HTTP 402: Prepayment credits depleted on Google AI Studio.",
                }
            return {
                "success": False,
                "text": self._get_fallback_text(prompt),
                "source": "local-fallback",
                "message": f"HTTP error {exc.code}",
            }
        except Exception as exc:
            return {
                "success": False,
                "text": self._get_fallback_text(prompt),
                "source": "local-fallback",
                "message": str(exc),
            }

        return {
            "success": False,
            "text": self._get_fallback_text(prompt),
            "source": "local-fallback",
        }

    def explain_heritage(self, destination_name: str, slug: str | None = None) -> dict[str, Any]:
        system = (
            "Bạn là chuyên gia di sản văn hóa Đà Nẵng (DANANGACY). "
            "Hãy thuyết minh ngắn gọn trong 2-3 câu và đưa ra 1 mẹo hữu ích cho du khách."
        )
        prompt = (
            f"Thuyết minh và lời khuyên tham quan điểm đến di sản: {destination_name} tại Đà Nẵng."
        )
        result = self.generate(prompt, system)
        if not result["success"] and slug and slug in HERITAGE_FALLBACKS:
            result["text"] = HERITAGE_FALLBACKS[slug]
        return result

    def suggest_itinerary(
        self,
        destinations: list[dict[str, Any]],
        preferences: list[str],
        pace: str,
        duration: int,
    ) -> dict[str, Any]:
        api_key = self.settings.gemini_api_key.get_secret_value()
        model = self.settings.gemini_model.strip() or "gemini-2.5-flash"

        if not api_key:
            return self._auto_suggest(destinations, preferences, pace, duration)

        dest_catalog = "\n".join(
            f"- {d['slug']}: {d['name']} ({d['category']}, "
            f"{'trong nhà' if d['environment'] == 'INDOOR' else 'ngoài trời'}, "
            f"{d['estimated_minutes']} phút)"
            for d in destinations
        )
        pace_guide = {
            "Thư thả": "3 điểm/ngày, nhiều thời gian nghỉ",
            "Cân bằng": "4 điểm/ngày, cân bằng tham quan và nghỉ",
            "Năng động": "5 điểm/ngày, khám phá nhiều nhất",
        }
        pace_per_day = {"Thư thả": 3, "Cân bằng": 4, "Năng động": 5}
        max_per_day = pace_per_day.get(pace, 4)
        max_total = max_per_day * duration
        prefs_str = ", ".join(preferences) if preferences else "không có"
        prompt = (
            f"Tạo lịch trình du lịch Đà Nẵng {duration} ngày.\n"
            f"Nhịp độ: {pace} — {pace_guide.get(pace, '4 điểm/ngày')}.\n"
            f"Sở thích ưu tiên: {prefs_str}.\n\n"
            f"Địa điểm khả dụng (dùng đúng slug):\n{dest_catalog}\n\n"
            f"YÊU CẦU BẮT BUỘC:\n"
            f"- Phải có ĐÚNG {max_per_day} điểm mỗi ngày, tổng cộng {max_total} điểm cho {duration} ngày.\n"
            f"- Ưu tiên điểm phù hợp sở thích, nhưng BẮT BUỘC bổ sung điểm khác trong danh sách nếu không đủ.\n"
            f"- Giờ HH:MM trong khoảng 08:00–18:30; start < end; không chồng giờ trong cùng ngày.\n"
            f"- day từ 1 đến {duration}; mỗi slug chỉ dùng 1 lần.\n"
            f"- Tên lịch trình ngắn gọn tiếng Việt."
        )
        response_schema = {
            "type": "OBJECT",
            "properties": {
                "title": {"type": "STRING"},
                "stops": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "slug": {"type": "STRING"},
                            "start": {"type": "STRING"},
                            "end": {"type": "STRING"},
                            "day": {"type": "INTEGER"},
                        },
                        "required": ["slug", "start", "end", "day"],
                    },
                },
            },
            "required": ["title", "stops"],
        }
        endpoint = f"{GEMINI_API_BASE}/{model}:generateContent"
        payload = json.dumps({
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseSchema": response_schema,
            },
        }).encode("utf-8")
        req = urllib.request.Request(
            f"{endpoint}?key={api_key}",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        valid_slugs = {d["slug"] for d in destinations}
        time_re = re.compile(r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                candidates = data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    if parts and "text" in parts[0]:
                        parsed = json.loads(parts[0]["text"])
                        valid_stops = [
                            s for s in parsed.get("stops", [])
                            if isinstance(s, dict)
                            and s.get("slug") in valid_slugs
                            and time_re.match(str(s.get("start", "")))
                            and time_re.match(str(s.get("end", "")))
                            and isinstance(s.get("day"), int)
                            and 1 <= s["day"] <= duration
                            and s["start"] < s["end"]
                        ]
                        if valid_stops:
                            return {
                                "title": str(parsed.get("title", f"Khám phá Đà Nẵng · {duration} ngày")),
                                "stops": valid_stops[:max_total],
                                "source": model,
                            }
        except (urllib.error.HTTPError, urllib.error.URLError, json.JSONDecodeError, KeyError, TypeError) as exc:
            logger.warning("Gemini suggest_itinerary failed: %s", exc)

        return self._auto_suggest(destinations, preferences, pace, duration)

    @staticmethod
    def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Great-circle distance in km between two lat/lon points."""
        R = 6371.0
        d_lat = math.radians(lat2 - lat1)
        d_lon = math.radians(lon2 - lon1)
        a = (
            math.sin(d_lat / 2) ** 2
            + math.cos(math.radians(lat1))
            * math.cos(math.radians(lat2))
            * math.sin(d_lon / 2) ** 2
        )
        return R * 2 * math.asin(math.sqrt(a))

    @staticmethod
    def _nearest_neighbor_order(dests: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Reorder destinations using nearest-neighbor heuristic (O(n²), fine for n≤8).

        Destinations without coordinates are appended last unchanged.
        """
        with_coords = [d for d in dests if d.get("lat") is not None]
        without_coords = [d for d in dests if d.get("lat") is None]

        if len(with_coords) <= 1:
            return with_coords + without_coords

        unvisited = list(with_coords)
        ordered: list[dict[str, Any]] = [unvisited.pop(0)]

        while unvisited:
            last = ordered[-1]
            nearest_idx = min(
                range(len(unvisited)),
                key=lambda i: GeminiService._haversine(
                    last["lat"], last["lon"],
                    unvisited[i]["lat"], unvisited[i]["lon"],
                ),
            )
            ordered.append(unvisited.pop(nearest_idx))

        return ordered + without_coords

    def _auto_suggest(
        self,
        destinations: list[dict[str, Any]],
        preferences: list[str],
        pace: str,
        duration: int,
    ) -> dict[str, Any]:
        pace_per_day = {"Thư thả": 3, "Cân bằng": 4, "Năng động": 5}
        max_per_day = pace_per_day.get(pace, 4)
        max_total = max_per_day * duration

        pref_to_cats: dict[str, list[str]] = {
            "Di sản & văn hóa": ["Văn hóa", "Di sản"],
            "Bảo tàng": ["Văn hóa"],
            "Thiên nhiên": ["Thiên nhiên"],
            "Kiến trúc": ["Kiến trúc"],
            "Cảnh quan đô thị": ["Kiến trúc"],
        }
        pref_cats: set[str] = set()
        for p in preferences:
            pref_cats.update(pref_to_cats.get(p, []))

        # Score by preference match, then apply Nearest Neighbor to minimise travel
        scored = sorted(
            destinations,
            key=lambda d: (0 if d.get("category") in pref_cats else 1, d["slug"]),
        )
        selected = self._nearest_neighbor_order(scored[:max_total])

        # Cap each stop's visit duration so all max_per_day stops fit within 08:30–18:30
        day_window = 18 * 60 + 30 - (8 * 60 + 30)  # 600 minutes
        max_cap_per_stop = (day_window - 30 * (max_per_day - 1)) // max_per_day

        stops: list[dict[str, Any]] = []
        for day in range(1, duration + 1):
            day_dests = selected[(day - 1) * max_per_day: day * max_per_day]
            current = 8 * 60 + 30  # 08:30 in minutes
            for dest in day_dests:
                dur = min(max(dest.get("estimated_minutes") or 60, 30), max_cap_per_stop)
                start_str = f"{current // 60:02d}:{current % 60:02d}"
                end_min = current + dur
                end_str = f"{end_min // 60:02d}:{end_min % 60:02d}"
                stops.append({"slug": dest["slug"], "start": start_str, "end": end_str, "day": day})
                current = end_min + 30
        return {
            "title": f"Khám phá Đà Nẵng · {duration} ngày",
            "stops": stops,
            "source": "local-fallback",
        }

    def _get_fallback_text(self, prompt: str) -> str:
        lower = prompt.lower()
        for k, v in HERITAGE_FALLBACKS.items():
            if k in lower:
                return v
        return (
            "Đà Nẵng sở hữu di sản văn hóa và thắng cảnh đa dạng. "
            "Hãy chuẩn bị lịch trình hợp lý và theo dõi thông tin thời tiết trước khi di chuyển."
        )
