import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { clientKey, isSubmissionKey, isTokenShape, sha256 } from '../api/_lib/server.ts'

const request = (headers: Record<string, string>) => new Request('http://localhost/api/invitation', { headers })

afterEach(() => {
    delete process.env.VERCEL
})

describe('server request helpers', () => {
    it('ignores client-supplied forwarding headers when rate limiting', () => {
        process.env.VERCEL = '1'
        const real = clientKey(request({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '1.1.1.1' }))
        const spoofed = clientKey(request({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '9.9.9.9, 1.1.1.1' }))
        assert.equal(real, spoofed)
        assert.equal(real, sha256('203.0.113.7').slice(0, 32))
    })

    it('uses one shared key outside Vercel', () => {
        assert.equal(clientKey(request({ 'x-forwarded-for': '1.1.1.1' })), clientKey(request({ 'x-forwarded-for': '2.2.2.2' })))
    })

    it('only accepts well-formed invitation tokens', () => {
        assert.equal(isTokenShape('a'.repeat(43)), true)
        assert.equal(isTokenShape('short'), false)
        assert.equal(isTokenShape(`${'a'.repeat(40)}/..`), false)
        assert.equal(isTokenShape(null), false)
    })

    it('only accepts UUID submission keys for idempotency', () => {
        assert.equal(isSubmissionKey('3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0c3a'), true)
        assert.equal(isSubmissionKey('not-a-key'), false)
        assert.equal(isSubmissionKey(`${'a'.repeat(36)}`), false)
        assert.equal(isSubmissionKey(null), false)
    })
})
