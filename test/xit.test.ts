import { describe, expect, it } from 'bun:test'
import { parseXit } from '../src/xit.ts'

describe('parseXit', () => {
  it('parses all supported statuses', () => {
    const content = [
      '[ ] todo item',
      '[@] in progress item',
      '[~] obsolete item',
      '[x] done item',
      '[?] unknown prefix',
    ].join('\n')

    expect(parseXit(content)).toEqual([
      { status: 'todo', text: 'todo item' },
      { status: 'in-progress', text: 'in progress item' },
      { status: 'obsolete', text: 'obsolete item' },
      { status: 'done', text: 'done item' },
      { status: 'todo', text: 'unknown prefix' },
    ])
  })

  it('ignores lines that are not xit items', () => {
    const content = ['# comment', '', 'plain text', '[ ] valid'].join('\n')

    expect(parseXit(content)).toEqual([{ status: 'todo', text: 'valid' }])
  })

  it('handles CRLF line endings and preserves item text', () => {
    const content = '[@] first item\r\n[x] second item\r\n'

    expect(parseXit(content)).toEqual([
      { status: 'in-progress', text: 'first item' },
      { status: 'done', text: 'second item' },
    ])
  })

  it('returns an empty list for empty content', () => {
    expect(parseXit('')).toEqual([])
  })
})
