import * as core from '@actions/core'
import * as github from '@actions/github'
import { type Octokit, syncProject } from './github.ts'
import { parseXit } from './xit.ts'

export interface ActionCore {
  getInput(name: string, options?: { required?: boolean }): string
  info(message: string): void
  warning(message: string): void
  setFailed(message: string): void
}

export interface ActionGitHub {
  getOctokit(token: string): Octokit
  context: {
    repo: {
      owner: string
      repo: string
    }
  }
}

export async function run(
  coreApi: ActionCore = core,
  githubApi: ActionGitHub = github,
): Promise<void> {
  try {
    const token = coreApi.getInput('token', { required: true })
    const octokit = githubApi.getOctokit(token)

    const owner = coreApi.getInput('user') || githubApi.context.repo.owner
    const repo = coreApi.getInput('repo') || githubApi.context.repo.repo
    const path = coreApi.getInput('path') || 'todos.xit'

    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path,
    })

    if (
      Array.isArray(data) ||
      !('content' in data) ||
      typeof data.content !== 'string'
    ) {
      throw new Error(`No file content returned for ${path}`)
    }

    const parsed = Buffer.from(data.content, 'base64').toString('utf8')
    const items = parseXit(parsed)

    await syncProject(octokit, owner, repo, items, (message) =>
      coreApi.warning(message),
    )

    coreApi.info('Done! 🎉')
  } catch (error) {
    coreApi.setFailed(error instanceof Error ? error.message : String(error))
  }
}
