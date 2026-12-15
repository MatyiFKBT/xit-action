import { describe, expect, it } from 'bun:test'
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'

const XIT = '[@] ongoing task\n[ ] do this\n[x] done this\n[x] also done\n'
const ROOT = new URL('..', import.meta.url).pathname

interface RecordedCall {
  method: string
  path: string
  body?: Record<string, unknown>
}

function startMockServer(scenario: 'existing' | 'create') {
  const calls: RecordedCall[] = []
  let nextColumnId = 601

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      const body =
        request.method === 'POST'
          ? ((await request.json()) as Record<string, unknown>)
          : undefined
      calls.push({ method: request.method, path: url.pathname, body })

      if (
        request.method === 'GET' &&
        url.pathname === '/repos/owner/repo/contents/todos.xit'
      ) {
        return Response.json({
          content: Buffer.from(XIT).toString('base64'),
        })
      }

      if (
        request.method === 'GET' &&
        url.pathname === '/repos/owner/repo/projects'
      ) {
        return Response.json(
          scenario === 'existing' ? [{ id: 42, name: 'Default' }] : [],
        )
      }

      if (
        request.method === 'POST' &&
        url.pathname === '/repos/owner/repo/projects'
      ) {
        return Response.json({ id: 500, name: 'Default' }, { status: 201 })
      }

      if (
        request.method === 'GET' &&
        /^\/projects\/\d+\/columns$/.test(url.pathname)
      ) {
        return Response.json([
          { id: 101, name: 'To do' },
          { id: 102, name: 'In progress' },
          { id: 103, name: 'Done' },
        ])
      }

      if (
        request.method === 'POST' &&
        /^\/projects\/\d+\/columns$/.test(url.pathname)
      ) {
        const id = nextColumnId++
        return Response.json({ id, name: body?.name }, { status: 201 })
      }

      if (
        request.method === 'GET' &&
        /^\/projects\/columns\/\d+\/cards$/.test(url.pathname)
      ) {
        const columnId = Number(url.pathname.split('/')[3])
        return Response.json([
          { id: columnId * 10 + 1, note: `old-${columnId}-1` },
          { id: columnId * 10 + 2, note: `old-${columnId}-2` },
        ])
      }

      if (
        request.method === 'DELETE' &&
        /^\/projects\/columns\/cards\/\d+$/.test(url.pathname)
      ) {
        return new Response(null, { status: 204 })
      }

      if (
        request.method === 'POST' &&
        /^\/projects\/columns\/\d+\/cards$/.test(url.pathname)
      ) {
        const columnId = Number(url.pathname.split('/')[3])
        return Response.json(
          { id: columnId * 1000 + calls.length, note: body?.note },
          { status: 201 },
        )
      }

      return Response.json(
        { message: `Unhandled ${request.method} ${url.pathname}` },
        { status: 404 },
      )
    },
  })

  if (server.port === undefined) {
    throw new Error('Mock server did not bind to a port')
  }

  return { server, port: server.port, calls }
}

function runAction(port: number): Promise<{
  code: number | null
  stdout: string
  stderr: string
}> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['src/index.ts'], {
      cwd: ROOT,
      env: {
        ...process.env,
        GITHUB_API_URL: `http://127.0.0.1:${port}`,
        GITHUB_REPOSITORY: 'owner/repo',
        INPUT_TOKEN: 'test-token',
        INPUT_PATH: 'todos.xit',
      },
    })

    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('exit', (code) => resolve({ code, stdout, stderr }))
  })
}

describe('action integration', () => {
  it('syncs into an existing Default project', async () => {
    const { server, port, calls } = startMockServer('existing')

    try {
      const result = await runAction(port)

      expect(result.code).toBe(0)
      expect(result.stderr).toBe('')
      expect(result.stdout).toContain('Done!')

      const deleted = calls.filter((call) => call.method === 'DELETE')
      expect(deleted).toHaveLength(6)

      const created = calls
        .filter(
          (call) => call.method === 'POST' && call.path.endsWith('/cards'),
        )
        .map(
          (call) => [call.body?.note, Number(call.path.split('/')[3])] as const,
        )

      expect(Object.fromEntries(created)).toEqual({
        'ongoing task': 102,
        'do this': 101,
        'done this': 103,
        'also done': 103,
      })
    } finally {
      server.stop(true)
    }
  })

  it('creates a Default project when none exists', async () => {
    const { server, port, calls } = startMockServer('create')

    try {
      const result = await runAction(port)

      expect(result.code).toBe(0)
      expect(result.stdout).toContain('No default project found')
      expect(result.stdout).toContain('Done!')
      expect(
        calls.some(
          (call) =>
            call.method === 'POST' &&
            call.path === '/repos/owner/repo/projects',
        ),
      ).toBe(true)

      const created = calls
        .filter(
          (call) => call.method === 'POST' && call.path.endsWith('/cards'),
        )
        .map(
          (call) => [call.body?.note, Number(call.path.split('/')[3])] as const,
        )

      expect(Object.fromEntries(created)).toEqual({
        'ongoing task': 602,
        'do this': 601,
        'done this': 603,
        'also done': 603,
      })
    } finally {
      server.stop(true)
    }
  })
})
