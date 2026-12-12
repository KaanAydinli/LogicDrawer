/**
 * Claude client shared by the AI routes.
 *
 * The model defaults to Claude Haiku 5.5 for every AI feature and can be overridden with
 * CLAUDE_MODEL. Credentials come from ANTHROPIC_API_KEY (read by the SDK).
 */
import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

let client: Anthropic | null = null;

export function getClaude(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export function isClaudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

/** Concatenated text of a response; thinking and tool blocks are skipped. */
export function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map(block => block.text)
    .join("\n")
    .trim();
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageMediaType = (typeof IMAGE_TYPES)[number];

/** Parse a data URL (or bare base64) into an image block; null if it is not a supported image. */
export function imageBlockFromDataUrl(dataUrl: unknown): Anthropic.ImageBlockParam | null {
  if (typeof dataUrl !== "string" || dataUrl.length === 0) return null;
  const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,([\s\S]+)$/);
  const mediaType = (match ? match[1].toLowerCase() : "image/jpeg") as ImageMediaType;
  const data = match ? match[2] : dataUrl;
  if (!IMAGE_TYPES.includes(mediaType) || !/^[A-Za-z0-9+/=\s]+$/.test(data.slice(0, 200))) {
    return null;
  }
  return { type: "image", source: { type: "base64", media_type: mediaType, data } };
}

/** Map an SDK error to an HTTP status and a message that is safe to show to users. */
export function describeClaudeError(error: unknown): { status: number; message: string } {
  if (error instanceof Anthropic.RateLimitError) {
    return { status: 429, message: "The AI service is busy. Try again in a minute." };
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return { status: 503, message: "The AI service is not configured correctly." };
  }
  if (error instanceof Anthropic.BadRequestError) {
    return { status: 400, message: "The AI service rejected the request." };
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return { status: 503, message: "Could not reach the AI service." };
  }
  if (error instanceof Anthropic.APIError) {
    return { status: 502, message: "The AI service returned an error." };
  }
  return { status: 500, message: "Unexpected error while calling the AI service." };
}
