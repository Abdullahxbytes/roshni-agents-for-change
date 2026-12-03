import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
HAZARDS_FILE = DATA_DIR / "hazards.json"
SOS_FILE = DATA_DIR / "sos_events.json"

_firestore_client = None
_firestore_checked = False


def _get_firestore():
    """Return a Firestore client when running on GCP or configured locally, else None."""
    global _firestore_client, _firestore_checked
    if _firestore_checked:
        return _firestore_client

    _firestore_checked = True
    mode = os.getenv("USE_FIRESTORE", "auto").strip().lower()
    if mode == "false":
        return None

    is_gcp_env = bool(os.getenv("K_SERVICE") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS"))
    if mode == "auto" and not is_gcp_env:
        return None

    try:
        from google.cloud import firestore

        project_id = os.getenv("GOOGLE_CLOUD_PROJECT") or None
        _firestore_client = firestore.Client(project=project_id)
    except Exception as exc:
        print(f"[STORAGE] Firestore unavailable, using local JSON fallback: {exc}")
        _firestore_client = None

    return _firestore_client


def get_storage_backend_name() -> str:
    return "firestore" if _get_firestore() is not None else "local-json"


def _ensure_file(path: Path) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        path.write_text("[]", encoding="utf-8")


def _read_list(path: Path) -> list[dict[str, Any]]:
    _ensure_file(path)
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []


def _write_list(path: Path, items: list[dict[str, Any]]) -> None:
    _ensure_file(path)
    path.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def save_hazard(
    hazard_type: str,
    description: str,
    severity: str = "medium",
    lat: float | None = None,
    lng: float | None = None,
    device_id: str = "anonymous",
) -> dict[str, Any]:
    """Persist a street or indoor hazard to Firestore (with local JSON fallback)."""
    entry = {
        "hazard_type": hazard_type,
        "description": description,
        "severity": severity,
        "lat": lat,
        "lng": lng,
        "device_id": device_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    db = _get_firestore()
    if db is not None:
        try:
            doc_ref = db.collection("hazards").document()
            entry["id"] = doc_ref.id
            doc_ref.set(entry)
            return entry
        except Exception as exc:
            print(f"[STORAGE] Firestore write failed, falling back to local JSON: {exc}")

    hazards = _read_list(HAZARDS_FILE)
    entry["id"] = f"hz_{len(hazards) + 1}"
    hazards.append(entry)
    _write_list(HAZARDS_FILE, hazards)
    return entry


def fetch_nearby_hazards(
    lat: float | None = None,
    lng: float | None = None,
    radius_meters: float = 150.0,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Return recent hazards near the user's coordinates, or latest hazards if GPS is unavailable."""
    hazards: list[dict[str, Any]] = []
    db = _get_firestore()
    if db is not None:
        try:
            from google.cloud import firestore

            docs = (
                db.collection("hazards")
                .order_by("created_at", direction=firestore.Query.DESCENDING)
                .limit(50)
                .stream()
            )
            hazards = [doc.to_dict() for doc in docs]
        except Exception as exc:
            print(f"[STORAGE] Firestore read failed, falling back to local JSON: {exc}")
            hazards = list(reversed(_read_list(HAZARDS_FILE)))
    else:
        hazards = list(reversed(_read_list(HAZARDS_FILE)))

    if not hazards:
        return []

    if lat is None or lng is None:
        return hazards[:limit]

    nearby: list[dict[str, Any]] = []
    for item in hazards:
        h_lat, h_lng = item.get("lat"), item.get("lng")
        if h_lat is None or h_lng is None:
            continue
        dist = _haversine_meters(lat, lng, float(h_lat), float(h_lng))
        if dist <= radius_meters:
            nearby.append({**item, "distance_m": round(dist, 1)})

    nearby.sort(key=lambda x: x["distance_m"])
    return nearby[:limit]


def save_sos_event(
    reason: str,
    lat: float | None = None,
    lng: float | None = None,
    device_id: str = "anonymous",
) -> dict[str, Any]:
    """Log an emergency SOS event to Firestore (with local JSON fallback)."""
    entry = {
        "reason": reason,
        "lat": lat,
        "lng": lng,
        "device_id": device_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    db = _get_firestore()
    if db is not None:
        try:
            doc_ref = db.collection("sos_events").document()
            entry["id"] = doc_ref.id
            doc_ref.set(entry)
            return entry
        except Exception as exc:
            print(f"[STORAGE] Firestore SOS write failed, falling back to local JSON: {exc}")

    events = _read_list(SOS_FILE)
    entry["id"] = f"sos_{len(events) + 1}"
    events.append(entry)
    _write_list(SOS_FILE, events)
    return entry
