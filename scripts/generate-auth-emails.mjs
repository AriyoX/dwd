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

function renderEmail({ subject, heading, body, code, button, note }) {
  const { light, dark } = palette;
  const paragraph = body
    ? `<p class="body-copy" style="margin: 0 0 ${code || button ? 22 : 0}px; color: ${light.onSurface}; font-size: 16px; line-height: 1.55; overflow-wrap: anywhere; word-break: break-word">${body}</p>`
    : '';
  const codePanel = code
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
        <tr>
          <td class="code-panel" align="center" bgcolor="${light.primaryContainer}" style="padding: 18px 12px; background-color: ${light.primaryContainer}; border-radius: 14px; color: ${light.onPrimaryContainer}">
            <strong dir="ltr" style="font-family: 'Courier New', monospace; font-weight: 700; font-size: 30px; line-height: 1.25; letter-spacing: 0.08em">{{ .Token }}</strong>
          </td>
        </tr>
      </table>`
    : '';
  const action = button
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0">
        <tr>
          <td class="action-cell" bgcolor="${light.primary}" style="background-color: ${light.primary}; border-radius: 14px; mso-padding-alt: 13px 22px">
            <a href="${confirmationUrl}" class="action-link" style="display: inline-block; padding: 13px 22px; color: ${light.onPrimary}; font-size: 16px; font-weight: 600; line-height: 1.25; text-decoration: none; mso-padding-alt: 0">${button}</a>
          </td>
        </tr>
      </table>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <title>${subject}</title>
    <style>
      :root { color-scheme: light dark; supported-color-schemes: light dark; }
      @media only screen and (max-width: 480px) {
        .page-pad { padding: 24px 14px !important; }
        .card { padding: 26px 22px !important; }
        .heading { font-size: 33px !important; }
      }
      @media (prefers-color-scheme: dark) {
        .page { background-color: ${dark.background} !important; }
        .brand { color: ${dark.brand} !important; }
        .card { background-color: ${dark.surface} !important; border-color: ${dark.outlineVariant} !important; }
        .heading, .body-copy { color: ${dark.onSurface} !important; }
        .note { color: ${dark.onSurfaceVariant} !important; border-color: ${dark.outlineVariant} !important; }
        .code-panel { background-color: ${dark.primaryContainer} !important; color: ${dark.onPrimaryContainer} !important; }
        .action-cell { background-color: ${dark.primary} !important; }
        .action-link { color: ${dark.onPrimary} !important; }
        .support-link { color: ${dark.action} !important; }
      }
    </style>
  </head>
  <body class="page" style="margin: 0; padding: 0; background-color: ${light.background}">
    <!-- Generated by scripts/generate-auth-emails.mjs. -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" class="page" bgcolor="${light.background}">
      <tr>
        <td align="center" class="page-pad" style="padding: 48px 20px; font-family: ${bodyFont}">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="540" style="width: 100%; max-width: 540px">
            <tr>
              <td class="brand" style="padding: 0 4px 18px; color: ${light.brand}; font-size: 17px; font-weight: 700; line-height: 1.35">${brand}</td>
            </tr>
            <tr>
              <td class="card" bgcolor="${light.surface}" style="padding: 40px; background-color: ${light.surface}; border: 1px solid ${light.outlineVariant}; border-radius: 24px">
                <h1 class="heading" style="margin: 0 0 18px; color: ${light.onSurface}; font-family: ${headingFont}; font-size: 40px; font-weight: 400; line-height: 1.1; letter-spacing: -0.025em">${heading}</h1>
                ${paragraph}
                ${codePanel}
                ${action}
                <p class="note" style="margin: 26px 0 0; padding-top: 18px; border-top: 1px solid ${light.outlineVariant}; color: ${light.onSurfaceVariant}; font-size: 14px; line-height: 1.55">${note}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

const mode = process.argv[2];
if (process.argv.length > 3 || (mode && !['--check', '--payload'].includes(mode))) {
  throw new Error('Usage: node scripts/generate-auth-emails.mjs [--check | --payload]');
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
