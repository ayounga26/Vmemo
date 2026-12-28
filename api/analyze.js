const MAX_BASE64_CHARS = 8_000_000;

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server GEMINI_API_KEY is not configured" });
  }

  try {
    const {
      audioBase64,
      mimeType = "audio/mp4",
      nowIso,
      tz = "UTC",
      categories = ["Idea"]
    } = req.body || {};

    if (!audioBase64) {
      return res.status(400).json({ error: "audioBase64 is required" });
    }

    if (typeof audioBase64 !== "string" || audioBase64.length > MAX_BASE64_CHARS) {
      return res.status(413).json({ error: "Audio payload too large" });
    }

    const safeCategories = Array.isArray(categories) && categories.length > 0
      ? categories.map((c) => String(c).trim()).filter(Boolean).slice(0, 20)
      : ["Idea"];

    const models = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];

    const promptText = [
      `Listen to this voice memo. Current reference timestamp is ${nowIso || new Date().toISOString()} (${tz}).`,
      `Classify the memo into EXACTLY ONE of these user-defined categories: ${safeCategories.join(", ")}.`,
      "Do not invent a new category outside that list unless none fit at all.",
      "Extract a concise title and a clear desc in the speaker's language.",
      "If a specific date, time, or location is explicitly mentioned, populate dateText (MM/DD/YYYY), timeText (HH:MM 24h), and placeText; otherwise leave them empty."
    ].join("\n");

    const payload = {
      contents: [
        {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: promptText }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            category: { type: "STRING" },
            title: { type: "STRING" },
            desc: { type: "STRING" },
            dateText: { type: "STRING" },
            timeText: { type: "STRING" },
            placeText: { type: "STRING" }
          },
          required: ["category", "title", "desc"]
        }
      }
    };

    let lastStatus = 500;
    let lastErrorText = "";

    for (const modelId of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (upstream.ok) {
        const data = await upstream.json();
        const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawJson) {
          return res.status(502).json({ error: "Empty structured response from Gemini" });
        }

        const parsed = extractJsonObject(rawJson);
        if (!parsed) {
          return res.status(502).json({ error: "Invalid JSON from Gemini" });
        }

        const matched = safeCategories.find(
          (c) => c.toLowerCase() === String(parsed.category || "").toLowerCase()
        );

        return res.status(200).json({
          title: String(parsed.title || "Voice Memo"),
          desc: String(parsed.desc || ""),
          dateText: String(parsed.dateText || ""),
          timeText: String(parsed.timeText || ""),
          placeText: String(parsed.placeText || ""),
          category: matched || safeCategories[0]
        });
      }

      lastStatus = upstream.status;
      lastErrorText = await upstream.text();
      if (upstream.status !== 404 && upstream.status !== 429 && upstream.status < 500) {
        break;
      }
    }

    return res.status(lastStatus).json({
      error: `Upstream Gemini error (${lastStatus}): ${lastErrorText.slice(0, 240)}`
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};
