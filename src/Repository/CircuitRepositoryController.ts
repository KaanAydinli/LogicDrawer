import { Component, Port } from "../models/Component";
import { notify } from "../ui/notify";
import { icons } from "../ui/icons";
import { VerilogCircuitConverter } from "../models/utils/VerilogCircuitConverter";
import { Wire } from "../models/Wire";
import { apiBaseUrl } from "../services/apiConfig";
import { CircuitService } from "../services/CircuitService";
import { AuthService } from "../services/AuthService";
import Logger from "../utils/logger";

export interface Comment {
  authorName: string;
  date: Date;
  text: string;
}

export interface CircuitEntry {
  isPublic: boolean;
  id: string;
  name: string;
  title?: string;
  description: string;
  userId: string | { _id: string };
  username: string;
  dateCreated: Date;
  dateModified: Date;
  createdAt?: Date;
  updatedAt?: Date;
  tags?: string[];
  verilogCode: string;
  likes: number;
  likedBy?: string[];
  downloads: number;
  comments: Comment[];
  thumbnailUrl?: string;
  components: any[];
  wires: any[];
  isShared?: boolean;
  sharedWith: string[];
}

export interface CircuitRepositoryService {
  getCircuits(): Promise<CircuitEntry[]>;
  getCircuitById(id: string): Promise<CircuitEntry>;
  searchCircuits(query: string): Promise<CircuitEntry[]>;
  uploadCircuit(
    circuit: Omit<
      CircuitEntry,
      "id" | "dateCreated" | "dateModified" | "likes" | "downloads" | "comments"
    >
  ): Promise<CircuitEntry>;
  setCircuitLiked(id: string, liked: boolean): Promise<number>;
  downloadCircuit(id: string): Promise<string>;
  addComment(circuitId: string, comment: Omit<Comment, "id" | "date" | "likes">): Promise<Comment>;
  deleteCircuit(id: string): Promise<void>;
  getSharedCircuits(): Promise<CircuitEntry[]>;
  updateCircuitVisibility(id: string, isPublic: boolean): Promise<void>;
  shareCircuitWithUser(id: string, username: string): Promise<void>;
}
function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createRepositoryUI(): HTMLElement {
  const container = document.createElement("div");
  container.id = "circuit-repository";
  container.className = "repository-modal";
  container.style.display = "none";

  container.innerHTML = `
    <div class="repository-content" role="dialog" aria-modal="true" aria-label="Circuits">
      <div class="repository-header">
        <div class="header-left">
          <div class="repository-title">Circuits</div>
          <div class="repository-tabs" role="tablist">
            <div class="tab active" data-tab="browse" role="tab">Browse</div>
            <div class="tab" data-tab="my-circuits" role="tab">My circuits</div>
            <div class="tab" data-tab="shared-me" role="tab">Shared with me</div>
          </div>
        </div>
        <div class="header-right">
          <div class="search-container">
            ${icons.search}
            <input type="search" id="circuit-search" placeholder="Search circuits" aria-label="Search circuits">
          </div>
          <button class="icon-button close-button" id="repo-close-btn" aria-label="Close">${icons.close}</button>
        </div>
      </div>

      <div class="repository-body">
        <div class="circuit-grid" id="circuit-grid">
          <div class="loading-indicator">Loading circuits…</div>
        </div>

        <div class="circuit-detail" id="circuit-detail" style="display: none;">
          <div class="circuit-detail-container">
            <button class="back-button" id="back-to-grid-btn">${icons.back} All circuits</button>
            <div id="detail-container"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  return container;
}

/** Styles live in src/styles.css (circuit repository section). Kept for API compatibility. */
export function addRepositoryStyles(): void {}

export class CircuitRepositoryController {
  private container: HTMLElement;
  private modalElement: HTMLElement | null = null;
  private circuitGridElement: HTMLElement | null = null;
  private detailViewElement: HTMLElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private currentUserId = "unknown-user";

  private currentCircuits: CircuitEntry[] = [];
  private currentTab: "browse" | "my-circuits" | "shared-me" = "browse";
  public selectedCircuitId: string | null = null;

  constructor(
    private circuitService: CircuitService,
    private verilogConverter: VerilogCircuitConverter,
    containerElement: HTMLElement
  ) {
    this.container = containerElement;
    this.initializeUI();

    const authService = AuthService.getInstance();

    if (authService.isAuthenticated && authService.currentUser) {
      this.currentUserId = authService.currentUser.id;
    } else {
    }
  }

  private async fetchCurrentUser(): Promise<void> {
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/me`, {
        credentials: "include",
      });

      if (response.ok) {
        const data = await response.json();
        if (data.user) {
          this.currentUserId = data.user._id || data.user.id;
        }
      } else {
        Logger.warn("Failed to fetch user info, using default ID");
      }
    } catch (error) {
      Logger.error("Error fetching user data:", error);
    }
  }

  public open(): void {
    if (this.modalElement) {
      this.modalElement.style.display = "flex";
      this.loadCircuits();
    }
  }

  public close(): void {
    if (this.modalElement) {
      this.modalElement.style.display = "none";
    }
  }

  private initializeUI(): void {
    addRepositoryStyles();

    const repoUI = createRepositoryUI();
    this.container.appendChild(repoUI);
    this.modalElement = repoUI;

    this.circuitGridElement = document.getElementById("circuit-grid");
    this.detailViewElement = document.getElementById("circuit-detail");
    this.searchInput = document.getElementById("circuit-search") as HTMLInputElement;

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    const closeBtn = document.getElementById("repo-close-btn");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this.close());
    }

    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && this.modalElement) {
        this.close();
      }
    });

    const tabs = document.querySelectorAll(".tab");
    tabs.forEach(tab => {
      tab.addEventListener("click", e => {
        const tabName = (e.currentTarget as HTMLElement).getAttribute("data-tab");
        if (tabName === "shared-me" || tabName === "browse" || tabName === "my-circuits") {
          this.switchTab(tabName);
        }
      });
    });

    if (this.searchInput) {
      let debounceTimeout: number | null = null;

      this.searchInput.addEventListener("input", e => {
        const query = (e.target as HTMLInputElement).value;

        if (debounceTimeout) {
          clearTimeout(debounceTimeout);
        }

        debounceTimeout = setTimeout(() => {
          this.searchCircuits(query);
        }, 200) as unknown as number;
      });
    }

    const backBtn = document.getElementById("back-to-grid-btn");
    if (backBtn) {
      backBtn.addEventListener("click", () => this.showCircuitGrid());
    }
  }
  public refresh(): void {
    this.fetchCurrentUser().then(() => {
      this.currentTab = "browse";

      const tabs = document.querySelectorAll(".tab");
      tabs.forEach(t => {
        if (t.getAttribute("data-tab") === "browse") {
          t.classList.add("active");
        } else {
          t.classList.remove("active");
        }
      });

      this.loadCircuits();

      this.showCircuitGrid();
    });
  }

  public async loadCircuits(): Promise<void> {
    if (!this.circuitGridElement) return;

    this.circuitGridElement.innerHTML = `<div class="loading-indicator">Loading circuits…</div>`;

    try {
      const allCircuits = await this.circuitService.getCircuits();

      if (this.currentTab === "browse") {
        this.currentCircuits = allCircuits.filter(c => {
          const isPublic = c.isPublic === true;
          let isNotOwned = false;

          if (typeof c.userId === "object" && c.userId !== null) {
            isNotOwned = c.userId._id !== this.currentUserId;
          } else {
            isNotOwned = c.userId !== this.currentUserId;
          }

          return isPublic && isNotOwned;
        });
      } else if (this.currentTab === "my-circuits") {
        this.currentCircuits = allCircuits.filter(c => {
          if (typeof c.userId === "object" && c.userId !== null) {
            return c.userId._id === this.currentUserId;
          } else {
            return c.userId === this.currentUserId;
          }
        });
      } else if (this.currentTab === "shared-me") {
        this.currentCircuits = await this.circuitService.getSharedCircuits();
      }

      this.renderCircuitGrid();
    } catch (error) {
      this.circuitGridElement.innerHTML = `
        <div class="no-results">
          <h3>Could not load circuits</h3>
          <p>${escapeHtml(error instanceof Error ? error.message : String(error))}</p>
        </div>
      `;
    }
  }
  private showShareModal(circuitId: string, circuitName: string): void {
    const shareModal = document.createElement("div");
    shareModal.className = "share-modal";
    shareModal.innerHTML = `
      <div class="share-modal-content" role="dialog" aria-modal="true">
        <div class="share-modal-header">
          <h3>Share “${escapeHtml(circuitName)}”</h3>
          <button class="icon-button close-share-modal" aria-label="Close">${icons.close}</button>
        </div>
        <div class="share-modal-body">
          <p>The person gets read access under “Shared with me”.</p>
          <input type="text" id="share-username" placeholder="Username" aria-label="Username">
          <div class="share-error"></div>
          <button id="share-submit-btn" class="btn btn-primary">Share</button>
        </div>
      </div>
    `;

    document.body.appendChild(shareModal);

    const closeBtn = shareModal.querySelector(".close-share-modal");
    closeBtn?.addEventListener("click", () => {
      shareModal.remove();
    });

    const shareBtn = shareModal.querySelector("#share-submit-btn");
    shareBtn?.addEventListener("click", async () => {
      const usernameInput = shareModal.querySelector("#share-username") as HTMLInputElement;
      const username = usernameInput.value.trim();
      const errorElement = shareModal.querySelector(".share-error") as HTMLElement;

      if (!username) {
        errorElement.textContent = "Please enter a username";
        errorElement.style.display = "block";
        return;
      }

      try {
        const response = await fetch(`${apiBaseUrl}/api/circuits/${circuitId}/share`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ username }),
          credentials: "include",
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || "Failed to share circuit");
        }

        shareModal.remove();
        notify(`Shared with ${username}.`, "success");
      } catch (error) {
        errorElement.textContent = "Failed to share circuit";
        errorElement.style.display = "block";
      }
    });
  }
  private renderCircuitGrid(): void {
    if (!this.circuitGridElement) return;

    if (this.currentCircuits.length === 0) {
      this.circuitGridElement.innerHTML = `
        <div class="no-results">
          <h3>No circuits yet</h3>
          <p>${
            this.currentTab === "browse"
              ? "Nobody has published a circuit yet."
              : this.currentTab === "shared-me"
                ? "Nothing has been shared with you."
                : "Save a circuit with File → Save to account and it shows up here."
          }</p>
        </div>
      `;
      return;
    }

    this.circuitGridElement.innerHTML = "";

    this.currentCircuits.forEach(circuit => {
      const card = this.createCircuitCard(circuit);
      this.circuitGridElement?.appendChild(card);
    });
  }

  private createCircuitCard(circuit: CircuitEntry): HTMLElement {
    if (!circuit.id) {
      Logger.error("Circuit ID is missing");
      return document.createElement("div");
    }

    const card = document.createElement("div");
    card.className = "circuit-card";

    if (circuit.isShared) {
      card.classList.add("shared");
    }

    if (circuit.isPublic) {
      card.classList.add("public");
    }

    card.dataset.circuitId = circuit.id;

    const username = circuit.username || "Unknown User";
    const initial = username.charAt(0).toUpperCase();

    const isMine = this.currentTab === "my-circuits";
    const title = escapeHtml(circuit.name || circuit.title || "Untitled circuit");
    const thumbnailStyle = circuit.thumbnailUrl
      ? `style="background-image: url('${encodeURI(circuit.thumbnailUrl)}')"`
      : "";

    card.innerHTML = `
      <div class="circuit-thumbnail" ${thumbnailStyle}>
        ${circuit.thumbnailUrl ? "" : "No preview"}
        ${isMine ? `<span class="circuit-badge">${circuit.isPublic ? "Public" : "Private"}</span>` : ""}
        <div class="circuit-actions">
          <button class="icon-button view-circuit" title="Details" aria-label="Details">${icons.open}</button>
          ${isMine ? `<button class="icon-button delete-circuit" title="Delete" aria-label="Delete">${icons.trash}</button>` : ""}
        </div>
      </div>
      <div class="circuit-info">
        <h3>${title}</h3>
        <p>${escapeHtml(circuit.description || "No description")}</p>
        <div class="circuit-meta-footer">
          <div class="circuit-author">
            <div class="circuit-author-avatar">${escapeHtml(initial)}</div>
            <span>${escapeHtml(username)}</span>
          </div>
          <div class="circuit-stats">
            <div class="circuit-stat${this.isLiked(circuit) ? " liked" : ""}" title="Likes">${icons.heart} ${circuit.likes || 0}</div>
            <div class="circuit-stat" title="Downloads">${icons.download} ${circuit.downloads || 0}</div>
          </div>
        </div>
      </div>
    `;

    const viewButton = card.querySelector(".view-circuit");
    if (viewButton) {
      viewButton.addEventListener("click", e => {
        e.stopPropagation();
        this.viewCircuitDetails(circuit.id);
      });
    }

    const deleteButton = card.querySelector(".delete-circuit");
    if (deleteButton) {
      deleteButton.addEventListener("click", async e => {
        e.stopPropagation();
        if (confirm(`Are you sure you want to delete "${circuit.name || "Untitled Circuit"}"?`)) {
          try {
            await this.circuitService.deleteCircuit(circuit.id);
            card.remove();
            notify("Circuit deleted.", "success");

            this.loadCircuits();
          } catch (error) {
            Logger.error("Failed to delete circuit:", error);
            notify("Failed to delete the circuit. Try again.", "error");
          }
        }
      });
    }

    card.addEventListener("click", () => this.viewCircuitDetails(circuit.id));

    return card;
  }

  private async viewCircuitDetails(circuitId: string): Promise<void> {
    if (!this.detailViewElement || !this.circuitGridElement) return;

    if (!circuitId) {
      Logger.error("Invalid circuit ID");
      notify("Invalid circuit ID. Please try again.");
      return;
    }

    try {
      const circuit = await this.circuitService.getCircuitById(circuitId);
      this.selectedCircuitId = circuitId;

      this.renderCircuitDetail(circuit);

      this.circuitGridElement.style.display = "none";
      this.detailViewElement.style.display = "block";
    } catch (error) {
      Logger.error("Failed to load circuit details:", error);
      notify("Error loading circuit details. Please try again.");
    }
  }
  private async toggleCircuitPublicStatus(circuit: CircuitEntry): Promise<void> {
    try {
      const newVisibility = !circuit.isPublic;

      await this.circuitService.updateCircuitVisibility(circuit.id, newVisibility);

      circuit.isPublic = newVisibility;

      this.renderCircuitDetail(circuit);

      notify(`The circuit is now ${newVisibility ? "public" : "private"}.`, "success");
    } catch (error) {
      Logger.error("Error toggling circuit visibility:", error);
      notify("Failed to update circuit visibility. Please try again.");
    }
  }
  private renderCircuitDetail(circuit: CircuitEntry): void {
    if (!this.detailViewElement) return;

    const detailContainer = document.getElementById("detail-container");
    if (!detailContainer) return;

    const isOwner =
      (typeof circuit.userId === "object" && circuit.userId?._id === this.currentUserId) ||
      circuit.userId === this.currentUserId;

    const isLiked = this.isLiked(circuit);

    const isPublic = circuit.isPublic || false;

    const name = escapeHtml(circuit.name || circuit.title || "Untitled circuit");
    const created = new Date(circuit.createdAt || circuit.dateCreated).toLocaleDateString();
    const updated = new Date(circuit.updatedAt || circuit.dateModified).toLocaleDateString();
    const comments = circuit.comments || [];

    detailContainer.innerHTML = `
      <div class="detail-header">
        <h2>${name}</h2>
        <div class="detail-actions">
          ${isOwner ? `<button class="btn btn-danger" id="delete-circuit-btn">Delete</button>` : ""}
          ${isOwner ? `<button id="public-toggle-btn" class="btn">${isPublic ? "Make private" : "Make public"}</button>` : ""}
          ${isOwner ? `<button id="share-circuit-btn" class="btn">Share</button>` : ""}
          <button class="btn${isLiked ? " liked" : ""}" id="like-circuit-btn" aria-pressed="${isLiked}" title="${isLiked ? "Unlike" : "Like"}">${icons.heart} ${circuit.likes || 0}</button>
          <button class="btn" id="download-circuit-btn">Download</button>
          <button class="btn btn-primary" id="use-circuit-btn">Open in editor</button>
        </div>
      </div>

      <div class="detail-info">
        <span><strong>${escapeHtml(circuit.username || "Unknown")}</strong></span>
        <span>Created ${created}</span>
        <span>Updated ${updated}</span>
        <span>${circuit.downloads || 0} downloads</span>
        ${isOwner ? `<span>${isPublic ? "Public" : "Private"}</span>` : ""}
      </div>

      <div class="circuit-preview">
        ${
          circuit.thumbnailUrl
            ? `<img src="${encodeURI(circuit.thumbnailUrl)}" alt="${name}">`
            : `<div class="preview-empty">No preview</div>`
        }
      </div>

      <div class="detail-description">
        <h3>Description</h3>
        <p>${escapeHtml(circuit.description || "No description")}</p>
      </div>

      <div class="circuit-comments">
        <h3>Comments (${comments.length})</h3>
        <div class="comments-list">
          ${
            comments.length === 0
              ? "<p>No comments yet.</p>"
              : comments
                  .map(
                    comment => `
                <div class="comment">
                  <div class="comment-header">
                    <span class="comment-author">${escapeHtml(comment.authorName || "Unknown")}</span>
                    <span class="comment-date">${new Date(comment.date).toLocaleDateString()}</span>
                  </div>
                  <div class="comment-text">${escapeHtml(comment.text)}</div>
                </div>`
                  )
                  .join("")
          }
        </div>
        <div class="comment-form">
          <textarea id="comment-text" placeholder="Add a comment" aria-label="Comment"></textarea>
          <button id="post-comment-btn" class="btn">Post comment</button>
        </div>
      </div>
    `;

    this.setupDetailViewEvents(circuit);
  }

  private setupDetailViewEvents(circuit: CircuitEntry): void {
    const useBtn = document.getElementById("use-circuit-btn");
    if (useBtn) {
      useBtn.addEventListener("click", () => this.useCircuit(circuit));
    }

    const downloadBtn = document.getElementById("download-circuit-btn");
    if (downloadBtn) {
      downloadBtn.addEventListener("click", () => this.downloadCircuit(circuit));
    }

    const likeBtn = document.getElementById("like-circuit-btn");
    if (likeBtn) {
      likeBtn.addEventListener("click", () => this.toggleLike(circuit));
    }

    const publicToggleBtn = document.getElementById("public-toggle-btn");
    if (publicToggleBtn) {
      publicToggleBtn.addEventListener("click", () => this.toggleCircuitPublicStatus(circuit));
    }

    const shareBtn = document.getElementById("share-circuit-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () =>
        this.showShareModal(circuit.id, circuit.name || "Untitled Circuit")
      );
    }

    const deleteBtn = document.getElementById("delete-circuit-btn");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", async () => {
        if (confirm(`Are you sure you want to delete "${circuit.name || "Untitled Circuit"}"?`)) {
          try {
            await fetch(`${apiBaseUrl}/api/circuits/${circuit.id}`, {
              method: "DELETE",
              headers: {
                "Content-Type": "application/json",
              },
              credentials: "include",
            });

            this.showCircuitGrid();

            this.loadCircuits();

            notify("Circuit deleted.", "success");
          } catch (error) {
            Logger.error("Failed to delete circuit:", error);
            notify("Failed to delete the circuit. Try again.", "error");
          }
        }
      });
    }

    const commentBtn = document.getElementById("post-comment-btn");
    const commentText = document.getElementById("comment-text") as HTMLTextAreaElement;
    if (commentBtn && commentText) {
      commentBtn.addEventListener("click", () => {
        if (commentText.value.trim()) {
          this.addComment(circuit.id, commentText.value);
          commentText.value = "";
        }
      });
    }
  }

  private switchTab(tab: "browse" | "my-circuits" | "shared-me"): void {
    this.currentTab = tab;

    const tabs = document.querySelectorAll(".tab");
    tabs.forEach(t => {
      if (t.getAttribute("data-tab") === tab) {
        t.classList.add("active");
      } else {
        t.classList.remove("active");
      }
    });

    this.loadCircuits();

    this.showCircuitGrid();
  }

  private showCircuitGrid(): void {
    if (!this.circuitGridElement || !this.detailViewElement) return;

    this.detailViewElement.style.display = "none";
    this.circuitGridElement.style.display = "grid";
    this.selectedCircuitId = null;
  }

  private async searchCircuits(query: string): Promise<void> {
    if (!this.circuitGridElement) return;

    this.circuitGridElement.innerHTML = `<div class="loading-indicator">Searching…</div>`;

    if (query.trim() === "") {
      return this.loadCircuits();
    }

    try {
      const searchResults = await this.circuitService.searchCircuits(query);

      if (this.currentTab === "my-circuits") {
        this.currentCircuits = searchResults.filter(c => {
          if (typeof c.userId === "object" && c.userId !== null) {
            return c.userId._id === this.currentUserId;
          } else {
            return c.userId === this.currentUserId;
          }
        });
      } else {
        this.currentCircuits = searchResults.filter(c => {
          const isPublic = c.isPublic === true;

          let isNotOwned = false;
          if (typeof c.userId === "object" && c.userId !== null) {
            isNotOwned = c.userId._id !== this.currentUserId;
          } else {
            isNotOwned = c.userId !== this.currentUserId;
          }

          return isPublic && isNotOwned;
        });
      }

      this.renderCircuitGrid();

      if (this.currentCircuits.length === 0) {
        this.circuitGridElement.innerHTML = `
        <div class="no-results">
          <h3>No matches</h3>
          <p>Nothing matches “${escapeHtml(query)}”.</p>
        </div>
      `;
      }
    } catch (error) {
      Logger.error("Search failed:", error);
      this.circuitGridElement.innerHTML = `
      <div class="no-results">
        <h3>Search failed</h3>
        <p>Try again in a moment.</p>
      </div>
    `;
    }
  }

  private async useCircuit(circuit: CircuitEntry): Promise<void> {
    try {
      const docNameInputs = document.querySelectorAll(".docName") as NodeListOf<HTMLInputElement>;
      docNameInputs.forEach(input => {
        if (input && circuit.name) {
          input.value = circuit.name;
        }
      });

      const response = await fetch(`${apiBaseUrl}/api/circuits/${circuit.id}`, {
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch circuit: ${response.statusText}`);
      }

      const circuitData = await response.json();

      const circuitBoard = this.verilogConverter.circuitBoard;
      circuitBoard.clearCircuit();

      const componentMap = new Map<string, Component>();
      const portMap = new Map<string, Port>();

      if (circuitData.components && circuitData.components.length > 0) {
        for (const compData of circuitData.components) {
          const component = circuitBoard.createComponentByType(
            compData.type,
            compData.state.position
          );

          if (component) {
            component.setState(compData.state);

            componentMap.set(compData.id, component);

            component.inputs.forEach((port, index) => {
              const portId = compData.inputs?.[index]?.id || `${compData.id}-input-${index}`;
              portMap.set(portId, port);
            });

            component.outputs.forEach((port, index) => {
              const portId = compData.outputs?.[index]?.id || `${compData.id}-output-${index}`;
              portMap.set(portId, port);
            });

            circuitBoard.addComponent(component);
          }
        }

        if (circuitData.wires && circuitData.wires.length > 0) {
          for (const wireData of circuitData.wires) {
            const sourcePort = portMap.get(wireData.start?.portId);
            const targetPort = portMap.get(wireData.end?.portId);

            if (sourcePort && targetPort) {
              const wire = new Wire(sourcePort);
              const connected = wire.connect(targetPort);

              if (connected) {
                circuitBoard.addWire(wire);
              } else {
                Logger.warn(
                  `Failed to connect wire from ${wireData.start.portId} to ${wireData.end.portId}`
                );
              }
            } else {
              Logger.warn(
                `Missing ports for wire: source=${wireData.start?.portId}, target=${wireData.end?.portId}`
              );
            }
          }
        } else {
        }

        circuitBoard.simulate();
        circuitBoard.draw();

        // Store the circuit ID and Name so Ctrl+S updates this circuit ONLY if name matches
        localStorage.setItem("currentCircuitId", circuit.id);
        localStorage.setItem("currentCircuitName", circuit.name || circuit.title || "Untitled");

        this.close();
        notify(`Opened “${circuit.name || circuit.title || "Untitled"}”.`, "success");
      } else {
        notify("This circuit is empty.", "info");
      }
    } catch (error) {
      Logger.error("Failed to load circuit:", error);
      notify("Failed to load circuit. Please try again.");
    }
  }
  /** Download in the same format as File → Download JSON, so the editor can open it again. */
  private downloadCircuit(circuit: CircuitEntry): void {
    const data = {
      components: circuit.components.map(({ id, type, state }) => ({ id, type, state })),
      wires: circuit.wires.map(wire => ({
        id: wire.id,
        fromComponentId: wire.start?.componentId,
        fromPortId: wire.start?.portId,
        toComponentId: wire.end?.componentId,
        toPortId: wire.end?.portId,
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `${(circuit.name || "circuit").trim().replace(/\s+/g, "_")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private isLiked(circuit: CircuitEntry): boolean {
    return (circuit.likedBy ?? []).includes(this.currentUserId);
  }

  private async toggleLike(circuit: CircuitEntry): Promise<void> {
    const button = document.getElementById("like-circuit-btn") as HTMLButtonElement | null;
    if (button) button.disabled = true;

    const liked = !this.isLiked(circuit);
    try {
      const likes = await this.circuitService.setCircuitLiked(circuit.id, liked);
      const others = (circuit.likedBy ?? []).filter(id => id !== this.currentUserId);
      const likedBy = liked ? [...others, this.currentUserId] : others;

      Object.assign(circuit, { likes, likedBy });
      const listed = this.currentCircuits.find(c => c.id === circuit.id);
      if (listed) Object.assign(listed, { likes, likedBy });
      this.renderCircuitGrid();
      if (this.selectedCircuitId === circuit.id) this.renderCircuitDetail(circuit);
    } catch (error) {
      Logger.error("Like operation failed:", error);
      notify("Failed to update the like. Try again.", "error");
      if (button) button.disabled = false;
    }
  }

  private async addComment(circuitId: string, text: string): Promise<void> {
    try {
      const comment = {
        authorId: this.currentUserId,
        authorName: "Current User",
        text: text.trim(),
      };

      await this.circuitService.addComment(circuitId, comment);

      this.viewCircuitDetails(circuitId);
    } catch (error) {
      Logger.error("Comment failed:", error);
      notify("Failed to add comment. Please try again.");
    }
  }
}
