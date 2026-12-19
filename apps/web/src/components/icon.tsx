const paths = {
  collapse: "M3 4h18v16H3zM9 4v16m7-11-3 3 3 3",
  expand: "M3 4h18v16H3zM9 4v16m5-11 3 3-3 3",
  diagram: "M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4M6 16v-4h12v4",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  board: "M3 4h18v16H3z M9 4v16 M15 4v16",
  backlog: "M9 6h12M9 12h12M9 18h12 M3 6h1M3 12h1M3 18h1",
  shield: "M12 2 3.5 5.5v6q0 7 8.5 10.5 8.5-3.5 8.5-10.5v-6Z M8 12l3 3 5-6",
  docs: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  layers: "m2 7 10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  code: "m7 7-5 5 5 5M17 7l5 5-5 5M14 3l-4 18",
  logout: "M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5",
  panel: "M3 4h18v16H3zM9 4v16",
  inspector: "M3 4h18v16H3zM15 4v16M6 9l3 3-3 3",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z",
  mail: "M2 5h20v14H2zM2 6l10 7L22 6",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 15v2",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hidden: "M3 3l18 18M10 5q7-1 12 7l-3 4M6 6l-4 6q6 9 14 6",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2q0-5 8-5t8 5v2",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  play: "M7 4v16l13-8z",
  pause: "M8 5v14m8-14v14",
  plus: "M4 12h16M12 4v16",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5",
  sliders: "M3 7h6m4 0h8M3 17h9m4 0h5M9 4h4v6H9zM12 14h4v6h-4z",
  tag: "M3 3h9l10 10-9 9L3 12zM8 8h.1",
  check: "m4 12 5 5L20 6",
  close: "m6 6 12 12M18 6 6 18",
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="wordmark">
      <span className="brand-mark" aria-hidden="true" />
      <span className="brand-name">TaskFlow</span>
    </span>
  );
}
