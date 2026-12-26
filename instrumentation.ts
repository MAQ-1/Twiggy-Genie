// Runs once when the server starts. Names misconfigured variables, never their values.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { aiConfig, aiSettings } = await import("./server/config");
  const { problems, GROQ_API_KEY } = aiSettings();
  if (problems.length) console.warn("Ignoring invalid settings: " + problems.join(", ") + ". Using defaults.");
  if (!GROQ_API_KEY && !aiConfig()) console.warn("No model provider is configured. Genie answers simple requests only.");
}
