import os
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .agent import run_navigation_agent
from .storage import fetch_nearby_hazards, get_storage_backend_name
from .tts import synthesize_speech_base64

load_dotenv(override=True)

app = FastAPI(title="Roshni Navigation Agent API", version="0.1.0")

allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "roshni-agent",
        "storage": get_storage_backend_name(),
        "vertex_enabled": os.getenv("USE_VERTEX_AI", "false"),
        "model": os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
    }


@app.get("/hazards")
def list_hazards(lat: Optional[float] = None, lng: Optional[float] = None):
    return {"hazards": fetch_nearby_hazards(lat=lat, lng=lng)}


@app.post("/agent/interact")
async def agent_interact(
    image: UploadFile = File(...),
    audio: Optional[UploadFile] = File(None),
    language: str = Form("ur"),
    lat: Optional[float] = Form(None),
    lng: Optional[float] = Form(None),
    device_id: str = Form("anonymous"),
):
    image_bytes = await image.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Empty camera image frame.")

    audio_bytes: bytes | None = None
    audio_mime: str | None = None
    if audio is not None:
        raw_audio = await audio.read()
        if raw_audio:
            audio_bytes = raw_audio
            audio_mime = audio.content_type or "audio/webm"

    try:
        target_lang = "en" if language == "en" else "ur"
        result = run_navigation_agent(
            image_bytes=image_bytes,
            image_mime=image.content_type or "image/jpeg",
            audio_bytes=audio_bytes,
            audio_mime=audio_mime,
            language=target_lang,
            lat=lat,
            lng=lng,
            device_id=device_id,
        )
        audio_b64, tts_provider = synthesize_speech_base64(
            result.get("spoken_text", ""),
            language=target_lang,
        )
        result["audio_base64"] = audio_b64
        result["tts_provider"] = tts_provider
        result["storage_backend"] = get_storage_backend_name()
        return result
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except Exception as exc:
        err_msg = str(exc)
        print(f"[AGENT ERROR] {type(exc).__name__}: {err_msg}")
        if "429" in err_msg or "RESOURCE_EXHAUSTED" in err_msg:
            raise HTTPException(
                status_code=429,
                detail=f"Rate limit (429): {err_msg[:180]}",
            ) from exc
        if "503" in err_msg or "UNAVAILABLE" in err_msg:
            raise HTTPException(
                status_code=503,
                detail=f"Model busy (503): {err_msg[:180]}",
            ) from exc
        raise HTTPException(
            status_code=502,
            detail=f"Agent error ({type(exc).__name__}): {err_msg[:220]}",
        ) from exc
