// Fast unit-test config for PURE modules (no Nest graph). The default `jest`
// run type-checks the whole app and OOMs; this one transpiles in isolation.
//   npx jest -c jest.unit.config.js
module.exports = {
  rootDir: 'src',
  testRegex: '(attribution|forecast-math|growth-sim|target-math|reconcile|team-v4|company.service|fifo|reorder-plan|stock-rules|webhook-hmac|memory|roles-modules|inventory-core|completed-entities|tcs.adapter|tcs-loadsheet|tcs-invoice.parser|dex.adapter|order-lines|order-address|external-bookings|tiktok.adapter|insight-merge|pnl-math|sales-by-ship|tiktok-comments.client|tiktok.writer|google-ads|youtube.client|dashboard-math|meta-social-parse|publish-plan|pin-clear|meta-send-error|send-media|template-components|ticket-rules|money|billing-math|plan-dto|module-precedence|registry-phone|sales-math|performance-math|access|member-settings|studio-math|studio-math-channels|sip-trunk|smart-segments|contacts-360|discount-limit|return-rules|status-rank|rocket.adapter|order-advance|agency-math|geo-fence|growth-lab|growth-lab-video|ai-tasks|coexist-parse|loadsheet-chunks|meta-oauth.util|pr-rules|explore|rules|playbooks|mcp-protocol|oauth|ci-math|free-entry|meta-message-cost|woo-order|woo-plugin|tracking-link|payfast-batches|post-ads|library|tiktok-posts|youtube-posts|drive-posts|looks|brand|same-video|send-api-rules|send-api.service|profit|pnl-memo|ad-account-scope|dashboard.controller|order-edit|order-edit-form|target-plan|scorecard-math|calendar|plan-gap|review-math|reach-math)\\.spec\\.ts$',
  moduleFileExtensions: ['js', 'json', 'ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { isolatedModules: true }] },
  testEnvironment: 'node',
};
