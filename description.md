# Roshni (Agents for Change) — Voice-First AI Navigation Agent for the Visually Impaired

> **Hackathon:** DevFest Pakistan 2026 Buildathon (GDG Live Pakistan)  
> **Theme:** Agents of Change  
> **Target Awards:** Main Prize, Best Local Solution, Best Accessibility & Inclusion Solution  

---

## 1. Project Overview

**Roshni** is a hands-free, voice-first multimodal AI navigation agent designed specifically for visually impaired individuals in Pakistan. Instead of requiring expensive smart glasses or specialized hardware, the user simply places their smartphone in the **front pocket of their kameez** (rear camera facing outward) and receives real-time spoken obstacle warnings, alternate path directions, and environmental awareness through their phone speaker or earphones in **Urdu or English**.

### Why Existing Solutions Fail in Pakistan
- **Hardware Cost:** Smart canes and wearable AI glasses cost hundreds of dollars, making them unaffordable for most citizens.
- **Language & Context Barrier:** Global navigation apps only support English/Western street layouts and do not recognize local hazards such as open manholes, parked motorcycles on footpaths, construction debris, uneven curbs, or Urdu street/shop signs.
- **Passive vs. Agentic:** Simple object-detection apps only announce what is in front of the user (*"chair, person"*) without reasoning about **where the clear path is** or helping them navigate around it.

### Core Agentic Architecture (2-Layer Hybrid)
To ensure both **real-time safety** and **genuine agentic reasoning**, Roshni uses a two-layer design:
1. **Layer 1 — Instant Reflex Layer (On-Device / Low-Latency):** Lightweight client-side detection monitors the live camera feed for immediate close-range collisions (people, vehicles, walls, steps) and triggers instant audio/haptic stop alerts without waiting for cloud round-trips.
2. **Layer 2 — Gemini Multimodal Reasoning & Navigation Agent (Cloud):** When an obstacle blocks the path, the scene is complex, or the user asks a voice question, the Gemini-powered agent analyzes the frame, invokes tools (spatial rerouting, Urdu/English sign reading, hazard database lookup/logging, SOS alert), and speaks clear, actionable directions in Urdu or English.

---

## 2. Minimum Viable Product (MVP) Definition

For the **6-day hackathon build (deadline: Dec 4, 2026)**, the **MVP** is a **deployed, end-to-end Mobile-First Progressive Web App (PWA)** backed by **Google Cloud Run** and **Firestore** that demonstrates the complete loop live:

1. User opens the PWA on a smartphone, selects **Urdu** or **English**, and places the phone at chest height (e.g., *kameez* front pocket).
2. The app streams periodic/triggered frames from the rear camera and listens for voice commands.
3. When an obstacle or hurdle is ahead, the **AI Agent**:
   - Identifies the obstacle(s) and spatial layout,
   - Computes and speaks a **clear alternate path** (e.g., *"Saamne kursi aur rasta band hai, do qadam daayen chalen"* / *"Obstacle ahead, take two steps to your right"*),
   - Can answer voice queries (*"What is in front of me?"* / *"Read this sign"*),
   - Logs detected hazards to **Firestore** and checks nearby saved hazards.
4. Everything is deployed on **Google Cloud** with a clean, high-contrast accessibility UI for setup/testing and a **hands-free audio-only navigation mode**.

---

## 3. Features Breakdown

### Must-Haves (P0 — Required for Hackathon Submission)
- **Pocket-Ready Rear Camera Feed:** Mobile-browser camera capture (`environment` facing mode) optimized for chest-level (*kameez* front pocket) perspective.
- **Obstacle & Hurdle Detection + Warnings:** Detects immediate obstacles (furniture, people, vehicles, stairs, puddles/holes) and warns the user immediately.
- **Agentic Spatial Rerouting:** Does not just name objects—evaluates left/center/right clearance and gives actionable alternate path instructions.
- **Bilingual Voice Output (Urdu & English):** Clear spoken guidance via speaker/earphones using Google Cloud Text-to-Speech (`ur-PK` & `en-US`) with browser `speechSynthesis` as an instant offline fallback.
- **Urdu & English Speech Recognition + NLP Intent Understanding:** Hands-free voice input supporting **natural spoken Urdu, English, Pakistani accents, and Urdu-English code-switching** (e.g., *"Saamne bike hai kya?"*, *"Left side pe rasta saaf hai?"*, *"Read this sign"*). Uses client-side Voice Activity Detection (VAD) + **Gemini 2.5 Flash native audio understanding** (with Web Speech API `ur-PK` fallback) to extract user intent and invoke the right agent tool without rigid keyword commands.
- **Agent Tool-Calling Core:** Explicit Gemini function-calling tools:
  - `analyze_and_reroute(frame, language)` — obstacle detection + alternate path reasoning.
  - `read_text_or_sign(frame, language)` — reads Urdu/English signs, doors, labels, or currency notes.
  - `log_hazard(type, description, location)` & `get_nearby_hazards(location)` — persists and retrieves hazards from the database.
- **Working Backend & Database:** Deployed FastAPI backend on Google Cloud Run + Firestore persistence for navigation sessions, user preferences, and hazard logs.
- **Accessibility-First UI:** High-contrast, large-target start/stop/language controls with screen-reader labels and automatic voice feedback.

