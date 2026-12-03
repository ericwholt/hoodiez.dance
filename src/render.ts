// Fills a page template from public/_pages with the current class. Each
// template marks the parts that change with data-slot="name".
import type { Element, HTMLRewriter as HTMLRewriterType } from "@cloudflare/workers-types/index.ts";
import {
  type ClassInfo,
  type PastClass,
  className,
  dateLabel,
  descriptionHtml,
  escapeHtml,
  longDateLabel,
  priceLabel,
  shortDateLabel,
  timeLabel,
} from "./class-info.ts";

declare const HTMLRewriter: typeof HTMLRewriterType;

type Fill = { text?: string; html?: string; attrs?: Record<string, string>; replace?: string };

const flyerHtml = (c: ClassInfo) => {
  const label = escapeHtml(`K-pop dance class flyer for ${c.song} - ${c.artist}`);
  return c.flyerType === "video"
    ? `<video class="hero__flyer" src="${escapeHtml(c.flyer)}" poster="${escapeHtml(c.poster)}" autoplay muted loop playsinline preload="metadata" aria-label="${label}"></video>`
    : `<img class="hero__flyer" src="${escapeHtml(c.flyer)}" alt="${label}">`;
};

const pastCardHtml = (p: PastClass) => {
  const label = escapeHtml(`${p.title} class flyer`);
  const media =
    p.mediaType === "video"
      ? `<video src="${escapeHtml(p.media)}" poster="${escapeHtml(p.poster)}" autoplay muted playsinline preload="none" aria-label="${label}"></video>`
      : `<img src="${escapeHtml(p.media)}" alt="${label}" loading="lazy">`;
  return `<article class="past-card">
        <div class="past-card__media">
          ${media}
          <span class="past-card__badge" aria-hidden="true">WRAPPED</span>
        </div>
        <div class="past-card__body">
          <p class="past-card__title">${escapeHtml(p.title)}</p>
          <p class="past-card__meta"><span>${escapeHtml(p.date)}</span>${escapeHtml(p.credit)}</p>
        </div>
      </article>`;
};

const slots = (c: ClassInfo, past: PastClass[], origin: string): Record<string, Fill> => {
  const songArtist = `${c.song} — ${c.artist}`;
  const price = priceLabel(c);
  const submit = `Register & Pay — ${price}`;
  const pageTitle =
    c.status === "wrapped"
      ? `${className(c)} (Finished) - Hoodiez`
      : `Dance “${c.song}” by ${c.artist} · ${shortDateLabel(c)}`;
  return {
    title: { text: pageTitle },
    "meta-description": {
      attrs: {
        content:
        c.status === "wrapped"
          ? `The ${c.song} - ${c.artist} K-pop dance class on ${longDateLabel(c)} has wrapped. Thanks for dancing with Hoodiez! Check back soon for the next class.`
          : `${c.song} - ${c.artist} K-pop dance class. ${longDateLabel(c)} at ${c.venue} in ${c.city}. ${c.level}, ages ${c.ages}, ${price}.`,
      },
    },
    "og-title": { attrs: { content: pageTitle } },
    "og-description": {
      attrs: { content: `Hoodiez K-pop dance class at ${c.venue}, ${c.city}. ${timeLabel(c)}, ${price}.` },
    },
    "og-image": { attrs: { content: new URL(c.poster, origin).href } },
    heading: { text: `${songArtist} K-Pop Dance Class — this class has finished` },
    flyer: { replace: flyerHtml(c) },
    "stamp-date": { text: `${longDateLabel(c).toUpperCase()} · THAT'S A WRAP` },
    date: { text: dateLabel(c) },
    time: { text: timeLabel(c) },
    city: { text: c.city },
    ages: { text: `Ages ${c.ages}` },
    "price-number": { text: price.slice(1) },
    description: { html: descriptionHtml(c) },
    "song-artist": { text: songArtist },
    // The page script puts this label back if checkout fails.
    submit: { text: submit, attrs: { "data-label": submit } },
    past: { html: past.map(pastCardHtml).join("\n      ") },
  };
};

/** The template for this status, filled in. `template` is the raw page. */
export const renderPage = (template: Response, c: ClassInfo, past: PastClass[], origin: string): Response => {
  const fills = slots(c, past, origin);
  const rewritten = new HTMLRewriter()
    .on("[data-slot]", {
      element(el: Element) {
        const name = el.getAttribute("data-slot")!;
        el.removeAttribute("data-slot");
        const fill = fills[name];
        if (!fill) return;
        for (const [attr, value] of Object.entries(fill.attrs ?? {})) el.setAttribute(attr, value);
        if (fill.text !== undefined) el.setInnerContent(fill.text);
        if (fill.html !== undefined) el.setInnerContent(fill.html, { html: true });
        if (fill.replace !== undefined) el.replace(fill.replace, { html: true });
      },
    })
    // The workers-types Response and the DOM Response are the same at runtime.
    .transform(template as never) as unknown as Response;
  const headers = new Headers(rewritten.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  // Short cache so admin edits show up within a minute.
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  return new Response(rewritten.body, { status: 200, headers });
};
