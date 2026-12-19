import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { FirebaseAuthConfig } from '@activepieces/shared'
import jwksClient from 'jwks-rsa'
import { JwtSignAlgorithm, jwtUtils } from '../../helper/jwt-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { signupNames } from '../lib/signup-names'

const FIREBASE_JWKS_URI = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

const keyLoader = jwksClient({
    rateLimit: true,
    cache: true,
    jwksUri: FIREBASE_JWKS_URI,
})

export const firebaseAuth = {
    isConfigured(): boolean {
        return !isNil(getConfig())
    },
    getConfig,
    async verifyIdToken({ idToken }: VerifyIdTokenParams): Promise<FirebaseIdentity> {
        const config = getConfig()
        if (isNil(config)) {
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: {
                    message: 'Firebase authentication is not configured',
                },
            })
        }
        const decoded = jwtUtils.decode<FirebaseIdTokenPayload>({ jwt: idToken })
        if (isNil(decoded) || isNil(decoded.header.kid)) {
            throw invalidCredentials()
        }
        const signingKey = await keyLoader.getSigningKey(decoded.header.kid)
        const payload = await jwtUtils.decodeAndVerify<FirebaseIdTokenPayload>({
            jwt: idToken,
            key: signingKey.getPublicKey(),
            issuer: `https://securetoken.google.com/${config.projectId}`,
            audience: config.projectId,
            algorithm: JwtSignAlgorithm.RS256,
        }).catch(() => {
            throw invalidCredentials()
        })
        if (isNil(payload.sub) || payload.sub.length === 0 || isNil(payload.email) || payload.email_verified !== true) {
            throw invalidCredentials()
        }
        const email = payload.email.toLowerCase().trim()
        const { firstName, lastName } = signupNames.splitFullName({ fullName: payload.name ?? '', email })
        return {
            uid: payload.sub,
            email,
            firstName,
            lastName,
            imageUrl: payload.picture,
            signInProvider: payload.firebase?.sign_in_provider,
        }
    },
}

function getConfig(): FirebaseAuthConfig | null {
    const projectId = system.get(AppSystemProp.FIREBASE_PROJECT_ID)
    const apiKey = system.get(AppSystemProp.FIREBASE_API_KEY)
    if (isNil(projectId) || isNil(apiKey)) {
        return null
    }
    return {
        projectId,
        apiKey,
        authDomain: system.get(AppSystemProp.FIREBASE_AUTH_DOMAIN) ?? `${projectId}.firebaseapp.com`,
    }
}

function invalidCredentials(): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.INVALID_CREDENTIALS,
        params: null,
    })
}

type VerifyIdTokenParams = {
    idToken: string
}

type FirebaseIdTokenPayload = {
    sub?: string
    email?: string
    email_verified?: boolean
    name?: string
    picture?: string
    firebase?: {
        sign_in_provider?: string
    }
}

export type FirebaseIdentity = {
    uid: string
    email: string
    firstName: string
    lastName: string
    imageUrl?: string
    signInProvider?: string
}
