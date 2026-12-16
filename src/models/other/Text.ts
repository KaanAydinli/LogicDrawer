import { Component, Point } from "../Component";
import { FONT_SANS, drawCenteredText, viewTransform } from "../../ui/canvasText";

const LINE_HEIGHT = 1.2;
const FRAME_PADDING = 5;

/** A text label. `position` is the center of the text, not its top-left corner. */
export class Text extends Component {
  private static readonly measureContext = document.createElement("canvas").getContext("2d")!;

  private text: string;
  private fontSize: number;
  private fontFamily: string;
  private color: string;
  private dragging = false;
  private dragOffset: Point = { x: 0, y: 0 };
  private isEditing = false;
  private editor: HTMLTextAreaElement | null = null;
  private onEditorClosed: (() => void) | null = null;
  private attachedTo: Component | null = null;
  private relativeOffset: Point = { x: 0, y: 0 };
  private snapDistance = 20;

  constructor(
    position: Point,
    text = "Label",
    fontSize = 16,
    fontFamily = FONT_SANS,
    color = "#e0e0e0"
  ) {
    super("text", position);
    this.text = text;
    this.fontSize = fontSize;
    this.fontFamily = fontFamily;
    this.color = color;

    this.updateSize();
  }
  detachFromComponent(): void {
    this.attachedTo = null;
  }
  attachToComponent(component: Component): void {
    this.attachedTo = component;
    this.syncAttachment();
  }

  /** Keep the current distance to the attached component, e.g. after the label was dragged. */
  syncAttachment(): void {
    if (!this.attachedTo) return;
    this.relativeOffset = {
      x: this.position.x - this.attachedTo.position.x,
      y: this.position.y - this.attachedTo.position.y,
    };
  }

  private get lines(): string[] {
    return this.text.trimEnd().split("\n");
  }

  private get font(): string {
    return `${this.fontSize}px ${this.fontFamily}`;
  }

  /** Fit the size to the text. `position` is the center of that box. */
  private updateSize(ctx = Text.measureContext): void {
    ctx.save();
    ctx.font = this.font;
    this.size = {
      width: Math.max(...this.lines.map(line => ctx.measureText(line).width)),
      height: this.lines.length * this.fontSize * LINE_HEIGHT,
    };
    ctx.restore();
  }

