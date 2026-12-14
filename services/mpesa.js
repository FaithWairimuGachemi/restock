// M-PESA prompts through Cyzora Pay (docs.cyzora.co.ke). Settings in .env:
//   CYZORA_API_KEY=sk_live_...     the secret key from Cyzora's API keys page (sk_test_... for its test mode)
//   CYZORA_WEBHOOK_SECRET=whsec_.. optional: checks the signature on Cyzora's webhook
//   MPESA_TEST_AMOUNT=1            optional: every prompt asks for this amount, whatever the order total
// With no key the store runs in practice mode: a pretend prompt on the order page, no money moves.
const API = () => (process.env.CYZORA_API_URL || 'https://api.cyzora.co.ke') + '/api/v1';

const isConfigured = () => Boolean(process.env.CYZORA_API_KEY);

// 'test' for an sk_test_ key (no real prompt, no money), otherwise 'live'
const env = () => (String(process.env.CYZORA_API_KEY || '').startsWith('sk_test_') ? 'test' : 'live');

// What the prompt asks for. MPESA_TEST_AMOUNT caps it, so a demo of a KSh 49,999 TV asks for KSh 1.
function promptAmount(total) {
  const cap = Number(process.env.MPESA_TEST_AMOUNT);
  return Number.isInteger(cap) && cap > 0 ? Math.min(cap, total) : total;
}

// The line shown on the store pages about payments, or null for a normal live shop.
function notice() {
  if (!isConfigured()) return 'Practice store: the M-PESA prompt is pretend and no money moves.';
  const cap = promptAmount(Number.MAX_SAFE_INTEGER);
  const capped = cap < Number.MAX_SAFE_INTEGER;
  if (env() === 'test') return 'Test store: payments run on Cyzora\'s test system, so no real prompt is sent and no money moves.';
  return capped ? `Demo store: the M-PESA prompt is real and asks for KSh ${cap}, whatever the total.` : null;
}

// What M-PESA's result codes mean, in words a customer understands
const RESULTS = {
  1: 'M-PESA says the balance is too low for this payment.',
  1001: 'Another M-PESA payment was going on on this phone. Wait a moment, then send the prompt again.',
  1019: 'The prompt expired before it was answered.',
  1032: 'The M-PESA prompt was cancelled on the phone.',
  1037: 'The prompt could not reach the phone, or nobody answered it. Check the number and that the phone is on.',
  2001: 'The M-PESA PIN was wrong.',
};
function failReason(charge) {
  if (RESULTS[charge.result_code]) return RESULTS[charge.result_code];
  if (charge.status === 'timeout') return 'Nobody entered the M-PESA PIN in time.';
  if (charge.status === 'expired') return 'The prompt expired before it was answered.';
  return 'M-PESA did not complete the payment.';
}

// Cyzora allows 100 calls a minute per key; status checks stay well under that
const recentChecks = [];
function checkAllowed() {
  const now = Date.now();
  while (recentChecks.length && now - recentChecks[0] > 60000) recentChecks.shift();
  if (recentChecks.length >= 60) return false;
  recentChecks.push(now);
  return true;
}

async function cyzora(method, path, body, headers = {}, timeout = 20000) {
  const res = await fetch(API() + path, {
    method,
    headers: {
      'X-API-Key': process.env.CYZORA_API_KEY,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

class PromptError extends Error {}

// Sends the "enter your M-PESA PIN" prompt to the customer's phone. Returns Cyzora's charge id.
// key makes a retry of the same request return the first charge instead of ringing twice.
async function stkPush({ phone, amount, reference, key }) {
  const { status, data } = await cyzora('POST', '/charges', {
    amount: amount * 100, // Cyzora counts in cents
    phone,
    account_ref: String(reference).slice(0, 40),
    metadata: { site: 'restock', order: String(reference) },
  }, { 'Idempotency-Key': key });
  // 202: Safaricom did not say whether the prompt went out; the charge is still followed up
  const charge = data && data.charge ? data.charge : data;
  if ((status === 200 || status === 201 || status === 202) && charge && charge.id) return String(charge.id);

  console.error('Cyzora charge refused:', status, JSON.stringify(data).slice(0, 300));
  const said = String((data && data.error) || '').toLowerCase();
  if (status === 429) throw new PromptError('M-PESA is busy right now. Please try again in a minute.');
  if (said.includes('phone') || said.includes('safaricom')) throw new PromptError('M-PESA did not accept that number. Check it and try again.');
  throw new PromptError('M-PESA could not send the payment prompt. Please try again.');
}

// Asks Cyzora how a prompt ended: { state: 'paid', receipt } | { state: 'failed', reason } | { state: 'pending' }.
// Paid only for the exact amount asked, and only for real money when the key is live.
async function checkPrompt(chargeId, expectedAmount, timeout = 8000) {
  if (!checkAllowed()) return { state: 'pending' };
  const { status, data } = await cyzora('GET', '/charges/' + encodeURIComponent(chargeId), null, {}, timeout);
  if (status !== 200 || !data || String(data.id) !== String(chargeId)) return { state: 'pending' };
  if (data.status === 'succeeded') {
    const rightAmount = Number(data.amount) === expectedAmount * 100;
    const rightMode = env() === 'test' || data.livemode !== false;
    if (rightAmount && rightMode) return { state: 'paid', receipt: data.mpesa_receipt ? String(data.mpesa_receipt) : null };
    console.error(`Cyzora charge ${chargeId} succeeded for ${data.amount} cents (livemode ${data.livemode}), expected ${expectedAmount * 100}`);
    return { state: 'pending' };
  }
  if (['failed', 'timeout', 'expired'].includes(data.status)) return { state: 'failed', reason: failReason(data) };
  return { state: 'pending' };
}

module.exports = { isConfigured, env, promptAmount, notice, stkPush, checkPrompt, PromptError };
