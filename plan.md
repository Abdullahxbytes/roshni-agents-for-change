# Roshni — 6-Day Hackathon Execution Plan

> **Event:** DevFest Pakistan 2026 Buildathon (GDG Live Pakistan)  
> **Registration Deadline:** Tuesday, 1 December 2026  
> **Submission Deadline:** Friday, 4 December 2026, 11:59 PM PKT  
> **Live Judging (Finals):** Sunday, 6 December 2026  

---

## 1. Golden Rules to Save Time

Follow these strictly so you don't get stuck on non-essential work or last-minute deployment failures:

1. **Deploy on Day 1, Not Day 6:** Mobile browsers block camera and microphone access (`getUserMedia`) on non-HTTPS URLs. Deploy a minimal "Hello World" backend on Cloud Run and frontend on Firebase Hosting/Vercel on Day 1 so HTTPS, CORS, and GCP permissions are solved early.
2. **Skip Login, Auth & Complex UI:** Visually impaired users don't need a signup flow for the MVP. Generate an anonymous `device_id` in `localStorage` for Firestore persistence, and build **one** high-contrast screen with 3 large accessible controls (*Start/Stop Navigation*, *Speak / Ask*, *Urdu / English*).
3. **One Unified Multimodal Call Instead of 4 Separate Services:** Do not chain separate Whisper STT + Urdu NLP + Object Detection + LLM APIs. Send the **camera frame + Urdu/English audio clip** directly to **Gemini 2.5 Flash** with function calling—one fast call handles vision, Urdu/English speech recognition, NLP intent, and tool execution.
4. **Build a Mobile-First PWA (No Native APK Builds):** A Next.js PWA gives you rear camera, microphone, GPS, speaker audio, and vibration (`navigator.vibrate`) in a fraction of the time, without fighting Android Studio or build errors.
5. **Test in a Real Kameez Front Pocket Early:** Do not test only on a laptop webcam. Chest-height camera angles, walking motion, and Pakistani street lighting behave very differently—test on a real phone by Day 3.
6. **Avoid Repeating Audio & Overlapping Speech:** Never fire a new Gemini call while the previous audio guidance is still playing, and suppress duplicate warnings when the scene hasn't changed.

---

## 2. Day-by-Day Descriptive Plan & Tasks

### Day 0 (Tonight — Sat, Nov 28): Quick Prep & Repo Setup
Set up your accounts and workspace so Day 1 starts with zero friction.
- [ ] Join the **GDG Live Pakistan Discord** and grab the daily **Google Cloud Credits** redemption link.
- [ ] Redeem the GCP credits, verify the billing account, and **take a screenshot of the credit redemption confirmation** (mandatory for submission).
- [ ] Create a new Google Cloud Project, link it to the GDP billing account, and save the **Project ID**.
- [ ] Initialize a public/clean **GitHub repository** for `Agents for change` (`Roshni`) and push `description.md` and `plan.md`.

---

### Day 1 (Sun, Nov 29): GCP Services & "Walking Skeleton" Deployment
**Goal:** Have an HTTPS mobile web app talking to a live FastAPI + Gemini backend on Google Cloud Run before the day ends.

- **Enable GCP APIs:**
  - [ ] Enable **Gemini API / Vertex AI**, **Cloud Run API**, **Cloud Firestore**, and **Cloud Text-to-Speech API** in your GCP project.
  - [ ] Create a **Firestore** database in Native mode.
- **Scaffold Backend (`backend/`):**
  - [ ] Set up Python `FastAPI` project with `google-genai`, `google-cloud-firestore`, `google-cloud-texttospeech`, and `uvicorn`.
  - [ ] Create a `/health` endpoint and a basic `/analyze` endpoint that accepts an image frame and returns a test Gemini 2.5 Flash response.
  - [ ] Add a `Dockerfile` and configure CORS for your frontend domain.
