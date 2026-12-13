function smtpFromAddress() {
  const email = String(process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();
  const name = String(process.env.SMTP_FROM_NAME || 'Guez.io').trim();
  if (!email) return name;
  if (/^".*"\s*<[^>]+>$/.test(email)) return email;
  const safeName = name.replace(/"/g, '\\"');
  return `"${safeName}" <${email}>`;
}

module.exports = { smtpFromAddress };