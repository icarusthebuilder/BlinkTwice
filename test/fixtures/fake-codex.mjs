// Stand-in for `codex exec` in tests. Behaviour is selected with FAKE_CODEX_MODE.
import { readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const out = args[args.indexOf('--output-last-message') + 1]
const schema = args[args.indexOf('--output-schema') + 1]
const prompt = readFileSync(0, 'utf8')
const mode = process.env.FAKE_CODEX_MODE
if (mode === 'fail') process.exit(3)
if (mode === 'hang') setInterval(() => {}, 1000)
else {
  JSON.parse(readFileSync(schema, 'utf8'))
  const corrected = prompt.includes('"correction"')
  let reply = process.env.FAKE_CODEX_REPLY
  if (mode === 'garbage' || (mode === 'correct-once' && !corrected)) reply = 'not json'
  if (mode === 'cite') {
    // Cite the first usable observation found in the preloaded evidence.
    const line = prompt.split('\n').find((l) => l.startsWith('{"evidence":'))
    const source = JSON.parse(line).evidence.find(
      (e) => e.tool === 'get_token_info' && !e.issue && e.fields.length,
    )
    const claim = { ...source.fields[0], evidenceId: source.id }
    reply = JSON.stringify({
      p6h: 0.1,
      p24h: 0.3,
      grade: 'BBB',
      claims: [claim],
      summary: claim.field + ' = ' + claim.value + ' ' + claim.unit,
    })
  }
  writeFileSync(out, reply)
}
