// HTML for the admin pages: the dashboard (layout B) and the class form.
import {
  type ClassInfo,
  type PastClass,
  className,
  dateLabel,
  escapeHtml as e,
  priceLabel,
  timeLabel,
} from "../class-info.ts";

const STATUS_LABEL: Record<ClassInfo["status"], string> = {
  open: "Open for sign-ups",
  wrapped: "Class wrapped",
  standby: "Standby (no class)",
};

const layout = (title: string, who: string, body: string) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${e(title)} · Hoodiez Admin</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&family=Press+Start+2P&display=swap" rel="stylesheet">
<style>
  :root { --ink:#050505; --mid:#30303c; --mint:#00fce4; --mintl:#c0fcf0; --cream:#fcf0c0; --teal:#6c9c9c; --input:#e6f2ff; --err:#ff8fa3; }
  * { box-sizing:border-box; margin:0; }
  body { background:var(--ink); color:#fff; font:15px/1.45 'Outfit',system-ui,sans-serif; padding:16px; }
  main { max-width:760px; margin:0 auto; }
  a { color:var(--mintl); }
  .px { font-family:'Press Start 2P',monospace; letter-spacing:.02em; }
  .bar { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px; flex-wrap:wrap; }
  .bar .px { color:var(--mint); font-size:12px; text-decoration:none; }
  .who { color:var(--mintl); font-size:13px; opacity:.8; }
  .btn { display:inline-block; border:3px solid var(--ink); background:var(--mint); color:var(--ink); font:10px/1 'Press Start 2P',monospace;
         padding:11px 12px; box-shadow:3px 3px 0 var(--teal); cursor:pointer; text-decoration:none; white-space:nowrap; }
  .btn:active { transform:translate(2px,2px); box-shadow:1px 1px 0 var(--teal); }
  .btn.ghost { background:transparent; color:var(--mint); border-color:var(--mint); box-shadow:3px 3px 0 var(--ink); }
  .live .btn.ghost { color:var(--ink); border-color:var(--ink); box-shadow:3px 3px 0 var(--teal); }
  .btn.quiet { background:transparent; color:var(--mintl); border:2px solid var(--teal); box-shadow:none; padding:12px 13px; }
  .btn.cream { background:var(--cream); }
  .card { background:var(--mid); border-radius:8px; padding:16px; margin-bottom:16px; }
  .live { display:flex; gap:14px; align-items:center; background:var(--cream); color:var(--ink); border-radius:8px; padding:14px; margin-bottom:16px; flex-wrap:wrap; }
  .live h2 { font-size:18px; margin:6px 0 2px; }
  .live .info { flex:1; min-width:200px; }
  .meta { font-size:13px; opacity:.85; }
  .thumb { width:72px; height:90px; object-fit:cover; border-radius:4px; background:var(--teal); flex:none; }
  .pill { display:inline-block; font:9px/1 'Press Start 2P',monospace; background:var(--mint); color:var(--ink); border:2px solid var(--ink); padding:4px 6px; }
  .acts { display:flex; flex-direction:column; gap:8px; }
  .acts form { display:contents; }
  .past-h { color:var(--mint); font-size:10px; margin-bottom:8px; }
  .it { display:flex; gap:12px; align-items:center; padding:10px 0; border-top:1px solid #444452; }
  .it .thumb { width:40px; height:50px; }
  .it .meta { color:var(--mintl); }
  .it form { margin-left:auto; }
  .empty { color:var(--mintl); font-size:13px; }
  label { display:block; margin-bottom:12px; }
  label > span { display:block; font-size:13px; color:var(--mintl); margin-bottom:4px; }
  label small { color:var(--mintl); opacity:.75; font-size:12px; }
  input, select, textarea { width:100%; background:var(--input); color:var(--ink); border:2px solid transparent; border-radius:6px; padding:9px 10px; font:15px 'Outfit',sans-serif; }
  input:focus, select:focus, textarea:focus { outline:none; border-color:var(--mint); }
  input[type=file] { background:var(--mid); color:#fff; border:2px dashed var(--teal); }
  textarea { min-height:130px; resize:vertical; }
  .row { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .current { display:flex; gap:10px; align-items:center; font-size:13px; color:var(--mintl); margin-bottom:6px; }
  .current .thumb { width:44px; height:55px; }
  .error { background:var(--err); color:var(--ink); border-radius:6px; padding:10px 12px; margin-bottom:14px; font-weight:600; }
  .foot { display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; margin-top:6px; }
  @media (max-width:520px) { .row { grid-template-columns:1fr; } .acts { flex-direction:row; flex-wrap:wrap; } }
</style></head>
<body><main>
<div class="bar"><a class="px" href="/">HOODIEZ ADMIN</a><span class="who">${who ? `Signed in as ${e(who)}` : ""}</span></div>
${body}
</main></body></html>`;

const thumb = (src: string, type: "image" | "video", poster: string, cls = "thumb") =>
  type === "video" && !poster
    ? `<video class="${cls}" src="${e(src)}" muted playsinline preload="metadata"></video>`
    : `<img class="${cls}" src="${e(type === "video" ? poster : src)}" alt="">`;

export const dashboardPage = (who: string, c: ClassInfo, past: PastClass[]) => {
  const live = `<div class="live">
    ${thumb(c.flyer, c.flyerType, c.poster)}
    <div class="info">
      <span class="pill">LIVE · ${e(STATUS_LABEL[c.status].toUpperCase())}</span>
      <h2>${e(className(c))}</h2>
      <div class="meta">${e(dateLabel(c))} · ${e(timeLabel(c))} · ${e(c.venue)} · ${e(priceLabel(c))}</div>
    </div>
    <div class="acts">
      <a class="btn ghost" href="/edit">EDIT</a>
      ${c.status !== "standby" ? `<form method="post" action="/end" onsubmit="return confirm('End this class? It moves to the past-classes gallery and the site goes back to standby.')"><button class="btn cream">END CLASS</button></form>` : ""}
    </div>
  </div>`;
  const pastList = past.length
    ? past
        .map(
          (p, i) => `<div class="it">${thumb(p.media, p.mediaType, p.poster)}
      <div><b>${e(p.title)}</b><div class="meta">${e(p.date)}</div></div>
      <form method="post" action="/past/remove" onsubmit="return confirm('Remove ${e(p.title).replace(/'/g, "\\'")} from the gallery?')">
        <input type="hidden" name="index" value="${i}"><button class="btn ghost">REMOVE</button></form></div>`,
        )
        .join("\n")
    : `<p class="empty">No past classes yet.</p>`;
  return layout(
    "Dashboard",
    who,
    `<div class="bar" style="margin-bottom:12px"><span></span><a class="btn" href="/edit?new=1">+ NEW CLASS</a></div>
    ${live}
    <div class="card"><div class="px past-h">PAST CLASSES · SHOWN ON STANDBY</div>${pastList}</div>`,
  );
};

const field = (label: string, name: string, value: string, attrs = "", hint = "") =>
  `<label><span>${label}${hint ? ` <small>${hint}</small>` : ""}</span><input name="${name}" value="${e(value)}" ${attrs}></label>`;

export const classFormPage = (who: string, c: ClassInfo, opts: { isNew: boolean; error?: string }) => {
  const price = (c.priceCents / 100).toFixed(2).replace(/\.00$/, "");
  const statuses = (["open", "wrapped", "standby"] as const)
    .map((s) => `<option value="${s}"${s === c.status ? " selected" : ""}>${STATUS_LABEL[s]}</option>`)
    .join("");
  const currentFlyer = c.flyer
    ? `<div class="current">${thumb(c.flyer, c.flyerType, c.poster)} Current flyer. Choose a file to replace it.</div>`
    : "";
  return layout(
    opts.isNew ? "New class" : "Edit class",
    who,
    `<form method="post" action="/save" enctype="multipart/form-data" class="card">
    <h2 class="px" style="font-size:12px;color:var(--mint);margin-bottom:16px">${opts.isNew ? "NEW CLASS" : "EDIT CLASS"}</h2>
    ${opts.error ? `<div class="error">${e(opts.error)}</div>` : ""}
    <input type="hidden" name="isNew" value="${opts.isNew ? "1" : ""}">
    <label><span>Status</span><select name="status">${statuses}</select></label>
    <div class="row">${field("Song", "song", c.song, "required")}${field("Artist", "artist", c.artist, "required")}</div>
    <div class="row">${field("Date", "date", c.date, 'type="date" required')}${field("Price ($)", "price", price, 'type="number" min="1" max="1000" step="0.01" required')}</div>
    <div class="row">${field("Start time", "startTime", c.startTime, 'type="time" required')}${field("End time", "endTime", c.endTime, 'type="time" required')}</div>
    <div class="row">${field("Venue", "venue", c.venue, "required")}${field("City", "city", c.city, "required", "shown on the chip")}</div>
    ${field("Address", "address", c.address, "required", "shown on the Stripe receipt")}
    <div class="row">${field("Ages", "ages", c.ages, "required", "e.g. 13+")}${field("Level", "level", c.level, "required")}</div>
    <label><span>Description <small>Leave a blank line between paragraphs. Put **stars** around words to highlight them.</small></span>
      <textarea name="description" required>${e(c.description)}</textarea></label>
    <label><span>Flyer <small>image or video, up to 25 MB</small></span>
      ${currentFlyer}<input type="file" name="flyer" accept="image/*,video/mp4,video/webm,video/quicktime"></label>
    <label><span>Preview image <small>needed for a video flyer; used for link previews</small></span>
      <input type="file" name="poster" accept="image/*"></label>
    <div class="foot">
      <a class="btn quiet" href="/">CANCEL</a>
      <button class="btn ghost" formaction="/preview" formtarget="_blank">PREVIEW</button>
      <button class="btn">PUBLISH</button>
    </div>
  </form>`,
  );
};
