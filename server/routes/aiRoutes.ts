/**
 * @file AI routes: the circuit assistant (agent chat), Verilog generation, image analysis and
 * YOLO circuit detection.
 *
 * All language-model calls go to Claude (see ../ai/claude.ts; Claude Haiku 5.5 by default). The
 * browser runs the agent loop because the tools act on its canvas: it sends the conversation in
 * Claude's message format and gets the assistant's content blocks back unchanged, so tool_use
 * IDs and thinking blocks survive between steps. The system prompt and tool definitions live
 * here, not in the client.
 */

import express, { Request } from "express";
import path from "path";
import fs from "fs";
import type Anthropic from "@anthropic-ai/sdk";

import { optionalAuth, AuthRequest } from "../middlewares/auth";
import { aiRateLimit, getRateLimitStatus } from "../middlewares/aiRateLimit";
import { Logger } from "../utils/logger";
import { circuitDetectionService } from "../services/circuitDetectionService";
import { updateDetectionStats } from "../models/DetectionStats";
import { updateAgentStats } from "../models/AgentStats";
import {
  CLAUDE_MODEL,
  describeClaudeError,
  getClaude,
  imageBlockFromDataUrl,
  isClaudeConfigured,
  textOf,
} from "../ai/claude";
import { AGENT_TOOLS } from "../ai/agentTools";
import {
  AGENT_SYSTEM_PROMPT,
  IMAGE_ANALYSIS_SYSTEM_PROMPT,
  VERILOG_SYSTEM_PROMPT,
} from "../ai/agentPrompt";

const router = express.Router();

const MAX_MESSAGES = 160;
const ALLOWED_BLOCK_TYPES = new Set([
  "text",
  "image",
  "tool_use",
  "tool_result",
  "thinking",
  "redacted_thinking",
]);

/** Tools in request order with a cache breakpoint on the last one: tools + system stay cached. */
const CACHED_TOOLS: Anthropic.Tool[] = AGENT_TOOLS.map((tool, index) =>
  index === AGENT_TOOLS.length - 1 ? { ...tool, cache_control: { type: "ephemeral" } } : tool
);

