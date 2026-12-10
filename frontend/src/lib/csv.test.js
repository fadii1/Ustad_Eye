import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('quotes values, escapes embedded quotes and uses CRLF row endings', () => {
    expect(toCsv([['Name', 'Note'], ['Amina', 'Said "hello"']])).toBe('"Name","Note"\r\n"Amina","Said ""hello"""')
  })

  it('neutralizes spreadsheet formula prefixes, including leading whitespace', () => {
    expect(toCsv([['=SUM(A1:A2)', '  @IMPORTXML(url)', '-1', '+2', 'safe']])).toBe('"\'=SUM(A1:A2)","\'  @IMPORTXML(url)","\'-1","\'+2","safe"')
  })

  it('serializes nullish values as empty cells', () => {
    expect(toCsv([[null, undefined]])).toBe('"",""')
  })
})
