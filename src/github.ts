import type { getOctokit } from '@actions/github'
import type { XitItem, XitStatus } from './xit.ts'

export type Octokit = ReturnType<typeof getOctokit>

export interface Column {
  id: number
  name: string
}

export interface ProjectColumns {
  toDo: Column
  inProgress: Column
  done: Column
}

export type Warn = (message: string) => void

const TODO_COLUMN = 'To do'
const IN_PROGRESS_COLUMN = 'In progress'
const DONE_COLUMN = 'Done'

export async function ensureDefaultProject(
  octokit: Octokit,
  owner: string,
  repo: string,
  warn: Warn,
): Promise<ProjectColumns> {
  const projects = await octokit.rest.projects.listForRepo({
    owner,
    repo,
  })

  const project = projects.data.find((p) => p.name === 'Default')

  if (!project) {
    warn('No default project found. Creating one...')
    const {
      data: { id },
    } = await octokit.rest.projects.createForRepo({
      owner,
      repo,
      name: 'Default',
    })

    const toDoColumn = await octokit.rest.projects.createColumn({
      project_id: id,
      name: TODO_COLUMN,
    })
    const inProgressColumn = await octokit.rest.projects.createColumn({
      project_id: id,
      name: IN_PROGRESS_COLUMN,
    })
    const doneColumn = await octokit.rest.projects.createColumn({
      project_id: id,
      name: DONE_COLUMN,
    })

    return {
      toDo: toDoColumn.data,
      inProgress: inProgressColumn.data,
      done: doneColumn.data,
    }
  }

  const columns = await octokit.rest.projects.listColumns({
    project_id: project.id,
  })

  const toDoColumn = columns.data.find((c) => c.name === TODO_COLUMN)
  const inProgressColumn = columns.data.find(
    (c) => c.name === IN_PROGRESS_COLUMN,
  )
  const doneColumn = columns.data.find((c) => c.name === DONE_COLUMN)

  if (!toDoColumn || !inProgressColumn || !doneColumn) {
    throw new Error(
      `Default project is missing required columns: ${TODO_COLUMN}, ${IN_PROGRESS_COLUMN}, ${DONE_COLUMN}`,
    )
  }

  return {
    toDo: toDoColumn,
    inProgress: inProgressColumn,
    done: doneColumn,
  }
}

export async function clearProjectCards(
  octokit: Octokit,
  columns: ProjectColumns,
): Promise<void> {
  const toDoCards = await octokit.rest.projects.listCards({
    column_id: columns.toDo.id,
  })
  const inProgressCards = await octokit.rest.projects.listCards({
    column_id: columns.inProgress.id,
  })
  const doneCards = await octokit.rest.projects.listCards({
    column_id: columns.done.id,
  })

  const allCards = [
    ...toDoCards.data,
    ...inProgressCards.data,
    ...doneCards.data,
  ]

  await Promise.all(
    allCards.map((card) =>
      octokit.rest.projects.deleteCard({
        card_id: card.id,
      }),
    ),
  )
}

function columnForStatus(status: XitStatus, columns: ProjectColumns): Column {
  switch (status) {
    case 'in-progress':
      return columns.inProgress
    case 'done':
    case 'obsolete':
      return columns.done
    default:
      return columns.toDo
  }
}

export async function createProjectCards(
  octokit: Octokit,
  columns: ProjectColumns,
  items: XitItem[],
): Promise<void> {
  await Promise.all(
    items.map((item) =>
      octokit.rest.projects.createCard({
        column_id: columnForStatus(item.status, columns).id,
        note: item.text,
      }),
    ),
  )
}

export async function syncProject(
  octokit: Octokit,
  owner: string,
  repo: string,
  items: XitItem[],
  warn: Warn,
): Promise<void> {
  const columns = await ensureDefaultProject(octokit, owner, repo, warn)
  await clearProjectCards(octokit, columns)
  await createProjectCards(octokit, columns, items)
}
