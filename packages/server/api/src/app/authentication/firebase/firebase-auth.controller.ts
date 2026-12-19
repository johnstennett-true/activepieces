import { isNil } from '@activepieces/core-utils'
import { ApplicationEventName, FirebaseSignInRequest, SignUpMethod, TelemetryEventName, UserIdentityProvider } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { authnRateLimit } from '../../core/security/rate-limit'
import { applicationEvents } from '../../helper/application-events'
import { networkUtils } from '../../helper/network-utils'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { telemetry } from '../../helper/telemetry.utils'
import { platformUtils } from '../../platform/platform.utils'
import { authenticationService } from '../authentication.service'
import { firebaseAuth } from './firebase-auth'

export const firebaseAuthController: FastifyPluginAsyncZod = async (app) => {
    app.post('/sign-in', FirebaseSignInRequestOptions, async (request) => {
        const identity = await firebaseAuth.verifyIdToken({ idToken: request.body.idToken })
        const predefinedPlatformId = await platformUtils.getPlatformIdForRequest(request)
        const { response, signedUp } = await authenticationService(request.log).federatedAuthn({
            email: identity.email,
            firstName: identity.firstName,
            lastName: identity.lastName,
            imageUrl: identity.imageUrl,
            newsLetter: false,
            trackEvents: true,
            provider: UserIdentityProvider.FIREBASE,
            predefinedPlatformId: predefinedPlatformId ?? null,
        })

        request.log.info({ user: { id: response.id }, firebase: { uid: identity.uid, signInProvider: identity.signInProvider }, signedUp }, 'User signed in with Firebase')

        if (isNil(response.platformId)) {
            return response
        }
        applicationEvents(request.log).sendUserEvent({
            platformId: response.platformId,
            userId: response.id,
            projectId: response.projectId ?? undefined,
            ip: networkUtils.extractClientRealIp(request, system.get(AppSystemProp.CLIENT_REAL_IP_HEADER)),
        }, signedUp
            ? { action: ApplicationEventName.USER_SIGNED_UP, data: { source: 'sso' } }
            : { action: ApplicationEventName.USER_SIGNED_IN, data: {} })
        if (signedUp) {
            rejectedPromiseHandler(telemetry(request.log).identifySignUp({
                userId: response.id,
                platformId: response.platformId,
                method: SignUpMethod.FIREBASE,
                attribution: request.body.attribution,
            }), request.log)
        }
        else {
            rejectedPromiseHandler(telemetry(request.log).trackUser({
                userId: response.id,
                platformId: response.platformId,
                event: {
                    name: TelemetryEventName.SIGNED_IN,
                    payload: {
                        userId: response.id,
                        platformId: response.platformId,
                    },
                },
            }), request.log)
        }
        return response
    })
}

const FirebaseSignInRequestOptions = {
    config: {
        security: securityAccess.public(),
        rateLimit: authnRateLimit,
    },
    schema: {
        body: FirebaseSignInRequest,
    },
}
