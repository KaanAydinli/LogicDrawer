/**
 * Menubar behavior for [data-menu] elements: a click opens a menu, while one is open hovering
 * another trigger switches to it, and a click outside, Escape or choosing an item closes it.
 */
export function setupMenus(root: ParentNode = document): void {
  const menus = Array.from(root.querySelectorAll<HTMLElement>("[data-menu]"));
  if (menus.length === 0) return;

  const popoverOf = (menu: HTMLElement) => menu.querySelector<HTMLElement>(".menu-popover");
  const isOpen = () => menus.some(menu => menu.classList.contains("open"));

  const closeAll = () => {
    menus.forEach(menu => {
      menu.classList.remove("open");
      popoverOf(menu)?.classList.remove("show");
    });
  };

  const open = (menu: HTMLElement) => {
    closeAll();
    menu.classList.add("open");
    popoverOf(menu)?.classList.add("show");
  };

  menus.forEach(menu => {
    const trigger = menu.querySelector<HTMLElement>(".menu-trigger");
    const popover = popoverOf(menu);
    if (!trigger || !popover) return;

    trigger.addEventListener("click", event => {
      event.stopPropagation();
      if (menu.classList.contains("open")) closeAll();
      else open(menu);
    });

    trigger.addEventListener("mouseenter", () => {
      if (isOpen() && !menu.classList.contains("open")) open(menu);
    });

    popover.addEventListener("click", event => {
      event.stopPropagation();
      if ((event.target as HTMLElement).closest(".menu-item")) closeAll();
    });
  });

  document.addEventListener("click", closeAll);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeAll();
  });
  window.addEventListener("blur", closeAll);
}
