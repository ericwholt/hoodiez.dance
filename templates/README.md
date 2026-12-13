# Page templates

`public/index.html` is whatever should be live at the site root right now. These
files are the swappable sources for each state. They are **not** served by Vercel
(only `public/` is), so editing them never changes the live site until you copy
one over `public/index.html`.

| File | When it's the live page |
|------|--------------------------|
| `standby.html` | **No class is posted** (the default). "Check back soon", notify-me signup, and a gallery of past classes. This is what's live now. |
| `class-registration.html` | **A class is open for sign-ups.** Full registration form with Stripe checkout, waivers, and signature pad. |
| `class-finished.html` | *(Optional)* A just-ended class, stamped "CLASS WRAPPED", form removed. Use it for a few days after a class if you want a dedicated wrap-up before reverting to `standby.html`. |

## Switching states

From the repo root:

```bash
# A new class is open for registration:
cp templates/class-registration.html public/index.html
#   then edit public/index.html: title/meta, hero (public/hero.mp4 + hero.jpg),
#   info chips (date/time/location/price), description, and the $ amount in
#   both the submit button and api/checkout.js.
#   Set a unique classId in the form's JSON payload (e.g. angel-bite-txt-2026-12-16).
#   Match it in api/checkout.js (CLASS_ID) and public/thanks.html (data.classId),
#   and update the confirmation date. Old forms without the matching ID are closed.

# Back to the default "no class" page:
cp templates/standby.html public/index.html
```

When you change `standby.html` (e.g. add the class that just ended to the
"Recent Classes" gallery), edit `templates/standby.html` and copy it to
`public/index.html` so the two stay in sync.

## Past-class gallery (standby)

Gallery thumbnails live in `public/past/`. Each card is a flyer (`<video>` with a
`poster`, or a static `<img>`). To add the class that just wrapped, drop its
flyer into `public/past/` and add an `<article class="past-card">` block in the
gallery, mirroring the existing cards. Keep it to the most recent few.
