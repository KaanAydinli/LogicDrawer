import { Tool, ToolContext } from "./Tool";
import { VerilogCircuitConverter } from "../../models/utils/VerilogCircuitConverter";
import { apiBaseUrl } from "../../services/apiConfig";
import { Logger } from "../../utils/logger";

export class VerilogImportTool implements Tool {
  async execute(context: ToolContext): Promise<string> {
    try {
      let code = typeof context.verilogCode === "string" ? context.verilogCode : "";

      if (!code.trim()) {
        // The model asked for a circuit without writing the code; have the server write it.
        const response = await fetch(`${apiBaseUrl}/api/generate/verilog`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ description: context.message }),
        });
        if (!response.ok) {
          throw new Error(`Server error: ${response.status}`);
        }
        const data = await response.json();
        code = data.code || "";
      }

      code = this.extractModule(code) ?? code;
      if (!code.includes("module")) {
        return "Error: no Verilog module was produced, so nothing was imported.";
      }

      const converter = new VerilogCircuitConverter(context.circuitBoard);
      const success = converter.importVerilogCode(code);

      if (success) {
        return `Imported the circuit from this Verilog:\n${code}`;
      }
      return `Error: the Verilog could not be converted to a circuit (syntax error or an unsupported construct):\n${code}`;
    } catch (error) {
      Logger.error("Error in VerilogImportTool:", error);
      return `Error: ${error instanceof Error ? error.message : error}`;
    }
  }

  private extractModule(prompt: string): string | null {
    const cleanedPrompt = prompt.replace(/`/g, "");

    const moduleStartIndex = cleanedPrompt.indexOf("module");
    if (moduleStartIndex === -1) return null;

    const endModuleIndex = cleanedPrompt.lastIndexOf("endmodule") + "endmodule".length;
    if (endModuleIndex === -1 + "endmodule".length) return null;

    return cleanedPrompt.substring(moduleStartIndex, endModuleIndex);
  }
}
