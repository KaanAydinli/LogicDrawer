import { CircuitBoard } from "../CircuitBoard";
import { Component } from "../Component";
import { LogicGate } from "../LogicGate";
import { Wire } from "../Wire";

const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class GatePanel {
  private panelElement: HTMLElement;
  private selectedComponent: Component | null = null;
  private selectedWire: Wire | null = null;
  private circuitBoard: CircuitBoard;
  private onPropertiesChanged: () => void;

  constructor(circuit: CircuitBoard, containerId: string, onPropertiesChanged: () => void) {
    this.panelElement = document.getElementById(containerId) || document.createElement("div");
    this.onPropertiesChanged = onPropertiesChanged;
    this.circuitBoard = circuit;

    this.panelElement.style.display = "none";

    this.panelElement.addEventListener("mousedown", e => {
      e.stopPropagation();
    });
  }

  // Update to accept a wire
  public show(element: Component | Wire): void {
    if (element instanceof Component) {
      this.selectedComponent = element;
      this.selectedWire = null;
    } else if (element instanceof Wire) {
      this.selectedWire = element;
      this.selectedComponent = null;
    }

    this.panelElement.style.display = "block";
    this.render();
  }

  public hide(): void {
    this.selectedComponent = null;
    this.selectedWire = null;
    this.panelElement.style.display = "none";
  }

  private hideUIOnly(): void {
    this.panelElement.style.display = "none";
  }

  private render(): void {
    if (!this.selectedComponent && !this.selectedWire) return;

    if (this.selectedComponent) {
      this.renderComponentProperties();
    } else if (this.selectedWire) {
      this.renderWireProperties();
    }
  }

  private renderComponentProperties(): void {
    if (!this.selectedComponent) return;

    const componentTypeName = this.getComponentDisplayName(this.selectedComponent.type);
    const isLogicGate = this.selectedComponent instanceof LogicGate;
    const isLed = this.selectedComponent.type === "led";

    const component = this.selectedComponent;
    let htmlContent = `
      <div class="component-properties-container">
        <div class="component-properties-header">
          <h3>${componentTypeName}</h3>
          <button id="close-panel" class="icon-button close-btn" aria-label="Close">${CLOSE_ICON}</button>
        </div>
        <div class="properties-body">`;

    if (
      component.type !== "toggle" &&
      component.type !== "button" &&
      component.type !== "light-bulb" &&
      component.type !== "text"
    ) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">Bit width</span>
            <div class="property-control">
              <button id="decrease-bit-width" class="control-btn" aria-label="Decrease bit width" ${component.defaultBitWidth <= 1 ? "disabled" : ""}>−</button>
              <span id="bit-width-value" class="value-field">${component.defaultBitWidth}</span>
              <button id="increase-bit-width" class="control-btn" aria-label="Increase bit width" ${component.defaultBitWidth >= 64 ? "disabled" : ""}>+</button>
            </div>
          </div>`;
    }

    if (isLogicGate) {
      const minInputs = component.getMinInputCount();
      const maxInputs = component.getMaxInputCount();

      htmlContent += `
          <div class="property-group">
            <span class="property-label">Inputs</span>
            <div class="property-control">
              <button id="decrease-input-count" class="control-btn" aria-label="Remove an input" ${component.inputs.length <= minInputs ? "disabled" : ""}>−</button>
              <span id="input-count-value" class="value-field">${component.inputs.length}</span>
              <button id="increase-input-count" class="control-btn" aria-label="Add an input" ${component.inputs.length >= maxInputs ? "disabled" : ""}>+</button>
            </div>
          </div>`;
    }

    if (isLed) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">Per channel</span>
            <span class="property-value">${component.defaultBitWidth}-bit</span>
          </div>
          <div class="property-group">
            <span class="property-label">Colors</span>
            <span class="property-value">${Math.pow(2, component.defaultBitWidth * 3).toLocaleString()}</span>
          </div>`;
    }

    const customProps = component.getCustomProperties();
    for (const prop of customProps) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">${escapeHtml(String(prop.name))}</span>
            <span class="property-value">${escapeHtml(String(prop.value))}</span>
          </div>`;
    }

    htmlContent += `
        </div>
        <div class="properties-actions">
          ${isLogicGate ? `<button id="rotate-gate" class="btn">Rotate</button>` : ""}
          <button id="delete-component" class="btn btn-danger">Delete</button>
        </div>
      </div>`;

    this.panelElement.innerHTML = htmlContent;

    document.getElementById("close-panel")?.addEventListener("click", event => {
      event.stopPropagation();
      event.preventDefault();
      this.hideUIOnly();
    });

    document.getElementById("decrease-bit-width")?.addEventListener("click", event => {
      event.stopPropagation();
      if (this.selectedComponent) {
        this.selectedComponent.decreaseBitWidth();
        this.render();
        this.onPropertiesChanged();
      }
    });

    document.getElementById("increase-bit-width")?.addEventListener("click", event => {
      event.stopPropagation();
      if (this.selectedComponent) {
        this.selectedComponent.increaseBitWidth();
        this.render();
        this.onPropertiesChanged();
      }
    });

    document.getElementById("rotate-gate")?.addEventListener("click", event => {
      event.stopPropagation();
      if (this.selectedComponent && isLogicGate) {
        if (this.selectedComponent instanceof LogicGate) {
          this.selectedComponent.rotate(1);
          this.render();
          this.onPropertiesChanged();
        }
      }
    });

    if (isLogicGate) {
      document.getElementById("decrease-input-count")?.addEventListener("click", event => {
        event.stopPropagation();
        if (this.selectedComponent) {
          const portToRemove =
            this.selectedComponent.inputs[this.selectedComponent.inputs.length - 1];
          this.circuitBoard.removeWiresByPort(portToRemove);
          this.selectedComponent.decreaseInputCount();
          this.render();
          this.onPropertiesChanged();
        }
      });

      document.getElementById("increase-input-count")?.addEventListener("click", event => {
        event.stopPropagation();
        if (this.selectedComponent) {
          this.selectedComponent.increaseInputCount();
          this.render();
          this.onPropertiesChanged();
        }
      });
    }

    // Add event listener for delete button
    document.getElementById("delete-component")?.addEventListener("click", event => {
      event.stopPropagation();
      if (this.selectedComponent) {
        this.circuitBoard.deleteSelected();
        this.hide();
        this.onPropertiesChanged();
      }
    });
  }

  private renderWireProperties(): void {
    if (!this.selectedWire) return;

    let htmlContent = `
      <div class="component-properties-container">
        <div class="component-properties-header">
          <h3>Wire</h3>
          <button id="close-panel" class="icon-button close-btn" aria-label="Close">${CLOSE_ICON}</button>
        </div>
        <div class="properties-body">`;

    if (this.selectedWire.from) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">From</span>
            <span class="property-value">${this.getComponentDisplayName(this.selectedWire.from.component.type)}</span>
          </div>`;
    }

    if (this.selectedWire.to) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">To</span>
            <span class="property-value">${this.getComponentDisplayName(this.selectedWire.to.component.type)}</span>
          </div>`;
    }

    if (this.selectedWire.from?.bitWidth) {
      htmlContent += `
          <div class="property-group">
            <span class="property-label">Bit width</span>
            <span class="property-value">${this.selectedWire.from.bitWidth}</span>
          </div>`;
    }

    htmlContent += `
        </div>
        <div class="properties-actions">
          <button id="delete-wire" class="btn btn-danger">Delete wire</button>
        </div>
      </div>`;

    this.panelElement.innerHTML = htmlContent;

    // Add event listeners
    document.getElementById("close-panel")?.addEventListener("click", event => {
      event.stopPropagation();
      this.hideUIOnly();
    });

    document.getElementById("delete-wire")?.addEventListener("click", event => {
      event.stopPropagation();
      if (this.selectedWire) {
        this.circuitBoard.deleteSelected();
        this.hide();
        this.onPropertiesChanged();
      }
    });
  }

  private getComponentDisplayName(type: string): string {
    switch (type) {
      case "and":
        return "AND Gate";
      case "or":
        return "OR Gate";
      case "not":
        return "NOT Gate";
      case "nand":
        return "NAND Gate";
      case "nor":
        return "NOR Gate";
      case "xor":
        return "XOR Gate";
      case "xnor":
        return "XNOR Gate";
      case "buffer":
        return "Buffer";

      case "mux2":
        return "2:1 Multiplexer";
      case "mux4":
        return "4:1 Multiplexer";
      case "mux8":
        return "8:1 Multiplexer";

      case "decoder":
        return "Decoder";
      case "encoder":
        return "Encoder";

      case "halfadder":
        return "Half Adder";
      case "fulladder":
        return "Full Adder";

      case "button":
        return "Push Button";
      case "toggle":
        return "Toggle Switch";
      case "led":
        return "RGB LED";
      case "display":
        return "7-Segment Display";

      case "clock":
        return "Clock";
      case "custom":
        return "Custom Component";

      case "halfsubtractor":
        return "Half Subtractor";
      case "fullsubtractor":
        return "Full Subtractor";
      case "dlatch":
        return "D Latch";
      case "dflipflop":
        return "D Flip-Flop";
      case "constant0":
        return "Constant 0";
      case "constant1":
        return "Constant 1";
      case "light-bulb":
        return "Light Bulb";
      case "hex":
        return "Hex Digit";
      case "smartdisplay":
        return "Smart Display";
      case "multibit":
        return "Multi-bit Input";
      case "text":
        return "Text";
      case "state":
        return "State";

      default:
        return type.charAt(0).toUpperCase() + type.slice(1);
    }
  }

  public update(): void {
    if (this.selectedComponent) {
      this.render();
    }
  }
}
