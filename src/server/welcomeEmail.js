import { createEmailBrandMarkup } from './emailBrand.js';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function createChildLoginCodeEmail({ parentName, loginCode }) {
  const displayName = String(parentName ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
    || 'Parent or guardian';
  const code = String(loginCode ?? '');
  if (!/^\d{6}$/.test(code)) throw new Error('A valid child login code is required.');

  const safeName = escapeHtml(displayName);
  const safeCode = escapeHtml(code);
  const brandMarkup = createEmailBrandMarkup('https://idilewa.com/assets/idilewa-mark.png');
  const subject = 'Welcome to Ìdíléwa! Your child’s login code is ready 🎉';
  const text = `Hello ${displayName},

Welcome to Ìdíléwa—a place for your family to explore African languages, culture and learning together.

Your child’s account is ready. Use the code below to help them sign in and begin their learning adventure:

${code}

Please keep this code safe and share it only with your child. They’ll need it to access their account.

Ready to begin? Sign in and choose the first language or activity for your child to explore.

Happy learning!

The Ìdíléwa team
Èdè wa, àṣà wa, ìdílé wa.`;

  return {
    subject,
    text,
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;background:#f3f6f1;color:#20372b;font-family:'Nunito',sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f1;padding:36px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e4ebe2;border-radius:20px;overflow:hidden">
          <tr><td style="padding:24px 32px;background:#173f32">${brandMarkup}</td></tr>
          <tr><td style="padding:28px 32px;font-size:16px;line-height:1.7;color:#526358">
            <p style="margin:0 0 16px">Hello ${safeName},</p>
            <p style="margin:0 0 16px">Welcome to Ìdíléwa—a place for your family to explore African languages, culture and learning together.</p>
            <p style="margin:0 0 12px">Your child’s account is ready. Use the code below to help them sign in and begin their learning adventure:</p>
            <p style="margin:0 0 16px;padding:12px;border-radius:12px;background:#f3f4f6;text-align:center;font-size:28px;font-weight:700;letter-spacing:5px;color:#0f172a">${safeCode}</p>
            <p style="margin:0 0 16px">Please keep this code safe and share it only with your child. They’ll need it to access their account.</p>
            <p style="margin:0 0 16px">Ready to begin? Sign in and choose the first language or activity for your child to explore.</p>
            <p style="margin:0 0 16px">Happy learning!</p>
            <p style="margin:0">The Ìdíléwa team<br>Èdè wa, àṣà wa, ìdílé wa.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}

export function createWelcomeEmail({ name, loginUrl, logoUrl = 'https://idilewa.com/assets/idilewa-mark.png' }) {
  const displayName = String(name).replace(/\s+/g, ' ').trim().slice(0, 80);
  const safeName = escapeHtml(displayName);
  const safeLoginUrl = escapeHtml(loginUrl);
  const brandMarkup = createEmailBrandMarkup(logoUrl, { inverse: true });
  const learningPaths = [
    {
      number: '01',
      title: 'Learn a language',
      description: 'Build everyday vocabulary in Yorùbá, Igbo, Hausa and Kiswahili with guided learning paths.',
      color: '#eaf6ec',
    },
    {
      number: '02',
      title: 'Listen, speak and explore',
      description: 'Try voice lessons, hear tones and greetings, and grow your confidence one practice at a time.',
      color: '#e7f5fb',
    },
    {
      number: '03',
      title: 'Discover stories and culture',
      description: 'Read and listen to African stories, proverbs and cultural learning made to be shared.',
      color: '#fff0e8',
    },
    {
      number: '04',
      title: 'Create with code',
      description: 'Explore playful coding and K–8 STEM activities, with pathways for families and educators.',
      color: '#fff5d9',
    },
  ];
  const learningPathRows = learningPaths.map((path) => `
              <tr><td style="padding:0 0 10px">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${path.color};border-radius:12px">
                  <tr><td width="52" valign="top" style="padding:16px 0 16px 16px;font-size:13px;font-weight:700;letter-spacing:1px;color:#28734d">${path.number}</td>
                    <td style="padding:15px 16px 15px 4px">
                      <div style="font-size:15px;font-weight:700;line-height:1.4;color:#20372b">${path.title}</div>
                      <div style="padding-top:5px;font-size:13px;line-height:1.6;color:#526358">${path.description}</div>
                    </td>
                  </tr>
                </table>
              </td></tr>`).join('');
  return {
    subject: 'Welcome to Idilewa — keep your language close',
    text: `Ẹ káàbọ̀, ${displayName}!\n\nWelcome to Idilewa, a learning space for African languages, culture and technology. Your learning space is ready whenever you are.\n\nFOUR WAYS TO BEGIN\n\n01 · Learn a language\nBuild everyday vocabulary in Yorùbá, Igbo, Hausa and Kiswahili with guided learning paths.\n\n02 · Listen, speak and explore\nTry voice lessons, hear tones and greetings, and grow your confidence one practice at a time.\n\n03 · Discover stories and culture\nRead and listen to African stories, proverbs and cultural learning made to be shared.\n\n04 · Create with code\nExplore playful coding and K–8 STEM activities, with pathways for families and educators.\n\nYour journey is yours to shape. Start with one activity, then return whenever you are ready to keep learning.\n\nSign in to open your learning space: ${loginUrl}\n\nIf you did not create this account, you can safely ignore this email. Your password is never included in email.\n\nWith warmth,\nThe Idilewa team`,
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>Welcome to Idilewa</title>
  </head>
  <body style="margin:0;background:#f3f6f1;color:#20372b;font-family:'Nunito',sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">Your Idilewa learning space is ready. Explore languages, stories and coding at your own pace.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f1;padding:36px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e4ebe2;border-radius:20px;overflow:hidden">
          <tr><td style="padding:30px 36px;background:#173f32;color:#fff">
            ${brandMarkup}
          </td></tr>
          <tr><td style="padding:38px 36px 18px">
            <div style="font-size:14px;font-weight:700;color:#28734d">Ẹ KÁÀBỌ̀ — YOU’RE HOME</div>
            <h1 style="margin:12px 0 16px;font-size:30px;line-height:1.2;color:#173f32">Welcome, ${safeName}.</h1>
            <p style="margin:0;font-size:16px;line-height:1.7;color:#526358">Idilewa is a learning space for African languages, culture and technology. Bring your curiosity; your learning space is ready whenever you are.</p>
          </td></tr>
          <tr><td style="padding:14px 36px 30px">
            <div style="padding-bottom:14px;font-size:18px;font-weight:700;color:#20372b">Four ways to begin</div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              ${learningPathRows}
            </table>
            <div style="padding-top:10px;font-size:14px;line-height:1.7;color:#526358">Your journey is yours to shape. Start with one activity, then return whenever you are ready to keep learning.</div>
            <div style="padding-top:24px">
              <a href="${safeLoginUrl}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#28734d;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Sign in to your learning space</a>
            </div>
            <p style="margin:24px 0 0;font-size:13px;line-height:1.65;color:#718076">If you did not create this account, you can safely ignore this email. Your password is never included in email.</p>
          </td></tr>
          <tr><td style="padding:20px 36px;background:#f8faf7;border-top:1px solid #e8eee6;font-size:13px;line-height:1.6;color:#718076">
            With warmth,<br><strong style="color:#365443">The Idilewa team</strong>
            <div style="padding-top:10px">Keep your language close.</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}

const FAMILY_STEPS = [
  {
    number: '01',
    title: 'Verify your email',
    description: 'Open the verification email we sent with this one and confirm the single-use link. It expires in 24 hours.',
  },
  {
    number: '02',
    title: 'Hand over the sign-in',
    description: 'Your child signs in with the email address and password you chose, or with the sign-in card Idilewa showed you.',
  },
  {
    number: '03',
    title: 'Start learning together',
    description: 'Lessons, stories and coding open as soon as the profile is verified and active.',
  },
];

export function createFamilyWelcomeEmail({
  parentName,
  childName,
  dashboardUrl,
  logoUrl = 'https://idilewa.com/assets/idilewa-mark.png',
}) {
  const displayParent = String(parentName ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
    || 'Parent or guardian';
  const displayChild = String(childName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    || 'your child';
  const safeParent = escapeHtml(displayParent);
  const safeChild = escapeHtml(displayChild);
  const safeDashboardUrl = escapeHtml(dashboardUrl);
  const brandMarkup = createEmailBrandMarkup(logoUrl, { inverse: true });

  const subject = `Welcome to Ìdíléwa — verify your email to activate ${displayChild}’s profile`;
  const text = `Ẹ káàbọ̀, ${displayParent}!

Welcome to Ìdíléwa. You have started a learning profile for ${displayChild}.

Two emails belong to this step: this welcome, and a verification email with a single-use link. ${displayChild}’s profile stays inactive until you open that link.

WHAT HAPPENS NEXT

01 · Verify your email
Open the verification email and confirm the link. It expires in 24 hours.

02 · Hand over the sign-in
${displayChild} signs in with the email address and password you chose, or with the sign-in card Idilewa showed you.

03 · Start learning together
Lessons, stories and coding open as soon as the profile is verified and active.

Open your family dashboard: ${dashboardUrl}

If you did not add this child, reply to this email or write to idilewa2026@gmail.com and we will remove the profile.

With warmth,
The Ìdíléwa team
Èdè wa, àṣà wa, ìdílé wa.`;

  const stepRows = FAMILY_STEPS.map((step) => `
              <tr><td style="padding:0 0 10px">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f7f2;border-radius:12px">
                  <tr><td width="48" valign="top" style="padding:15px 0 15px 16px;font-size:13px;font-weight:700;letter-spacing:1px;color:#28734d">${step.number}</td>
                    <td style="padding:14px 16px 14px 4px">
                      <div style="font-size:15px;font-weight:700;line-height:1.4;color:#20372b">${escapeHtml(step.title)}</div>
                      <div style="padding-top:5px;font-size:13px;line-height:1.6;color:#526358">${escapeHtml(step.description)}</div>
                    </td>
                  </tr>
                </table>
              </td></tr>`).join('');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>Welcome to Idilewa</title>
  </head>
  <body style="margin:0;background:#f3f6f1;color:#20372b;font-family:'Nunito',sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">Welcome to Idilewa. Verify your email to activate ${safeChild}’s profile.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f1;padding:36px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e4ebe2;border-radius:20px;overflow:hidden">
          <tr><td style="padding:30px 36px;background:#173f32;color:#fff">
            ${brandMarkup}
          </td></tr>
          <tr><td style="padding:38px 36px 18px">
            <div style="font-size:14px;font-weight:700;color:#28734d">Ẹ KÁÀBỌ̀ — WELCOME TO THE FAMILY</div>
            <h1 style="margin:12px 0 16px;font-size:30px;line-height:1.2;color:#173f32">Welcome, ${safeParent}.</h1>
            <p style="margin:0;font-size:16px;line-height:1.7;color:#526358">You have started a learning profile for <strong style="color:#20372b">${safeChild}</strong>. Two emails belong to this step: this welcome, and a verification email with a single-use link.</p>
          </td></tr>
          <tr><td style="padding:14px 36px 30px">
            <div style="padding:14px 16px;margin-bottom:22px;background:#fff8e6;border:1px solid #f3e2b8;border-radius:12px;font-size:14px;line-height:1.65;color:#6b5312">
              ${safeChild}’s profile stays inactive until you open the verification link. Nothing is charged and no lesson opens before that step.
            </div>
            <div style="padding-bottom:14px;font-size:18px;font-weight:700;color:#20372b">What happens next</div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              ${stepRows}
            </table>
            <div style="padding-top:24px">
              <a href="${safeDashboardUrl}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#28734d;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Open your family dashboard</a>
            </div>
            <p style="margin:24px 0 0;font-size:13px;line-height:1.65;color:#718076">If you did not add this child, reply to this email or write to <a href="mailto:idilewa2026@gmail.com" style="color:#28734d;font-weight:700">idilewa2026@gmail.com</a> and we will remove the profile.</p>
          </td></tr>
          <tr><td style="padding:20px 36px;background:#f8faf7;border-top:1px solid #e8eee6;font-size:13px;line-height:1.6;color:#718076">
            With warmth,<br><strong style="color:#365443">The Ìdíléwa team</strong>
            <div style="padding-top:10px">Èdè wa, àṣà wa, ìdílé wa.</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export function createFamilyVerificationEmail({
  parentName,
  childName,
  verifyUrl,
  logoUrl = 'https://idilewa.com/assets/idilewa-mark.png',
}) {
  const displayParent = String(parentName ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
    || 'Parent or guardian';
  const displayChild = String(childName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    || 'your child';
  const safeParent = escapeHtml(displayParent);
  const safeChild = escapeHtml(displayChild);
  const safeVerifyUrl = escapeHtml(verifyUrl);
  const brandMarkup = createEmailBrandMarkup(logoUrl, { inverse: true });

  const subject = `Verify your email to activate ${displayChild}’s Idilewa profile`;
  const text = `Confirm you are ${displayParent} and activate ${displayChild}’s Idilewa profile by opening this verification link:

${verifyUrl}

This single-use link expires in 24 hours. Until you open it the profile stays inactive and ${displayChild} cannot sign in.

If you did not add this child, ignore this email and nothing is activated. Write to idilewa2026@gmail.com if you need help.

With warmth,
The Ìdíléwa team`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;background:#f3f6f1;color:#20372b;font-family:'Nunito',sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">Verify your email to activate ${safeChild}’s Idilewa profile.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f1;padding:36px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e4ebe2;border-radius:20px;overflow:hidden">
          <tr><td style="padding:30px 36px;background:#173f32;color:#fff">
            ${brandMarkup}
          </td></tr>
          <tr><td style="padding:38px 36px 18px">
            <div style="font-size:14px;font-weight:700;color:#28734d">ONE TAP TO ACTIVATE</div>
            <h1 style="margin:12px 0 16px;font-size:28px;line-height:1.25;color:#173f32">Verify your email, ${safeParent}.</h1>
            <p style="margin:0;font-size:16px;line-height:1.7;color:#526358">You added <strong style="color:#20372b">${safeChild}</strong> to your Idilewa family account. Confirm this email address and the profile becomes active.</p>
          </td></tr>
          <tr><td style="padding:14px 36px 30px">
            <table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 22px">
              <tr><td bgcolor="#28734d" style="background:#28734d;border-radius:999px">
                <a href="${safeVerifyUrl}" style="display:inline-block;padding:15px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">Verify my email and activate the profile</a>
              </td></tr>
            </table>
            <div style="padding:14px 16px;background:#f3f7f2;border-radius:12px;font-size:14px;line-height:1.65;color:#526358">
              This single-use link expires in 24 hours. Until you open it, the profile stays inactive and ${safeChild} cannot sign in.
            </div>
            <p style="margin:22px 0 0;font-size:13px;line-height:1.65;color:#718076">If you did not add this child, ignore this email and nothing is activated. Write to <a href="mailto:idilewa2026@gmail.com" style="color:#28734d;font-weight:700">idilewa2026@gmail.com</a> if you need help.</p>
          </td></tr>
          <tr><td style="padding:20px 36px;background:#f8faf7;border-top:1px solid #e8eee6;font-size:13px;line-height:1.6;color:#718076">
            With warmth,<br><strong style="color:#365443">The Ìdíléwa team</strong>
            <div style="padding-top:10px">Èdè wa, àṣà wa, ìdílé wa.</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}
