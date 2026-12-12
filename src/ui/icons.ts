/** Small stroke icons (24x24 viewBox) for UI built in TypeScript. */
const wrap = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

export const icons = {
  close: wrap('<path d="M6 6l12 12M18 6L6 18" />'),
  search: wrap('<circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" />'),
  trash: wrap(
    '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />'
  ),
  open: wrap(
    '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />'
  ),
  heart: wrap('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />'),
  download: wrap('<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />'),
  back: wrap('<path d="M15 6l-6 6 6 6" />'),
};