const CACHED_SYSTEM: Anthropic.TextBlockParam[] = [
  { type: "text", text: AGENT_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
];

/**
 * Check the shape of a client-sent conversation. Returns an error message, or null when valid.
 * Content is passed to Claude as-is; only the structure and block types are checked.
 */
function validateConversation(messages: unknown): string | null {
  if (!Array.isArray(messages) || messages.length === 0)
    return "messages must be a non-empty array";
  if (messages.length > MAX_MESSAGES) return "The conversation is too long; start a new one";

  for (const message of messages) {
    if (!message || typeof message !== "object") return "Invalid message";
    const { role, content } = message as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return "Invalid message role";
    if (typeof content === "string") continue;
    if (!Array.isArray(content) || content.length === 0) return "Invalid message content";
    for (const block of content) {
      if (!block || typeof block !== "object" || !ALLOWED_BLOCK_TYPES.has(block.type)) {
        return "Unsupported content block";
      }
      if (block.type === "image" && block.source?.type !== "base64") {
        return "Images must be sent as base64";
      }
    }
  }

  const last = messages[messages.length - 1] as { role: string };
  if (last.role !== "user") return "The last message must come from the user";
  return null;
}

/** A user turn the person typed (as opposed to tool results sent back by the agent loop). */
function isUserTurn(req: Request): boolean {
  const messages = req.body?.messages;
  if (!Array.isArray(messages) || messages.length === 0) return true;
  const content = messages[messages.length - 1]?.content;
  return !(Array.isArray(content) && content.some((block: any) => block?.type === "tool_result"));
}

/**
 * Get current rate limit status for the client
 */
router.get("/rate-limit-status", optionalAuth, (req: AuthRequest, res) => {
  try {
    if (req.user) {
      return res.json({
        authenticated: true,
        unlimited: true,
        message: "You have unlimited access to AI features.",
      });
    }

    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const status = getRateLimitStatus(clientIp);

    res.json({
      authenticated: false,
      unlimited: false,
      ...status,
      message:
        status.remaining > 0
          ? `You have ${status.remaining} messages remaining today.`
          : "You have reached today's limit for guests. Create a free account for unlimited use.",
    });
  } catch (error) {
    res.status(500).json({
      error: "Failed to get rate limit status",
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

router.post("/analyze/yolo", optionalAuth, aiRateLimit(), async (req, res) => {
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "No image provided" });
    }

    let clientAborted = false;
    req.on("aborted", () => {
      clientAborted = true;
      Logger.log("Client aborted YOLO detection request");
    });

    const detectionPromise = circuitDetectionService.detect(base64Image);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Detection timeout after 90s")), 90000)
    );

    const result = await Promise.race([detectionPromise, timeoutPromise]);

    if (clientAborted) {
      Logger.log("Client disconnected before detection completed");
      return;
    }

    if (result.error) {
      Logger.error("Detection service returned error:", result.error);
      return res.status(500).json({ error: result.error });
    }

    if (result.gates && Array.isArray(result.gates)) {
      const componentsCount = result.gates.length;
      updateDetectionStats(1, componentsCount).catch(err => {
        Logger.error("Failed to update detection stats:", err);
      });
    }

    res.json(result);
  } catch (error) {
    if (req.socket.destroyed) {
      Logger.log("Cannot send error response - client already disconnected");
      return;
    }

    Logger.error("Python processing error:", error);
    res.status(500).json({
      error: "Python processing error",
      details: (error as Error).message,
    });
  }
});

/**
 * One step of the circuit assistant. Body: { messages: MessageParam[] }.
 * Response: { content, stopReason } where content is the assistant message to append as-is.
 */
router.post("/agent/chat", optionalAuth, aiRateLimit(isUserTurn), async (req, res) => {
  if (!isClaudeConfigured()) {
    return res.status(503).json({ error: "The AI assistant is not configured on this server." });
  }

  const { messages } = req.body ?? {};
  const invalid = validateConversation(messages);
  if (invalid) return res.status(400).json({ error: invalid });

  try {
    const response = await getClaude().messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      system: CACHED_SYSTEM,
      tools: CACHED_TOOLS,
      output_config: { effort: "medium" },
      // Caches the conversation prefix too, so each tool-loop step only pays for the new turn.
      cache_control: { type: "ephemeral" },
      messages: messages as Anthropic.MessageParam[],
    });

    const toolCalls = response.content.filter(block => block.type === "tool_use").length;
    Logger.log(
      `[Claude] ${response.stop_reason} in=${response.usage.input_tokens} out=${response.usage.output_tokens} ` +
        `cache_read=${response.usage.cache_read_input_tokens ?? 0} tools=${toolCalls}`
    );
    void updateAgentStats({
      agentCalls: 1,
      userMessages: isUserTurn(req) ? 1 : 0,
      toolCalls,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
    });

    return res.json({ content: response.content, stopReason: response.stop_reason });
  } catch (error) {
    Logger.error("Agent request failed:", error);
    const { status, message } = describeClaudeError(error);
    return res.status(status).json({ error: message });
  }
});

