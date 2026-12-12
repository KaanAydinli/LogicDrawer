import { Component, Point } from "../Component";
import { drawCenteredText, monoFont, sansFont } from "../../ui/canvasText";
import { BitArray, bitsToNumber } from "../MultibitTypes";

const SHORT_LABELS: Record<string, string> = {
  auto: "AUTO",
  binary: "BIN",
  decimal: "DEC",
  hex: "HEX",
};

function shortLabel(name: string): string {
  return SHORT_LABELS[name] ?? name.toUpperCase();
}

export class SmartDisplay extends Component {
  private bits: BitArray;
  private bitWidth: number;
  private displayMode: "auto" | "binary" | "decimal" | "hex" = "auto";
  private value = 0;

  constructor(position: Point, bitWidth = 4) {
    super("smartdisplay", position, { width: 128, height: 80 + bitWidth * 32 });

    this.isMultiBit = true;
    this.bitWidth = Math.max(1, Math.min(16, bitWidth));
    this.bits = Array(this.bitWidth).fill(false);

    for (let i = 0; i < this.bitWidth; i++) {
      this.inputs.push({
        id: `${this.id}-input-${i}`,
        type: "input",
        position: {
          x: this.position.x - 16,
          y: this.position.y + 32 + i * 32,
        },
        value: false,
        bitWidth: 1,
        isConnected: false,
        component: this,
      });
    }

    this.outputs.push({
      id: `${this.id}-output`,
      type: "output",
      position: {
        x: this.position.x + this.size.width + 16,
        y: this.position.y + this.size.height / 2,
      },
      value: [...this.bits],
      bitWidth: this.bitWidth,
      isConnected: false,
      component: this,
    });
  }

  evaluate(): void {
    for (let i = 0; i < this.bitWidth; i++) {
      this.bits[i] = this.inputs[i].value as boolean;
    }

    this.value = bitsToNumber(this.bits);

    this.outputs[0].value = [...this.bits];
  }

  getDisplayValue(): { value: string; format: string } {
    if (this.displayMode === "auto") {
      if (this.value <= 9) {
        return { value: this.value.toString(), format: "decimal" };
      } else if (this.bits.filter(bit => bit).length <= 2) {
        return { value: this.getBinaryString(), format: "binary" };
      } else {
        return { value: this.value.toString(16).toUpperCase(), format: "hex" };
      }
    } else if (this.displayMode === "binary") {
      return { value: this.getBinaryString(), format: "binary" };
    } else if (this.displayMode === "decimal") {
      return { value: this.value.toString(), format: "decimal" };
    } else {
      return { value: this.value.toString(16).toUpperCase(), format: "hex" };
    }
  }

  getBinaryString(): string {
    return this.bits.map(b => (b ? "1" : "0")).join("");
  }

