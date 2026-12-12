declare global {
  interface Window {
    circuitBoard: CircuitBoard;
    converter: VerilogCircuitConverter;
  }
}

import { AIAgent } from "./ai/AIAgent";
import { notify } from "./ui/notify";
import { CircuitBoard } from "./models/CircuitBoard";
import { AndGate } from "./models/gates/AndGate";
import { OrGate } from "./models/gates/OrGate";
import { NotGate } from "./models/gates/NotGate";
import { ToggleSwitch } from "./models/components/ToggleSwitch";
import { LightBulb } from "./models/components/LightBulb";
import { Point } from "./models/Component";
import { XorGate } from "./models/gates/XorGate";
import { NorGate } from "./models/gates/NorGate";
import { XnorGate } from "./models/gates/XnorGate";
import { NandGate } from "./models/gates/NandGate";
import { Mux2 } from "./models/gates/Mux2";
import { Mux4 } from "./models/gates/Mux4";
import { Button } from "./models/components/Button";
import { VerilogCircuitConverter } from "./models/utils/VerilogCircuitConverter";
import { Constant1 } from "./models/components/Constant1";
import { Constant0 } from "./models/components/Constant0";
import { CircuitRepositoryController } from "./Repository/CircuitRepositoryController";
import { Clock } from "./models/components/Clock";
import { DLatch } from "./models/Sequential/DLatch";
import { DFlipFlop } from "./models/Sequential/DFlipFlop";
import { ImageUploader } from "./ai/ImageUploader";
import { Decoder } from "./models/gates/Decoder";
import { BufferGate } from "./models/gates/BufferGate";
import { HexDigit } from "./models/components/HexDigit";
import { Text } from "./models/other/Text";
import { State } from "./models/other/State";
import { HalfAdder } from "./models/gates/HalfAdder";
import { FullAdder } from "./models/gates/FullAdder";
import { HalfSubtractor } from "./models/gates/HalfSubtractor";
import { FullSubtractor } from "./models/gates/FullSubtractor";
import { Led } from "./models/components/Led";
import { apiBaseUrl } from "./services/apiConfig";
import { MultiBit } from "./models/components/MultiBit";
import { SmartDisplay } from "./models/components/SmartDisplay";
import { CircuitService } from "./services/CircuitService";
import { AuthService } from "./services/AuthService";
import { setupCanvasPolyfills } from "./utils/canvasPolyfills";
import { Logger } from "./utils/logger";
import { setupMenus } from "./ui/menus";
import { whenCanvasFontsReady } from "./ui/canvasText";
export class Queue {
  public items: { role: string; content: string }[] = [];

  enqueue(content: string, role: string) {
    this.items.push({ role, content });
  }

  dequeue() {
    return this.items.shift();
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  get messages(): { role: string; content: string }[] {
    return [...this.items];
  }
}

const queue = new Queue();

const circuitService = new CircuitService();
let converter;
let aiAgent: AIAgent;

let imageUploader: ImageUploader;

const fileUpload = document.getElementById("file-upload") as HTMLInputElement;
let spaceBarPressed = false;
let canvas: HTMLCanvasElement;
let circuitBoard: CircuitBoard;
const inputText = document.querySelector(".docName") as HTMLInputElement;
const storage = document.querySelector(".storage") as HTMLElement;
const settingsPanel = document.getElementById("settings-panel");
const sidebar = document.querySelector(".sidebar") as HTMLElement;
const sidebarClose = document.querySelector(".closeSide") as HTMLElement;
let repository: CircuitRepositoryController;
let minimap: HTMLCanvasElement;

const authService = AuthService.getInstance();

function escapeHtmlText(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function syncDocNames() {
  const docNameInputs = document.querySelectorAll(".docName") as NodeListOf<HTMLInputElement>;
  docNameInputs.forEach(input => {
    input.addEventListener("input", e => {
      const val = (e.target as HTMLInputElement).value;
      docNameInputs.forEach(el => {
        if (el !== e.target) el.value = val;
      });
    });
  });
}

async function initApp() {
  setupCanvasPolyfills();
  setUpLoginAndSignup();
  setMobile();
  syncDocNames();
  canvas = document.getElementById("circuit-canvas") as HTMLCanvasElement;
  minimap = document.getElementById("minicanvas") as HTMLCanvasElement;

  await authService.waitForInitialization();
  Logger.log("Auth initialization completed:", authService.isAuthenticated);

  initCircuitBoard();
  window.circuitBoard = circuitBoard;
  whenCanvasFontsReady().then(() => circuitBoard.draw());
  converter = new VerilogCircuitConverter(circuitBoard);
  window.converter = converter;

  document.querySelector(".screenshot")?.addEventListener("click", () => {
    circuitBoard.takeScreenshot();
  });

  repository = new CircuitRepositoryController(circuitService, converter, document.body);
  storage.addEventListener("click", () => {
    if (authService.isAuthenticated) {
      repository.open();
    } else {
      notify("Sign in to browse and save circuits.", "info");
    }
  });

  imageUploader = new ImageUploader(circuitBoard);

  setupComponentAddListeners();
  setupKeyboardShortcuts();
  setupZoomControls();

  setUpAI();
  setupSettings();
  setupDetectionModal();
  setTheme();

  sidebarClose.classList.add("close");

  window.addEventListener("resize", handleResize);

  sidebarClose.addEventListener("click", () => {
    if (sidebar.classList.contains("close")) {
      sidebar.classList.remove("close");
      sidebar.classList.add("open");
      sidebarClose.classList.remove("open");
      sidebarClose.classList.add("close");
    } else {
      sidebar.classList.remove("open");
      sidebar.classList.add("close");
      sidebarClose.classList.remove("close");
      sidebarClose.classList.add("open");
    }

    requestAnimationFrame(syncCanvasWithAnimation);
  });

  handleResize();
  syncCanvasWithAnimation();
  setFile();
  setTools();
  setupMenus();
  setupDialogEscape();

  async function verifyAuthToken() {
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/check`, {
        credentials: "include",
      });

      if (response.ok) {
        const data = await response.json();
        if (data.authenticated) {
          return true;
        }
      }

      return false;
    } catch (error) {
      Logger.error("Auth check error:", error);

      return false;
    }
  }

  verifyAuthToken().then(valid => {
    if (valid) {
      Logger.log("Authentication verified");
      loadSavedCircuits();
    } else {
      Logger.log("User not authenticated");
    }
  });
}

/** Escape closes whichever static dialog is open (detect, save, sign-in). */
function setupDialogEscape() {
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const saveModal = document.getElementById("save-circuit-modal");
    if (saveModal?.classList.contains("active")) {
      saveModal.classList.remove("active");
      saveModal.style.display = "none";
    }
    document.getElementById("detection-modal")?.classList.remove("active");
    document.getElementById("auth-modal")?.classList.remove("active");
  });
}

function syncCanvasWithAnimation() {
  const sidebarStyles = window.getComputedStyle(sidebar);
  const isTransitioning =
    sidebarStyles.transitionProperty !== "none" && sidebarStyles.transitionDuration !== "0s";

  handleResize();

  if (isTransitioning) {
    requestAnimationFrame(syncCanvasWithAnimation);
  } else {
    handleResize();
  }
}
function handleResize() {
  circuitBoard.resizeCanvas();
}
function extractVerilogFromPrompt(prompt: string): string | null {
  const cleanedPrompt = prompt.replace(/`/g, "");

  const moduleStartIndex = cleanedPrompt.indexOf("module");
  const endModuleIndex = cleanedPrompt.lastIndexOf("endmodule") + "endmodule".length;

  if (moduleStartIndex === -1 || endModuleIndex === -1 + "endmodule".length) {
    return null;
  }

  return cleanedPrompt.substring(moduleStartIndex, endModuleIndex);
}

function setupZoomControls() {
  let lastZoomTime = 0;
  const zoomCooldown = 20;
  let zoomAccumulator = 0;
  const zoomThreshold = 20;
  const maxZoomPerSecond = 20;
  let zoomCount = 0;
  let zoomResetTimer: number | null = null;

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    const now = Date.now();

    if (!zoomResetTimer) {
      zoomResetTimer = window.setTimeout(() => {
        zoomCount = 0;
        zoomResetTimer = null;
      }, 1000);
    }

    if (now - lastZoomTime < zoomCooldown || zoomCount >= maxZoomPerSecond) {
      return;
    }

    zoomAccumulator += Math.abs(event.deltaY);

    if (zoomAccumulator < zoomThreshold) {
      return;
    }

    zoomAccumulator = 0;
    lastZoomTime = now;
    zoomCount++;

    if (event.deltaY < 0) {
      circuitBoard.zoomIn(event.clientX, event.clientY);
    } else {
      circuitBoard.zoomOut(event.clientX, event.clientY);
    }
  });

