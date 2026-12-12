import { Tool, ToolContext } from "./Tool";
import { apiBaseUrl } from "../../services/apiConfig";
import { Logger } from "../../utils/logger";

// General questions about the uploaded image (no circuit is created)
export class ImageAnalysisTool implements Tool {
  async execute(context: ToolContext): Promise<string> {
    try {
      if (!context.image) {
        return "I need an image to analyze. Please upload an image.";
      }

      const response = await fetch(`${apiBaseUrl}/api/generate/vision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          task: "describe",
          imageData: context.image,
          question: context.message,
        }),
      });

      if (!response.ok) {
        Logger.error("Image analysis failed:", response.status);
        try {
          const errorData = await response.json();
          Logger.error("Error details:", errorData);
        } catch (e) {
          Logger.error("Could not parse error response");
        }
        throw new Error(`Server error: ${response.status}`);
      }

      const data = await response.json();
      return data.text || "I couldn't analyze the image. Please try again with a different image.";
    } catch (error) {
      Logger.error("Error in ImageAnalysisTool:", error);
      return "I'm having trouble analyzing this image right now. Please try again later.";
    }
  }
}
