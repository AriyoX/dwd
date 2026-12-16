import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import palette from '../packages/core/src/config/theme-colors.json' with { type: 'json' };
import prettierConfig from '../prettier.config.mjs';

const brand = 'dwd';
const bodyFont = "'Segoe UI', Arial, sans-serif";
const headingFont = "Georgia, 'Times New Roman', serif";
const confirmationUrl = '{{ .ConfirmationURL }}';
const supportLink = `<a class="support-link" href="{{ .SiteURL }}/support" style="color: ${palette.light.action}; font-weight: 600; text-decoration: underline">contact support</a>`;
const codeNote = 'Keep the code private. If you didn’t request it, you can ignore this email.';
const alertNote = `If you didn’t make this change, ${supportLink}.`;
const providerName =
  '{{ if eq .Provider "google" }}Google{{ else if eq .Provider "apple" }}Apple{{ else }}{{ .Provider }}{{ end }}';
const factorName =
  '{{ if eq .FactorType "totp" }}Authenticator app{{ else if eq .FactorType "phone" }}Text message{{ else if eq .FactorType "webauthn" }}Passkey or security key{{ else }}{{ .FactorType }}{{ end }}';

const templates = {
  confirmation: {
    subject: `Your ${brand} confirmation code`,
    heading: 'Confirm your email',
    body: 'Enter this code on the signup screen.',
    code: true,
    note: codeNote,
  },
  invite: {
    subject: `You’re invited to ${brand}`,
    heading: 'You’re invited',
    button: 'Accept invitation',
    note: 'If you weren’t expecting an invitation, you can ignore this email.',
  },
  magic_link: {
    subject: `Your ${brand} sign-in code`,
    heading: 'Sign in with a code',
    body: 'Enter this code on the sign-in screen.',
    code: true,
    note: codeNote,
  },
  email_change: {
    subject: `Confirm your ${brand} email change`,
    heading: 'Confirm your email change',
    body: 'The new email address for your account is <strong>{{ .NewEmail }}</strong>.',
    button: 'Confirm email change',
    note: `If you didn’t request this change, ${supportLink}.`,
  },
  recovery: {
    subject: `Reset your ${brand} password`,
    heading: 'Reset your password',
    button: 'Choose a new password',
    note: 'If you didn’t request a password reset, you can ignore this email.',
  },
  reauthentication: {
    subject: `Your ${brand} verification code`,
    heading: 'Verify it’s you',
    body: 'Enter this code to continue making changes to your account.',
    code: true,
    note: codeNote,
  },
  password_changed_notification: {
    subject: `Your ${brand} password changed`,
    heading: 'Password changed',
    body: 'The password for <strong>{{ .Email }}</strong> was updated.',
    note: alertNote,
  },
  email_changed_notification: {
    subject: `Your ${brand} email address changed`,
    heading: 'Email address changed',
    body: 'Your new account email is <strong>{{ .Email }}</strong>.',
    note: alertNote,
  },
  phone_changed_notification: {
    subject: `Your ${brand} phone number changed`,
    heading: 'Phone number changed',
    body: '{{ if .Phone }}Your new account phone number is <strong>{{ .Phone }}</strong>.{{ else }}The phone number was removed from your account.{{ end }}',
    note: alertNote,
  },
  identity_linked_notification: {
    subject: `A sign-in method was added to ${brand}`,
    heading: 'Sign-in method added',
    body: `<strong>${providerName}</strong> can now be used to sign in to your account.`,
    note: alertNote,
  },
  identity_unlinked_notification: {
    subject: `A sign-in method was removed from ${brand}`,
    heading: 'Sign-in method removed',
    body: `<strong>${providerName}</strong> no longer signs in to your account.`,
    note: alertNote,
  },
  mfa_factor_enrolled_notification: {
    subject: `A verification method was added to ${brand}`,
    heading: 'Verification method added',
    body: `<strong>${factorName}</strong> can now be used to verify sign-ins to your account.`,
    note: alertNote,
  },
  mfa_factor_unenrolled_notification: {
    subject: `A verification method was removed from ${brand}`,
    heading: 'Verification method removed',
    body: `<strong>${factorName}</strong> was removed from your account.`,
    note: alertNote,
  },
};

// Use table cells for the checked cloth so the masthead also works with images blocked.
function checkedCloth() {
  const rows = [0, 1].map((row) => {
    const cells = Array.from({ length: 8 }, (_, col) => {
      const color = (row + col) % 2 ? '#ac515e' : '#f7c5af';
      return `<td width="8" height="8" bgcolor="${color}" style="width:8px;height:8px;background-color:${color};font-size:0;line-height:0">&nbsp;</td>`;
    });
    return `<tr>${cells.join('')}</tr>`;
  });
  return `<table role="presentation" aria-hidden="true" cellspacing="0" cellpadding="0" border="0">${rows.join('')}</table>`;
}

