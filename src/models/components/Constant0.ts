import { Component, Point } from "../Component";
import { drawCenteredText, monoFont } from "../../ui/canvasText";

export class Constant0 extends Component {
  state: boolean;

  constructor(position: Point) {
    super("constant0", position);
    this.state = false;

    this.outputs.push({
      id: `${this.id}-output-0`,
      type: "output",
      position: {
        x: this.position.x + this.size.width + 16,
        y: this.position.y + Math.round(this.size.height / 2 / 16) * 16,
      },
      bitWidth: 1,
      value: this.state,
      isConnected: false,
      component: this,
    });
  }

  move(position: Point): void {
    super.move(position);
    if (this.outputs.length > 0) {
      this.outputs[0].position = {
        x: this.position.x + this.size.width + 16,
        y: this.position.y + Math.round(this.size.height / 2 / 16) * 16,
      };
    }
  }

  evaluate(): void {
    this.outputs[0].value = this.state;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = this.selected ? "#0B6E4F" : "#cdcfd0";
    ctx.lineWidth = 2;
    ctx.fillStyle = this.selected ? "rgba(80, 200, 120, 0.1)" : "rgba(53, 53, 53, 0.8)";

    const x = this.position.x;
    const y = this.position.y;
    const width = this.size.width;
    const height = this.size.height;

    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = monoFont(36, 500);
    drawCenteredText(ctx, "0", x + width / 2, y + height / 2);

    const outputPort = this.outputs[0];
    ctx.beginPath();
    ctx.arc(outputPort.position.x, outputPort.position.y, 5, 0, Math.PI * 2);

    ctx.fillStyle = "#666666";
    ctx.fill();

    ctx.strokeStyle = "#cdcfd0";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(outputPort.position.x, outputPort.position.y);
    ctx.lineTo(this.position.x + this.size.width, outputPort.position.y);
    ctx.stroke();
  }
}
