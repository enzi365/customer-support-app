import OpenAI from "openai";

async function main() {
  const openai = new OpenAI();

  // Test embeddings
  const e = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: "test",
  })
  console.log("Embeddings: length =", e.data[0].embedding.length);

  //Test chat completions
  const c = await openai.chat.completions.create({
    model: "gpt-5.4-mini",
    max_completion_tokens: 64,
    messages: [{role: "user", content: "Say 'OK' and nothing else."}]
  });
  console.log("Chat:", c.choices[0]?.message?.content);
}

main().catch(console.error);
