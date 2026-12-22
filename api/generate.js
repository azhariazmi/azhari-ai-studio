const schema = {
  type: "OBJECT",
  properties: {
    project_title: { type: "STRING" },
    creative_summary: { type: "STRING" },
    aspect_ratio: { type: "STRING" },
    visual_style: { type: "STRING" },
    target_platform: { type: "STRING" },
    scenes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          scene_number: { type: "INTEGER" },
          title: { type: "STRING" },
          duration: { type: "STRING" },
          camera: { type: "STRING" },
          text_prompt: { type: "STRING" },
          visual_prompt: { type: "STRING" },
          negative_prompt: { type: "STRING" },
          continuity_notes: { type: "STRING" }
        },
        required: ["scene_number", "title", "duration", "camera", "text_prompt", "visual_prompt", "negative_prompt", "continuity_notes"]
      }
    },
    description: { type: "STRING" },
    hashtags: { type: "ARRAY", items: { type: "STRING" } }
  },
  required: ["project_title", "creative_summary", "aspect_ratio", "visual_style", "target_platform", "scenes", "description", "hashtags"]
};

function send(res, status, data) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8").send(JSON.stringify(data));
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed." });
  if (!process.env.GEMINI_API_KEY) {
    return send(res, 503, { error: "Gemini is not configured yet. Add GEMINI_API_KEY to Vercel Environment Variables and redeploy." });
  }

  try {
    const b = req.body || {};
    const title = String(b.title || "").trim().slice(0, 120);
    const idea = String(b.idea || "").trim().slice(0, 12000);
    const ratio = String(b.ratio || "9:16");
    const style = String(b.style || "Cinematic").slice(0, 120);
    const platform = String(b.platform || "Universal").slice(0, 100);
    const language = String(b.language || "English").slice(0, 50);
    const count = Math.min(12, Math.max(1, Number(b.sceneCount) || 5));
    const refs = Array.isArray(b.references) ? b.references.slice(0, 4) : [];

    if (!title || !idea) return send(res, 400, { error: "Project title and creative idea are required." });
    if (!["16:9", "9:16", "1:1", "4:5", "3:2"].includes(ratio)) {
      return send(res, 400, { error: "Unsupported aspect ratio." });
    }

    const prompt = [
      "Create a production-ready storyboard from this creative brief.",
      "Project: " + title,
      "Idea: " + idea,
      "Aspect ratio: " + ratio,
      "Visual style: " + style,
      "Target AI platform: " + platform,
      "Output language: " + language,
      "Create exactly " + count + " scenes.",
      "Make scenes visually specific, coherent, and connected. Use supplied reference images to preserve relevant visual traits and continuity. Do not claim to identify real people.",
      "Each text_prompt must be a complete standalone prompt including subject, action, environment, composition, lighting, camera movement and ratio where relevant.",
      "This is universal storyboard JSON, not a claim that the target platform accepts this JSON directly. Avoid vague filler."
    ].join("\n");

    const parts = [{ text: prompt }];
    for (const ref of refs) {
      if (!ref || typeof ref.value !== "string" || ref.kind !== "data") continue;
      const match = ref.value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match || ref.value.length > 550000) continue;
      parts.push({
        inlineData: {
          mimeType: "image/" + match[1].toLowerCase(),
          data: match[2]
        }
      });
    }

    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent";

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "x-goog-api-key": process.env.GEMINI_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0.8,
          maxOutputTokens: 9000
        }
      })
    });

    const payload = await upstream.json();
    if (!upstream.ok) {
      const message = payload && payload.error && payload.error.message;
      return send(res, 502, { error: message || "Gemini request failed. Check the API key, model availability and API quota." });
    }

    const output = (payload.candidates || [])
      .flatMap(candidate => candidate.content && candidate.content.parts ? candidate.content.parts : [])
      .filter(part => typeof part.text === "string")
      .map(part => part.text)
      .join("\n");

    if (!output) {
      const reason = payload.promptFeedback && payload.promptFeedback.blockReason;
      return send(res, 502, { error: reason ? "Gemini blocked this request: " + reason : "Gemini returned an empty response. Please try again." });
    }

    return send(res, 200, JSON.parse(output));
  } catch (error) {
    return send(res, 500, { error: "Unexpected server error. Please try again." });
  }
};
