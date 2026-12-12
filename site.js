// Shared behavior of the public pages: sticky header border, mobile menu, footer year.
const nav = document.getElementById("nav");
const burger = document.getElementById("burger");
const tray = document.getElementById("mobileTray");

const onScroll = () => nav?.classList.toggle("scrolled", window.scrollY > 4);
document.addEventListener("scroll", onScroll, { passive: true });
onScroll();

if (burger && tray) {
  const setOpen = open => {
    tray.classList.toggle("open", open);
    burger.setAttribute("aria-expanded", String(open));
  };
  burger.addEventListener("click", () => setOpen(!tray.classList.contains("open")));
  tray.querySelectorAll("a").forEach(link => link.addEventListener("click", () => setOpen(false)));
  window.matchMedia("(min-width: 961px)").addEventListener("change", event => {
    if (event.matches) setOpen(false);
  });
}

document.querySelectorAll("[data-year]").forEach(el => {
  el.textContent = String(new Date().getFullYear());
});

/** Compact count for the stats UI: 1234 -> "1,234". */
export function formatCount(value) {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-US") : "–";
}
