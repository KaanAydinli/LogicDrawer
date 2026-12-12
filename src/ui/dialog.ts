/**
 * Builds a dialog with the shared .modal markup (see styles.css). Closes on the close button,
 * a click on the backdrop and Escape.
 */
export interface DialogHandle {
  overlay: HTMLElement;
  body: HTMLElement;
  footer: HTMLElement;
  close: () => void;
}

export interface DialogOptions {
  title: string;
  className?: string;
  size?: "sm" | "md" | "lg" | "auto";
  onClose?: () => void;
}

const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>';

export function createDialog(options: DialogOptions): DialogHandle {
  const overlay = document.createElement("div");
  overlay.className = `modal active ${options.className ?? ""}`.trim();
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  const content = document.createElement("div");
  const sizeClass = options.size && options.size !== "md" ? ` modal-${options.size}` : "";
  content.className = `modal-content${sizeClass}`;

  const header = document.createElement("div");
  header.className = "modal-header";
  const title = document.createElement("h2");
  title.textContent = options.title;
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "icon-button";
  closeButton.setAttribute("aria-label", "Close");
  closeButton.innerHTML = CLOSE_ICON;
  header.append(title, closeButton);

  const body = document.createElement("div");
  body.className = "modal-body";

  const footer = document.createElement("div");
  footer.className = "modal-footer modal-footer-end";

  content.append(header, body, footer);
  overlay.appendChild(content);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };

  function close() {
    document.removeEventListener("keydown", onKeyDown, true);
    overlay.remove();
    options.onClose?.();
  }

  closeButton.addEventListener("click", close);
  overlay.addEventListener("mousedown", event => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKeyDown, true);

  document.body.appendChild(overlay);
  return { overlay, body, footer, close };
}

export function createButton(
  label: string,
  variant: "default" | "primary" | "danger" = "default"
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = variant === "default" ? "btn" : `btn btn-${variant}`;
  button.textContent = label;
  return button;
}
