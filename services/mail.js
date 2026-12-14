// Sends email. MAIL_MODE in .env:
//   sendmail  through the server's own mail program (the live site)
//   log       prints it instead (the default on a laptop)
// The tests read what would have been sent from outbox.
const { spawn } = require('child_process');

const outbox = [];
const FROM = () => process.env.MAIL_FROM || 'Restock <noreply@restock.co.ke>';
const clean = (s) => String(s).replace(/[\r\n]+/g, ' ').trim(); // no header injection

function send({ to, subject, text }) {
  const message = { to: clean(to), subject: clean(subject), text };
  if (process.env.NODE_ENV === 'test') {
    outbox.push(message);
    return Promise.resolve();
  }
  if (process.env.MAIL_MODE !== 'sendmail') {
    console.log(`[mail] to ${message.to}: ${message.subject}\n${text}`);
    return Promise.resolve();
  }
  const raw = [
    `From: ${clean(FROM())}`,
    `To: ${message.to}`,
    `Subject: ${message.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    text,
  ].join('\n');
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.SENDMAIL_PATH || '/usr/sbin/sendmail', ['-t', '-i']);
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('sendmail exited with ' + code))));
    p.stdin.end(raw);
  });
}

module.exports = { send, outbox };
