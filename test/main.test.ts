import { describe, expect, it } from 'bun:test'
import type { Octokit } from '../src/github.ts'
import { type ActionCore, type ActionGitHub, run } from '../src/main.ts'

const XIT = '[@] ongoing task\n[ ] do this\n[x] done this\n[x] also done\n'

interface Call {
  method: string
  params: Record<string, unknown>
}

interface FakeOctokitOptions {
  content?: string
  project?: { id: number; name: string } | null
  columns?: Array<{ id: number; name: string }>
  cards?: Record<number, Array<{ id: number; note: string }>>
  failGetContent?: Error
}

function createFakeOctokit(options: FakeOctokitOptions = {}) {
  const calls: Call[] = []
  const project =
    'project' in options ? options.project : { id: 42, name: 'Default' }
  const columns = options.columns ?? [
    { id: 101, name: 'To do' },
    { id: 102, name: 'In progress' },
    { id: 103, name: 'Done' },
  ]
  const cards = options.cards ?? {}
  let nextColumnId = 601

  const octokit = {
    rest: {
      repos: {
        getContent: async (params: Record<string, unknown>) => {
          calls.push({ method: 'getContent', params })
          if (options.failGetContent) {
            throw options.failGetContent
          }
          return {
            data: {
              content: Buffer.from(options.content ?? XIT).toString('base64'),
            },
          }
        },
      },
      projects: {
        listForRepo: async (params: Record<string, unknown>) => {
          calls.push({ method: 'listForRepo', params })
          return { data: project ? [project] : [] }
        },
        createForRepo: async (params: Record<string, unknown>) => {
          calls.push({ method: 'createForRepo', params })
          return { data: { id: 500, name: 'Default' } }
        },
        listColumns: async (params: Record<string, unknown>) => {
          calls.push({ method: 'listColumns', params })
          return { data: columns }
        },
        createColumn: async (params: Record<string, unknown>) => {
          calls.push({ method: 'createColumn', params })
          return { data: { id: nextColumnId++, name: params.name } }
        },
        listCards: async (params: Record<string, unknown>) => {
          calls.push({ method: 'listCards', params })
          return { data: cards[Number(params.column_id)] ?? [] }
        },
        deleteCard: async (params: Record<string, unknown>) => {
          calls.push({ method: 'deleteCard', params })
          return { data: {} }
        },
        createCard: async (params: Record<string, unknown>) => {
          calls.push({ method: 'createCard', params })
          return { data: { id: calls.length } }
        },
      },
    },
  }

  return { octokit: octokit as unknown as Octokit, calls }
}

function createFakeCore(inputs: Record<string, string>) {
  const infos: string[] = []
  const warnings: string[] = []
  const failures: string[] = []

  const coreApi: ActionCore = {
    getInput: (name) => inputs[name] ?? '',
    info: (message) => infos.push(message),
    warning: (message) => warnings.push(message),
    setFailed: (message) => failures.push(message),
  }

  return { coreApi, infos, warnings, failures }
}

function createFakeGitHub(octokit: Octokit): ActionGitHub {
  return {
    getOctokit: () => octokit,
    context: {
      repo: {
        owner: 'owner',
        repo: 'repo',
      },
    },
  }
}

describe('run', () => {
  it('syncs cards into an existing Default project', async () => {
    const { octokit, calls } = createFakeOctokit({
      cards: {
        101: [{ id: 1, note: 'old todo' }],
        102: [{ id: 2, note: 'old progress' }],
        103: [{ id: 3, note: 'old done' }],
      },
    })
    const { coreApi, infos, warnings, failures } = createFakeCore({
      token: 'test-token',
      path: 'todos.xit',
    })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual([])
    expect(warnings).toEqual([])
    expect(infos).toEqual(['Done! 🎉'])
    expect(calls.find((call) => call.method === 'getContent')?.params).toEqual({
      owner: 'owner',
      repo: 'repo',
      path: 'todos.xit',
    })
    expect(calls.filter((call) => call.method === 'createForRepo')).toEqual([])
    expect(
      calls
        .filter((call) => call.method === 'deleteCard')
        .map((call) => call.params.card_id),
    ).toEqual([1, 2, 3])

    const created = calls
      .filter((call) => call.method === 'createCard')
      .map((call) => [call.params.note, call.params.column_id] as const)

    expect(Object.fromEntries(created)).toEqual({
      'ongoing task': 102,
      'do this': 101,
      'done this': 103,
      'also done': 103,
    })
  })

  it('creates a Default project and its columns when missing', async () => {
    const { octokit, calls } = createFakeOctokit({ project: null })
    const { coreApi, infos, warnings, failures } = createFakeCore({
      token: 'test-token',
    })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual([])
    expect(warnings).toEqual(['No default project found. Creating one...'])
    expect(infos).toEqual(['Done! 🎉'])
    expect(
      calls.find((call) => call.method === 'createForRepo')?.params,
    ).toEqual({
      owner: 'owner',
      repo: 'repo',
      name: 'Default',
    })
    expect(
      calls
        .filter((call) => call.method === 'createColumn')
        .map((call) => call.params.name),
    ).toEqual(['To do', 'In progress', 'Done'])

    const created = calls
      .filter((call) => call.method === 'createCard')
      .map((call) => [call.params.note, call.params.column_id] as const)

    expect(Object.fromEntries(created)).toEqual({
      'ongoing task': 602,
      'do this': 601,
      'done this': 603,
      'also done': 603,
    })
  })

  it('uses user and repo inputs when provided', async () => {
    const { octokit, calls } = createFakeOctokit()
    const { coreApi, failures } = createFakeCore({
      token: 'test-token',
      user: 'other-owner',
      repo: 'other-repo',
      path: 'tasks.xit',
    })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual([])
    expect(calls.find((call) => call.method === 'getContent')?.params).toEqual({
      owner: 'other-owner',
      repo: 'other-repo',
      path: 'tasks.xit',
    })
  })

  it('fails the action when fetching the xit file fails', async () => {
    const { octokit } = createFakeOctokit({
      failGetContent: new Error('Not Found'),
    })
    const { coreApi, infos, failures } = createFakeCore({
      token: 'test-token',
    })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual(['Not Found'])
    expect(infos).toEqual([])
  })

  it('fails clearly when required project columns are missing', async () => {
    const { octokit, calls } = createFakeOctokit({
      columns: [{ id: 101, name: 'To do' }],
    })
    const { coreApi, failures } = createFakeCore({ token: 'test-token' })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual([
      'Default project is missing required columns: To do, In progress, Done',
    ])
    expect(calls.filter((call) => call.method === 'createCard')).toEqual([])
  })

  it('handles an empty xit file by clearing existing cards', async () => {
    const { octokit, calls } = createFakeOctokit({
      content: '',
      cards: { 101: [{ id: 1, note: 'old todo' }] },
    })
    const { coreApi, infos, failures } = createFakeCore({
      token: 'test-token',
    })

    await run(coreApi, createFakeGitHub(octokit))

    expect(failures).toEqual([])
    expect(infos).toEqual(['Done! 🎉'])
    expect(calls.filter((call) => call.method === 'deleteCard').length).toBe(1)
    expect(calls.filter((call) => call.method === 'createCard')).toEqual([])
  })
})
