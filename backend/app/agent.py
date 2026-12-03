import os
from typing import Any

from google import genai
from google.genai import types

from .storage import fetch_nearby_hazards, save_hazard, save_sos_event


SYSTEM_PROMPT = """You are Roshni, a real-time AI navigation agent for a visually impaired person in Pakistan.
The camera is mounted in the front pocket of the user's kameez (chest height, facing forward).

Core responsibilities:
1. Analyze the forward camera view for obstacles, hurdles, steps, vehicles, open drains, puddles, furniture, or people.
2. NEVER just list objects—always check left, center, and right clearance and give a clear, actionable alternate path when blocked.
3. If the user sends a voice clip (in Urdu, English, or mixed Urdu-English), understand their intent and respond to their question using the right tool.
4. Keep spoken guidance concise (1 to 2 short sentences), calm, and immediately actionable.
5. Respond in the requested language:
   - If language == "ur": respond in natural, simple Pakistani Urdu (Urdu script, e.g., "سامنے کرسی ہے، دو قدم دائیں چلیں، راستہ صاف ہے۔").
   - If language == "en": respond in clear, simple English (e.g., "Chair ahead in center. Take two steps to your right, path is clear.").

Always invoke one of the provided tools to structure your response."""


def _build_tools() -> list[types.Tool]:
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name="analyze_and_reroute",
                    description="Report obstacles in the path, assess urgency, and provide alternate directional guidance.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "hazard_detected": types.Schema(type=types.Type.BOOLEAN),
                            "obstacle_summary": types.Schema(type=types.Type.STRING),
                            "clearance_direction": types.Schema(
                                type=types.Type.STRING,
                                enum=["clear", "left", "right", "stop"],
                            ),
                            "urgency": types.Schema(
                                type=types.Type.STRING,
                                enum=["low", "medium", "high"],
                            ),
                            "spoken_guidance": types.Schema(
                                type=types.Type.STRING,
                                description="1-2 concise sentences in the requested language (Urdu script if ur, English if en).",
                            ),
                        },
                        required=[
                            "hazard_detected",
                            "obstacle_summary",
                            "clearance_direction",
                            "urgency",
                            "spoken_guidance",
                        ],
                    ),
                ),
                types.FunctionDeclaration(
                    name="read_text_or_sign",
                    description="Read Urdu or English signs, shop boards, doors, labels, or Pakistani currency visible in the frame.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "detected_text": types.Schema(type=types.Type.STRING),
                            "spoken_guidance": types.Schema(
                                type=types.Type.STRING,
                                description="Natural spoken explanation in the requested language.",
                            ),
                        },
                        required=["detected_text", "spoken_guidance"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="log_hazard",
                    description="Log a serious or recurring street/indoor hazard (open manhole, broken stairs, parked bike, construction) to the database.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "hazard_type": types.Schema(type=types.Type.STRING),
                            "description": types.Schema(type=types.Type.STRING),
                            "severity": types.Schema(
                                type=types.Type.STRING,
                                enum=["low", "medium", "high"],
                            ),
                            "spoken_guidance": types.Schema(type=types.Type.STRING),
                        },
                        required=["hazard_type", "description", "severity", "spoken_guidance"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="trigger_sos",
                    description="Trigger an emergency SOS alert when the user asks for help (e.g., 'Madad', 'Help') or is in immediate danger.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "reason": types.Schema(type=types.Type.STRING),
                            "spoken_guidance": types.Schema(type=types.Type.STRING),
                        },
                        required=["reason", "spoken_guidance"],
                    ),
                ),
            ]
        )
    ]


def _get_candidate_models(use_vertex: bool) -> list[str]:
    primary = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()
    default_fallbacks = "gemini-3.8-flash,gemini-3.5-flash-lite"
    fallbacks_raw = os.getenv("GEMINI_FALLBACK_MODELS", default_fallbacks)
    models = [primary] + [m.strip() for m in fallbacks_raw.split(",") if m.strip()]
    seen: set[str] = set()
    ordered: list[str] = []
    for m in models:
        if m not in seen:
            seen.add(m)
            ordered.append(m)
    return ordered