  canvas.addEventListener("mousedown", event => {
    if (event.button === 1) {
      event.preventDefault();
      event.stopPropagation();

      const chatInput = document.getElementById("ai-chat-input") as HTMLTextAreaElement | null;
      if (chatInput && document.activeElement === chatInput) {
        chatInput.blur();
      }

      circuitBoard.isDraggingCanvas = true;
      circuitBoard.lastMouseX = event.clientX;
      circuitBoard.lastMouseY = event.clientY;
    } else if (event.button === 0 && spaceBarPressed) {
      event.preventDefault();
      circuitBoard.isDraggingCanvas = true;
      circuitBoard.lastMouseX = event.clientX;
      circuitBoard.lastMouseY = event.clientY;
    }
  });

  canvas.addEventListener("auxclick", event => {
    if (event.button === 1) {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  canvas.addEventListener("mousemove", event => {
    if (circuitBoard.isDraggingCanvas) {
      const deltaX = event.clientX - circuitBoard.lastMouseX;
      const deltaY = event.clientY - circuitBoard.lastMouseY;

      circuitBoard.panCanvas(deltaX, deltaY);

      circuitBoard.lastMouseX = event.clientX;
      circuitBoard.lastMouseY = event.clientY;
    }
  });

  canvas.addEventListener("mouseup", () => {
    circuitBoard.isDraggingCanvas = false;
  });

  window.addEventListener("mouseup", () => {
    circuitBoard.isDraggingCanvas = false;
  });

  canvas.addEventListener("mousedown", () => {
    settingsPanel?.classList.remove("active");
  });
  document.addEventListener("keydown", event => {
    if (event.key === " ") {
      spaceBarPressed = true;
    }
  });
  document.addEventListener("keyup", event => {
    if (event.key === " " || event.code === "Space") {
      spaceBarPressed = false;
    }
  });
}

function initCircuitBoard() {
  circuitBoard = new CircuitBoard(canvas, minimap);
  window.circuitBoard = circuitBoard;
  createExampleCircuit();
}

function setupComponentAddListeners() {
  const components = document.querySelectorAll(".component");
  let draggingType: string | null = null;
  let shadowElement: HTMLElement | null = null;

  components.forEach(component => {
    component.addEventListener("mousedown", ((event: Event) => {
      handleComponentDragStart(event as MouseEvent);
    }) as EventListener);

    component.addEventListener("touchstart", ((event: Event) => {
      handleComponentTouchStart(event as TouchEvent);
    }) as EventListener);
  });

  addMobileEventListeners();

  function handleComponentDragStart(event: MouseEvent) {
    event.preventDefault();

    const type = (event.currentTarget as HTMLElement).getAttribute("data-type");
    if (!type) return;

    draggingType = type;
    createShadowElement(event.clientX, event.clientY);

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }

  function addMobileEventListeners() {
    const mobileRightMenuBtn = document.getElementById("mobile-right-menu");
    const mobileMenu = document.getElementById("mobile-menu");
    const closeMenuBtn = document.getElementById("close-mobile-menu");

    if (mobileRightMenuBtn) {
      mobileRightMenuBtn.addEventListener("click", function () {
        if (mobileMenu!.classList.contains("open")) {
          mobileMenu!.classList.remove("open");
          document.body.classList.remove("menu-open");
          return;
        }
        mobileMenu!.classList.add("open");
        document.body.classList.add("menu-open");
      });
    }

    if (closeMenuBtn) {
      closeMenuBtn.addEventListener("click", function () {
        mobileMenu!.classList.remove("open");
        document.body.classList.remove("menu-open");
      });
    }

    const menuItemsWithSubmenu = document.querySelectorAll(".mobile-menu-item.has-submenu");
    menuItemsWithSubmenu.forEach(item => {
      item.addEventListener("click", function (this: HTMLElement, e: Event) {
        if (e.target && (e.target as Element).closest(".mobile-submenu")) return;

        this.classList.toggle("expanded");
      });
    });
  }
  function handleComponentTouchStart(event: TouchEvent) {
    cleanup();

    const touch = event.touches[0];
    const type = (event.currentTarget as HTMLElement).getAttribute("data-type");
    if (!type) return;

    draggingType = type;
    createShadowElement(touch.clientX, touch.clientY);

    document.addEventListener("touchmove", onTouchMove);
    document.addEventListener("touchend", onTouchEnd);
  }

  function createShadowElement(clientX: number, clientY: number) {
    shadowElement = document.createElement("div");
    shadowElement.className = "component-shadow";

    const componentElement = document.querySelector(`[data-type="${draggingType}"]`);
    const componentIcon = componentElement?.querySelector(".component-icon");
    if (componentIcon) {
      shadowElement.innerHTML = componentIcon.innerHTML;
    }

    shadowElement.style.position = "fixed";
    shadowElement.style.zIndex = "1000";
    shadowElement.style.opacity = "0.7";
    shadowElement.style.pointerEvents = "none";
    shadowElement.style.width = "40px";
    shadowElement.style.height = "40px";
    shadowElement.style.transform = "translate(-100%, -100%)";

    shadowElement.style.left = `${clientX}px`;
    shadowElement.style.top = `${clientY}px`;

    document.body.appendChild(shadowElement);
  }

  function onMouseMove(event: MouseEvent) {
    if (shadowElement) {
      shadowElement.style.left = `${event.clientX}px`;
      shadowElement.style.top = `${event.clientY}px`;
    }
  }

  function onTouchMove(event: TouchEvent) {
    if (shadowElement && event.touches.length > 0) {
      const touch = event.touches[0];
      shadowElement.style.left = `${touch.clientX}px`;
      shadowElement.style.top = `${touch.clientY}px`;
    }
  }

  function onMouseUp(event: MouseEvent) {
    handleDragEnd(event.clientX, event.clientY);
    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("mouseup", onMouseUp);
  }

  function onTouchEnd(event: TouchEvent) {
    const touch = event.changedTouches[0];
    handleDragEnd(touch.clientX, touch.clientY);
    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
  }

  function handleDragEnd(clientX: number, clientY: number) {
    if (!draggingType || !shadowElement) {
      cleanup();
      return;
    }

    const canvasRect = canvas.getBoundingClientRect();
    if (
      clientX >= canvasRect.left &&
      clientX <= canvasRect.right &&
      clientY >= canvasRect.top &&
      clientY <= canvasRect.bottom
    ) {
      const canvasX = clientX - canvasRect.left;
      const canvasY = clientY - canvasRect.top;

      const worldX = (canvasX - circuitBoard.offsetX) / circuitBoard.scale;
      const worldY = (canvasY - circuitBoard.offsetY) / circuitBoard.scale;

      addComponentByType(draggingType, {
        x: worldX,
        y: worldY,
      });
    }

    cleanup();
  }

  function cleanup() {
    if (shadowElement && shadowElement.parentNode) {
      shadowElement.parentNode.removeChild(shadowElement);
    }
    shadowElement = null;
    draggingType = null;
  }
}

function addComponentByType(type: string, position: Point) {
  let component;

  switch (type) {
    case "and":
      component = new AndGate(position);
      break;
    case "or":
      component = new OrGate(position);
      break;
    case "not":
      component = new NotGate(position);
      break;
    case "toggle":
      component = new ToggleSwitch(position);
      break;
    case "light-bulb":
      component = new LightBulb(position);
      break;
    case "xor":
      component = new XorGate(position);
      break;
    case "nor":
      component = new NorGate(position);
      break;
    case "xnor":
      component = new XnorGate(position);
      break;
    case "nand":
      component = new NandGate(position);
      break;
    case "mux2":
      component = new Mux2(position);
      break;
    case "mux4":
      component = new Mux4(position);
      break;
    case "button":
      component = new Button(position);
      break;
    case "constant1":
      component = new Constant1(position);
      break;
    case "constant0":
      component = new Constant0(position);
      break;
    case "clock":
      component = new Clock(position, circuitBoard);
      break;
    case "dlatch":
      component = new DLatch(position);
      break;
    case "dflipflop":
      component = new DFlipFlop(position);
      break;
    case "decoder":
      component = new Decoder(position);
      break;
    case "buffer":
      component = new BufferGate(position);
      break;
    case "hex":
      component = new HexDigit(position);
      break;
    case "text":
      component = new Text(position);
      break;
    case "state":
      component = new State(position);
      break;
    case "halfadder":
      component = new HalfAdder(position);
      break;
    case "fulladder":
      component = new FullAdder(position);
      break;
    case "halfsubtractor":
      component = new HalfSubtractor(position);
      break;
    case "fullsubtractor":
      component = new FullSubtractor(position);
      break;
    case "led":
      component = new Led(position);
      break;
    case "multibit":
      component = new MultiBit(position);
      break;
    case "smartdisplay":
      component = new SmartDisplay(position);
      break;
    default:
      return;
  }

  circuitBoard.addComponent(component);
}

function setupKeyboardShortcuts() {
  document.addEventListener("keydown", event => {
    switch (event.key) {
      case "s":
      case "S":
        if (event.ctrlKey) {
          event.preventDefault();

          if (!authService.isAuthenticated) {
            notify("You must be logged in to save circuits. Please sign in.");
            return;
          }

          let text = inputText.value;
          if (text === "") {
            text = "circuit";
          }

          showSaveModal(text);
        }
        break;
    }
  });
}

function setupMobileChatBehavior(): void {
  const aiChatInput = document.getElementById("ai-chat-input") as HTMLTextAreaElement;
  const aiChatContainer = document.getElementById("ai-chat-container") as HTMLDivElement;
  const aiChatMessages = document.getElementById("ai-chat-messages") as HTMLDivElement;
  const closeChat = document.getElementById("close-chat") as HTMLButtonElement;
  const bodyElement = document.body;

  aiChatInput.addEventListener("input", function () {
    this.style.height = "auto";
    const newHeight = Math.min(this.scrollHeight, 80);
    this.style.height = newHeight + "px";
  });

  aiChatInput.addEventListener("focus", () => {
    if (window.innerWidth <= 600) {
      bodyElement.classList.add("keyboard-active");

      setTimeout(() => {
        aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
      }, 100);
    }
  });

  aiChatInput.addEventListener("blur", () => {
    if (window.innerWidth <= 600) {
      setTimeout(() => {
        bodyElement.classList.remove("keyboard-active");

        setTimeout(() => {
          aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
        }, 100);
      }, 100);
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (window.innerWidth <= 600 && aiChatContainer.classList.contains("open")) {
        if (window.visualViewport!.height < window.innerHeight * 0.7) {
          bodyElement.classList.add("keyboard-active");

          if (document.activeElement === aiChatInput) {
            aiChatInput.scrollIntoView(false);
          }
        } else {
          bodyElement.classList.remove("keyboard-active");
        }
      }
    });
  }

  closeChat.addEventListener("click", () => {
    bodyElement.classList.remove("keyboard-active");
  });

  aiChatInput.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      document.getElementById("send-message")?.click();
    }
  });
}

