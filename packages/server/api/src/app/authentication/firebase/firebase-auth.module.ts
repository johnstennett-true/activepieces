import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { firebaseAuthController } from './firebase-auth.controller'

export const firebaseAuthModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(firebaseAuthController, {
        prefix: '/v1/authentication/firebase',
    })
}