function renderEmail({ subject, heading, body, code, button, note }) {
  const { light, dark } = palette;
  const wine = '#451629';
  const cream = '#fff5e5';
  const paragraph = body
    ? `<p class="body-copy" style="margin:0 0 ${code || button ? 22 : 0}px; color:${light.onSurface}; font-size:17px; line-height:1.55; overflow-wrap:anywhere; word-break:break-word">${body}</p>`
    : '';
  const codePanel = code
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
        <tr><td class="code-panel" bgcolor="#f9e1cf" align="center" style="padding:18px 4px; border-top:1px dashed #ae766a; border-bottom:1px dashed #ae766a; background-color:#f9e1cf; color:${wine}">
          <strong dir="ltr" style="font:700 34px/1.25 'Courier New',monospace; letter-spacing:.12em">{{ .Token }}</strong>
        </td></tr>
      </table>`
    : '';
  const action = button
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
         <td class="action-cell" bgcolor="${light.primary}" style="background-color:${light.primary}; border-radius:24px; mso-padding-alt:14px 22px">
           <a class="action-link" href="${confirmationUrl}" style="display:inline-block; padding:14px 22px; font-size:16px; font-weight:700; line-height:1.25; color:${light.onPrimary}; text-decoration:none; mso-padding-alt:0">${button}</a>
         </td></tr></table>`
    : '';
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${subject}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media only screen and (max-width:480px) {
      .page-pad { padding:24px 12px !important; }
      .mast, .content { padding:25px 22px !important; }
      .heading { font-size:36px !important; }
    }
    @media (prefers-color-scheme:dark) {
      .page { background-color:${dark.background} !important; }
      .content { background-color:${dark.surface} !important; border-color:${dark.outlineVariant} !important; }
      .body-copy { color:${dark.onSurface} !important; }
      .note { color:${dark.onSurfaceVariant} !important; border-color:${dark.outlineVariant} !important; }
      .code-panel { background-color:#573140 !important; color:#ffe0ca !important; }
      .action-cell { background-color:${dark.primary} !important; }
      .action-link { color:${dark.onPrimary} !important; }
      .support-link { color:${dark.action} !important; }
    }
  </style>
</head><body class="page" style="margin:0; padding:0; background-color:${light.background}">
  <!-- Generated by scripts/generate-auth-emails.mjs. -->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="page" bgcolor="${light.background}"><tr>
    <td class="page-pad" align="center" style="padding:48px 20px; font-family:${bodyFont}">
      <!--[if mso]><table role="presentation" width="540" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px; text-align:left">
        <tr><td class="mast" bgcolor="${wine}" style="padding:30px 36px 32px; background-color:${wine}; color:${cream}; border-radius:12px 12px 0 0">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            <td style="font:italic 700 26px/1 ${headingFont}; color:${cream}; letter-spacing:-.07em">${brand}</td>
            <td align="right">${checkedCloth()}</td>
          </tr></table>
          <h1 class="heading" style="margin:26px 0 0; border-top:1px solid #91596b; padding-top:20px; color:${cream}; font:400 46px/1.08 ${headingFont}; letter-spacing:-.04em">${heading}</h1>
        </td></tr>
        <tr><td class="content" bgcolor="${light.surface}" style="padding:28px 36px; background-color:${light.surface}; border:1px solid ${light.outlineVariant}; border-top:0; border-radius:0 0 12px 12px">
          ${paragraph}
          ${codePanel}
          ${action}
          <p class="note" style="margin:24px 0 0; padding-top:16px; border-top:1px dashed ${light.outline}; color:${light.onSurfaceVariant}; font-size:14px; line-height:1.55">${note}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr></table>
</body></html>`;
}

const mode = process.argv[2];
if (
  process.argv.length > 3 ||
  (mode && !['--check', '--payload', '--announcement'].includes(mode))
) {
  throw new Error(
    'Usage: node scripts/generate-auth-emails.mjs [--check | --payload | --announcement]',
  );
}

async function generate() {
  if (mode === '--announcement') {
    const path = new URL('../emails/domain-move/announcement.html', import.meta.url);
    process.stdout.write(await readFile(path, 'utf8'));
    return;
  }

  const payload = {};
  for (const [key, template] of Object.entries(templates)) {
    const path = new URL(`../supabase/templates/${key}.html`, import.meta.url);
    const html = await format(renderEmail(template), { ...prettierConfig, parser: 'html' });
    if (mode === '--check') {
      const existing = await readFile(path, 'utf8');
      if (existing.replace(/\r\n/g, '\n') !== html) {
        console.error(`Regenerate ${key}.html with node scripts/generate-auth-emails.mjs`);
        process.exitCode = 1;
      }
    } else if (mode === '--payload') {
      payload[`mailer_subjects_${key}`] = template.subject;
      payload[`mailer_templates_${key}_content`] = html;
    } else {
      await writeFile(path, html);
    }
  }

  if (mode === '--payload') console.log(JSON.stringify(payload));
}

await generate();