def _build_client_attempts() -> list[tuple[str, genai.Client, list[str]]]:
    """Build ordered (provider_label, client, models) attempts: Vertex AI first if enabled, then API key fallback."""
    attempts: list[tuple[str, genai.Client, list[str]]] = []
    use_vertex = os.getenv("USE_VERTEX_AI", "false").strip().lower() == "true"

    if use_vertex:
        project_id = os.getenv("GOOGLE_CLOUD_PROJECT", "gen-lang-client-0839031085").strip()
        location = os.getenv("VERTEX_LOCATION", "global").strip()
        attempts.append(
            (
                f"vertex-ai/{location}",
                genai.Client(vertexai=True, project=project_id, location=location),
                _get_candidate_models(use_vertex=True),
            )
        )

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        attempts.append(
            (
                "ai-studio",
                genai.Client(api_key=api_key),
                _get_candidate_models(use_vertex=False),
            )
        )

    if not attempts:
        raise RuntimeError("Neither USE_VERTEX_AI=true nor GEMINI_API_KEY is configured")

    return attempts


def run_navigation_agent(
    image_bytes: bytes,
    image_mime: str = "image/jpeg",
    audio_bytes: bytes | None = None,
    audio_mime: str | None = None,
    language: str = "ur",
    lat: float | None = None,
    lng: float | None = None,
    device_id: str = "anonymous",
) -> dict[str, Any]:
    """Run one multimodal turn of the Roshni navigation agent using Vertex AI credits first."""
    nearby_hazards = fetch_nearby_hazards(lat=lat, lng=lng)
    hazard_context = (
        f"Nearby logged hazards: {nearby_hazards}"
        if nearby_hazards
        else "No nearby logged hazards."
    )

    prompt_text = (
        f"Target output language: {'Urdu (ur)' if language == 'ur' else 'English (en)'}.\n"
        f"{hazard_context}\n"
        "Analyze the attached chest-level camera image"
        + (" and the user's spoken audio query." if audio_bytes else " for navigation guidance.")
    )

    parts: list[types.Part] = [
        types.Part.from_text(text=prompt_text),
        types.Part.from_bytes(data=image_bytes, mime_type=image_mime),
    ]
    if audio_bytes and audio_mime:
        parts.append(types.Part.from_bytes(data=audio_bytes, mime_type=audio_mime))

    response = None
    used_model = ""
    used_provider = ""
    last_exc: Exception | None = None

    for provider_label, client, candidate_models in _build_client_attempts():
        for model_name in candidate_models:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=types.Content(role="user", parts=parts),
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_PROMPT,
                        tools=_build_tools(),
                        temperature=0.2,
                    ),
                )
                used_model = model_name
                used_provider = provider_label
                break
            except Exception as exc:
                last_exc = exc
                err_str = str(exc)
                print(f"[AGENT] {provider_label}/{model_name} failed: {type(exc).__name__}: {err_str[:250]}")
                continue
        if response is not None:
            break

    if response is None:
        raise last_exc or RuntimeError("All Gemini providers/models failed to respond")

    tool_used = "analyze_and_reroute"
    tool_args: dict[str, Any] = {}
    spoken_text = ""
    urgency = "low"
    direction = "clear"

    for candidate in response.candidates or []:
        for part in candidate.content.parts or []:
            if part.function_call:
                tool_used = part.function_call.name
                tool_args = dict(part.function_call.args or {})
                break

    if tool_args:
        spoken_text = str(tool_args.get("spoken_guidance", "")).strip()
        urgency = str(tool_args.get("urgency", "medium" if tool_used == "log_hazard" else "low"))
        direction = str(tool_args.get("clearance_direction", "clear"))

        if tool_used == "log_hazard":
            save_hazard(
                hazard_type=str(tool_args.get("hazard_type", "obstacle")),
                description=str(tool_args.get("description", "Reported hazard")),
                severity=str(tool_args.get("severity", "medium")),
                lat=lat,
                lng=lng,
                device_id=device_id,
            )
            urgency = str(tool_args.get("severity", "medium"))
        elif tool_used == "trigger_sos":
            save_sos_event(
                reason=str(tool_args.get("reason", "User requested emergency help")),
                lat=lat,
                lng=lng,
                device_id=device_id,
            )
            urgency = "high"
            direction = "stop"
    else:
        spoken_text = (response.text or "").strip() or (
            "راستہ واضح نہیں، براہ کرم رکیں۔" if language == "ur" else "Path unclear, please pause."
        )

    return {
        "spoken_text": spoken_text,
        "language": language,
        "urgency": urgency,
        "direction": direction,
        "tool_used": tool_used,
        "tool_args": tool_args,
        "nearby_hazards": nearby_hazards,
        "model_used": used_model,
        "ai_provider": used_provider,
    }
