import base64
import os

_tts_client = None
_tts_checked = False


def _get_tts_client():
    """Return a Google Cloud TTS client when running on GCP or configured locally, else None."""
    global _tts_client, _tts_checked
    if _tts_checked:
        return _tts_client

    _tts_checked = True
    mode = os.getenv("ENABLE_CLOUD_TTS", "auto").strip().lower()
    if mode == "false":
        return None

    is_gcp_env = bool(os.getenv("K_SERVICE") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS"))
    if mode == "auto" and not is_gcp_env:
        return None

    try:
        from google.cloud import texttospeech

        _tts_client = texttospeech.TextToSpeechClient()
    except Exception as exc:
        print(f"[TTS] Google Cloud TTS unavailable, using browser speech fallback: {exc}")
        _tts_client = None

    return _tts_client


def synthesize_speech_base64(text: str, language: str = "ur") -> tuple[str | None, str]:
    """Synthesize Urdu (ur-PK) or English (en-US) speech to base64 MP3 via Google Cloud TTS."""
    if not text.strip():
        return None, "none"

    client = _get_tts_client()
    if client is None:
        return None, "browser-fallback"

    try:
        from google.cloud import texttospeech

        lang_code = "ur-PK" if language == "ur" else "en-US"
        synthesis_input = texttospeech.SynthesisInput(text=text)
        voice = texttospeech.VoiceSelectionParams(
            language_code=lang_code,
            ssml_gender=texttospeech.SsmlVoiceGender.NEUTRAL,
        )
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding.MP3,
            speaking_rate=1.05,
        )
        response = client.synthesize_speech(
            input=synthesis_input,
            voice=voice,
            audio_config=audio_config,
        )
        encoded = base64.b64encode(response.audio_content).decode("ascii")
        return encoded, "google-cloud-tts"
    except Exception as exc:
        print(f"[TTS] Synthesis failed, falling back to browser speech: {exc}")
        return None, "browser-fallback"
