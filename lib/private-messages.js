const MESSAGE_MAX_LENGTH = 500;

function parseMessageBody(value, { allowEmpty = false } = {}) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (allowEmpty) return '';
    throw new Error('Message cannot be empty.');
  }
  if (raw.length > MESSAGE_MAX_LENGTH) {
    throw new Error(`Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`);
  }
  return raw;
}

function parseRecipientId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new Error('Invalid recipient.');
  return id;
}

module.exports = {
  MESSAGE_MAX_LENGTH,
  parseMessageBody,
  parseRecipientId
};
