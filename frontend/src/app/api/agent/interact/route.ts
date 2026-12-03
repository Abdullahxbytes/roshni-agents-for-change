import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const SYSTEM_PROMPT = `You are Roshni, a real-time AI navigation agent for a visually impaired person in Pakistan.
The camera is mounted in the front pocket of the user's kameez (chest height, facing forward).

Core responsibilities:
1. Analyze the forward camera view for obstacles, hurdles, steps, vehicles, open drains, puddles, furniture, or people.
2. NEVER just list objects—always check left, center, and right clearance and give a clear, actionable alternate path when blocked.
3. If the user sends a voice clip (in Urdu, English, or mixed Urdu-English), understand their intent and respond to their question using the right tool.
4. Keep spoken guidance concise (1 to 2 short sentences), calm, and immediately actionable.
5. Respond in the requested language:
   - If language == "ur": respond in natural, simple Pakistani Urdu (Urdu script, e.g., "سامنے کرسی ہے، دو قدم دائیں چلیں، راستہ صاف ہے۔").
   - If language == "en": respond in clear, simple English (e.g., "Chair ahead in center. Take two steps to your right, path is clear.").

Always invoke one of the provided tools to structure your response.`;

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "analyze_and_reroute",
    description:
      "Report obstacles in the path, assess urgency, and provide alternate directional guidance.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        hazard_detected: { type: Type.BOOLEAN },
        obstacle_summary: { type: Type.STRING },
        clearance_direction: {
          type: Type.STRING,
          enum: ["clear", "left", "right", "stop"],
        },
        urgency: {
          type: Type.STRING,
          enum: ["low", "medium", "high"],
        },
        spoken_guidance: {
          type: Type.STRING,
          description: "1-2 concise sentences in the requested language (Urdu script if ur, English if en).",
        },
      },
      required: [
        "hazard_detected",
        "obstacle_summary",
        "clearance_direction",
        "urgency",
        "spoken_guidance",
      ],
    },
  },
  {
    name: "read_text_or_sign",
    description:
      "Read Urdu or English signs, shop boards, doors, labels, or Pakistani currency visible in the frame.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        detected_text: { type: Type.STRING },
        spoken_guidance: { type: Type.STRING },
      },
      required: ["detected_text", "spoken_guidance"],
    },
  },
  {
    name: "log_hazard",
    description:
      "Log a serious or recurring street/indoor hazard (open manhole, broken stairs, parked bike, construction).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        hazard_type: { type: Type.STRING },
        description: { type: Type.STRING },
        severity: {
          type: Type.STRING,
          enum: ["low", "medium", "high"],
        },
        spoken_guidance: { type: Type.STRING },
      },
      required: ["hazard_type", "description", "severity", "spoken_guidance"],
    },
  },
  {
    name: "trigger_sos",
    description:
      "Trigger an emergency SOS alert when the user asks for help (e.g., 'Madad', 'Help') or is in immediate danger.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING },
        spoken_guidance: { type: Type.STRING },
      },
      required: ["reason", "spoken_guidance"],
    },
  },
];

async function tryCloudRunBackend(formData: FormData): Promise<Response | null> {
  const backendUrl = process.env.BACKEND_INTERNAL_URL?.trim();
  if (!backendUrl) return null;

  try {
    const res = await fetch(`${backendUrl.replace(/\/$/, "")}/agent/interact`, {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return res;
  } catch {
    // Cloud Run unavailable or billing paused — fall through to Vercel AI Studio fallback
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();

    // 1. Try primary Google Cloud Run backend first (Vertex AI + Firestore + Cloud TTS)
    const cloudRunRes = await tryCloudRunBackend(formData);
    if (cloudRunRes) {
      const data = await cloudRunRes.json();
      return NextResponse.json(data);
    }

    // 2. Fallback to direct Gemini AI Studio call using GEMINI_API_KEY
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { detail: "Cloud Run unavailable and GEMINI_API_KEY is not set on Vercel." },
        { status: 503 }
      );
    }

    const imageEntry = formData.get("image");
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json({ detail: "Empty camera image frame." }, { status: 400 });
    }

    const language = formData.get("language") === "en" ? "en" : "ur";
    const audioEntry = formData.get("audio");
    const hasAudio = audioEntry instanceof File && audioEntry.size > 0;

    const imageBase64 = Buffer.from(await imageEntry.arrayBuffer()).toString("base64");
    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [
      {
        text:
          `Target output language: ${language === "ur" ? "Urdu (ur)" : "English (en)"}.\n` +
          (hasAudio
            ? "Analyze the attached chest-level camera image and the user's spoken audio query."
            : "Analyze the attached chest-level camera image for navigation guidance."),
      },
      {
        inlineData: {
          data: imageBase64,
          mimeType: imageEntry.type || "image/jpeg",
        },
      },
    ];

    if (hasAudio) {
      const audioBase64 = Buffer.from(await audioEntry.arrayBuffer()).toString("base64");
      parts.push({
        inlineData: {
          data: audioBase64,
          mimeType: audioEntry.type || "audio/webm",
        },
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const candidateModels = [
      process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ];

    let response = null;
    let usedModel = candidateModels[0];
    let lastError: unknown = null;

    for (const model of Array.from(new Set(candidateModels))) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: SYSTEM_PROMPT,
            tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
            temperature: 0.2,
          },
        });
        usedModel = model;
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|404|NOT_FOUND/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }

    if (!response) {
      const msg = lastError instanceof Error ? lastError.message : String(lastError);
      const status = /429|RESOURCE_EXHAUSTED/i.test(msg) ? 429 : 503;
      return NextResponse.json({ detail: msg.slice(0, 200) }, { status });
    }

    const call = response.functionCalls?.[0];
    const toolUsed = call?.name || "analyze_and_reroute";
    const toolArgs = (call?.args as Record<string, unknown> | undefined) || {};

    let spokenText = String(toolArgs.spoken_guidance || "").trim();
    let urgency = String(toolArgs.urgency || (toolUsed === "log_hazard" ? "medium" : "low"));
    let direction = String(toolArgs.clearance_direction || "clear");

    if (toolUsed === "trigger_sos") {
      urgency = "high";
      direction = "stop";
    } else if (toolUsed === "log_hazard") {
      urgency = String(toolArgs.severity || "medium");
    }

    if (!spokenText) {
      spokenText =
        response.text?.trim() ||
        (language === "ur" ? "راستہ واضح نہیں، براہ کرم رکیں۔" : "Path unclear, please pause.");
    }

    return NextResponse.json({
      spoken_text: spokenText,
      language,
      urgency,
      direction,
      tool_used: toolUsed,
      tool_args: toolArgs,
      nearby_hazards: [],
      model_used: usedModel,
      ai_provider: "vercel-ai-studio",
      tts_provider: "browser-fallback",
      storage_backend: "fallback",
      audio_base64: null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Agent request failed";
    const status = /429|RESOURCE_EXHAUSTED/i.test(msg)
      ? 429
      : /503|UNAVAILABLE/i.test(msg)
      ? 503
      : 502;
    return NextResponse.json({ detail: msg.slice(0, 220) }, { status });
  }
}
