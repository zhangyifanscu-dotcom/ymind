import { describe, expect, it } from 'vitest'
import { newSheet, topic, type Workbook } from '../src/model'
import {
  RECOVERY_MAX_BYTES,
  backupTime,
  parseRecovery,
  recoveryTime,
  serializeRecovery,
  type RecoverySnapshot
} from '../src/utils/recovery'

const book: Workbook = { sheets: [newSheet(1)] }
const snapshot: RecoverySnapshot = {
  savedAt: 1700000000000,
  filePath: 'C:\\maps\\demo.xmind',
  name: '未命名导图',
  index: 0,
  book
}

describe('autosave recovery payloads', () => {
  it('round-trips a snapshot', () => {
    const json = serializeRecovery(snapshot)
    expect(json).toBeTruthy()
    expect(parseRecovery(json)).toEqual(snapshot)
  })

  it('rejects malformed snapshots and clamps the active sheet', () => {
    expect(parseRecovery(null)).toBeNull()
    expect(parseRecovery('not json')).toBeNull()
    expect(parseRecovery(JSON.stringify({ ...snapshot, savedAt: 'x' }))).toBeNull()
    expect(parseRecovery(JSON.stringify({ ...snapshot, book: { sheets: [] } }))).toBeNull()
    expect(
      parseRecovery(JSON.stringify({ savedAt: 1, name: 'x', index: 0, book: { sheets: [{ ...book.sheets[0], theme: 'nope' }] } }))
    ).toBeNull()
    expect(parseRecovery(JSON.stringify({ ...snapshot, index: 5 }))?.index).toBe(0)
    expect(parseRecovery(JSON.stringify({ ...snapshot, filePath: undefined }))?.filePath).toBe('')
  })

  it('skips payloads over the 16 MB limit', () => {
    const huge: Workbook = {
      sheets: [{ ...newSheet(1), root: topic('x'.repeat(RECOVERY_MAX_BYTES)) }]
    }
    expect(serializeRecovery({ ...snapshot, book: huge })).toBeNull()
    const json = serializeRecovery(snapshot)!
    expect(new TextEncoder().encode(json).byteLength).toBeLessThan(RECOVERY_MAX_BYTES)
  })

  it('formats local backup and recovery times', () => {
    const at = new Date(2024, 4, 3, 7, 5).getTime()
    expect(backupTime(at)).toBe('07:05')
    expect(recoveryTime(at)).toBe('2024-05-03 07:05')
  })
})