/** Write Verilog for a circuit description. Body: { description }. Response: { code }. */
router.post(
  "/generate/verilog",
  optionalAuth,
  aiRateLimit(() => false),
  async (req, res) => {
    if (!isClaudeConfigured()) {
      return res.status(503).json({ error: "The AI assistant is not configured on this server." });
    }

    const description =
      typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (!description) return res.status(400).json({ error: "description is required" });
    if (description.length > 4000)
      return res.status(400).json({ error: "description is too long" });

    try {
      const response = await getClaude().messages.create({
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        system: VERILOG_SYSTEM_PROMPT,
        output_config: { effort: "medium" },
        messages: [{ role: "user", content: `Write the Verilog module for: ${description}` }],
      });
      const code = textOf(response)
        .replace(/^```[a-z]*\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();
      return res.json({ code });
    } catch (error) {
      Logger.error("Verilog generation failed:", error);
      const { status, message } = describeClaudeError(error);
      return res.status(status).json({ error: message });
    }
  }
);

const TRUTH_TABLE_FORMAT = {
  type: "json_schema" as const,
  schema: {
    type: "object",
    properties: {
      headers: {
        type: "array",
        items: { type: "string" },
        description: "Column names from left to right: inputs first, then outputs.",
      },
      rows: {
        type: "array",
        items: { type: "array", items: { type: "string", enum: ["0", "1"] } },
        description: "One entry per table row, one value per column.",
      },
    },
    required: ["headers", "rows"],
    additionalProperties: false,
  },
};

const KMAP_FORMAT = {
  type: "json_schema" as const,
  schema: {
    type: "object",
    properties: {
      variables: {
        type: "array",
        items: { type: "string" },
        description: "Input variable names, row variables first, then column variables.",
      },
      rows: { type: "integer" },
      cols: { type: "integer" },
      values: {
        type: "array",
        items: { type: "array", items: { type: "integer", enum: [0, 1] } },
        description: "Cell values row by row, in the order the map shows them.",
      },
    },
    required: ["variables", "rows", "cols", "values"],
    additionalProperties: false,
  },
};

/**
 * Read an image. Body: { task: "describe" | "truth-table" | "kmap", imageData, question? }.
 * Response: { text } for describe, { result } (parsed JSON) for the extraction tasks.
 */
router.post(
  "/generate/vision",
  optionalAuth,
  aiRateLimit(() => false),
  async (req, res) => {
    if (!isClaudeConfigured()) {
      return res.status(503).json({ error: "The AI assistant is not configured on this server." });
    }

    const { task, imageData, question } = req.body ?? {};
    const image = imageBlockFromDataUrl(imageData);
    if (!image)
      return res.status(400).json({ error: "imageData must be a JPEG, PNG, GIF or WebP data URL" });
    if (task !== "describe" && task !== "truth-table" && task !== "kmap") {
      return res.status(400).json({ error: "Unknown task" });
    }

    try {
      if (task === "describe") {
        const prompt =
          typeof question === "string" && question.trim()
            ? question.trim()
            : "What does this image show?";
        const response = await getClaude().messages.create({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          system: IMAGE_ANALYSIS_SYSTEM_PROMPT,
          output_config: { effort: "medium" },
          messages: [
            { role: "user", content: [image, { type: "text", text: prompt.slice(0, 4000) }] },
          ],
        });
        return res.json({ text: textOf(response) });
      }

      const isTruthTable = task === "truth-table";
      const response = await getClaude().messages.create({
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        output_config: {
          effort: "medium",
          format: isTruthTable ? TRUTH_TABLE_FORMAT : KMAP_FORMAT,
        },
        messages: [
          {
            role: "user",
            content: [
              image,
              {
                type: "text",
                text: isTruthTable
                  ? "Transcribe the truth table in this image. Read every row; use 0 and 1 for the values."
                  : "Transcribe the Karnaugh map in this image: its variables, size and every cell value (0 or 1). Treat don't-care cells as 0.",
              },
            ],
          },
        ],
      });

      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
        return res.status(422).json({ error: "Could not read the image." });
      }
      return res.json({ result: JSON.parse(textOf(response)) });
    } catch (error) {
      Logger.error("Vision request failed:", error);
      if (error instanceof SyntaxError) {
        return res.status(422).json({ error: "Could not read the image." });
      }
      const { status, message } = describeClaudeError(error);
      return res.status(status).json({ error: message });
    }
  }
);

router.post("/dev/agent-trace", async (req, res) => {
  if (process.env.LOGICDRAWER_DEV !== "true") {
    return res.status(404).json({ error: "Not found" });
  }

  try {
    const trace = req.body;
    if (!trace || typeof trace !== "object") {
      return res.status(400).json({ error: "Invalid trace payload" });
    }

    const projectRoot = __dirname.includes("dist")
      ? path.resolve(__dirname, "../../..")
      : path.resolve(__dirname, "../..");
    const tracesDir = path.join(projectRoot, "agent-traces");
    if (!fs.existsSync(tracesDir)) {
      fs.mkdirSync(tracesDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `agent-trace-${timestamp}.json`;
    fs.writeFileSync(path.join(tracesDir, filename), JSON.stringify(trace, null, 2), "utf-8");

    Logger.log(`[DevTrace] Saved Agent trace: ${filename}`);
    return res.json({ saved: filename });
  } catch (error) {
    Logger.error("[DevTrace] Failed to save trace:", error);
    return res.status(500).json({ error: "Failed to save trace" });
  }
});

export default router;
