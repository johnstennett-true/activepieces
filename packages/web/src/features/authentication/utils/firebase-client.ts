import { FirebaseAuthConfig } from '@activepieces/shared';
import { FirebaseError, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';

const APP_NAME = 'workr-auth';

function getFirebaseAuth(config: FirebaseAuthConfig): Auth {
  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) {
    return getAuth(existing);
  }
  const app = initializeApp(config, APP_NAME);
  return initializeAuth(app, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
}

async function signInWithGoogle({
  config,
}: {
  config: FirebaseAuthConfig;
}): Promise<User> {
  const auth = getFirebaseAuth(config);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  return credential.user;
}

async function signInWithEmail({
  config,
  email,
  password,
}: EmailCredentialsParams): Promise<User> {
  const auth = getFirebaseAuth(config);
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

async function signUpWithEmail({
  config,
  email,
  password,
}: EmailCredentialsParams): Promise<User> {
  const auth = getFirebaseAuth(config);
  const credential = await createUserWithEmailAndPassword(
    auth,
    email,
    password,
  );
  await sendEmailVerification(credential.user);
  return credential.user;
}

async function resendVerification({ user }: { user: User }): Promise<void> {
  await sendEmailVerification(user);
}

async function sendPasswordReset({
  config,
  email,
}: {
  config: FirebaseAuthConfig;
  email: string;
}): Promise<void> {
  await sendPasswordResetEmail(getFirebaseAuth(config), email);
}

async function getFreshIdToken({ user }: { user: User }): Promise<string> {
  await user.reload();
  return user.getIdToken(true);
}

async function clearSession({
  config,
}: {
  config: FirebaseAuthConfig;
}): Promise<void> {
  await signOut(getFirebaseAuth(config));
}

function errorCode(error: unknown): string | undefined {
  return error instanceof FirebaseError ? error.code : undefined;
}

export const firebaseClient = {
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resendVerification,
  sendPasswordReset,
  getFreshIdToken,
  clearSession,
  errorCode,
};

type EmailCredentialsParams = {
  config: FirebaseAuthConfig;
  email: string;
  password: string;
};
