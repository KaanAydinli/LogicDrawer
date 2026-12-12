/**
 * Non-blocking notifications. Replaces window.alert for status messages.
 */
export type NotifyKind = "success" | "error" | "info";

const ERROR_PATTERN =
  /\b(error|fail|failed|failure|invalid|not available|could not|couldn't|unable)\b/i;

function getStack(): HTMLElement {
  let stack = document.querySelector<HTMLElement>(".toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toast-stack";
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    document.body.appendChild(stack);
  }
  return stack;
}

/**
 * Show a short message at the bottom of the screen. When no kind is given, messages that read
 * like failures are shown as errors.
 */
export function notify(message: unknown, kind?: NotifyKind): void {
  const text = String(message ?? "");
  const resolvedKind: NotifyKind = kind ?? (ERROR_PATTERN.test(text) ? "error" : "success");

  const toast = document.createElement("div");
  toast.className = `toast toast-${resolvedKind}`;
  toast.textContent = text;
  getStack().appendChild(toast);

  const duration = Math.min(9000, 2600 + text.length * 40);
  const dismiss = () => {
    toast.classList.add("leaving");
    window.setTimeout(() => toast.remove(), 200);
  };
  const timer = window.setTimeout(dismiss, duration);
  toast.addEventListener("click", () => {
    window.clearTimeout(timer);
    dismiss();
  });
}
