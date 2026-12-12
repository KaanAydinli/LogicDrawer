import type Anthropic from "@anthropic-ai/sdk";
import { CircuitBoard } from "../models/CircuitBoard";
import {
  Tool,
  VerilogImportTool,
  CircuitDetectionTool,
  ImageAnalysisTool,
  TruthTableImageTool,
  KMapImageTool,
  AddComponentsTool,
  MoveComponentsTool,
  RemoveComponentsTool,
  ClearCircuitTool,
  ConnectComponentsTool,
  RemoveConnectionsTool,
  EditComponentStateTool,
  GetCircuitSummaryTool,
} from "./tools";
import { ImageUploader } from "./ImageUploader";
import { apiBaseUrl } from "../services/apiConfig";
import { Queue } from "../main";
import { Logger } from "../utils/logger";

/** Upper bound on model calls for one user message (each call may run several tools). */
const MAX_STEPS = 12;
/** Start a fresh conversation past this many messages; history is append-only until then. */
const MAX_CONVERSATION_MESSAGES = 120;

type StepStatus = "running" | "success" | "failure";

interface AgentStepResponse {
  content: Anthropic.ContentBlock[];
  stopReason: Anthropic.Message["stop_reason"];
}

/** Maps a tool name Claude calls to the browser tool that runs it and its extra arguments. */
const TOOL_BINDINGS: Record<
  string,
  { key: string; label: string; args?: (input: any) => Record<string, unknown> }
> = {
  import_verilog_circuit: {
    key: "VERILOG_IMPORT",
    label: "Importing Verilog",
    args: input => ({ message: input.description ?? "", verilogCode: input.verilogCode }),
  },
  detect_circuit_from_image: { key: "CIRCUIT_DETECTION", label: "Detecting circuit in image" },
  analyze_image_content: {
    key: "IMAGE_ANALYSIS",
    label: "Reading image",
    args: input => ({ message: input.question ?? "" }),
  },
  extract_truth_table: { key: "TRUTH_TABLE_IMAGE", label: "Reading truth table" },
  extract_kmap: { key: "KMAP_IMAGE", label: "Reading K-map" },
  add_components: {
    key: "ADD_COMPONENTS",
    label: "Adding components",
    args: input => ({ components: input.components }),
  },
  move_components: {
    key: "MOVE_COMPONENTS",
    label: "Moving components",
    args: input => ({ moves: input.moves }),
  },
  remove_components: {
    key: "REMOVE_COMPONENTS",
    label: "Removing components",
    args: input => ({ componentIds: input.componentIds }),
  },
  clear_circuit: { key: "CLEAR_CIRCUIT", label: "Clearing the canvas" },
  connect_components: {
    key: "CONNECT_COMPONENTS",
    label: "Connecting components",
    args: input => ({ connections: input.connections }),
  },
  remove_connections: {
    key: "REMOVE_CONNECTIONS",
    label: "Removing wires",
    args: input => ({ connections: input.connections }),
  },
  edit_component_state: {
    key: "EDIT_COMPONENT_STATE",
    label: "Configuring components",
    args: input => ({ edits: input.edits }),
  },
  get_circuit_summary: { key: "GET_CIRCUIT_SUMMARY", label: "Inspecting the circuit" },
};

function imageBlock(dataUrl: string): Anthropic.ImageBlockParam | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([\s\S]+)$/);
  if (!match) return null;
  return {
    type: "image",
    source: {
      type: "base64",
      media_type: match[1] as Anthropic.Base64ImageSource["media_type"],
      data: match[2],
    },
  };
}

export class AIAgent {
  private lastUploadedImage: string | null = null;
  private imageSentToModel = false;
  /** The conversation in Claude's message format, sent whole on every step. */
  private conversation: Anthropic.MessageParam[] = [];
  public tools: Map<string, Tool>;
  private circuitBoard: CircuitBoard;
  public queue: Queue;
  private imageUploader: ImageUploader;