async function setUpAI() {
  const aiLogo = document.querySelector(".aiLogo") as HTMLElement;
  const chatContainer = document.getElementById("ai-chat-container") as HTMLElement;
  const closeChat = document.getElementById("close-chat") as HTMLElement;
  const sendButton = document.getElementById("send-message") as HTMLElement;
  const chatInput = document.getElementById("ai-chat-input") as HTMLInputElement;
  const messagesContainer = document.getElementById("ai-chat-messages") as HTMLElement;

  aiAgent = new AIAgent(circuitBoard, queue as Queue, imageUploader);
  const userData: {
    authenticated: boolean;
    unlimited: boolean;
    remaining?: number;
    resetTime?: string;
    message: string;
  } = await aiAgent.checkRateLimitStatus();
  let messageText = `I can build circuits from a description, Verilog, a truth table or a K-map
    image, and explain how gates and sequential logic work. What are you working on?`;

  if (
    userData.remaining !== undefined &&
    userData.resetTime !== undefined &&
    userData.remaining == 0
  ) {
    messageText = `You have reached today's limit for guests. Create a free account for unlimited use.`;
  }
  const firstMessageDiv = document.createElement("div");
  firstMessageDiv.className = "ai-message";
  firstMessageDiv.innerHTML = `
      <div class="ai-avatar">AI</div>
      <div class="message-content">${messageText}</div>
    `;
  messagesContainer.appendChild(firstMessageDiv);

  let lastUploadedImage: string | null = null;

  aiLogo.addEventListener("click", function () {
    chatContainer.classList.toggle("open");

    if (aiLogo.classList.contains("active")) {
      aiLogo.classList.remove("active");
    } else {
      aiLogo.classList.add("active");
    }

    if (chatContainer.classList.contains("open")) {
      circuitBoard.selectedComponent = null;
      circuitBoard.selectedComponents = [];
      chatInput.focus();
    }
  });

  closeChat.addEventListener("click", function () {
    chatContainer.classList.remove("open");
    aiLogo.classList.remove("active");
  });
  async function sendMessage() {
    const message = chatInput.value.trim();
    if (message === "") return;

    addUserMessage(message);

    chatInput.value = "";
    chatInput.style.height = "auto";
    chatInput.style.cssText = "";
    chatInput.style.height = "24px";
    chatInput.scrollTop = 0;
    chatInput.blur();
    chatInput.focus();

    try {
      const messageDiv = document.createElement("div");
      messageDiv.className = "ai-message";
      messageDiv.innerHTML = `
      <div class="ai-avatar">AI</div>
      <div class="message-content">
        <div class="steps-container" id="steps-container"></div>
        <div id="streaming-message"></div>
      </div>
    `;
      messagesContainer.appendChild(messageDiv);

      const streamingMessageElement = messageDiv.querySelector("#streaming-message") as HTMLElement;
      let fullResponse = "";
      let displayedResponse = "";
      streamingMessageElement.innerHTML = '<span class="step-item">Thinking…</span>';
      const typeQueue = [] as string[];

      const typeInterval = setInterval(() => {
        if (typeQueue.length > 0) {
          const nextChar = typeQueue.shift();
          displayedResponse += nextChar;
          streamingMessageElement.innerHTML = escapeHTML(displayedResponse);
          scrollToBottom();
        }
      }, 10);

      const stream = await aiAgent.processUserInputWithStreaming(message);
      const reader = stream.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = new TextDecoder().decode(value);

        const lines = chunk.split("\n\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.substring(6));

              if (data.error) {
                clearInterval(typeInterval);
                streamingMessageElement.innerHTML = escapeHTML(data.error);
                break;
              }

              if (data.done) {
                const checkComplete = setInterval(() => {
                  if (typeQueue.length === 0) {
                    clearInterval(checkComplete);
                    clearInterval(typeInterval);

                    if (fullResponse.trim().length > 0) {
                      streamingMessageElement.innerHTML = formatAIResponse(fullResponse);
                      appendCopyButton(streamingMessageElement, fullResponse);
                    }

                    queue.enqueue(fullResponse, "AI");
                    saveToLocalStorage();
                  }
                }, 100);
                break;
              }

              if (data.step) {
                // Render step notification
                const stepsContainer = messageDiv.querySelector("#steps-container")!;
                renderStep(data.step, stepsContainer as HTMLElement);
              }

              if (data.chunk) {
                fullResponse += data.chunk;

                for (const char of data.chunk) {
                  typeQueue.push(char);
                }
              }
            } catch (e) {
              Logger.error("Error parsing SSE data:", e, line);
            }
          }
        }
      }
    } catch (error) {
      Logger.error("Error getting AI response:", error);
      addAIMessage("I'm having trouble processing your request right now. Please try again later.");
    }

    scrollToBottom();
  }

  sendButton.addEventListener("click", sendMessage);

  chatInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      sendMessage();
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      circuitBoard.selectedComponent = null;
      circuitBoard.selectedComponents = [];
    }
  });
  chatInput.addEventListener("input", function () {
    this.style.height = "auto";

    this.style.height = this.scrollHeight + "px";
  });

  fileUpload.addEventListener("change", function (event) {
    const target = event.target as HTMLInputElement | null;
    const file = target?.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      addAIMessage("Sorry, I can only process image files.");
      return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
      if (e.target && e.target.result) {
        if (typeof e.target.result === "string") {
          const imageSrc = e.target.result;

          lastUploadedImage = imageSrc;

          aiAgent.setCurrentImage(lastUploadedImage);

          addUserImageMessage(imageSrc);

          setTimeout(() => {
            addAIMessage(
              "Image received. Should I analyze it, detect a hand-drawn circuit, or build a circuit from a truth table or K-map in it?"
            );
          }, 1000);
        }
      }
    };
    reader.readAsDataURL(file);
  });

  function addUserMessage(text: string) {
    queue.enqueue(text, "User");

    circuitBoard.saveToLocalStorage();
    const messageDiv = document.createElement("div");
    messageDiv.className = "user-message";
    messageDiv.innerHTML = `
      <div class="message-content">${escapeHTML(text)}</div>
      
    `;
    messagesContainer.appendChild(messageDiv);
    scrollToBottom();
  }

  function addUserImageMessage(imageSrc: string) {
    const messageDiv = document.createElement("div");
    messageDiv.className = "user-message";
    messageDiv.innerHTML = `
      <div class="message-content">
        <div class="image-preview">
          <img src="${imageSrc}" alt="Uploaded image">
        </div>
      </div>
      
    `;
    messagesContainer.appendChild(messageDiv);
    scrollToBottom();
  }

  function addAIMessage(text: string) {
    const messageDiv = document.createElement("div");

    const code = extractVerilogFromPrompt(text);
    const aiText = text;

    if (code) {
      Logger.log("Verilog code detected:", code);
      const converter = new VerilogCircuitConverter(circuitBoard);
      const success = converter.importVerilogCode(code);
      if (success) {
        Logger.log("Verilog import successful!");
      } else {
        Logger.error("Verilog import failed!");
      }
    }
    queue.enqueue(aiText, "AI");

    saveToLocalStorage();

    messageDiv.className = "ai-message";
    messageDiv.innerHTML = `
    <div class="ai-avatar">AI</div>
    <div class="message-content">${formatAIResponse(aiText)}</div>
  `;

    const messageContent = messageDiv.querySelector(".message-content") as HTMLElement | null;
    if (messageContent) {
      appendCopyButton(messageContent, aiText);
    }

    messagesContainer.appendChild(messageDiv);
    scrollToBottom();
  }

  function scrollToBottom() {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function escapeHTML(text: string) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;")
      .replace(/\n/g, "<br>")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>");
  }

  function formatMathExpression(expression: string): string {
    return expression
      .replace(/\\text\{([^}]*)\}/g, "$1")
      .replace(/\\,/g, " ")
      .replace(/\\([A-Za-z]+)/g, " $1 ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatInlineText(text: string): string {
    const mathPattern = /\\\((.*?)\\\)/g;
    let output = "";
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = mathPattern.exec(text)) !== null) {
      output += escapeHTML(text.slice(lastIndex, match.index));
      const cleanedMath = formatMathExpression(match[1]);
      output += `<span class="ai-inline-math">${escapeHTML(cleanedMath)}</span>`;
      lastIndex = mathPattern.lastIndex;
    }

    output += escapeHTML(text.slice(lastIndex));

    return output
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>");
  }

  function formatAIResponse(text: string): string {
    const normalized = text
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!normalized) return "";

    const lines = normalized.split("\n");
    const html: string[] = ['<div class="ai-formatted">'];

    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        html.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        html.push("</ol>");
        inOl = false;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();

      if (!line) {
        closeLists();
        continue;
      }

      const bulletMatch = line.match(/^[-*]\s+(.+)/);
      if (bulletMatch) {
        if (inOl) {
          html.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          html.push("<ul>");
          inUl = true;
        }
        html.push(`<li>${formatInlineText(bulletMatch[1])}</li>`);
        continue;
      }

      const orderedMatch = line.match(/^\d+\.\s+(.+)/);
      if (orderedMatch) {
        if (inUl) {
          html.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          html.push("<ol>");
          inOl = true;
        }
        html.push(`<li>${formatInlineText(orderedMatch[1])}</li>`);
        continue;
      }

      closeLists();
      html.push(`<p>${formatInlineText(line)}</p>`);
    }

    closeLists();
    html.push("</div>");

    return html.join("");
  }

  async function copyTextToClipboard(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const tempTextarea = document.createElement("textarea");
      tempTextarea.value = text;
      tempTextarea.style.position = "fixed";
      tempTextarea.style.opacity = "0";
      document.body.appendChild(tempTextarea);
      tempTextarea.focus();
      tempTextarea.select();
      document.execCommand("copy");
      document.body.removeChild(tempTextarea);
    }
  }

  function appendCopyButton(container: HTMLElement, text: string): void {
    const existingButton = container.querySelector(".copy-ai-answer-btn");
    if (existingButton) return;

    const button = document.createElement("button");
    button.className = "copy-ai-answer-btn";
    button.type = "button";
    button.textContent = "Copy";
    button.addEventListener("click", async event => {
      event.stopPropagation();
      await copyTextToClipboard(text);
      button.textContent = "Copied";
      window.setTimeout(() => {
        button.textContent = "Copy";
      }, 1200);
    });

    container.appendChild(button);
  }

  function renderStep(step: { id: string; name: string; status: string }, container: HTMLElement) {
    let stepEl = container.querySelector(`#${step.id}`) as HTMLElement;

    if (!stepEl) {
      stepEl = document.createElement("div");
      stepEl.id = step.id;
      stepEl.className = `step-item step-${step.status}`;
      container.appendChild(stepEl);
    } else {
      stepEl.className = `step-item step-${step.status}`;
    }

    const icon = step.status === "success" ? "✓" : step.status === "failure" ? "✗" : "●";
    stepEl.innerHTML = `<span class="step-icon">${icon}</span><span class="step-name">${step.name}</span>`;

    scrollToBottom();
  }
}

