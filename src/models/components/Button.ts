import { Component, Point } from "../Component";

export class Button extends Component {
  state: boolean;

  constructor(position: Point) {
    super("button", position);
    this.state = false;

    this.outputs.push({
      id: `${this.id}-output-0`,
      type: "output",
      position: {
        x: this.position.x + this.size.width + 16,
        y: this.position.y + Math.round(this.size.height / 2 / 16) * 16,
      },
      value: this.state,
      bitWidth: 1,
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
  setValue(value: boolean): void {
    this.state = value;
  }

  /** The round cap in the middle; only presses on it operate the button, the frame drags it. */
  isOnCap(point: Point): boolean {
    const capWidth = this.size.width * 0.7;
    const capHeight = this.size.height * 0.7;
    const left = this.position.x + (this.size.width - capWidth) / 2;
    const top = this.position.y + (this.size.height - capHeight) / 2;
    return (
      point.x >= left && point.x <= left + capWidth && point.y >= top && point.y <= top + capHeight
    );
  }

  onMouseDown(): void {
    this.state = true;
    this.evaluate();
  }

  onMouseUp(): void {
    this.state = false;
    this.evaluate();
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
    ctx.roundRect(x, y, width, height, 10);
    ctx.fill();
    ctx.stroke();

    const buttonWidth = width * 0.7;
    const buttonHeight = height * 0.7;
    const buttonX = x + (width - buttonWidth) / 2;
    const buttonY = y + (height - buttonHeight) / 2;

    ctx.fillStyle = this.state ? "#118b52" : "#666666";
    ctx.beginPath();

    const offsetY = this.state ? 2 : 0;
    ctx.roundRect(buttonX, buttonY + offsetY, buttonWidth, buttonHeight, 20);
    ctx.fill();
    ctx.stroke();

    const outputPort = this.outputs[0];
    ctx.beginPath();
    ctx.arc(outputPort.position.x, outputPort.position.y, 5, 0, Math.PI * 2);

    ctx.fillStyle = outputPort.value ? "#50C878" : "#353535";
    ctx.fill();

    ctx.strokeStyle = "#cdcfd0";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(outputPort.position.x, outputPort.position.y);
    ctx.lineTo(this.position.x + this.size.width, outputPort.position.y);
    ctx.stroke();
  }
}
