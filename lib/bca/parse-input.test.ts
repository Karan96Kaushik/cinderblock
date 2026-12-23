import { describe, expect, it } from 'vitest'
import { bcaStoragePath, blobToBase64, sha256Hex } from './file-hash'
import { isUserOwnedBcaPath, normalizeBase64, resolveBcaParseInput } from './parse-input'

describe('scan file ownership', () => {
  it('accepts the paths the app itself writes', () => {
    expect(isUserOwnedBcaPath('me', bcaStoragePath('me', 'abc', '.pdf'))).toBe(true)
  })

  it("rejects another user's folder, look-alike ids and other folders", () => {
    expect(isUserOwnedBcaPath('me', 'you/bca/abc.jpg')).toBe(false)
    expect(isUserOwnedBcaPath('me', 'me2/bca/abc.jpg')).toBe(false)
    expect(isUserOwnedBcaPath('me', 'me/nutrition/abc.jpg')).toBe(false)
  })

  it.each(['me/bca/../../you/bca/abc.jpg', 'me/bca/%2e%2e/%2e%2e/you/bca/abc.jpg', 'me/bca/..\\..\\you\\bca\\abc.jpg', 'me/bca/..', 'me/bca/'])(
    'rejects a path that climbs out of the folder: %s',
    (path) => {
      expect(isUserOwnedBcaPath('me', path)).toBe(false)
    },
  )
})

describe('choosing what to parse', () => {
  it('prefers the inline file and strips its data-URL prefix', () => {
    expect(resolveBcaParseInput('me', { fileBase64: 'data:image/png;base64,AA\nBB', mimeType: 'image/png' })).toEqual({
      ok: true, source: 'base64', base64: 'AABB', mimeType: 'image/png', storagePath: null,
    })
  })

  it('falls back to the stored file', () => {
    expect(resolveBcaParseInput('me', { storagePath: ' me/bca/a.jpg ' })).toEqual({
      ok: true, source: 'storage', storagePath: 'me/bca/a.jpg', mimeType: 'image/jpeg',
    })
  })

  it.each([
    ['nothing was sent', null, 400],
    ['the data URL is empty', { fileBase64: 'data:image/png;base64' }, 400],
    ["the stored file is someone else's", { storagePath: 'you/bca/a.jpg' }, 403],
    ["an inline file claims someone else's path", { fileBase64: 'AA', storagePath: 'you/bca/a.jpg' }, 403],
    ['the file is too large', { fileBase64: 'A'.repeat(8_000_001) }, 413],
  ])('refuses when %s', (_name, body, status) => {
    expect(resolveBcaParseInput('me', body)).toMatchObject({ ok: false, status })
  })
})

describe('file helpers', () => {
  it('hashes contents, so the same file is recognised again', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('encodes files larger than one chunk without corrupting them', async () => {
    const bytes = Uint8Array.from({ length: 0x8000 * 2 + 5 }, (_, i) => i % 256)
    const encoded = await blobToBase64(new Blob([bytes]))
    expect(Buffer.from(encoded, 'base64').equals(Buffer.from(bytes))).toBe(true)
    expect(normalizeBase64(encoded)).toBe(encoded)
  })
})