- **Scaffold Frontend (`frontend/`):**
  - [ ] Initialize Next.js + Tailwind CSS PWA project.
  - [ ] Build a minimal mobile camera page using `navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })`.
  - [ ] Add a test button that captures one frame and sends it to the backend `/analyze` endpoint.
- **Deploy Early:**
  - [ ] Deploy `backend/` to **Google Cloud Run**.
  - [ ] Deploy `frontend/` to **Firebase Hosting** or **Vercel** (HTTPS).
  - [ ] **End-of-Day Milestone:** Open the live HTTPS URL on your smartphone, view the rear camera feed, and confirm it gets a real Gemini response from Cloud Run.

---

### Day 2 (Mon, Nov 30): Core Agent Brain, Tools & Urdu/English Audio Output
**Goal:** Turn the backend into a true tool-calling AI agent with Firestore memory and spoken Urdu/English output.

- **Implement Gemini Agent Tools (`backend/`):**
  - [ ] Write a clean system prompt tailored to **chest-level (*kameez* pocket) navigation** in Pakistan (concise, calm, 1-sentence actionable guidance).
  - [ ] Define and implement structured Gemini function-calling tools:
    - `analyze_and_reroute(frame, language)` — identifies obstacles/hurdles, evaluates left/center/right clearance, and gives an alternate path.
    - `read_text_or_sign(frame, language)` — reads Urdu/English shop signs, doors, or Pakistani currency notes.
    - `log_hazard(hazard_type, description, lat, lng)` — saves detected or reported street hazards to **Firestore**.
    - `get_nearby_hazards(lat, lng)` — checks **Firestore** for previously logged hazards near the user.
- **Bilingual Voice Output (TTS):**
  - [ ] Integrate **Google Cloud Text-to-Speech** (`ur-PK` for Urdu and `en-US`/`en-GB` for English) so `/agent/interact` returns playable audio (base64 MP3) alongside the text transcript.
  - [ ] Add browser `window.speechSynthesis` fallback in `frontend/` for instant offline/urgent alerts.
- **Hackathon Admin:**
  - [ ] **Submit the DevFest Registration Form** (deadline is **Tuesday, Dec 1**—do not leave it for tomorrow).

---

### Day 3 (Tue, Dec 1): Bilingual Voice Input (Urdu + English) & Pocket UX
**Goal:** Enable hands-free spoken Urdu/English commands and continuous pocket navigation.

- **Urdu & English Speech Input (`frontend/` + `backend/`):**
  - [ ] Implement audio recording using `MediaRecorder` with a **full-screen tap/hold** trigger and/or **Voice Activity Detection (VAD)** so blind users don't need to aim at a small button.
  - [ ] Update `/agent/interact` to accept **audio + current camera frame + GPS (optional) + language** so Gemini 2.5 Flash natively understands **spoken Urdu, English, and mixed Urdu-English** intent and calls the appropriate tool.
  - [ ] Add Web Speech API (`ur-PK` / `en-US`) as an optional lightweight client-side fallback.
- **Continuous Navigation Loop (`frontend/`):**
  - [ ] Build the auto-navigation loop: capture and send a frame every **2.5–3 seconds**, **only after the previous audio response finishes playing** (prevents overlapping speech).
  - [ ] Build the accessibility-first UI: high-contrast dark/yellow theme, 3 giant controls (*Start/Stop Navigation*, *Speak / Ask*, *Urdu / English*), and `aria-label` support.
- **Real Pocket Test:**
  - [ ] Put the phone in a **kameez front pocket**, walk around indoors, and tune the Gemini prompt and frame resolution (e.g., `640x480` JPEG at ~70% quality) for fast upload and accurate spatial directions.

---

### Day 4 (Wed, Dec 2): Safety Polish, Haptics & Judge Demo Mode
**Goal:** Make the agent feel smart, safe, and easy for judges to inspect live.

