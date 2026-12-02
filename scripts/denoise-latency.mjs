#!/usr/bin/env node
/**
 * denoise-latency.mjs — 语义去噪端点的 prefill / decode 延迟探针
 * (plan cci-segment-denoise task_8.13 / task_8.14)。
 *
 * 目的：把 `denoiseTailWaitMs` 从"拍脑袋常数"变成"实测 p95 推出来的预算"。
 * 两个量分开测，因为它们花的是不同的钱：
 *
 *   prefill  TTFT —— 8k 冷输入的等待（max_tokens=1），决定"发出去多久才出字"；
 *   decode   —— 短 prompt、max_tokens=300 的整段耗时，决定"出完要多久"。
 *
 * 用法:
 *   node scripts/denoise-latency.mjs --base-url http://192.168.100.242:8200/v1 \
 *        [--model Qwen3.6-35B-A3B] [--api-key <k>] [--samples 5] [--json out.json]
 *
 * 输出：stdout 一行汇总 + 可选 JSON（p50/p95 per probe）。没有端点时直接退出 2。
 */

function parseArgs(argv) {
  const args = { baseUrl: '', model: '', apiKey: '', samples: 5, json: '', prefillTokens: 8000, decodeTokens: 300 }
  for (let index = 2; index < argv.length; index++) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key === '--base-url') { args.baseUrl = value; index++ }
    else if (key === '--model') { args.model = value; index++ }
    else if (key === '--api-key') { args.apiKey = value; index++ }
    else if (key === '--samples') { args.samples = Number(value); index++ }
    else if (key === '--json') { args.json = value; index++ }
    else if (key === '--prefill-tokens') { args.prefillTokens = Number(value); index++ }
    else if (key === '--decode-tokens') { args.decodeTokens = Number(value); index++ }
    else { console.error('unknown arg ' + key); process.exit(2) }
  }
  if (args.baseUrl === '') { console.error('--base-url is required'); process.exit(2) }
  if (args.model === '') { console.error('--model is required'); process.exit(2) }
  return args
}

/** Deterministic filler of roughly `tokens` tokens (mixed CJK + latin). */
function filler(tokens) {
  const unit = '语义去噪探针 filler line for prefill measurement 0123456789 '
  const perUnit = 12
  return unit.repeat(Math.max(1, Math.ceil(tokens / perUnit)))
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))
  return sorted[index]
}

async function oneCall(args, { maxTokens, user }) {
  const startedAt = performance.now()
  let firstTokenAt = 0
  const response = await fetch(args.baseUrl.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(args.apiKey === '' ? {} : { authorization: 'Bearer ' + args.apiKey }),
    },
    body: JSON.stringify({
      model: args.model,
      max_tokens: maxTokens,
      temperature: 0,
      stream: true,
      messages: [{ role: 'user', content: user }],
    }),
  })
  if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + (await response.text()).slice(0, 200))
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = decoder.decode(value, { stream: true })
    if (firstTokenAt === 0 && chunk.includes('data:')) firstTokenAt = performance.now()
  }
  const endedAt = performance.now()
  return { ttft: firstTokenAt === 0 ? endedAt - startedAt : firstTokenAt - startedAt, wall: endedAt - startedAt }
}

async function probe(args, options, label) {
  const ttfts = []
  const walls = []
  for (let index = 0; index < args.samples; index++) {
    try {
      const sample = await oneCall(args, options)
      ttfts.push(sample.ttft)
      walls.push(sample.wall)
    } catch (error) {
      console.error('[' + label + '] sample ' + index + ' failed: ' + String(error))
    }
  }
  ttfts.sort((a, b) => a - b)
  walls.sort((a, b) => a - b)
  return {
    label,
    samples: walls.length,
    ttftMs: { p50: Math.round(percentile(ttfts, 0.5)), p95: Math.round(percentile(ttfts, 0.95)) },
    wallMs: { p50: Math.round(percentile(walls, 0.5)), p95: Math.round(percentile(walls, 0.95)) },
  }
}

async function main() {
  const args = parseArgs(process.argv)
  const results = []
  results.push(await probe(args, { maxTokens: 1, user: filler(args.prefillTokens) }, 'prefill(8k, max_tokens=1)'))
  results.push(await probe(args, { maxTokens: args.decodeTokens, user: '用一句话说明：什么是语义去噪。' }, 'decode(max_tokens=' + args.decodeTokens + ')'))
  // 单片的合成预算：prefill + decode 各自 p95 相加（并发下不叠加队列）。
  const prefillP95 = results[0].wallMs.p95
  const decodeP95 = results[1].wallMs.p95
  const chunkP95 = prefillP95 + decodeP95
  const tailWaitMs = Math.min(5_000, Math.max(1_500, 2 * chunkP95))
  const summary = {
    at: new Date().toISOString(),
    baseUrl: args.baseUrl,
    model: args.model,
    probes: results,
    chunkP95Ms: chunkP95,
    suggestedTailWaitMs: tailWaitMs,
  }
  if (args.json !== '') {
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const { dirname } = await import('node:path')
    mkdirSync(dirname(args.json), { recursive: true })
    writeFileSync(args.json, JSON.stringify(summary, null, 2))
    console.log('json -> ' + args.json)
  }
  console.log('chunk p95 = ' + chunkP95 + ' ms → denoiseTailWaitMs = max(1500, 2×p95) = ' + tailWaitMs + ' ms')
  console.log(JSON.stringify(results, null, 2))
}

await main()
