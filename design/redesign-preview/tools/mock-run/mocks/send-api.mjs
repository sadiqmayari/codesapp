// Mock data for Settings → Sending API (invented shop).
const iso = (m) => new Date(Date.now() - m * 60000).toISOString();
export default (u) => {
  if (u.pathname !== '/api/settings/api-keys') return undefined;
  return {
    country: 'PK',
    connected: true,
    numbers: [{ id: 1, label: 'Main', phone: '+92 312 7000000', primary: true }],
    templates: [
      { id: 1, name: 'quiz_code', language: 'en', isCode: true, variables: 1 },
      { id: 2, name: 'order_ready', language: 'en', isCode: false, variables: 2 },
      { id: 3, name: 'appointment_reminder', language: 'en', isCode: false, variables: 1 },
    ],
    keys: [
      { id: 1, name: 'Quiz', whatsappNumberId: 1, templateIds: [1], countries: [], enabled: true, lastUsedAt: iso(4), createdAt: iso(9000) },
      { id: 2, name: 'Website', whatsappNumberId: null, templateIds: [2, 3], countries: ['PK', 'AE'], enabled: false, lastUsedAt: null, createdAt: iso(5000) },
    ],
    sends: [
      { id: 3, keyId: 1, phone: '9230****567', template: 'quiz_code', test: false, status: 'delivered', error: null, at: iso(4) },
      { id: 2, keyId: 1, phone: '9233****118', template: 'quiz_code', test: false, status: 'failed', error: '(131026) Message undeliverable', at: iso(12) },
      { id: 1, keyId: 1, phone: '9230****567', template: 'quiz_code', test: true, status: 'read', error: null, at: iso(90) },
    ],
  };
};
