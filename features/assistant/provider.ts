export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

export function aiProviderConfigured() {
  return Boolean(process.env.AI_PROVIDER_API_KEY?.trim());
}

function providerName() {
  return (process.env.AI_PROVIDER || "openai").trim().toLowerCase();
}

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  const apiKey = process.env.AI_PROVIDER_API_KEY?.trim();
  if (!apiKey || texts.length === 0 || providerName() === "anthropic") {
    return null;
  }

  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.AI_EMBEDDING_MODEL || "text-embedding-3-small",
      input: texts,
    }),
  });

  if (!response.ok) {
    console.error("[assistant embeddings]", response.status);
    return null;
  }

  const payload = (await response.json()) as { data?: { embedding: number[] }[] };
  return (payload.data ?? []).map((row) => row.embedding);
}

export async function completeChat(messages: ChatTurn[]): Promise<string | null> {
  const apiKey = process.env.AI_PROVIDER_API_KEY?.trim();
  if (!apiKey) return null;

  if (providerName() === "anthropic") {
    const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.AI_CHAT_MODEL || "claude-3-5-haiku-latest",
        max_tokens: 800,
        system,
        messages: messages
          .filter((message) => message.role !== "system")
          .map((message) => ({ role: message.role, content: message.content })),
      }),
    });
    if (!response.ok) {
      console.error("[assistant anthropic]", response.status);
      return null;
    }
    const payload = (await response.json()) as { content?: { text?: string }[] };
    return payload.content?.map((part) => part.text ?? "").join("").trim() || null;
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.AI_CHAT_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      messages,
    }),
  });
  if (!response.ok) {
    console.error("[assistant openai]", response.status);
    return null;
  }
  const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return payload.choices?.[0]?.message?.content?.trim() || null;
}
