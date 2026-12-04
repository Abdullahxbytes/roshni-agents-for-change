# Roshni (روشنی) — Your Pocket AI Guide for Safe Walking

> **Built for DevFest Pakistan 2026 Buildathon — Theme: *Agents of Change***  
> **Live App:** https://frontend-wheat-eta-37.vercel.app  
> **GitHub:** https://github.com/Abdullahxbytes/roshni-agents-for-change  

---

## Why Roshni Exists (And Why It Matters)

Walking through a busy Pakistani street—dodging parked motorcycles, sudden steps, open drains, or construction debris—is hard enough when you can see. For visually impaired citizens in Pakistan, it often means either staying indoors or relying on someone else for every step. Smart glasses and high-tech canes cost hundreds of dollars and speak only English.

**Roshni** flips that on its head using something people already own: **the smartphone in their *kameez* front pocket.**

Instead of just yelling *"chair!"* or *"person!"* like a basic object detector, Roshni acts like a calm, attentive walking buddy:
- **Spots hazards ahead** and checks whether the **left, right, or center** path is actually clear.
- **Gives clear alternate-path directions** in natural **Urdu** or **English** (e.g., *"سامنے کرسی ہے، دو قدم دائیں چلیں، راستہ صاف ہے۔"*).
- **Reads Urdu & English signs, shop boards, and currency** when you ask.
- **Remembers street hazards** with GPS so others get warned before reaching them, and logs **SOS alerts** if you ever say *"Madad"* or *"Help"*.

---

## Designed So Anyone Can Use It (Zero Tiny Buttons!)

If you can't see the screen, hunting for a 40px button is a nightmare. So we threw out standard app clutter and built a **two-zone, eyes-free mobile interface**:

![Roshni Blind-Accessible Mobile Layout](./docs/ui-layout.png)

1. **Full-Screen Camera Viewfinder:** Runs quietly behind everything—just slip the phone into your *kameez* front pocket with the back camera facing out.
2. **Left Half of the Screen — Navigation:**
   - *Single tap:* Gently vibrates and whispers *"Left side: double tap to start navigation."*
   - *Double tap:* Plays a chime, vibrates, and starts (or stops) live pocket navigation.
3. **Right Half of the Screen — Voice Input (Urdu & English):**
   - *Single tap:* Announces *"Right side: double tap to take voice input."*
   - *Double tap:* Starts listening for natural **Urdu, English, or mixed Urdu-English** speech (auto-stops after 8s so nobody ever gets stuck recording).
4. **Bottom Subtitle Bar:** High-contrast live transcript for sighted helpers, family members, or demo judges watching along.

*(Why double-tap? So brushing your thumb against the screen while sliding the phone into your pocket never triggers anything by accident!)*

---

## How the Agent Works (Under the Hood)

Roshni uses a **2-Layer Hybrid Architecture** so it feels both fast and genuinely intelligent:

```text
+-------------------------------------------------------------------+
|  Mobile PWA (Next.js + WebRTC Camera + Voice Recorder + Haptics)  |
|   - Layer 1 (On-Device Reflex): 16x12 center-zone motion surge    |
|     triggers an instant local warning beep + vibration (<50ms)    |
+---------------------------------+---------------------------------+
                                  |  HTTPS POST /api/agent/interact
                                  v
+-------------------------------------------------------------------+
|  Google Cloud Run (FastAPI Backend — asia-south1)                 |
|   - Receives chest-level camera frame + optional Urdu/EN audio    |
|   - Fetches nearby GPS hazards from Cloud Firestore               |
|   - Calls Vertex AI (Gemini 3.8 Flash) with Function Calling:     |
|       1. analyze_and_reroute  (left/right/stop + alternate path)  |
|       2. read_text_or_sign    (Urdu/EN boards, labels, PKR notes) |
|       3. log_hazard           (saves GPS hazard to Firestore)     |
|       4. trigger_sos          (logs emergency SOS to Firestore)   |
|   - Synthesizes Urdu (ur-PK) / English (en-US) via Cloud TTS      |
+-------------------------------------------------------------------+
```

### Step-by-Step Flow
1. **See & Hear:** The mobile PWA captures a compact JPEG frame from the rear camera (plus an optional voice clip if the user asked a question) and attaches GPS coordinates.
2. **Remember:** The FastAPI backend queries **Cloud Firestore** for any previously logged hazards within 150 meters.
3. **Think & Act (Agentic Loop):** **Vertex AI (`gemini-3.8-flash`)** inspects the image, listens to the Urdu/English voice query directly, decides which tool to invoke (`analyze_and_reroute`, `read_text_or_sign`, `log_hazard`, or `trigger_sos`), and writes any new hazards or SOS events back to Firestore.
4. **Speak Back:** **Google Cloud Text-to-Speech** turns the agent's Urdu (`ur-PK`) or English (`en-US`) guidance into crisp MP3 audio played through the user's phone speaker or earphones (with browser `speechSynthesis` as an automatic offline fallback).

---

## Google Cloud Services Used (Powered by DevFest Credits)

Every core piece of Roshni's cloud brain runs on Google Cloud under project `gen-lang-client-0839031085` using the DevFest Buildathon credits:

| GCP Service | Role in Roshni |
|---|---|
| **Vertex AI (`aiplatform.googleapis.com`)** | Powers the multimodal reasoning & tool-calling agent (`gemini-3.8-flash` in `global`), understanding camera frames + spoken Urdu/English audio in one unified call. |
| **Google Cloud Run** | Hosts the containerized Python `FastAPI` backend (`roshni-backend` in `asia-south1` Mumbai for low latency to Pakistan). |
| **Cloud Firestore** | Native-mode NoSQL database (`asia-south1`) storing crowdsourced street hazards (`hazards` collection) and emergency alerts (`sos_events` collection). |
| **Cloud Text-to-Speech** | Generates natural Pakistani Urdu (`ur-PK`) and English (`en-US`) voice guidance so it works cleanly on any smartphone. |

---

## Project Structure
- `backend/` — FastAPI server, Vertex AI / Gemini agent tools (`agent.py`), Firestore persistence (`storage.py`), Cloud TTS (`tts.py`), and Cloud Run `Dockerfile`.
- `frontend/` — Next.js + Tailwind CSS mobile-first PWA with full-screen camera viewfinder, blind-accessible split double-tap controls, haptic feedback, and audio playback.
- `docs/` — UI layout diagram and project assets.

## Quick Local Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
# Add your key/project settings to backend/.env (see backend/.env.example)
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` (or use an HTTPS tunnel / Vercel deployment for mobile camera & mic testing).