  cycleDisplayMode(): void {
    if (this.displayMode === "auto") this.displayMode = "binary";
    else if (this.displayMode === "binary") this.displayMode = "decimal";
    else if (this.displayMode === "decimal") this.displayMode = "hex";
    else this.displayMode = "auto";
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = this.selected ? "#0B6E4F" : "#cdcfd0";
    ctx.lineWidth = 2;
    ctx.fillStyle = this.selected ? "rgba(80, 200, 120, 0.1)" : "rgba(53, 53, 53, 0.8)";

    ctx.beginPath();
    ctx.roundRect(this.position.x, this.position.y, this.size.width, this.size.height, 5);
    ctx.fill();
    ctx.stroke();

    const x = this.position.x;
    const width = this.size.width;
    const footerY = this.position.y + this.size.height - 10;

    // Bit rows line up with the input ports (32 px apart, starting 32 px from the top).
    for (let i = 0; i < this.bitWidth; i++) {
      const input = this.inputs[i];
      const rowY = input.position.y;

      ctx.lineWidth = 1;
      ctx.fillStyle = this.bits[i] ? "rgba(80, 200, 120, 0.6)" : "rgba(60, 60, 60, 0.8)";
      ctx.beginPath();
      ctx.roundRect(x + 12, rowY - 11, width - 24, 22, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#c8c8c8";
      ctx.font = monoFont(10);
      drawCenteredText(ctx, `${i}`, x + 21, rowY, undefined, "left");

      ctx.fillStyle = "#ffffff";
      ctx.font = monoFont(13, 600);
      drawCenteredText(ctx, this.bits[i] ? "1" : "0", x + width - 21, rowY, undefined, "right");

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(input.position.x, input.position.y);
      ctx.lineTo(x, input.position.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(input.position.x, input.position.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = input.value ? "#50C878" : "#353535";
      ctx.fill();
      ctx.stroke();
    }

    // Value readout between the last bit row and the footer.
    const { value, format } = this.getDisplayValue();
    const lastRowBottom = this.position.y + 32 * this.bitWidth + 12;
    const valueY = (lastRowBottom + footerY - 10) / 2;

    ctx.fillStyle = "#ffffff";
    ctx.font = monoFont(value.length > 10 ? 14 : value.length > 6 ? 18 : 22, 500);
    drawCenteredText(ctx, value, x + width / 2, valueY, width - 16);

    ctx.fillStyle = "#50C878";
    ctx.font = sansFont(10, 600);
    drawCenteredText(ctx, shortLabel(format), x + 10, footerY, undefined, "left");

    ctx.fillStyle = "#8f8f8f";
    ctx.font = sansFont(10);
    drawCenteredText(
      ctx,
      shortLabel(this.displayMode),
      x + width - 10,
      footerY,
      undefined,
      "right"
    );

    const outputPort = this.outputs[0];
    ctx.beginPath();
    ctx.arc(outputPort.position.x, outputPort.position.y, 5, 0, Math.PI * 2);

    const hasActiveBit = this.bits.some(bit => bit);
    ctx.fillStyle = hasActiveBit ? "#50C878" : "#353535";
    ctx.fill();
    ctx.strokeStyle = "#cdcfd0";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(this.position.x + this.size.width, outputPort.position.y);
    ctx.lineTo(outputPort.position.x, outputPort.position.y);
    ctx.stroke();

    const buttonX = this.position.x + this.size.width / 2;
    const buttonY = this.position.y + this.size.height - 10;

    ctx.beginPath();
    ctx.arc(buttonX, buttonY, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#555555";
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = sansFont(10, 600);
    drawCenteredText(ctx, "M", buttonX, buttonY);
  }

  onClick(point: Point): void {
    const buttonX = this.position.x + this.size.width / 2;
    const buttonY = this.position.y + this.size.height - 10;
    const buttonRadius = 10;

    if (
      Math.sqrt(Math.pow(point.x - buttonX, 2) + Math.pow(point.y - buttonY, 2)) <= buttonRadius
    ) {
      this.cycleDisplayMode();
      return;
    }

    const bitStartY = this.position.y + 60;
    for (let i = 0; i < this.bitWidth; i++) {
      const y = bitStartY + i * 20;
      if (
        point.y >= y &&
        point.y <= y + 16 &&
        point.x >= this.position.x + 20 &&
        point.x <= this.position.x + this.size.width - 40
      ) {
        this.bits[i] = !this.bits[i];
        this.value = bitsToNumber(this.bits);
        this.outputs[0].value = [...this.bits];
        return;
      }
    }
  }

  getState(): any {
    const state = super.getState();
    return {
      ...state,
      bitWidth: this.bitWidth,
      bits: [...this.bits],
      displayMode: this.displayMode,
      value: this.value,
    };
  }

  setState(state: any): void {
    super.setState(state);

    if (state.bitWidth !== undefined) {
      this.bitWidth = state.bitWidth;
    }

    if (state.bits && Array.isArray(state.bits)) {
      this.bits = [...state.bits];
      while (this.bits.length < this.bitWidth) {
        this.bits.push(false);
      }
      this.bits = this.bits.slice(0, this.bitWidth);
    }

    if (state.displayMode !== undefined) {
      this.displayMode = state.displayMode;
    }

    if (state.value !== undefined) {
      this.value = state.value;
    }

    if (this.outputs.length > 0) {
      this.outputs[0].value = [...this.bits];
      this.outputs[0].bitWidth = this.bitWidth;
    }
  }
}
