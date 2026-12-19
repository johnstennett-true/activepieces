import { z } from 'zod'
import { AttributionParams } from '../../common/attribution'

export const FirebaseSignInRequest = z.object({
    idToken: z.string().min(1),
    attribution: AttributionParams.optional(),
})

export const FirebaseAuthConfig = z.object({
    apiKey: z.string(),
    authDomain: z.string(),
    projectId: z.string(),
})

export type FirebaseSignInRequest = z.infer<typeof FirebaseSignInRequest>
export type FirebaseAuthConfig = z.infer<typeof FirebaseAuthConfig>
