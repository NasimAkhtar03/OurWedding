import { getStore } from '@netlify/blobs';
import { createHandler, freshStore } from '../../server/netlify.js';

// Change this number to start again with an empty plan. Data from earlier numbers stays in Netlify Blobs, unused.
const RESET = 2;
// Setup links handed to the couple in private. Only their fingerprints are kept here; each works once, on a new plan.
const firstLinks = [
  { role: 'bride', hash: 'a37b456a067334e6cae0ffdbf9f808d489f6c43c676bab5114fbfe43d8e6c507' },
  { role: 'groom', hash: '608ba4063d2f02845714e88a02dd6f019f5bb6292269878e34d806844adcb232' },
].map((l) => ({ ...l, expires_at: Date.parse('2027-01-07T18:30:00Z') }));

let handler;
export default (req, context) => {
  // Test deploys get their own data, so they can never touch the real plan.
  const suffix = context.deploy?.context === 'production' ? '-' + RESET : '-preview-' + RESET;
  handler ??= createHandler({
    firstLinks,
    data: freshStore(() => getStore({ name: 'wedding-data' + suffix, consistency: 'strong' })),
    photoStore: freshStore(() => getStore({ name: 'wedding-photos' + suffix, consistency: 'strong' })),
  });
  return handler(req, context.ip);
};
export const config = { path: '/api/*' };
