import { env } from '../config/env.js';

/**
 * Envoi d'e-mails par Brevo (API HTTP). Variables Render :
 *   BREVO_API_KEY    clé API Brevo (jamais dans le code ni dans GitHub)
 *   MAIL_FROM        adresse d'expédition validée dans Brevo (par défaut Contact@groupendoyeafrica.com)
 *   MAIL_FROM_NAME   nom affiché (par défaut Groupe Ndoye Africa Holding)
 * Sans clé, aucun e-mail n'est envoyé : la connexion par code est alors indisponible.
 */
export const mailEnabled = () => Boolean(env.mail.apiKey);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function sendMail({ to, name, subject, html, text }) {
  if (!mailEnabled()) throw new Error('E-mail non configuré (BREVO_API_KEY).');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.mail.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: env.mail.from, name: env.mail.fromName },
        to: [{ email: to, ...(name ? { name } : {}) }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Brevo ${res.status} ${detail.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

const CODE_TEXT = {
  fr: { subject: (c) => `Votre code de connexion : ${c}`, hello: 'Bonjour', body: 'Voici votre code pour accéder à votre espace client Groupe Ndoye Africa Holding :', valid: 'Ce code est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.' },
  en: { subject: (c) => `Your sign-in code: ${c}`, hello: 'Hello', body: 'Here is your code to access your Groupe Ndoye Africa Holding client area:', valid: 'This code is valid for 10 minutes. If you did not request it, simply ignore this e-mail.' },
  es: { subject: (c) => `Su código de acceso: ${c}`, hello: 'Hola', body: 'Este es su código para acceder a su espacio de cliente de Groupe Ndoye Africa Holding:', valid: 'Este código es válido durante 10 minutos. Si usted no lo solicitó, ignore este correo.' },
  de: { subject: (c) => `Ihr Anmeldecode: ${c}`, hello: 'Guten Tag', body: 'Hier ist Ihr Code für Ihren Kundenbereich bei Groupe Ndoye Africa Holding:', valid: 'Dieser Code ist 10 Minuten gültig. Falls Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail.' },
  zh: { subject: (c) => `您的登录验证码：${c}`, hello: '您好', body: '以下是您登录 Groupe Ndoye Africa Holding 客户空间的验证码：', valid: '此验证码 10 分钟内有效。如非本人操作，请忽略此邮件。' },
};

/** E-mail contenant le code de connexion à 6 chiffres. */
export function sendLoginCode({ to, name, code, lang }) {
  const t = CODE_TEXT[lang] || CODE_TEXT.fr;
  const html = `<!doctype html><html><body style="margin:0;background:#f4eee4;font-family:Georgia,'Times New Roman',serif;color:#2b2622">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4eee4;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-top:3px solid #b5603b">
<tr><td style="padding:28px 30px 8px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#17392f">Groupe Ndoye Africa Holding</td></tr>
<tr><td style="padding:8px 30px 0;font-size:16px;line-height:1.6">${esc(t.hello)}${name ? ` ${esc(name)}` : ''},<br>${esc(t.body)}</td></tr>
<tr><td style="padding:22px 30px"><div style="font-size:34px;letter-spacing:.32em;font-weight:bold;color:#17392f;background:#f4eee4;padding:16px 0;text-align:center">${esc(code)}</div></td></tr>
<tr><td style="padding:0 30px 26px;font-size:13px;line-height:1.6;color:#6b625a">${esc(t.valid)}</td></tr>
<tr><td style="padding:16px 30px;background:#17392f;color:#f4eee4;font-size:12px;line-height:1.6">www.groupendoyeafrica.com · +221 33 838 43 50 · WhatsApp +221 77 972 92 92</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${t.hello}${name ? ` ${name}` : ''},\n${t.body}\n\n${code}\n\n${t.valid}\n\nGroupe Ndoye Africa Holding — www.groupendoyeafrica.com`;
  return sendMail({ to, name, subject: t.subject(code), html, text });
}