### Nice-to-Haves (P1 — Add If Time Permits Before Dec 4)
- **Crowdsourced Hazard Memory:** Warn users automatically when approaching a previously logged GPS-tagged hazard (e.g., open manhole, broken pavement).
- **Voice-Triggered SOS Emergency Tool (`trigger_sos`):** Saying *"Madad"* or *"Help"* logs GPS coordinates + last camera frame to Firestore and displays/sends an emergency alert.
- **Pakistani Currency & Medicine Strip Reader:** Dedicated voice command to identify PKR notes or read medicine labels aloud.
- **Haptic Vibration Patterns + Adaptive Frame Sampling:** Vibrate on urgent warnings and reduce API calls when the path is clear to save battery and bandwidth.
- **Live Judge/Observer Dashboard:** A secondary web view showing what the pocket camera sees, the agent's tool calls, and spoken Urdu/English transcripts in real time during the live demo.

### Future Roadmap (P2 — Post-Hackathon)
- **Regional Language Support:** Punjabi, Sindhi, Pashto, and Balochi voice I/O.
- **Fully Offline Edge Mode:** On-device quantized vision-language model (VLM) for zero-internet rural areas and underground spaces.
- **Dedicated Clip-On Hardware:** Low-cost ESP32-CAM / Bluetooth bone-conduction earpiece kit for even lighter wearability.
- **Municipal Hazard Reporting:** Auto-report recurring open manholes and broken streetlights to local civic portals.

---

## 4. Hackathon Requirements (From DevFest Pakistan 2026 Doc)

### Key Dates & Deadlines
- **Registration Deadline:** Tuesday, 1 December 2026 (via Google Form).
- **Submission Deadline:** Friday, 4 December 2026, 11:59 PM PKT.
- **Shortlisting:** Top ~10 teams shortlisted by GDG Live Pakistan.
- **Live Judging (Finals):** Sunday, 6 December 2026.

### Mandatory Rules & Constraints
- **Agents at the Core:** The solution must be genuinely agent-driven (tool use, planning/reasoning, multimodal perception), not a basic app or simple wrapper.
- **Google Cloud Credits (Compulsory):** Must redeem GDP/DevFest Google Cloud credits and use them (Gemini API, Cloud Run, Firestore/Firebase, Antigravity, etc.). Must submit **proof of credit redemption (screenshot)** and a **description of what the credits were used for**.
- **Team Size:** 1 to 4 members (solo builders allowed).

### Judging Criteria Alignment
| Criterion | How Roshni Addresses It |
|---|---|
| **Idea & Uniqueness** | Tailored to Pakistani *kameez* pocket wearability, local hazards, and Urdu/English spatial guidance—not a generic object detector. |
| **End-to-End Functionality** | Full loop from live camera + voice input -> agent reasoning & tools -> DB persistence -> spoken directional guidance. |
| **UI/UX** | Accessibility-first mobile PWA (large high-contrast controls, hands-free audio mode) + optional live demo view. |
| **Shippability** | Deployed on Google Cloud Run + Firebase/Vercel with a live Firestore database ready for real mobile users. |
| **Use of Agents** | Multimodal Gemini agent with structured tool calling (`reroute`, `read_sign`, `log_hazard`, `sos`). |

### Required Submission Deliverables
- [ ] Project name and description
- [ ] **GitHub repository link** (compulsory)
- [ ] **Deployed live link**
- [ ] **Google Cloud credits proof** (redemption screenshot + usage explanation)
- [ ] **Demo video** (showing real-world pocket/chest-level navigation with Urdu & English audio)

---

## 5. Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend (Mobile PWA)** | **Next.js (React) + Tailwind CSS** | Mobile-first web app; runs directly in phone Chrome/Safari without Play Store delays. |
| **Camera & Audio I/O** | **WebRTC (`getUserMedia`) + MediaRecorder (VAD) + Web Speech API (`ur-PK` / `en-US`)** | Captures rear camera from *kameez* pocket and records hands-free Urdu/English speech input. |
| **Urdu & English Speech + NLP** | **Gemini 2.5 Flash Native Audio + Google Cloud TTS (`ur-PK` / `en-US`)** | Understands spoken Urdu, English, and code-switched phrases directly for NLP intent/tool-calling; outputs natural Urdu & English voice. |
| **On-Device Fast Reflex (Optional/P1)** | **TensorFlow.js / MediaPipe** | Instant client-side proximity/obstacle alert (<100ms) before cloud reasoning completes. |
| **Backend & Agent Server** | **Python + FastAPI** | Handles frame/audio requests, manages agent state, and exposes REST/WebSocket endpoints. |
| **AI Agent Core** | **Google Gemini API (`google-genai` SDK — Gemini 2.5 Flash)** | Multimodal vision + audio understanding with structured function calling for navigation tools. |
| **Database** | **Google Cloud Firestore** | Stores hazard pins, navigation session logs, and user language/accessibility preferences. |
| **Cloud Hosting & Deployment** | **Google Cloud Run + Firebase Hosting (or Vercel)** | Serverless container hosting for FastAPI backend; uses mandatory GCP credits. |
| **Dev & Collaboration** | **GitHub + Docker** | Version control, compulsory public repo, and containerized Cloud Run deployment. |