- **Smart Debouncing & Haptics:**
  - [ ] Add scene-change / cooldown logic so the agent doesn't repeat *"Path is clear"* every 3 seconds—only speak when there is a new obstacle, hazard, or direction change.
  - [ ] Trigger `navigator.vibrate([200, 100, 200])` on urgent obstacle warnings.
- **Fast Local Reflex (Optional/If Smooth):**
  - [ ] Add lightweight client-side proximity/motion alert (e.g., `TensorFlow.js` `coco-ssd` or frame-difference check) for an instant *"Ruko!"* beep if a large object suddenly appears right in front of the camera.
- **SOS Tool (`trigger_sos`):**
  - [ ] Add voice-triggered SOS (*"Madad"* / *"Help"*) that logs GPS coordinates + last camera frame to Firestore and displays an emergency alert state.
- **Judge / Observer View:**
  - [ ] Add a collapsible **"Live Agent Debug / Demo Panel"** at the bottom of the screen showing:
    - What tool the agent just invoked (`analyze_and_reroute`, `read_text_or_sign`, `log_hazard`),
    - The Urdu/English transcript of what the user asked and what the agent spoke,
    - Latency and Firestore hazard log status.
- **Error Handling:**
  - [ ] Handle denied camera/mic permissions with clear spoken/visual prompts, and add graceful retry/timeout handling for slow 4G.

---

### Day 5 (Thu, Dec 3): Outdoor Stress Test, Demo Video & GitHub Polish
**Goal:** Validate everything in real Pakistani outdoor conditions and finish the demo video.

- **Real-World Testing:**
  - [ ] Test outdoors with real hazards: parked motorcycle, stairs/curb, uneven footpath, and an Urdu/English signboard.
  - [ ] Verify Firestore contains real saved hazard pins and navigation session logs.
  - [ ] Verify both **Urdu** and **English** modes work end-to-end without crashes.
- **Record Demo Video (2–3 Minutes Max):**
  - [ ] *0:00–0:25:* Explain the problem in Pakistan and the *kameez* front-pocket form factor.
  - [ ] *0:25–2:00:* Uncut live walkthrough—walking toward obstacles, hearing Urdu/English warnings + alternate path guidance, asking a voice question in Urdu/English, and reading a sign.
  - [ ] *2:00–2:45:* Briefly show the architecture, Gemini tool calls in the Judge Panel, Firestore logs, and Google Cloud Run deployment.
- **GitHub Repository Polish:**
  - [ ] Write a clear `README.md` (problem, agent architecture, tech stack, setup instructions, live deployed link).
  - [ ] Ensure no API keys or service account JSON files are committed (`.gitignore` checked).

---

### Day 6 (Fri, Dec 4 — Submission Day): Proof, Buffer & Early Submit
**Goal:** Gather all mandatory proofs and submit well before the 11:59 PM PKT rush.

- **Google Cloud Credits Proof:**
  - [ ] Take screenshots of **GCP Billing / Credits remaining & used**, **Cloud Run service metrics**, and **Gemini API / Cloud TTS usage**.
  - [ ] Write a concise paragraph explaining exactly what the GCP credits were used for (Gemini 2.5 Flash API, Cloud Run hosting, Cloud Firestore, Cloud Text-to-Speech).
- **Final Smoke Test:**
  - [ ] Test the live deployed URL on a fresh phone browser to ensure everything works cleanly.
- **Submit Early:**
  - [ ] Submit Project Name, Description, GitHub Repo Link, Deployed Link, Demo Video, and GCP Credits Proof via the GDG Discord submission form **by 6:00 PM PKT** (6 hours before the 11:59 PM deadline).

---

### Post-Submission (Sat, Dec 5 – Sun, Dec 6): Finals Prep
- [ ] If shortlisted, prepare a **live 3-minute physical demo** for Sunday, Dec 6: bring a *kameez* (or pocket clip) + Bluetooth/wired speaker so judges can **hear** the agent guiding you around real obstacles in the room in Urdu and English.