  evaluate(): void {}

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.isEditing) return;

    // Measured on every draw: the webfont may load after the text was created.
    this.updateSize(ctx);

    ctx.save();
    ctx.font = this.font;
    ctx.fillStyle = this.color;

    const lineHeight = this.fontSize * LINE_HEIGHT;
    const firstLineY = this.position.y - this.size.height / 2 + lineHeight / 2;
    this.lines.forEach((line, index) => {
      drawCenteredText(ctx, line, this.position.x, firstLineY + index * lineHeight);
    });

    if (this.selected) {
      const box = this.getFrame();
      ctx.strokeStyle = "#e0e0e0";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    }

    ctx.restore();
  }

  getBoundingBox(): { x: number; y: number; width: number; height: number } {
    return {
      x: this.position.x - this.size.width / 2,
      y: this.position.y - this.size.height / 2,
      width: this.size.width,
      height: this.size.height,
    };
  }

  /** Bounding box plus padding: the selection outline and the clickable area. */
  private getFrame(): { x: number; y: number; width: number; height: number } {
    const box = this.getBoundingBox();
    return {
      x: box.x - FRAME_PADDING,
      y: box.y - FRAME_PADDING,
      width: box.width + FRAME_PADDING * 2,
      height: box.height + FRAME_PADDING * 2,
    };
  }

  containsPoint(point: Point): boolean {
    const frame = this.getFrame();
    return (
      point.x >= frame.x &&
      point.x <= frame.x + frame.width &&
      point.y >= frame.y &&
      point.y <= frame.y + frame.height
    );
  }

  /** `onDone` runs after the editor closes, so the caller can redraw. */
  onDoubleClick(point: Point, canvas: HTMLCanvasElement, onDone?: () => void): void {
    if (this.containsPoint(point) && !this.isEditing) {
      this.showEditor(canvas, onDone);
    }
  }

  private showEditor(canvas: HTMLCanvasElement, onDone?: () => void): void {
    const { scale, offsetX, offsetY } = viewTransform(canvas);
    const canvasRect = canvas.getBoundingClientRect();
    const editor = document.createElement("textarea");

    editor.value = this.text;
    editor.className = "canvas-inline-editor";
    Object.assign(editor.style, {
      position: "fixed",
      left: `${canvasRect.left + this.position.x * scale + offsetX}px`,
      top: `${canvasRect.top + this.position.y * scale + offsetY}px`,
      transform: "translate(-50%, -50%)",
      minHeight: "0",
      padding: "0",
      margin: "0",
      resize: "none",
      overflow: "hidden",
      whiteSpace: "pre",
      textAlign: "center",
      fontFamily: this.fontFamily,
      fontSize: `${this.fontSize * scale}px`,
      lineHeight: `${this.fontSize * LINE_HEIGHT * scale}px`,
      zIndex: "1000",
    });

    const fit = () => {
      const context = Text.measureContext;
      context.font = this.font;
      const lines = editor.value.split("\n");
      const width = Math.max(24, ...lines.map(line => context.measureText(line).width));
      // 2px for the border, the rest is room for the caret.
      editor.style.width = `${(width + FRAME_PADDING * 2) * scale + 2}px`;
      editor.style.height = `${lines.length * this.fontSize * LINE_HEIGHT * scale + 2}px`;
    };
    fit();

    editor.addEventListener("input", fit);
    editor.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        this.closeEditor(true);
      } else if (event.key === "Escape") {
        event.stopPropagation();
        this.closeEditor(false);
      }
    });
    editor.addEventListener("blur", () => this.closeEditor(true));

    document.body.appendChild(editor);
    this.editor = editor;
    this.onEditorClosed = onDone ?? null;
    this.isEditing = true;

    editor.select();
    editor.focus();
  }

  private closeEditor(save: boolean): void {
    const editor = this.editor;
    if (!editor) return;

    // Cleared first: removing the textarea fires its blur handler.
    this.editor = null;
    this.isEditing = false;

    // An empty text would be invisible and impossible to select.
    if (save && editor.value.trim()) this.setText(editor.value.trimEnd());
    editor.remove();

    this.onEditorClosed?.();
    this.onEditorClosed = null;
  }

  startDrag(point: Point): void {
    if (this.isEditing) return;

    this.dragging = true;
    this.dragOffset = {
      x: this.position.x - point.x,
      y: this.position.y - point.y,
    };
  }

  setText(text: string): void {
    this.text = text;
    this.updateSize();
  }

  getText(): string {
    return this.text;
  }

  setFontSize(size: number): void {
    this.fontSize = size;
    this.updateSize();
  }

  setColor(color: string): void {
    this.color = color;
  }
  update(): void {
    if (this.attachedTo) {
      this.position = {
        x: this.attachedTo.position.x + this.relativeOffset.x,
        y: this.attachedTo.position.y + this.relativeOffset.y,
      };
    }
  }

  drag(point: Point): void {
    if (this.dragging && !this.isEditing) {
      this.position = {
        x: point.x + this.dragOffset.x,
        y: point.y + this.dragOffset.y,
      };

      if (this.attachedTo) {
        this.relativeOffset = {
          x: this.position.x - this.attachedTo.position.x,
          y: this.position.y - this.attachedTo.position.y,
        };
      }
    }
  }
  findAndAttachToNearestComponent(components: Component[]): boolean {
    if (this.isEditing) return false;

    let closestComponent: Component | null = null;
    let minDistance = Infinity;

    for (const component of components) {
      if (component === this || component.type === "text") continue;

      const distance = Math.sqrt(
        Math.pow(this.position.x - component.position.x, 2) +
          Math.pow(this.position.y - component.position.y, 2)
      );

      if (distance < minDistance && distance < this.snapDistance) {
        minDistance = distance;
        closestComponent = component;
      }
    }

    if (closestComponent) {
      this.attachToComponent(closestComponent);
      return true;
    }

    return false;
  }

  endDrag(components: Component[]): void {
    this.dragging = false;

    if (!this.attachedTo) {
      this.findAndAttachToNearestComponent(components);
    }
  }
  public setRelativeOffset(offset: Point): void {
    this.relativeOffset = offset;
    if (this.attachedTo) {
      this.position = {
        x: this.attachedTo.position.x + offset.x,
        y: this.attachedTo.position.y + offset.y,
      };
    }
  }
  getState(): any {
    const baseState = super.getState();
    return {
      ...baseState,
      text: this.text,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
      color: this.color,
      attachedToId: this.attachedTo ? this.attachedTo.id : null,
      relativeOffset: this.relativeOffset,
    };
  }

  setState(state: any): void {
    super.setState(state);

    if (state.text !== undefined) {
      this.text = state.text;
    }
    if (state.fontSize !== undefined) {
      this.fontSize = state.fontSize;
    }
    if (state.fontFamily !== undefined) {
      this.fontFamily = state.fontFamily;
    }
    if (state.color !== undefined) {
      this.color = state.color;
    }
    if (state.relativeOffset) {
      this.relativeOffset = state.relativeOffset;
    }
    this.updateSize();
  }
  cancelEditing(): void {
    this.closeEditor(false);
  }
}
