import { handleOwners } from '../owners.mjs';

export default function handler(req, res) {
  return handleOwners(req.url, res);
}
