import React from "react";

const baseProps = (size = 16, className = "") => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.85,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": "true",
  className,
});

export const IconBarChart = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <line x1="6" y1="20" x2="6" y2="14" />
    <line x1="12" y1="20" x2="12" y2="8" />
    <line x1="18" y1="20" x2="18" y2="4" />
  </svg>
);

export const IconShield = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
    <path d="M9.5 12l1.8 1.8L15 10" />
  </svg>
);

export const IconSun = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="4" />
    <line x1="12" y1="2" x2="12" y2="4.5" />
    <line x1="12" y1="19.5" x2="12" y2="22" />
    <line x1="4.9" y1="4.9" x2="6.7" y2="6.7" />
    <line x1="17.3" y1="17.3" x2="19.1" y2="19.1" />
    <line x1="2" y1="12" x2="4.5" y2="12" />
    <line x1="19.5" y1="12" x2="22" y2="12" />
    <line x1="4.9" y1="19.1" x2="6.7" y2="17.3" />
    <line x1="17.3" y1="6.7" x2="19.1" y2="4.9" />
  </svg>
);

export const IconMoon = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);

export const IconUpload = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 16V4" />
    <path d="M7.5 8.5L12 4l4.5 4.5" />
    <path d="M4 16.5v2a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5v-2" />
  </svg>
);

export const IconTable = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <line x1="3" y1="10" x2="21" y2="10" />
    <line x1="9" y1="10" x2="9" y2="20" />
  </svg>
);

export const IconMessage = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M21 14a2 2 0 0 1-2 2H8l-5 4V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

export const IconCode = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <polyline points="8 9 4 12 8 15" />
    <polyline points="16 9 20 12 16 15" />
    <line x1="13.5" y1="6" x2="10.5" y2="18" />
  </svg>
);

export const IconClock = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="9" />
    <polyline points="12 7 12 12 15.5 14" />
  </svg>
);

export const IconUser = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" />
  </svg>
);

export const IconUsers = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 19c1.2-3.4 3.8-5 6.5-5s5.3 1.6 6.5 5" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M16.5 14.5c2 .4 3.8 1.8 4.8 4.5" />
  </svg>
);

export const IconSettings = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </svg>
);

export const IconLogOut = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

export const IconCopy = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconDownload = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 4v12" />
    <path d="M7.5 11.5L12 16l4.5-4.5" />
    <path d="M4 20h16" />
  </svg>
);

export const IconTrash = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </svg>
);

export const IconCheck = ({ size = 14 }) => (
  <svg {...baseProps(size)}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const IconLock = ({ size = 14 }) => (
  <svg {...baseProps(size)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const IconAlert = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

export const IconRefresh = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" />
    <polyline points="21 3 21 8 16 8" />
  </svg>
);

export const IconPlay = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <polygon points="6 4 20 12 6 20 6 4" />
  </svg>
);

export const IconArrowRight = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

export const IconClean = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" />
    <path d="M5 18l.8 1.8L7.5 20.5l-1.7.7L5 23l-.8-1.8-1.7-.7 1.7-.7L5 18z" />
  </svg>
);

export const IconSliders = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="1" y1="14" x2="7" y2="14" />
    <line x1="9" y1="8" x2="15" y2="8" />
    <line x1="17" y1="16" x2="23" y2="16" />
  </svg>
);

export const IconCompare = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <rect x="3" y="4" width="7" height="16" rx="1.5" />
    <rect x="14" y="4" width="7" height="16" rx="1.5" />
    <path d="M10 10h4" />
    <path d="M14 14h-4" />
  </svg>
);

export const IconFolder = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" />
  </svg>
);
