function send(res, status, data) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8").send(JSON.stringify(data));
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed." });
  if (!process.env.GEMINI_API_KEY) {
    return send(res, 503, { error: "Gemini is not configured. Add GEMINI_API_KEY in Vercel." });
  }

  try {
    const body = req.body || {};
    const prompt = String(body.prompt || "").trim().slice(0, 12000);
    const ratio = String(body.ratio || "9:16");
    if (!prompt) return send(res, 400, { error: "An image prompt is required." });
    if (!["16:9", "9:16", "1:1", "4:5", "3:2"].includes(ratio)) {
      return send(res, 400, { error: "Unsupported image aspect ratio." });
    }

    const parts = [{ text: prompt }];
    const refs = Array.isArray(body.references) ? body.references.slice(0, 4) : [];
    for (const ref of refs) {
      if (!ref || ref.kind !== "data" || typeof ref.value !== "string") continue;
      const match = ref.value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match || ref.value.length > 550000) continue;
      parts.push({ inline_data: { mime_type: "image/" + match[1].toLowerCase(), data: match[2] } });
    }

    const configured = String(process.env.GEMINI_IMAGE_MODELS || "").split(",").map(x => x.trim()).filter(Boolean);
    const models = [...new Set([...configured, "gemini-3.1-flash-image", "gemini-nano-banana-2.1", "gemini-2.5-flash-image"])];
    let lastError = "No image model completed the request.";

    for (const model of models) {
      const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: {
          "x-goog-api-key": process.env.GEMINI_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"],
            imageConfig: { aspectRatio: ratio }
          }
        })
      });

      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        lastError = payload?.error?.message || "Gemini image request failed (HTTP " + upstream.status + ").";
        const retryable = [408, 429, 500, 502, 503, 504].includes(upstream.status);
        const unavailable = [400, 404].includes(upstream.status) && /model.*(not found|unavailable|not supported)|not available/i.test(lastError);
        if (retryable || unavailable) continue;
        return send(res, 502, { error: lastError });
      }

      const candidates = payload.candidates || [];
      const responseParts = candidates.flatMap(c => c.content?.parts || []);
      const imagePart = responseParts.find(p => p.inlineData?.data || p.inline_data?.data);
      if (imagePart) {
        const image = imagePart.inlineData || imagePart.inline_data;
        return send(res, 200, { model, image: { mimeType: image.mimeType || image.mime_type || "image/png", data: image.data } });
      }

      const reason = candidates[0]?.finishReason || candidates[0]?.finish_reason;
      lastError = reason ? "Gemini did not return an image. Finish reason: " + reason : "Gemini returned text but no image.";
      if (/SAFETY|BLOCK/i.test(String(reason || ""))) {
        return send(res, 422, { error: "The image request was blocked by Gemini safety filters. Adjust the scene prompt and try again." });
      }
    }

    return send(res, 502, { error: "All configured Gemini image models are busy or unavailable. " + lastError });
  } catch (error) {
    return send(res, 500, { error: "Unexpected image-generation error. Please try again." });
  }
};