async function createExampleCircuit() {
  // const docNameContainer = document.querySelector(".docNameContainer");
  // if (docNameContainer && window.getComputedStyle(docNameContainer).display !== "none") {
  //   const switch1 = new ToggleSwitch({ x: 300, y: 200 });
  //   const switch2 = new ToggleSwitch({ x: 300, y: 300 });

  //   const andGate = new AndGate({ x: 500, y: 250 });

  //   const wire1 = new Wire(switch1.outputs[0], true);
  //   wire1.connect(andGate.inputs[0]);
  //   circuitBoard.addWire(wire1);

  //   const wire2 = new Wire(switch2.outputs[0], true);
  //   wire2.connect(andGate.inputs[1]);
  //   circuitBoard.addWire(wire2);

  //   const lightBulb = new Led({ x: 700, y: 250 });

  //   const wire3 = new Wire(andGate.outputs[0], true);
  //   wire3.connect(lightBulb.inputs[0]);
  //   circuitBoard.addWire(wire3);

  //   circuitBoard.addComponent(switch1);
  //   circuitBoard.addComponent(switch2);
  //   circuitBoard.addComponent(andGate);
  //   circuitBoard.addComponent(lightBulb);
  // } else {
  //   const switch1 = new ToggleSwitch({ x: 0, y: 150 });
  //   const switch2 = new ToggleSwitch({ x: 130, y: 150 });

  //   const andGate = new AndGate({ x: 100, y: 350 });
  //   andGate.rotate(1);

  //   const wire1 = new Wire(switch1.outputs[0], true);
  //   wire1.connect(andGate.inputs[0]);
  //   circuitBoard.addWire(wire1);

  //   const wire2 = new Wire(switch2.outputs[0], true);
  //   wire2.connect(andGate.inputs[1]);
  //   circuitBoard.addWire(wire2);

  //   const lightBulb = new LightBulb({ x: 100, y: 450 });

  //   const wire3 = new Wire(andGate.outputs[0], true);
  //   wire3.connect(lightBulb.inputs[0]);
  //   circuitBoard.addWire(wire3);

  //   circuitBoard.addComponent(switch1);
  //   circuitBoard.addComponent(switch2);
  //   circuitBoard.addComponent(andGate);
  //   circuitBoard.addComponent(lightBulb);
  // }

  const starterCircuitStateKey = "starterCircuitState";
  const starterCircuitState = localStorage.getItem(starterCircuitStateKey);

  if (starterCircuitState === "loaded" || starterCircuitState === "dismissed") {
    return;
  }

  try {
    const response = await fetch("../Counter.json");
    const jsonString = await response.text();
    circuitBoard.importCircuit(jsonString);
    circuitBoard.draw();
    localStorage.setItem(starterCircuitStateKey, "loaded");
  } catch (error) {
    Logger.error("Failed to load starter circuit:", error);
  }
}

function clearCircuitAndDismissStarterCircuit() {
  localStorage.setItem("starterCircuitState", "dismissed");
  circuitBoard.clearCircuit();
}

const fileInput = document.getElementById("loadFile") as HTMLInputElement;
fileInput?.addEventListener("change", handleFileSelect);
function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files && input.files.length > 0) {
    const file = input.files[0];
    readJSONFile(file);
  }
}

function readJSONFile(file: File) {
  const reader = new FileReader();

  reader.onload = function (event) {
    try {
      const jsonContent = event.target?.result as string;

      circuitBoard.importCircuit(jsonContent);

      Logger.log("Circuit loaded successfully!");
      notify("Circuit loaded successfully!");
    } catch (error) {
      Logger.error("Error reading or importing JSON file:", error);
      notify("Error loading circuit file. Please check if it's a valid circuit JSON.");
    }
  };

  reader.onerror = function () {
    Logger.error("Failed to read file");
    notify("Failed to read circuit file");
  };

  reader.readAsText(file);
}

const DEFAULT_CANVAS_COLOR = "#1e1e1e";
const CANVAS_COLORS = ["#1e1e1e", "#141414", "#f0f5f9"];
const MINIMAP_SIZES: Record<string, number> = { small: 120, medium: 200, large: 280 };

