import { handle } from '../server.mjs'

export default function vercelHandler(req, res) {
  return handle(req, res)
}
