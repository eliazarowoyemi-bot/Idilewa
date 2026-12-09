import { configHandler } from '../../src/server/billing.js';

export default function handler(req, res) {
  return configHandler(req, res);
}