function setupSettings() {
  const settingsIcon = document.querySelector(".settings-icon");

  const closeSettings = document.getElementById("close-settings");
  const showMinimapToggle = document.getElementById("show-minimap") as HTMLInputElement;
  const minimapSizeSelect = document.getElementById("minimap-size") as HTMLSelectElement;
  const showGridToggle = document.getElementById("show-grid") as HTMLInputElement;
  const minimapElement = document.querySelector(".minimap") as HTMLElement;
  const canvasBackground = document.getElementById("canvasBackground") as HTMLSelectElement;

  settingsIcon?.addEventListener("click", () => {
    settingsPanel?.classList.toggle("active");
  });

  closeSettings?.addEventListener("click", () => {
    settingsPanel?.classList.remove("active");
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") settingsPanel?.classList.remove("active");
  });

  // The floating buttons sit above the minimap; keep them there when it changes.
  const updateMinimapLayout = () => {
    const visible = showMinimapToggle?.checked ?? true;
    const size = MINIMAP_SIZES[minimapSizeSelect?.value ?? "medium"] ?? 200;
    if (minimapElement) {
      minimapElement.style.display = visible ? "block" : "none";
      minimapElement.style.width = `${size}px`;
      minimapElement.style.height = `${size}px`;
    }
    document.documentElement.style.setProperty("--minimap-h", visible ? `${size}px` : "-8px");
  };

  showMinimapToggle?.addEventListener("change", updateMinimapLayout);
  showMinimapToggle?.addEventListener("change", () => circuitBoard.resizeCanvas());
  minimapSizeSelect?.addEventListener("change", () => {
    updateMinimapLayout();
    circuitBoard.resizeCanvas();
  });
  updateMinimapLayout();
  circuitBoard.resizeCanvas();

  const applyCanvasColor = (color: string) => {
    circuitBoard.canvas.style.backgroundColor = color;
    circuitBoard.minimap.style.backgroundColor = color;
    document.documentElement.style.setProperty("--canvas-bg", color);
  };

  canvasBackground?.addEventListener("change", () => {
    const selectedColor = canvasBackground.value;
    applyCanvasColor(selectedColor);
    circuitBoard.draw();
    localStorage.setItem("canvasBackgroundColor", selectedColor);
  });

  // Colors from removed options (forest, midnight, old dark) fall back to the default graphite.
  const savedColor = localStorage.getItem("canvasBackgroundColor");
  const canvasColor =
    savedColor && CANVAS_COLORS.includes(savedColor) ? savedColor : DEFAULT_CANVAS_COLOR;
  applyCanvasColor(canvasColor);
  if (canvasBackground) canvasBackground.value = canvasColor;

  showGridToggle?.addEventListener("change", () => {
    circuitBoard.grid = showGridToggle.checked;
    circuitBoard.draw();
  });
}

function createProcessingCard(imageData: string, message: string): HTMLElement {
  const card = document.createElement("div");
  card.className = "processing-card";

  const img = document.createElement("img");
  img.src = imageData;
  img.alt = "Uploaded image";

  const row = document.createElement("div");
  row.className = "processing-row";
  const spinner = document.createElement("div");
  spinner.className = "spinner";
  const label = document.createElement("span");
  label.textContent = message;
  row.append(spinner, label);

  card.append(img, row);
  document.body.appendChild(card);
  return card;
}

function setTools() {
  const toolsButton = document.querySelector(".tools") as HTMLElement;
  const toolsDropdown = document.querySelector(".tools-dropdown") as HTMLElement;
  const toolsOptions = document.querySelectorAll(".tools-option") as NodeListOf<HTMLElement>;

  if (!toolsButton || !toolsDropdown) {
    Logger.warn("Tools elements not found in HTML");
    return;
  }

  toolsOptions.forEach(option => {
    option.addEventListener("click", function () {
      const selectedTool = this.getAttribute("data-tool");
      if (!selectedTool) return;

      toolsOptions.forEach(opt => opt.classList.remove("active"));

      this.classList.add("active");

      if (selectedTool === "truthtable") {
        circuitBoard.generateTruthTable();
      } else if (selectedTool === "kmap") {
        circuitBoard.showKarnaughMap();
      } else if (selectedTool === "screenshot") {
        circuitBoard.takeScreenshot();
      } else if (selectedTool === "upload-tt") {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";
        document.body.appendChild(fileInput);

        fileInput.addEventListener("change", async event => {
          const target = event.target as HTMLInputElement;
          const file = target?.files?.[0];
          if (!file) return;

          const reader = new FileReader();
          reader.onload = async function (e) {
            if (e.target && e.target.result) {
              if (typeof e.target.result === "string") {
                const imageData = e.target.result;

                const previewContainer = createProcessingCard(
                  imageData,
                  "Reading the truth table…"
                );

                const context = {
                  message: "Analyze this truth table image",
                  image: imageData,
                  circuitBoard: circuitBoard,
                  queue: queue,
                  imageUploader: imageUploader,
                };

                const ttTool = aiAgent.tools.get("TRUTH_TABLE_IMAGE");

                if (!ttTool) {
                  Logger.error("Truth Table tool not found");
                  previewContainer.remove();
                  notify("Truth table tool is not available.", "error");
                  return;
                }
                try {
                  const result = await ttTool.execute(context);
                  notify(result);
                } catch (error) {
                  notify(`Could not read the image: ${error}`, "error");
                } finally {
                  previewContainer.remove();
                }
              }
            }
            document.body.removeChild(fileInput);
          };
          reader.readAsDataURL(file);
        });

        fileInput.click();
      } else if (selectedTool === "upload-kmap") {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";
        document.body.appendChild(fileInput);

        fileInput.addEventListener("change", async event => {
          const target = event.target as HTMLInputElement;
          const file = target?.files?.[0];
          if (!file) return;

          const reader = new FileReader();
          reader.onload = async function (e) {
            if (e.target && e.target.result) {
              if (typeof e.target.result === "string") {
                const imageData = e.target.result;

                const previewContainer = createProcessingCard(imageData, "Reading the K-map…");

                const context = {
                  message: "Analyze this K-map image",
                  image: imageData,
                  circuitBoard: circuitBoard,
                  queue: queue,
                  imageUploader: imageUploader,
                };

                const kmapTool = aiAgent.tools.get("KMAP_IMAGE");
                if (!kmapTool) {
                  Logger.error("K-map tool not found");
                  previewContainer.remove();
                  notify("K-map tool is not available.", "error");
                  return;
                }
                try {
                  const result = await kmapTool.execute(context);
                  notify(result);
                } catch (error) {
                  notify(`Could not read the image: ${error}`, "error");
                } finally {
                  previewContainer.remove();
                }
              }
            }
            document.body.removeChild(fileInput);
          };
          reader.readAsDataURL(file);
        });

        fileInput.click();
      }
    });
  });
}
function setupDetectionModal() {
  const detectButton = document.querySelector(".detectButton") as HTMLElement;
  const detectionModal = document.getElementById("detection-modal") as HTMLElement;
  const closeDetection = document.querySelector(".close-detection") as HTMLElement;
  const imageDropZone = document.getElementById("image-drop-zone") as HTMLElement;
  const imageFileInput = document.getElementById("image-file-input") as HTMLInputElement;
  const imagePreviewContainer = document.getElementById("image-preview-container") as HTMLElement;
  const imagePreview = document.getElementById("image-preview") as HTMLImageElement;
  const removeImageButton = document.getElementById("remove-image-button") as HTMLButtonElement;
  const analyzeImageButton = document.getElementById("analyze-image-button") as HTMLButtonElement;
  const loadingIndicator = document.querySelector(".loading-indicator-detection") as HTMLElement;
  const dropZonePrompt = imageDropZone.querySelector(".drop-zone-prompt") as HTMLElement;

  let currentFile: File | null = null;

  if (
    !detectButton ||
    !detectionModal ||
    !closeDetection ||
    !imageDropZone ||
    !imageFileInput ||
    !imagePreviewContainer ||
    !imagePreview ||
    !removeImageButton ||
    !analyzeImageButton ||
    !loadingIndicator
  ) {
    Logger.error("One or more detection UI elements not found!");
    return;
  }

  detectButton.addEventListener("click", () => {
    detectionModal.classList.add("active");
  });

  closeDetection.addEventListener("click", () => {
    detectionModal.classList.remove("active");
  });

  detectionModal.addEventListener("click", e => {
    if (e.target === detectionModal) {
      detectionModal.classList.remove("active");
    }
  });

  imageDropZone.addEventListener("click", () => {
    imageFileInput.click();
  });

  imageDropZone.addEventListener("dragover", e => {
    e.preventDefault();
    imageDropZone.classList.add("dragover");
  });

  ["dragleave", "dragend"].forEach(type => {
    imageDropZone.addEventListener(type, () => {
      imageDropZone.classList.remove("dragover");
    });
  });

  imageDropZone.addEventListener("drop", e => {
    e.preventDefault();
    imageDropZone.classList.remove("dragover");
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  });

  imageFileInput.addEventListener("change", e => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      handleFile(target.files[0]);
    }
  });

  function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      notify("Please upload an image file.");
      return;
    }
    currentFile = file;
    const reader = new FileReader();
    reader.onload = () => {
      imagePreview.src = reader.result as string;
      imagePreviewContainer.style.display = "block";
      dropZonePrompt.style.display = "none";
      removeImageButton.style.display = "block";
      analyzeImageButton.disabled = false;
    };
    reader.readAsDataURL(file);
  }

  removeImageButton.addEventListener("click", e => {
    e.stopPropagation();
    currentFile = null;
    imagePreview.src = "#";
    imagePreviewContainer.style.display = "none";
    dropZonePrompt.style.display = "flex";
    removeImageButton.style.display = "none";
    analyzeImageButton.disabled = true;
    imageFileInput.value = "";
  });

  analyzeImageButton.addEventListener("click", async () => {
    if (!currentFile) return;

    loadingIndicator.style.display = "flex";
    analyzeImageButton.disabled = true;
    dropZonePrompt.style.display = "none";
    imagePreviewContainer.style.display = "none";

    try {
      const result = await imageUploader.handleImageUpload(currentFile);
      notify(result);
      detectionModal.classList.remove("active");
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      notify(`Analysis failed: ${errorMessage}`);
    } finally {
      loadingIndicator.style.display = "none";
      removeImageButton.click();
    }
  });
}
function setFile() {
  const fileButton = document.querySelector(".file") as HTMLElement;
  const fileDropdown = document.querySelector(".file-dropdown") as HTMLElement;
  const fileOptions = document.querySelectorAll(".fileOption") as NodeListOf<HTMLElement>;

  if (!fileButton || !fileDropdown) {
    Logger.warn("File elements not found in HTML");
    return;
  }

  fileOptions.forEach(option => {
    option.addEventListener("click", function () {
      const selectedFile = this.getAttribute("data");
      if (!selectedFile) return;

      fileOptions.forEach(opt => opt.classList.remove("active"));

      this.classList.add("active");

      if (selectedFile === "load") {
        fileInput?.click();
      } else if (selectedFile === "save") {
        if (!authService.isAuthenticated) {
          notify("You must be logged in to save circuits. Please sign in.");
          return;
        }
        var text = inputText.value;
        if (text === "") {
          text = "circuit";
        }
        showSaveModal(text);
      } else if (selectedFile === "saveas") {
        var text = inputText.value;
        if (text === "") {
          text = "circuit";
        }
        circuitBoard.saveToFile(text + ".json");
      } else if (selectedFile === "new") {
        clearCircuitAndDismissStarterCircuit();
      }
    });
  });
}
function updateUserInterface(isLoggedIn: boolean, userName?: string) {
  const authButton = document.getElementById("auth-button");

  if (!authButton) return;

  const existingDropdown = document.getElementById("profile-dropdown");
  if (existingDropdown) {
    existingDropdown.remove();
  }

  const newAuthButton = authButton.cloneNode(true) as HTMLElement;
  authButton.parentNode?.replaceChild(newAuthButton, authButton);

  if (isLoggedIn) {
    newAuthButton.textContent = userName || "My Account";
    newAuthButton.classList.add("logged-in");

    newAuthButton.addEventListener("click", toggleProfileDropdown);
  } else {
    newAuthButton.textContent = "Sign in";
    newAuthButton.classList.remove("logged-in");

    newAuthButton.addEventListener("click", showAuthModal);
  }
}
async function getUserProfile() {
  return authService.currentUser;
}
function setMobile() {
  const mainMenuItems = document.querySelectorAll(".mobile-menu-item:not(.has-submenu)");
  mainMenuItems.forEach(item => {
    item.addEventListener("click", function (this: HTMLElement) {
      const action = this.getAttribute("data-item");
      Logger.log(`Mobile menu item clicked: ${action}`);

      switch (action) {
        case "circuits":
          (document.querySelector(".storage") as HTMLElement)?.click();
          break;

        case "ide":
          document.getElementById("open-verilog-editor")?.click();
          break;

        case "ai":
          (document.querySelector(".aiLogo") as HTMLElement)?.click();
          break;

        case "settings":
          (document.querySelector(".settings-icon") as HTMLElement)?.click();
          break;

        case "signin":
          document.getElementById("auth-button")?.click();
          break;
      }

      document.getElementById("mobile-menu")?.classList.remove("open");
      document.body.classList.remove("menu-open");
    });
  });
  // Submenu entries forward to the desktop menu items, so both menus share one code path.
  const closeMobileMenu = () => {
    document.getElementById("mobile-menu")?.classList.remove("open");
    document.body.classList.remove("menu-open");
  };

  document.querySelectorAll<HTMLElement>(".mobile-submenu-item").forEach(option => {
    option.addEventListener("click", event => {
      event.stopPropagation();
      const fileAction = option.getAttribute("data");
      const toolAction = option.getAttribute("data-tool");
      const themeName = option.getAttribute("data-theme");

      if (fileAction) {
        document.querySelector<HTMLElement>(`.fileOption[data="${fileAction}"]`)?.click();
      } else if (toolAction) {
        document.querySelector<HTMLElement>(`.tools-option[data-tool="${toolAction}"]`)?.click();
      } else if (themeName) {
        applyTheme(themeName);
        return;
      }
      closeMobileMenu();
    });
  });
}

