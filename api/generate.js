const schema = {
  type: "object",
  properties: {
    project_title: { type: "string" },
    creative_summary: { type: "string" },
    aspect_ratio: { type: "string" },
    visual_style: { type: "string" },
    target_platform: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          scene_number: { type: "integer" },
          title: { type: "string" },
          duration: { type: "string" },
          camera: { type: "string" },
          text_prompt: { type: "string" },
          visual_prompt: { type: "string" },
          negative_prompt: { type: "string" },
          continuity_notes: { type: "string" }
        },
        required: ["scene_number", "title", "duration", "camera", "text_prompt", "visual_prompt", "negative_prompt", "continuity_notes"]
      }
    },
    description: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } }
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

    const content = [{ type: "text", text: prompt }];
    for (const ref of refs) {
      if (!ref || typeof ref.value !== "string" || ref.kind !== "data") continue;
      const match = ref.value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match || ref.value.length > 550000) continue;
      content.push({
        type: "image",
        mime_type: "image/" + match[1].toLowerCase(),
        data: match[2]
      });
    }

    const endpoint = "https://generativelanguage.googleapis.com/v1beta/interactions";
    const configuredModels = String(process.env.GEMINI_MODELS || "").split(",").map(model => model.trim()).filter(Boolean);
    const models = [...new Set([
      ...configuredModels,
      process.env.GEMINI_MODEL || "",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite"
    ].filter(Boolean))];

    let lastError = "Gemini could not complete the request.";
    for (const model of models) {
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          "x-goog-api-key": process.env.GEMINI_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          input: [{
            type: "user_input",
            content
          }],
          response_format: [{
            type: "text",
            mime_type: "application/json",
            schema
          }],
          generation_config: {
            max_output_tokens: 9000
          },
          store: false
        })
      });

      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const message = payload && payload.error && payload.error.message
          ? payload.error.message
          : "Gemini request failed with HTTP " + upstream.status + ".";
        lastError = message;

        const retryable = [408, 429, 500, 502, 503, 504].includes(upstream.status);
        const modelUnavailable = [400, 404].includes(upstream.status) &&
          /model.*(not found|unavailable|not supported|does not exist)|not available to new users/i.test(message);
        if (retryable || modelUnavailable) continue;
        return send(res, 502, { error: message });
      }

      const output = typeof payload.output_text === "string"
        ? payload.output_text
        : (payload.steps || [])
            .filter(step => step.type === "model_output")
            .flatMap(step => step.content || [])
            .filter(item => typeof item.text === "string")
            .map(item => item.text)
            .join("\\n");

      if (!output) {
        lastError = "Gemini model " + model + " returned no text output.";
        continue;
      }

      try {
        return send(res, 200, JSON.parse(output));
      } catch (parseError) {
        lastError = "Gemini model " + model + " returned invalid storyboard JSON.";
      }
    }

    return send(res, 502, {
      error: "All configured Gemini models are currently unavailable or busy. Please try again shortly. Last response: " + lastError
    });
  } catch (error) {
    return send(res, 500, { error: "Unexpected server error. Please try again." });
  }
};
