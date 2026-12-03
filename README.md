# Roshni (روشنی) — Voice-First AI Navigation Agent

Built for **DevFest Pakistan 2026 Buildathon (Theme: Agents of Change)**.

Roshni is a hands-free, multimodal AI navigation agent for visually impaired individuals in Pakistan. Designed for a smartphone placed in a **kameez front pocket**, it detects obstacles, provides spatial alternate-path guidance, reads Urdu/English signs, and understands spoken **Urdu, English, and mixed Urdu-English** queries.

## Project Structure
- `backend/` — FastAPI + Google `google-genai` (Gemini 2.5 Flash) tool-calling agent + local JSON hazard store (swappable to Firestore) + Cloud Run `Dockerfile`.
- `frontend/` — Next.js + Tailwind CSS mobile-first PWA with rear camera capture, Urdu/English voice recording, Web Speech synthesis, and Live Agent Judge View.

## Quick Local Setup

### 1. Backend
1. Open `backend/.env` and paste your Gemini API key:
   ```env
   GEMINI_API_KEY=your_key_here
   ```
2. Install dependencies and run:
   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` (or expose via `cloudflared tunnel --url http://localhost:3000` for HTTPS mobile camera testing).
