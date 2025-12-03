import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const OLLAMA_TAGS_URL = "http://127.0.0.1:11434/api/tags";

app.get("/api/models", async (req, res) => {
  try {
    const r = await fetch(OLLAMA_TAGS_URL);
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post("/api/stream", async (req, res) => {
  const { message, model = "gemma2:9b" } = req.body;
  const r = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: message,
      stream: true,
    }),
  });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");

  const reader = r.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value);
    res.write(`data: ${text}\n\n`);
  }

  res.write("event: done\ndata: [DONE]\n\n");
  res.end();
});

app.listen(3000, () => console.log("Streaming server ready."));
