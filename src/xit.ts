export type XitStatus = 'todo' | 'in-progress' | 'obsolete' | 'done'

export interface XitItem {
  status: XitStatus
  text: string
}

const STATUS_BY_PREFIX: Record<string, XitStatus> = {
  ' ': 'todo',
  '@': 'in-progress',
  '~': 'obsolete',
  x: 'done',
}

export function parseXit(content: string): XitItem[] {
  const items: XitItem[] = []

  for (const line of content.split(/\r?\n/)) {
    if (!line.startsWith('[')) {
      continue
    }

    const match = /^\[(.)\]\s?(.*)$/.exec(line)
    if (!match) {
      continue
    }

    const [, prefix, text] = match
    items.push({
      status: STATUS_BY_PREFIX[prefix] ?? 'todo',
      text,
    })
  }

  return items
}