function setUpLoginAndSignup() {
  const authModal = document.getElementById("auth-modal");
  const loginForm = document.getElementById("login-form") as HTMLFormElement;
  const signupForm = document.getElementById("signup-form") as HTMLFormElement;
  const showSignupLink = document.getElementById("show-signup");
  const showLoginLink = document.getElementById("show-login");
  const closeAuthButtons = document.querySelectorAll(".close-auth-button");
  const loginButton = document.getElementById("login-button");
  const signupButton = document.getElementById("signup-button");

  const addAuthButton = () => {
    const rightContainer = document.querySelector(".rightContainer");
    if (rightContainer) {
      const authButton = document.createElement("button");
      authButton.type = "button";
      authButton.className = "account-button";
      authButton.textContent = "Sign in";
      authButton.id = "auth-button";

      rightContainer.append(authButton);

      authButton.addEventListener("click", showAuthModal);
    }
  };

  addAuthButton();

  function showAuthModal() {
    if (authModal) {
      authModal.classList.add("active");

      showLoginView();
    }
  }

  function hideAuthModal() {
    if (authModal) {
      authModal.classList.remove("active");
    }
  }

  function showLoginView() {
    loginForm.classList.add("active");
    signupForm.classList.remove("active");
  }

  function showSignupView() {
    signupForm.classList.add("active");
    loginForm.classList.remove("active");
  }
  function updateUserInterface(isLoggedIn: boolean, userName?: string) {
    const authButton = document.getElementById("auth-button");

    if (!authButton) return;

    const existingDropdown = document.getElementById("profile-dropdown");
    if (existingDropdown) {
      existingDropdown.remove();
    }

    const newAuthButton = authButton.cloneNode(true) as HTMLElement;
    authButton.parentNode?.replaceChild(newAuthButton, authButton);

    if (isLoggedIn) {
      newAuthButton.textContent = userName || "My Account";
      newAuthButton.classList.add("logged-in");

      newAuthButton.addEventListener("click", toggleProfileDropdown);
    } else {
      newAuthButton.textContent = "Sign in";
      newAuthButton.classList.remove("logged-in");

      newAuthButton.addEventListener("click", showAuthModal);
    }
  }

  async function toggleProfileDropdown(event: MouseEvent) {
    event.stopPropagation();

    let profileDropdown = document.getElementById("profile-dropdown");
    if (profileDropdown) {
      profileDropdown.remove();
      return;
    }

    const user = await getUserProfile();
    if (!user) {
      handleLogout();
      return;
    }

    profileDropdown = document.createElement("div");
    profileDropdown.id = "profile-dropdown";
    profileDropdown.className = "profile-dropdown";

    profileDropdown.innerHTML = `
    <div class="profile-header">
      <div class="profile-name">${escapeHtmlText(user.name)}</div>
    </div>
    <div class="profile-option" id="logout-option">Sign Out</div>
  `;

    const authButton = document.getElementById("auth-button");
    if (authButton) {
      const rect = authButton.getBoundingClientRect();
      profileDropdown.style.top = rect.bottom + "px";
      profileDropdown.style.right = window.innerWidth - rect.right + "px";
    }

    document.body.appendChild(profileDropdown);

    document.getElementById("logout-option")?.addEventListener("click", handleLogout);

    document.addEventListener("click", function closeDropdownOnClick(e) {
      if (!profileDropdown?.contains(e.target as Node) && e.target !== authButton) {
        profileDropdown?.remove();
        document.removeEventListener("click", closeDropdownOnClick);
      }
    });
  }

  async function handleLogin() {
    try {
      const nameInput = document.getElementById("login-name") as HTMLInputElement;
      const passwordInput = document.getElementById("login-password") as HTMLInputElement;

      const name = nameInput.value;
      const password = passwordInput.value;

      if (!name || !password) {
        notify("Enter your username and password.", "error");
        return;
      }

      const loginBtn = document.getElementById("login-button") as HTMLButtonElement;
      loginBtn.disabled = true;
      loginBtn.textContent = "Signing in…";

      const success = await authService.login(name, password);

      loginBtn.disabled = false;
      loginBtn.textContent = "Sign in";

      if (success) {
        updateUserInterface(true, authService.currentUser?.name);
        hideAuthModal();
        repository.refresh();
        notify(`Signed in as ${authService.currentUser?.name ?? "you"}.`, "success");
      } else {
        notify("Login failed. Please check your credentials and try again.");
      }
    } catch (error) {
      Logger.error("Login error:", error);
      const e = error as Error;
      notify(`Login failed: ${e.message}`);
    }
  }

  async function handleSignup() {
    try {
      const nameInput = document.getElementById("signup-name") as HTMLInputElement;
      const passwordInput = document.getElementById("signup-password") as HTMLInputElement;
      const confirmPasswordInput = document.getElementById(
        "signup-confirm-password"
      ) as HTMLInputElement;

      const name = nameInput.value;
      const password = passwordInput.value;
      const confirmPassword = confirmPasswordInput.value;

      if (!name || !password || !confirmPassword) {
        notify("Fill in all fields.", "error");
        return;
      }

      if (password !== confirmPassword) {
        notify("The passwords do not match.", "error");
        return;
      }

      const signupBtn = document.getElementById("signup-button") as HTMLButtonElement;
      signupBtn.disabled = true;
      signupBtn.textContent = "Creating account…";

      const response = await fetch(`${apiBaseUrl}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name, password }),
      });

      signupBtn.disabled = false;
      signupBtn.textContent = "Create account";

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Registration failed");
      }

      showLoginView();

      (document.getElementById("login-name") as HTMLInputElement).value = name;

      notify("Account created. You can sign in now.", "success");
    } catch (error) {
      Logger.error("Signup error:", error);
      notify(`Sign-up failed: ${error}`, "error");
    }
  }

  async function handleLogout() {
    try {
      const success = await authService.logout();

      if (success) {
        updateUserInterface(false);

        const profileDropdown = document.getElementById("profile-dropdown");
        if (profileDropdown) {
          profileDropdown.remove();
        }

        repository.refresh();

        notify("Signed out.", "info");
      } else {
        notify("Logout failed. Please try again.");
      }
    } catch (error) {
      Logger.error("Logout error:", error);
      notify("Error during logout. Please try again.");
    }
  }

  function setupAuthListeners() {
    showSignupLink?.addEventListener("click", e => {
      e.preventDefault();
      showSignupView();
    });

    showLoginLink?.addEventListener("click", e => {
      e.preventDefault();
      showLoginView();
    });

    closeAuthButtons.forEach(button => {
      button.addEventListener("click", hideAuthModal);
    });

    authModal?.addEventListener("click", e => {
      if (e.target === authModal) {
        hideAuthModal();
      }
    });

    loginButton?.addEventListener("click", handleLogin);
    signupButton?.addEventListener("click", handleSignup);
  }

  setupAuthListeners();
}
async function saveToMongoDB(
  name: string,
  description: string,
  previewUrl: string,
  circuitData: any,
  isPublic = true
) {
  try {
    if (!authService.isAuthenticated) {
      notify("You must be logged in to save circuits. Please sign in.");
      return;
    }

    const user = authService.currentUser;
    const parsedData = typeof circuitData === "string" ? JSON.parse(circuitData) : circuitData;

    const data = {
      name: name,
      username: user?.name || "Unknown",
      description: description,
      thumbnailUrl: previewUrl,
      components: parsedData.components.map((comp: any) => {
        if (
          !comp.position ||
          typeof comp.position !== "object" ||
          comp.position.x === undefined ||
          comp.position.y === undefined
        ) {
          return {
            id: comp.id,
            type: comp.type,
            position: { x: 100, y: 100 },
            inputs: Array.isArray(comp.inputs) ? comp.inputs : [],
            outputs: Array.isArray(comp.outputs) ? comp.outputs : [],
            state: comp.state || {},
          };
        }

        return {
          id: comp.id,
          type: comp.type,
          position: comp.position,
          inputs: Array.isArray(comp.inputs) ? comp.inputs : [],
          outputs: Array.isArray(comp.outputs) ? comp.outputs : [],
          state: comp.state || {},
        };
      }),
      wires: parsedData.wires.map((wire: any) => ({
        id: wire.id,
        start: {
          componentId: wire.fromComponentId || "",
          portId: wire.fromPortId || "",
        },
        end: {
          componentId: wire.toComponentId || "",
          portId: wire.toPortId || "",
        },
      })),
      isPublic: isPublic,
    };

    Logger.log("Sending circuit data:", data);

    const currentCircuitId = localStorage.getItem("currentCircuitId");
    const currentCircuitName = localStorage.getItem("currentCircuitName");

    if (currentCircuitId && name === currentCircuitName) {
      Logger.log("Updating existing circuit ID:", currentCircuitId);

      try {
        const updateResponse = await fetch(`${apiBaseUrl}/api/circuits/${currentCircuitId}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(data),
        });

        if (updateResponse.ok) {
          Logger.log("Circuit updated successfully");
          notify(`Circuit "${name}" updated successfully`);
          return;
        } else {
          Logger.log("Failed to update, creating new circuit");
          localStorage.removeItem("currentCircuitId");
          localStorage.removeItem("currentCircuitName");
        }
      } catch (error) {
        Logger.error("Error updating circuit:", error);
      }
    }
    Logger.log("Creating new circuit");

    // Ensure unique name per user before creating
    try {
      const existingRes = await fetch(`${apiBaseUrl}/api/circuits`, { credentials: "include" });
      if (existingRes.ok) {
        const existingCircuits = await existingRes.json();
        const existingNames = new Set(existingCircuits.map((c: any) => c.name?.toLowerCase()));
        let uniqueName = name;
        let counter = 1;
        while (existingNames.has(uniqueName.toLowerCase())) {
          uniqueName = `${name}_${counter}`;
          counter++;
        }
        data.name = uniqueName;
        // Update the input field to reflect the actual name saved
        const docNameInputs = document.querySelectorAll(".docName") as NodeListOf<HTMLInputElement>;
        docNameInputs.forEach(input => {
          if (input) input.value = uniqueName;
        });
      }
    } catch (e) {
      Logger.warn("Could not check existing circuit names:", e);
    }

    const response = await fetch(`${apiBaseUrl}/api/circuits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const errorText = await response.text();
      Logger.error("Server error:", response.status, errorText);
      notify(`Failed to save circuit: ${errorText}`);
      return;
    }

    if (response.ok) {
      const newCircuit = await response.json();
      Logger.log("New circuit created:", newCircuit);

      localStorage.setItem("currentCircuitId", newCircuit._id);
      localStorage.setItem("currentCircuitName", data.name);
      notify(`Circuit "${data.name}" saved successfully`);
    } else {
      notify("Failed to save circuit");
    }
  } catch (error: any) {
    Logger.error("Error saving circuit:", error);
    notify(`Error saving circuit: ${error.message}`);
  }
}

async function loadSavedCircuits() {
  try {
    if (!authService.isAuthenticated) {
      Logger.log("User not authenticated via AuthService");
      return;
    }

    const response = await fetch(`${apiBaseUrl}/api/circuits`, {
      credentials: "include",
    });

    if (response.ok) {
      const circuits = await response.json();

      const circuitList = document.getElementById("circuit-list");
      if (circuitList) {
        circuitList.innerHTML = circuits
          .map(
            (circuit: any) => `
          <div class="circuit-item">
            <h3>${circuit.name}</h3>
            <button onclick="loadCircuit('${circuit._id}')">Load</button>
            <button onclick="deleteCircuit('${circuit._id}')">Delete</button>
          </div>
        `
          )
          .join("");
      }
    }
  } catch (error) {
    Logger.error("Error loading circuits:", error);
  }
}
async function handleLogout() {
  try {
    const success = await authService.logout();

    if (success) {
      updateUserInterface(false);

      const profileDropdown = document.getElementById("profile-dropdown");
      if (profileDropdown) {
        profileDropdown.remove();
      }

      repository.refresh();

      notify("Signed out.", "info");
    } else {
      notify("Logout failed. Please try again.");
    }
  } catch (error) {
    Logger.error("Logout error:", error);
    notify("Error during logout. Please try again.");
  }
}
function toggleProfileDropdown(event: MouseEvent) {
  event.stopPropagation();

  let profileDropdown = document.getElementById("profile-dropdown");
  if (profileDropdown) {
    profileDropdown.remove();
    return;
  }

  const user = authService.currentUser;
  if (!user) {
    authService.logout();
    const authButton = document.getElementById("auth-button");
    if (authButton) {
      authButton.textContent = "Sign in";
      authButton.classList.remove("logged-in");
      authButton.onclick = showAuthModal;
    }
    return;
  }

  profileDropdown = document.createElement("div");
  profileDropdown.id = "profile-dropdown";
  profileDropdown.className = "profile-dropdown";

  profileDropdown.innerHTML = `
    <div class="profile-header">
      <div class="profile-name">${escapeHtmlText(user.name)}</div>
    </div>
    <div class="profile-option" id="my-circuits-option">My Circuits</div>
    <div class="profile-option" id="logout-option">Sign Out</div>
  `;

  const authButton = document.getElementById("auth-button");
  if (authButton) {
    const rect = authButton.getBoundingClientRect();
    profileDropdown.style.top = rect.bottom + "px";
    profileDropdown.style.right = window.innerWidth - rect.right + "px";
  }

  document.body.appendChild(profileDropdown);

  document.getElementById("logout-option")?.addEventListener("click", handleLogout);

  document.getElementById("my-circuits-option")?.addEventListener("click", function () {
    repository.open();
    const tabs = document.querySelectorAll(".tab");
    tabs.forEach(tab => {
      if (tab.getAttribute("data-tab") === "my-circuits") {
        (tab as HTMLElement).click();
      }
    });
    profileDropdown?.remove();
  });

  document.addEventListener("click", function closeDropdownOnClick(e) {
    if (!profileDropdown?.contains(e.target as Node) && e.target !== authButton) {
      profileDropdown?.remove();
      document.removeEventListener("click", closeDropdownOnClick);
    }
  });
}

function showAuthModal() {
  const authModal = document.getElementById("auth-modal");
  if (authModal) {
    authModal.classList.add("active");

    const loginForm = document.getElementById("login-form");
    if (loginForm) {
      loginForm.classList.add("active");
    }
    const signupForm = document.getElementById("signup-form");
    if (signupForm) {
      signupForm.classList.remove("active");
    }
  }
}
const THEMES = ["dark", "light"] as const;
type ThemeName = (typeof THEMES)[number];

/** Older versions offered "forest" and "midnight"; both map to the gray dark theme. */
function normalizeTheme(themeName: string | null): ThemeName {
  return themeName === "light" ? "light" : "dark";
}

function setTheme() {
  const themeSelect = document.getElementById("theme-select") as HTMLSelectElement | null;
  const theme = normalizeTheme(localStorage.getItem("selectedTheme"));
  applyTheme(theme);

  themeSelect?.addEventListener("change", () => {
    applyTheme(themeSelect.value);
  });
}

function applyTheme(themeName: string): void {
  const theme = normalizeTheme(themeName);
  Logger.log(`Applying theme: ${theme}`);

  document.body.classList.remove("theme-dark", "theme-light", "theme-forest", "theme-midnight");
  document.body.classList.add(`theme-${theme}`);

  // Earlier versions wrote theme colors inline on <html>; they would override the tokens.
  const legacyProperties = [
    "--bg-color",
    "--text-color",
    "--component-bg",
    "--border-color",
    "--secondary-bg",
    "--input-bg",
    "--ide-editor-bg",
    "--ide-gutter-bg",
    "--ide-line-number-color",
    "--ide-caret-color",
    "--ide-text-color",
    "--ide-selection-color",
  ];
  legacyProperties.forEach(name => document.documentElement.style.removeProperty(name));

  const themeSelect = document.getElementById("theme-select") as HTMLSelectElement | null;
  if (themeSelect) themeSelect.value = theme;
  document
    .querySelectorAll<HTMLElement>(".mobile-submenu-item[data-theme]")
    .forEach(option => option.classList.toggle("active", option.dataset.theme === theme));

  localStorage.setItem("selectedTheme", theme);
}

inputText.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    const input = event.target as HTMLInputElement;
    const filePath = input.value;
    if (!filePath) {
      return;
    }
    circuitBoard.saveToFile(filePath + ".json");
  }
});
function saveToLocalStorage(key = "history"): void {
  try {
    const queueString = JSON.stringify(aiAgent.queue);
    localStorage.setItem(key, queueString);
  } catch (error) {
    Logger.error("Failed to save to local storage:", error);
  }
}

// Global variable to hold temporary circuit data for saving
let pendingCircuitDataToSave: string | null = null;
let currentPreviewDataUrl = "";

function setupSaveModal() {
  const saveModal = document.getElementById("save-circuit-modal");
  const closeBtn = saveModal?.querySelector(".close-save-modal");
  const cancelBtn = document.getElementById("cancel-save-button");
  const confirmBtn = document.getElementById("confirm-save-button");

  if (!saveModal) return;

  const closeModal = () => {
    saveModal.classList.remove("active");
    saveModal.style.display = "none";
  };

  closeBtn?.addEventListener("click", closeModal);
  cancelBtn?.addEventListener("click", closeModal);

  saveModal.addEventListener("click", e => {
    if (e.target === saveModal) {
      closeModal();
    }
  });

  confirmBtn?.addEventListener("click", async () => {
    const nameInput = document.getElementById("save-circuit-name") as HTMLInputElement;
    const descInput = document.getElementById("save-circuit-desc") as HTMLTextAreaElement;
    const visibilitySelect = document.getElementById(
      "save-circuit-visibility"
    ) as HTMLSelectElement;

    const name = nameInput.value.trim();
    const description = descInput.value.trim();
    const isPublic = visibilitySelect ? visibilitySelect.value === "public" : true;

    if (!name) {
      notify("Please enter a circuit name");
      return;
    }

    if (pendingCircuitDataToSave) {
      confirmBtn.textContent = "Saving...";
      confirmBtn.setAttribute("disabled", "true");

      await saveToMongoDB(
        name,
        description,
        currentPreviewDataUrl,
        pendingCircuitDataToSave,
        isPublic
      );

      confirmBtn.textContent = "Save Circuit";
      confirmBtn.removeAttribute("disabled");
      closeModal();
    }
  });
}

async function showSaveModal(defaultName = "circuit") {
  const saveModal = document.getElementById("save-circuit-modal");
  if (!saveModal) return;

  const nameInput = document.getElementById("save-circuit-name") as HTMLInputElement;
  const descInput = document.getElementById("save-circuit-desc") as HTMLTextAreaElement;
  const visibilitySelect = document.getElementById("save-circuit-visibility") as HTMLSelectElement;
  const previewImg = document.getElementById("save-circuit-preview") as HTMLImageElement;
  const previewPlaceholder = document.getElementById("save-circuit-preview-placeholder");

  nameInput.value = defaultName;
  descInput.value = "";
  if (visibilitySelect) visibilitySelect.value = "public";

  if (previewImg) previewImg.style.display = "none";
  if (previewPlaceholder) previewPlaceholder.style.display = "block";

  saveModal.classList.add("active");
  saveModal.style.display = "flex";

  // Check if we have an existing circuit loaded to fetch its description
  const currentCircuitId = localStorage.getItem("currentCircuitId");
  const currentCircuitName = localStorage.getItem("currentCircuitName");

  if (currentCircuitId && defaultName === currentCircuitName) {
    try {
      const response = await fetch(`${apiBaseUrl}/api/circuits/${currentCircuitId}`, {
        credentials: "include",
      });
      if (response.ok) {
        const circuit = await response.json();
        if (circuit.description) {
          descInput.value = circuit.description;
        }
        if (circuit.isPublic !== undefined && visibilitySelect) {
          visibilitySelect.value = circuit.isPublic ? "public" : "private";
        }
      }
    } catch (e) {
      Logger.warn("Failed to fetch existing circuit description", e);
    }
  }

  // Generate preview image and save the state data
  setTimeout(() => {
    try {
      currentPreviewDataUrl = circuitBoard.generatePreviewDataUrl();
      if (previewImg && previewPlaceholder) {
        previewImg.src = currentPreviewDataUrl;
        previewImg.style.display = "block";
        previewPlaceholder.style.display = "none";
      }
      pendingCircuitDataToSave = circuitBoard.exportCircuit();
    } catch (e) {
      Logger.error("Failed to generate preview screenshot", e);
    }
  }, 50); // Small delay to allow modal layout to render
}

window.addEventListener("DOMContentLoaded", () => {
  initApp().then(() => {
    if (authService.isAuthenticated && authService.currentUser) {
      const authButton = document.getElementById("auth-button");
      if (authButton) {
        authButton.textContent = authService.currentUser.name;
        authButton.classList.add("logged-in");

        const newAuthButton = authButton.cloneNode(true) as HTMLElement;
        newAuthButton.onclick = e => {
          e.stopPropagation();
          toggleProfileDropdown(e as MouseEvent);
        };
        authButton.parentNode?.replaceChild(newAuthButton, authButton);
      }
    }
  });

  setupSaveModal();
  loadSavedCircuits();
  setupMobileChatBehavior();
});
