import { Point } from "../Component";
import { sansFont } from "../../ui/canvasText";
import { LogicGate } from "../LogicGate";
import { BitArray, bitsToNumber, numberToBits } from "../MultibitTypes";

export class HalfAdder extends LogicGate {
  constructor(position: Point) {
    super("halfadder", position, 2, 2);
  }

  evaluate(): void {
    const inputA = this.inputs[0];
    const inputB = this.inputs[1];

    const isMultiBit = inputA.bitWidth > 1 || inputB.bitWidth > 1;

    if (isMultiBit) {
      const valueA = Array.isArray(inputA.value)
        ? (inputA.value as BitArray)
        : [inputA.value as boolean];
      const valueB = Array.isArray(inputB.value)
        ? (inputB.value as BitArray)
        : [inputB.value as boolean];

      const numA = bitsToNumber(valueA);
      const numB = bitsToNumber(valueB);

      const totalSum = numA + numB;

      const maxWidth = Math.max(valueA.length, valueB.length);

      const maxValue = Math.pow(2, maxWidth) - 1;

      if (totalSum <= maxValue) {
        this.outputs[0].value = numberToBits(totalSum, maxWidth);
        this.outputs[1].value = numberToBits(0, maxWidth);
      } else {
        const sumPart = totalSum & maxValue;
        const carryPart = totalSum >> maxWidth;

        this.outputs[0].value = numberToBits(sumPart, maxWidth);
        this.outputs[1].value = numberToBits(carryPart, maxWidth);
      }
    } else {
      const sum = this.xor(inputA.value, inputB.value);
      const carryValue = this.and(inputA.value, inputB.value);

      this.outputs[0].value = sum;
      this.outputs[1].value = carryValue;
    }
  }

  xor(a: any, b: any) {
    return !!a !== !!b;
  }

  and(a: any, b: any) {
    return a && b;
  }

  drawGate(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = this.selected ? "#0B6E4F" : "#cdcfd0";
    ctx.lineWidth = 2;
    ctx.fillStyle = this.selected ? "rgba(80, 200, 120, 0.1)" : "rgba(53, 53, 53, 0.8)";

    const x = this.position.x;
    const y = this.position.y;
    const width = this.size.width;
    const height = this.size.height;

    ctx.beginPath();
    ctx.roundRect(this.position.x, this.position.y, this.size.width, this.size.height, 5);
    ctx.stroke();
    ctx.fill();

    ctx.fillStyle = "#cdcfd0";
    ctx.font = sansFont(12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Half", x + width / 2, y + height / 2);
    ctx.fillText("Adder", x + width / 2, y + (height * 2) / 3);

    ctx.font = sansFont(10);
    ctx.textAlign = "right";
    ctx.fillText("S", x + width - 4, y + 16);
    ctx.fillText("C", x + width - 4, y + 32);
  }
}
