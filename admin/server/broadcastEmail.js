const TEMPLATE_STYLES = {
  announcement: { accent: '#1b4332', soft: '#edf6f0', kicker: 'News from Ìdíléwa', label: 'Announcement' },
  newsletter: { accent: '#7c4a2d', soft: '#fbf4ec', kicker: 'The language letter', label: 'Newsletter' },
  event: { accent: '#b08968', soft: '#fbf5ee', kicker: 'You are invited', label: 'Event invitation' },
  learning: { accent: '#2f6f5e', soft: '#eef8f4', kicker: 'A new lesson is ready', label: 'Learning update' },
  payment: { accent: '#8a6a2f', soft: '#fbf7ec', kicker: 'Your plan, clearly explained', label: 'Plan update' },
  safety: { accent: '#8a3d32', soft: '#fdf1ef', kicker: 'A safety note', label: 'Safety notice' },
  celebration: { accent: '#a56a2a', soft: '#fff7e8', kicker: 'A moment worth celebrating', label: 'Celebration' },
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function paragraphs(value) {
  return String(value || '')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p style="margin:0 0 16px;font:400 16px/1.65 'Nunito',Arial,sans-serif;color:#475569;">${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function templateStyle(template) {
  return TEMPLATE_STYLES[template] || TEMPLATE_STYLES.announcement;
}

export function renderBroadcastEmail({
  template = 'announcement',
  subject,
  title,
  body,
  ctaLabel = 'Open Ìdíléwa',
  ctaUrl = 'https://idilewa.com',
  supportEmail = 'idilewa2026@gmail.com',
}) {
  const style = templateStyle(template);
  const safeSubject = escapeHtml(subject);
  const safeTitle = escapeHtml(title);
  const safeCtaLabel = escapeHtml(ctaLabel || 'Open Ìdíléwa');
  const safeCtaUrl = escapeHtml(ctaUrl || 'https://idilewa.com');
  const safeSupport = escapeHtml(supportEmail);
  const preview = escapeHtml(String(body || '').replace(/\s+/g, ' ').slice(0, 180));
  const logo = 'https://idilewa.com/assets/idilewa-mark.png';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f5f2;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preview}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3f5f2" style="background:#f3f5f2;">
      <tr>
        <td align="center" style="padding:32px 14px;">
          <table role="presentation" width="620" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:620px;">
            <tr>
              <td style="padding:0 4px 14px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="width:48px;vertical-align:middle;"><img src="${logo}" width="42" height="42" alt="Ìdíléwa" style="display:block;width:42px;height:42px;border:0;border-radius:12px;"></td>
                    <td style="vertical-align:middle;">
                      <div style="font:800 19px/1.1 'Nunito',Arial,sans-serif;color:#173f32;letter-spacing:-.3px;">Ìdíléwa</div>
                      <div style="padding-top:4px;font:700 10px/1.2 'Nunito',Arial,sans-serif;color:#6b7d70;letter-spacing:1.2px;text-transform:uppercase;">Our language. Our future.</div>
                    </td>
                    <td align="right" style="vertical-align:middle;">
                      <span style="display:inline-block;padding:7px 10px;border-radius:999px;background:${style.soft};color:${style.accent};font:800 10px/1 'Nunito',Arial,sans-serif;letter-spacing:.7px;text-transform:uppercase;">${escapeHtml(style.label)}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="overflow:hidden;border:1px solid #e2e9e4;border-radius:22px;background:#ffffff;box-shadow:0 14px 40px rgba(23,63,50,.08);">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="padding:30px 30px 26px;background:linear-gradient(135deg,${style.accent},${style.accent}dd);">
                      <div style="font:800 10px/1.3 'Nunito',Arial,sans-serif;color:${style.soft};letter-spacing:2px;text-transform:uppercase;">${escapeHtml(style.kicker)}</div>
                      <h1 style="margin:10px 0 0;font:800 30px/1.18 'Nunito',Arial,sans-serif;color:#ffffff;letter-spacing:-.7px;">${safeTitle}</h1>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:28px 30px 6px;">
                      ${paragraphs(body)}
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:4px 30px 30px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td bgcolor="${style.accent}" style="border-radius:999px;background:${style.accent};">
                            <a href="${safeCtaUrl}" style="display:inline-block;padding:14px 24px;font:800 14px/1 'Nunito',Arial,sans-serif;color:#ffffff;text-decoration:none;border-radius:999px;">${safeCtaLabel}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 6px 0;font:400 12px/1.65 'Nunito',Arial,sans-serif;color:#7b8a80;text-align:center;">
                You received this because you have an Ìdíléwa account.<br>
                <a href="mailto:${safeSupport}" style="color:#365c4a;text-decoration:underline;">Contact support</a> ·
                <a href="https://idilewa.com/privacy" style="color:#365c4a;text-decoration:underline;">Privacy</a> ·
                Ìdíléwa, keep your language close.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${style.label}

${title}

${String(body || '').trim()}

${ctaLabel || 'Open Ìdíléwa'}: ${ctaUrl || 'https://idilewa.com'}

You received this because you have an Ìdíléwa account.
Support: ${supportEmail}`;

  return { html, text };
}