  constructor(circuitBoard: CircuitBoard, queue: Queue, imageUploader: ImageUploader) {
    this.circuitBoard = circuitBoard;
    this.queue = queue;
    this.imageUploader = imageUploader;

    this.tools = new Map();
    this.registerTools();
  }

  private async saveAgentTrace(trace: object): Promise<void> {
    try {
      await fetch(`${apiBaseUrl}/api/dev/agent-trace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trace),
      });
    } catch (e) {
      Logger.error("Failed to save agent trace:", e);
    }
  }

  /**
   * Run the agent for one user message. The returned stream carries server-sent-event style
   * lines: { step } progress updates, { chunk } reply text, and a final { done }.
   */
  async processUserInputWithStreaming(message: string): Promise<ReadableStream<Uint8Array>> {
    const encoder = new TextEncoder();

    return new ReadableStream({
      start: async controller => {
        const send = (payload: object) =>
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        const step = (id: string, name: string, status: StepStatus) =>
          send({ step: { id, name, status } });
        const finish = (text: string) => {
          send({ chunk: text });
          send({ done: true });
          controller.close();
        };

        const isDev = import.meta.env.LOGICDRAWER_DEV === "true";
        const trace = {
          timestamp: new Date().toISOString(),
          request: message,
          steps: [] as object[],
          finalResponse: "",
        };

        try {
          if (this.conversation.length > MAX_CONVERSATION_MESSAGES) {
            this.conversation = [];
            this.imageSentToModel = false;
          }
          this.conversation.push({ role: "user", content: this.buildUserContent(message) });

          for (let stepIndex = 0; stepIndex < MAX_STEPS; stepIndex++) {
            const thinkingId = `step-${Date.now()}-think-${stepIndex}`;
            step(thinkingId, "Thinking", "running");

            const response = await this.requestStep();
            this.conversation.push({ role: "assistant", content: response.content });
            step(thinkingId, "Thinking", "success");

            const toolUses = response.content.filter(
              (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
            );

            if (response.stopReason !== "tool_use" || toolUses.length === 0) {
              const reply = this.replyText(response);
              trace.finalResponse = reply;
              if (isDev) void this.saveAgentTrace(trace);
              finish(reply);
              return;
            }

            // Run every tool call of this turn in order and answer them in one user message.
            const results: Anthropic.ToolResultBlockParam[] = [];
            for (const toolUse of toolUses) {
              const label = TOOL_BINDINGS[toolUse.name]?.label ?? toolUse.name;
              const toolId = `step-${Date.now()}-${toolUse.id}`;
              step(toolId, label, "running");
              const { output, ok } = await this.runTool(toolUse.name, toolUse.input);
              step(toolId, label, ok ? "success" : "failure");
              results.push({
                type: "tool_result",
                tool_use_id: toolUse.id,
                content: output,
                ...(ok ? {} : { is_error: true }),
              });
              trace.steps.push({ tool: toolUse.name, input: toolUse.input, output, ok });
            }
            this.conversation.push({ role: "user", content: results });
          }

          trace.finalResponse = "Step limit reached.";
          if (isDev) void this.saveAgentTrace(trace);
          finish(
            "I stopped after many steps without finishing. Check the canvas, then tell me what is still missing."
          );
        } catch (error) {
          Logger.error("Agent request failed:", error);
          finish(error instanceof Error ? error.message : String(error));
        }
      },
    });
  }

  /** The new user turn: text, plus the uploaded image the first time it is used. */
  private buildUserContent(message: string): Anthropic.ContentBlockParam[] {
    const content: Anthropic.ContentBlockParam[] = [];
    if (this.lastUploadedImage && !this.imageSentToModel) {
      const block = imageBlock(this.lastUploadedImage);
      if (block) {
        content.push(block);
        this.imageSentToModel = true;
      }
    }
    content.push({ type: "text", text: message });
    return content;
  }

  private async requestStep(): Promise<AgentStepResponse> {
    const response = await fetch(`${apiBaseUrl}/api/agent/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ messages: this.conversation }),
    });

    if (!response.ok) {
      let detail: { error?: string; message?: string } = {};
      try {
        detail = await response.json();
      } catch {
        // Non-JSON error body; fall through to the generic message.
      }
      if (response.status === 429) {
        throw new Error(detail.message || detail.error || "Daily limit reached. Try again later.");
      }
      throw new Error(
        detail.error
          ? `${detail.error} (HTTP ${response.status})`
          : `The assistant is unavailable right now (HTTP ${response.status}).`
      );
    }

    return response.json();
  }

  private replyText(response: AgentStepResponse): string {
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map(block => block.text)
      .join("\n\n")
      .trim();

    if (response.stopReason === "refusal") {
      return text || "I can't help with that request.";
    }
    if (response.stopReason === "max_tokens") {
      return `${text}\n\n(The reply was cut off because it got too long.)`.trim();
    }
    return text || "Done.";
  }

  private async runTool(name: string, input: unknown): Promise<{ output: string; ok: boolean }> {
    const binding = TOOL_BINDINGS[name];
    const tool = binding ? this.tools.get(binding.key) : undefined;
    if (!binding || !tool) {
      return { output: `Unknown tool: ${name}`, ok: false };
    }

    const args = binding.args ? binding.args(input ?? {}) : {};
    try {
      const output = await tool.execute({
        message: "",
        image: this.lastUploadedImage,
        circuitBoard: this.circuitBoard,
        queue: this.queue,
        imageUploader: this.imageUploader,
        ...args,
      });
      return { output: output || "Done.", ok: true };
    } catch (error) {
      Logger.error(`Tool ${name} failed:`, error);
      return { output: `Error: ${error instanceof Error ? error.message : error}`, ok: false };
    }
  }

  private registerTools() {
    this.tools.set("VERILOG_IMPORT", new VerilogImportTool());
    this.tools.set("CIRCUIT_DETECTION", new CircuitDetectionTool());
    this.tools.set("IMAGE_ANALYSIS", new ImageAnalysisTool());
    this.tools.set("TRUTH_TABLE_IMAGE", new TruthTableImageTool());
    this.tools.set("KMAP_IMAGE", new KMapImageTool());
    this.tools.set("ADD_COMPONENTS", new AddComponentsTool());
    this.tools.set("MOVE_COMPONENTS", new MoveComponentsTool());
    this.tools.set("REMOVE_COMPONENTS", new RemoveComponentsTool());
    this.tools.set("CLEAR_CIRCUIT", new ClearCircuitTool());
    this.tools.set("CONNECT_COMPONENTS", new ConnectComponentsTool());
    this.tools.set("REMOVE_CONNECTIONS", new RemoveConnectionsTool());
    this.tools.set("EDIT_COMPONENT_STATE", new EditComponentStateTool());
    this.tools.set("GET_CIRCUIT_SUMMARY", new GetCircuitSummaryTool());
  }

  /** Attach an image to the next message; a new image replaces the previous one. */
  setCurrentImage(imageData: string) {
    this.lastUploadedImage = imageData;
    this.imageSentToModel = false;
    return this;
  }

  getCurrentImage(): string | null {
    return this.lastUploadedImage;
  }

  clearCurrentImage() {
    this.lastUploadedImage = null;
    this.imageSentToModel = false;
    return this;
  }

  /** Forget the conversation (the canvas is not touched). */
  resetConversation() {
    this.conversation = [];
    this.imageSentToModel = false;
  }

  async checkRateLimitStatus(): Promise<{
    authenticated: boolean;
    unlimited: boolean;
    remaining?: number;
    resetTime?: string;
    message: string;
  }> {
    try {
      const response = await fetch(`${apiBaseUrl}/api/rate-limit-status`, {
        method: "GET",
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Failed to check rate limit status: ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      Logger.error("Error checking rate limit status:", error);
      return { authenticated: false, unlimited: false, message: "" };
    }
  }
}
