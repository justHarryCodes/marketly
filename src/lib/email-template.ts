// One layout for every email. All values are escaped here, so callers pass plain text.
export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type EmailContent = {
  store: string; heading: string; paragraphs?: string[]; code?: string;
  button?: { label: string; url: string };
  products?: { name: string; price: string; was?: string; image: string; url: string }[];
  footer?: string; unsubscribeUrl?: string;
};

export function renderEmail(c: EmailContent) {
  const e = escapeHtml;
  const p = (c.paragraphs ?? []).filter(Boolean);
  const products = c.products ?? [];
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff">
<tr><td style="background:#c8102e;color:#ffffff;padding:16px 20px;font-size:20px;font-weight:bold">${e(c.store)}</td></tr>
<tr><td style="padding:20px"><h1 style="margin:0 0 12px;font-size:22px">${e(c.heading)}</h1>
${p.map((t) => `<p style="margin:0 0 12px;line-height:1.5">${e(t).replace(/\n/g, "<br>")}</p>`).join("")}
${c.code ? `<p style="margin:16px 0;font-size:30px;font-weight:bold;letter-spacing:6px;text-align:center;border:2px dashed #c8102e;padding:12px">${e(c.code)}</p>` : ""}
${products.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${products.map((x) => `<tr>
<td width="96" style="padding:6px 0"><a href="${e(x.url)}"><img src="${e(x.image)}" width="88" height="88" alt="" style="object-fit:cover;display:block"></a></td>
<td style="padding:6px 8px"><a href="${e(x.url)}" style="color:#18181b;text-decoration:none">${e(x.name)}</a><br><b style="color:#c8102e">${e(x.price)}</b> ${x.was ? `<s style="color:#71717a">${e(x.was)}</s>` : ""}</td></tr>`).join("")}</table>` : ""}
${c.button ? `<p style="margin:18px 0 0"><a href="${e(c.button.url)}" style="display:inline-block;background:#c8102e;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px">${e(c.button.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:14px 20px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a">${c.footer ? e(c.footer) : e(c.store)}
${c.unsubscribeUrl ? `<br><a href="${e(c.unsubscribeUrl)}" style="color:#71717a">Unsubscribe from promotional emails</a>` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    c.heading, ...p, c.code,
    ...products.map((x) => `${x.name} - ${x.price}\n${x.url}`),
    c.button && `${c.button.label}: ${c.button.url}`,
    c.footer,
    c.unsubscribeUrl && `Unsubscribe: ${c.unsubscribeUrl}`,
  ].filter(Boolean).join("\n\n");
  return { html, text };
}
