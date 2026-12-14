function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatEmailTime(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    return { label: String(timestamp), iso: String(timestamp) };
  }
  const pad = (value) => String(value).padStart(2, '0');
  return {
    label: `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, `
      + `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`,
    iso: date.toISOString(),
  };
}

function safeLogoUrl(logoUrl) {
  let parsed;
  try {
    parsed = new URL(logoUrl);
  } catch {
    throw new Error('A secure Idilewa logo URL is required.');
  }
  if (parsed.protocol !== 'https:') throw new Error('A secure Idilewa logo URL is required.');
  return escapeHtml(parsed.href);
}

// One card layout for account email. The colours are repeated inline and the
// document is locked to light mode so Gmail dark mode does not flatten it.
// The Supabase edge function auth-activity mirrors this markup.
export function renderAccountActivityEmail({
  heading,
  message,
  timeLabel,
  isoTime,
  logoUrl,
  ctaUrl = 'https://idilewa.com',
  ctaLabel = 'Open Idilewa',
  supportEmail = 'idilewa2026@gmail.com',
}) {
  const logo = safeLogoUrl(logoUrl);
  const safeHeading = escapeHtml(heading);
  const safeMessage = escapeHtml(message);
  const safeTime = escapeHtml(timeLabel);
  const safeIso = escapeHtml(isoTime);
  const safeCtaUrl = escapeHtml(ctaUrl);
  const safeCtaLabel = escapeHtml(ctaLabel);
  const safeSupport = escapeHtml(supportEmail);
  const privacyUrl = `${new URL(ctaUrl).origin}/?view=privacy`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <title>${safeHeading}</title>
  </head>
  <body style="margin:0;padding:0;background:#F1F5F1;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safeHeading}. ${safeMessage}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F1F5F1" style="background:#F1F5F1;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
            <tr>
              <td style="padding:0 0 12px;font:700 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#0E7C4A;">Account activity</td>
            </tr>
            <tr>
              <td>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1px solid #E1EBE3;border-radius:18px;">
                  <tr>
                    <td bgcolor="#0E4D34" style="background:#0E4D34;padding:22px 28px;border-radius:17px 17px 0 0;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="padding-right:12px;"><img src="${logo}" width="40" height="40" alt="Idilewa" style="display:block;width:40px;height:40px;border:0;border-radius:10px;"></td>
                          <td>
                            <div style="font:800 20px/1.1 Arial,Helvetica,sans-serif;color:#FFFFFF;letter-spacing:-0.3px;">Ìdíléwa</div>
                            <div style="padding-top:5px;font:600 11px/1.2 Arial,Helvetica,sans-serif;color:#CFE6D8;letter-spacing:0.6px;">Our Language. Our Future.</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:30px 28px 6px;">
                      <h1 style="margin:0 0 12px;font:800 24px/1.3 Arial,Helvetica,sans-serif;color:#173F32;letter-spacing:-0.4px;">${safeHeading}</h1>
                      <p style="margin:0 0 22px;font:400 16px/1.6 Arial,Helvetica,sans-serif;color:#475569;">${safeMessage}</p>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F7FAF7;border:1px solid #E1EBE3;border-radius:12px;">
                        <tr>
                          <td style="padding:14px 16px;">
                            <div style="font:700 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#64748B;">When</div>
                            <div style="padding-top:4px;font:700 15px/1.45 Arial,Helvetica,sans-serif;color:#173F32;">${safeTime}</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:22px 28px 30px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td bgcolor="#0E4D34" style="background:#0E4D34;border-radius:999px;">
                            <a href="${safeCtaUrl}" style="display:inline-block;padding:14px 26px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none;border-radius:999px;">${safeCtaLabel}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 4px 0;font:400 13px/1.65 Arial,Helvetica,sans-serif;color:#64748B;">
                If this was not you, change your password on the <a href="${safeCtaUrl}" style="color:#0E4D34;font-weight:700;text-decoration:underline;">Idilewa sign-in page</a> and <a href="mailto:${safeSupport}" style="color:#0E4D34;font-weight:700;text-decoration:underline;">contact support</a>.
              </td>
            </tr>
            <tr>
              <td style="padding:16px 4px 0;font:400 12px/1.7 Arial,Helvetica,sans-serif;color:#94A3B8;">
                You received this email because of activity on your Idilewa account.<br>
                <a href="${escapeHtml(privacyUrl)}" style="color:#64748B;text-decoration:underline;">Privacy</a> ·
                <a href="mailto:${safeSupport}" style="color:#64748B;text-decoration:underline;">Support</a> ·
                Ìdíléwa, Keep your language close.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${heading}

${message}

When: ${timeLabel} (${isoTime})

If this was not you, change your password on the Idilewa sign-in page (${ctaUrl}) and contact support (${supportEmail}).

The Idilewa team · Keep your language close.`;

  return { html, text };
}
