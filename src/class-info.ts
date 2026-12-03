// The class shown on the site. The admin page writes these to KV; until it
// has, the site shows the defaults below.

export type ClassStatus = "open" | "wrapped" | "standby";

export interface ClassInfo {
  status: ClassStatus;
  song: string;
  artist: string;
  /** YYYY-MM-DD */
  date: string;
  /** 24-hour HH:MM */
  startTime: string;
  endTime: string;
  venue: string;
  address: string;
  /** Shown on the chip, e.g. "Wyoming, MI". */
  city: string;
  /** e.g. "13+" */
  ages: string;
  /** e.g. "Beginner/intermediate, all levels welcome" */
  level: string;
  priceCents: number;
  /** Paragraphs separated by blank lines. **word** is highlighted. */
  description: string;
  /** URL of the flyer image or video. */
  flyer: string;
  flyerType: "image" | "video";
  /** Still image for a video flyer and for link previews. */
  poster: string;
  /** Set once "End class" has added this class to the past gallery. */
  archived?: boolean;
}

export interface PastClass {
  title: string;
  /** Display date, e.g. "May 28, 2026". */
  date: string;
  /** e.g. "w/ Isabella · Moveir Dance Studio" */
  credit: string;
  media: string;
  mediaType: "image" | "video";
  poster: string;
}

export const CLASS_KEY = "class";
export const PAST_KEY = "past";

export const DEFAULT_CLASS: ClassInfo = {
  status: "open",
  song: "Drip",
  artist: "ATEEZ",
  date: "2026-12-04",
  startTime: "19:00",
  endTime: "20:00",
  venue: "Moveir Dance Studio",
  address: "2485 Burlingame Ave SW, Wyoming, MI",
  city: "Wyoming, MI",
  ages: "13+",
  level: "Beginner/intermediate, all levels welcome",
  priceCents: 1500,
  description:
    "Join our **K-Pop Dance Class** and learn the choreography to **Drip** by **ATEEZ**.\n\n" +
    "This high-energy beginner/intermediate class (all levels welcome) is taught by **Isabella Icelene** of **Hoodiez**, bringing her style, experience, and passion straight to the studio.",
  flyer: "/hero.jpg",
  flyerType: "image",
  poster: "/hero.jpg",
};

export const DEFAULT_PAST: PastClass[] = [
  {
    title: "It's Me — ILLIT",
    date: "May 28, 2026",
    credit: "w/ Isabella Icelene · Moveir Dance Studio",
    media: "/past/illit.mp4",
    mediaType: "video",
    poster: "/past/illit.jpg",
  },
  {
    title: "\"Stick With You\" — TXT",
    date: "May 14, 2026",
    credit: "w/ Isabella · Moveir Dance Studio",
    media: "/past/stickwithyou.jpg",
    mediaType: "image",
    poster: "/past/stickwithyou.jpg",
  },
  {
    title: "\"Golden\" — KPDH",
    date: "April 18, 2026",
    credit: "w/ Nessa Maria & Isabella · Expressions, GR",
    media: "/past/nessa.mp4",
    mediaType: "video",
    poster: "/past/nessa.jpg",
  },
];

/** The gallery card for a class that has ended. */
export const pastCardFor = (c: ClassInfo): PastClass => ({
  title: `${c.song} — ${c.artist}`,
  date: longDateLabel(c),
  credit: c.venue,
  media: c.flyer,
  mediaType: c.flyerType,
  poster: c.poster,
});

// ── Display formats ──

/** Used for the Stripe product and page headings. */
export const className = (c: ClassInfo) => `${c.song} - ${c.artist} K-Pop Dance Class`;

const day = (c: ClassInfo) => new Date(`${c.date}T12:00:00Z`);
const fmt = (c: ClassInfo, options: Intl.DateTimeFormatOptions) =>
  day(c).toLocaleDateString("en-US", { timeZone: "UTC", ...options });

/** "Fri, Dec 4, 2026" */
export const dateLabel = (c: ClassInfo) =>
  fmt(c, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
/** "Fri, Dec 4" */
export const shortDateLabel = (c: ClassInfo) => fmt(c, { weekday: "short", month: "short", day: "numeric" });
/** "December 4, 2026" */
export const longDateLabel = (c: ClassInfo) => fmt(c, { month: "long", day: "numeric", year: "numeric" });

const hour = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
};
/** "7 PM - 8 PM" */
export const timeLabel = (c: ClassInfo) => `${hour(c.startTime)} - ${hour(c.endTime)}`;

/** "$15" or "$12.50" */
export const priceLabel = (c: ClassInfo) =>
  `$${c.priceCents % 100 ? (c.priceCents / 100).toFixed(2) : c.priceCents / 100}`;

/** Shown on the Stripe receipt. */
export const paymentDescription = (c: ClassInfo) =>
  `${className(c)} | ${dateLabel(c)}, ${timeLabel(c)} | ${c.venue} | ${c.address}`;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Description text to HTML paragraphs. Everything is escaped first. A
 * highlighted song name gets the underlined style.
 */
export const descriptionHtml = (c: ClassInfo) => {
  const song = escapeHtml(c.song);
  const highlight = (_: string, text: string) =>
    `<span class="${text === song ? "mystery-blank" : "highlight"}">${text}</span>`;
  return c.description
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\*\*(.+?)\*\*/g, highlight)}</p>`)
    .join("\n    ");
};

export { escapeHtml };
