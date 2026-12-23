/**
 * Tiny local OpenAI-compatible mock used by the smoke tests. It listens on an
 * ephemeral 127.0.0.1 port and answers based on the system prompt so the whole
 * AI assistant flow can be exercised without any real API key or network.
 */
import http from 'node:http'

const generateTree = {
  text: 'AI 产品发布',
  note: '由本地 Mock 模型生成',
  children: [
    {
      text: '市场调研',
      children: [{ text: '用户访谈' }, { text: '竞品分析' }, { text: '需求汇总' }]
    },
    {
      text: '产品设计',
      children: [{ text: '原型设计' }, { text: '视觉规范' }, { text: '可用性测试' }]
    },
    {
      text: '发布推广',
      children: [{ text: '内容运营' }, { text: '渠道投放' }, { text: '效果复盘' }]
    }
  ]
}

/** Deterministic replies the smoke flows assert against. */
export const mockAiPayloads = {
  tree: generateTree,
  generateFenced: '好的，这是整理好的思维导图：\n```json\n' + JSON.stringify(generateTree) + '\n```',
  expand: {
    children: [
      { text: 'AI 子节点 1' },
      { text: 'AI 子节点 2', note: '由 Mock 模型补充' },
      { text: 'AI 子节点 3' },
      { text: 'AI 子节点 4' },
      { text: 'AI 子节点 5' }
    ]
  },
  summary: {
    summary: '市场调研聚焦用户需求与竞争格局。',
    keyPoints: ['梳理用户痛点', '对比核心竞品', '汇总产品机会']
  },
  explain: { note: 'AI 备注解释：该主题帮助团队理解背景与目标。' },
  rewrite: { text: '市场洞察' },
  expectedNodeCount: 13,
  expandedNodeCount: 18,
  summarizedNodeCount: 19,
  childText: 'AI 子节点 1',
  summaryText: '市场调研聚焦用户需求与竞争格局。',
  explainText: 'AI 备注解释：该主题帮助团队理解背景与目标。',
  source: '请整理一份 AI 产品发布计划，包括市场调研、产品设计和发布推广。'
}

function respond(res, status, payload, headers) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    ...headers,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  })
  res.end(body)
}

export async function startMockAiServer() {
  const requests = []
  let sequence = 0

  const server = http.createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '600'
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      res.end()
      return
    }
    if (req.method !== 'POST' || !/\/v1\/chat\/completions\/?$/.test(req.url ?? '')) {
      respond(res, 404, { error: { message: 'mock: not found', type: 'invalid_request_error' } }, cors)
      return
    }
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 2_000_000) req.destroy()
    })
    req.on('end', () => {
      let body
      try {
        body = JSON.parse(raw)
      } catch {
        respond(res, 400, { error: { message: 'mock: invalid JSON body' } }, cors)
        return
      }
      sequence++
      const messages = Array.isArray(body.messages) ? body.messages : []
      const system = messages
        .filter((message) => message.role === 'system')
        .map((message) => String(message.content ?? ''))
        .join('\n')
      const user = [...messages].reverse().find((message) => message.role === 'user')
      const content = String(user?.content ?? '')
      requests.push({ seq: sequence, url: req.url, headers: { ...req.headers }, body })

      // Match on prompt wording so the smoke tests can assert that the real
      // prompt builders produced the requests (and not some canned call).
      let reply
      if (system.includes('连接测试') || /只回复\s*OK/.test(content)) {
        reply = 'OK'
      } else if (system.includes('keyPoints')) {
        reply = JSON.stringify(mockAiPayloads.summary)
      } else if (/4\s*[–—~-]\s*6/.test(system)) {
        reply = JSON.stringify(mockAiPayloads.expand)
      } else if (/12\s*[–—~-]\s*25/.test(system)) {
        // Deliberately fenced + prose-wrapped to exercise the resilient parser.
        reply = mockAiPayloads.generateFenced
      } else if (system.includes('改写')) {
        reply = JSON.stringify(mockAiPayloads.rewrite)
      } else if (system.includes('备注解释') || system.includes('"note"')) {
        reply = JSON.stringify(mockAiPayloads.explain)
      } else {
        reply = 'OK'
      }

      respond(
        res,
        200,
        {
          id: 'chatcmpl-mock-' + sequence,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: body.model || 'mock-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: reply },
              finish_reason: 'stop'
            }
          ],
          usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
        },
        cors
      )
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const port = address && typeof address === 'object' ? address.port : 0
  return {
    server,
    port,
    baseUrl: 'http://127.0.0.1:' + port + '/v1',
    endpoint: 'http://127.0.0.1:' + port + '/v1/chat/completions',
    requests,
    payloads: mockAiPayloads,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.()
        server.close(resolve)
      })
  }
}
