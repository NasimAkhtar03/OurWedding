import { getStore } from '@netlify/blobs';
import { createHandler } from '../../server/netlify.js';

let handler;
export default (req, context) => {
  // Test deploys get their own data, so they can never touch the real plan.
  const suffix = context.deploy?.context === 'production' ? '' : '-preview';
  handler ??= createHandler({
    data: getStore({ name: 'wedding-data' + suffix, consistency: 'strong' }),
    photoStore: getStore({ name: 'wedding-photos' + suffix, consistency: 'strong' }),
  });
  return handler(req, context.ip);
};
export const config = { path: '/api/*' };
