import { generateKeyPairSync } from 'node:crypto'
import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import jwt from 'jsonwebtoken'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const { privateKey: foreignPrivateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }).toString()

vi.mock('jwks-rsa', () => ({
    default: () => ({
        getSigningKey: async () => ({ getPublicKey: () => PUBLIC_KEY_PEM }),
    }),
}))

const PROJECT_ID = 'workr-test'

describe('firebaseAuth.verifyIdToken', () => {
    beforeEach(() => {
        process.env.AP_FIREBASE_PROJECT_ID = PROJECT_ID
        process.env.AP_FIREBASE_API_KEY = 'test-api-key'
    })

    afterEach(() => {
        delete process.env.AP_FIREBASE_PROJECT_ID
        delete process.env.AP_FIREBASE_API_KEY
    })

    it('accepts a valid verified token and maps the identity', async () => {
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        const identity = await firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { name: 'Ada Lovelace', email: 'Ada@Example.com', email_verified: true } }),
        })
        expect(identity).toMatchObject({
            uid: 'uid-1',
            email: 'ada@example.com',
            firstName: 'Ada',
            lastName: 'Lovelace',
            signInProvider: 'google.com',
        })
    })

    it('rejects a token whose email is not verified', async () => {
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        await expectInvalidCredentials(firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { email: 'a@example.com', email_verified: false } }),
        }))
    })

    it('rejects a token issued for another Firebase project', async () => {
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        await expectInvalidCredentials(firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { email: 'a@example.com', email_verified: true }, projectId: 'someone-else' }),
        }))
    })

    it('rejects a token signed by a different key', async () => {
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        await expectInvalidCredentials(firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { email: 'a@example.com', email_verified: true }, key: foreignPrivateKey }),
        }))
    })

    it('rejects an expired token', async () => {
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        await expectInvalidCredentials(firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { email: 'a@example.com', email_verified: true }, expiresIn: -60 }),
        }))
    })

    it('refuses when Firebase is not configured', async () => {
        delete process.env.AP_FIREBASE_PROJECT_ID
        const { firebaseAuth } = await import('../../../../src/app/authentication/firebase/firebase-auth')
        expect(firebaseAuth.isConfigured()).toBe(false)
        await expect(firebaseAuth.verifyIdToken({
            idToken: signToken({ claims: { email: 'a@example.com', email_verified: true } }),
        })).rejects.toMatchObject({ error: { code: ErrorCode.FEATURE_DISABLED } })
    })
})

function signToken({ claims, projectId = PROJECT_ID, key = privateKey, expiresIn = 3600 }: SignTokenParams): string {
    return jwt.sign(
        { ...claims, firebase: { sign_in_provider: 'google.com' } },
        key,
        {
            algorithm: 'RS256',
            keyid: 'test-kid',
            issuer: `https://securetoken.google.com/${projectId}`,
            audience: projectId,
            subject: 'uid-1',
            expiresIn,
        },
    )
}

async function expectInvalidCredentials(promise: Promise<unknown>): Promise<void> {
    const error = await promise.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ActivepiecesError)
    expect(error).toMatchObject({ error: { code: ErrorCode.INVALID_CREDENTIALS } })
}

type SignTokenParams = {
    claims: Record<string, unknown>
    projectId?: string
    key?: typeof privateKey
    expiresIn?: number
}
