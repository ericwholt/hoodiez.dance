// The KV namespace that holds the class and past-class gallery. The site
// Worker reads it; the admin Worker writes it.
import * as Cloudflare from "@alchemy.run/cloudflare";

export const Content = Cloudflare.KV.Namespace("Content");
