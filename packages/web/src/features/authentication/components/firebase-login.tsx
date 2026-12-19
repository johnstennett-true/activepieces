import { isNil } from '@activepieces/core-utils';
import { FirebaseAuthConfig } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { User } from 'firebase/auth';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { authenticationApi } from '@/api/authentication-api';
import GoogleIcon from '@/assets/img/custom/auth/google-icon.svg';
import { Button } from '@/components/ui/button';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { HorizontalSeparatorWithText } from '@/components/ui/separator';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { useRedirectAfterLogin } from '@/lib/navigation-utils';

import { firebaseClient } from '../utils/firebase-client';

export function FirebaseLogin({ config, initialMode }: FirebaseLoginProps) {
  const [mode, setMode] = useState<FirebaseAuthMode>(initialMode);
  const [pendingVerification, setPendingVerification] = useState<User | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();
  const redirectAfterLogin = useRedirectAfterLogin();

  const exchange = useMutation({
    mutationFn: async (user: User) => {
      const idToken = await firebaseClient.getFreshIdToken({ user });
      const response = await authenticationApi.firebaseSignIn({
        idToken,
        attribution: acquisitionUtils.getAcquisitionParams(),
      });
      await firebaseClient.clearSession({ config });
      return response;
    },
    onSuccess: (data) => {
      authenticationSession.saveResponse(data, false);
      if (isNil(data.platformId)) {
        navigate('/create-platform');
        return;
      }
      redirectAfterLogin();
    },
    onError: () => {
      setNotice(t('firebaseAuth.exchangeFailed'));
    },
  });

  const google = useMutation({
    mutationFn: () => firebaseClient.signInWithGoogle({ config }),
    onSuccess: (user) => exchange.mutate(user),
    onError: (error) => setNotice(firebaseErrorMessage(error)),
  });

  const resend = useMutation({
    mutationFn: (user: User) => firebaseClient.resendVerification({ user }),
    onSuccess: () => setNotice(t('firebaseAuth.verificationResent')),
    onError: (error) => setNotice(firebaseErrorMessage(error)),
  });

  const continueAfterVerification = useMutation({
    mutationFn: async (user: User) => {
      await user.reload();
      return user;
    },
    onSuccess: (user) => {
      if (!user.emailVerified) {
        setNotice(t('firebaseAuth.notVerifiedYet'));
        return;
      }
      setPendingVerification(null);
      exchange.mutate(user);
    },
    onError: (error) => setNotice(firebaseErrorMessage(error)),
  });

  if (!isNil(pendingVerification)) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {t('firebaseAuth.checkInbox', {
            email: pendingVerification.email ?? '',
          })}
        </p>
        <Button
          className="h-10 w-full rounded-lg"
          loading={continueAfterVerification.isPending || exchange.isPending}
          onClick={() => continueAfterVerification.mutate(pendingVerification)}
        >
          {t('firebaseAuth.iVerified')}
        </Button>
        <Button
          variant="outline"
          className="h-10 w-full rounded-lg"
          loading={resend.isPending}
          onClick={() => resend.mutate(pendingVerification)}
        >
          {t('firebaseAuth.resendVerification')}
        </Button>
        <Button
          variant="link"
          type="button"
          className="self-start px-0"
          onClick={() => {
            setPendingVerification(null);
            setNotice(null);
          }}
        >
          {t('Back')}
        </Button>
        {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Button
        variant="outline"
        className="h-10 w-full rounded-lg text-sm font-normal"
        loading={google.isPending || exchange.isPending}
        onClick={() => {
          setNotice(null);
          google.mutate();
        }}
      >
        <img src={GoogleIcon} alt="" width={18} height={18} className="mr-2" />
        {t('Continue with Google')}
      </Button>
      <HorizontalSeparatorWithText className="my-1 text-muted-foreground">
        {t('or')}
      </HorizontalSeparatorWithText>
      <FirebaseEmailForm
        key={mode}
        config={config}
        mode={mode}
        exchangePending={exchange.isPending}
        onSignedIn={(user) => {
          if (!user.emailVerified) {
            setPendingVerification(user);
            return;
          }
          exchange.mutate(user);
        }}
        onNotice={setNotice}
      />
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      <div className="text-sm text-muted-foreground">
        {mode === 'signin'
          ? t("Don't have an account?")
          : t('Already have an account?')}{' '}
        <Button
          variant="link"
          type="button"
          className="h-auto px-0"
          onClick={() => {
            setNotice(null);
            setMode(mode === 'signin' ? 'signup' : 'signin');
          }}
        >
          {mode === 'signin' ? t('Sign up') : t('Sign in')}
        </Button>
      </div>
    </div>
  );
}

function FirebaseEmailForm({
  config,
  mode,
  exchangePending,
  onSignedIn,
  onNotice,
}: FirebaseEmailFormProps) {
  const form = useForm<EmailPasswordForm>({
    resolver: zodResolver(EmailPasswordSchema),
    defaultValues: defaultEmailPasswordValues(),
    mode: 'onChange',
  });

  const submit = useMutation({
    mutationFn: (values: EmailPasswordForm) =>
      mode === 'signup'
        ? firebaseClient.signUpWithEmail({ config, ...values })
        : firebaseClient.signInWithEmail({ config, ...values }),
    onSuccess: onSignedIn,
    onError: (error) => {
      form.setError('root.serverError', {
        type: 'manual',
        message: firebaseErrorMessage(error),
      });
    },
  });

  const reset = useMutation({
    mutationFn: (email: string) =>
      firebaseClient.sendPasswordReset({ config, email }),
    onSuccess: () => onNotice(t('firebaseAuth.resetSent')),
    onError: (error) => onNotice(firebaseErrorMessage(error)),
  });

  const email = form.watch('email');

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit((values) => {
          form.clearErrors('root.serverError');
          onNotice(null);
          submit.mutate(values);
        })}
      >
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <Label htmlFor="firebase-email">{t('Email')}</Label>
              <Input
                {...field}
                id="firebase-email"
                type="email"
                autoComplete="email"
                data-testid="firebase-email"
              />
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <Label htmlFor="firebase-password">{t('Password')}</Label>
              <Input
                {...field}
                id="firebase-password"
                type="password"
                autoComplete={
                  mode === 'signup' ? 'new-password' : 'current-password'
                }
                data-testid="firebase-password"
              />
              <FormMessage />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <p className="text-sm text-destructive">
            {form.formState.errors.root.serverError.message}
          </p>
        )}
        <Button
          type="submit"
          className="h-10 w-full rounded-lg"
          loading={submit.isPending || exchangePending}
        >
          {mode === 'signup' ? t('Sign up') : t('Sign in')}
        </Button>
        {mode === 'signin' && (
          <Button
            variant="link"
            type="button"
            className="self-start px-0"
            disabled={!formatUtils.emailRegex.test(email)}
            loading={reset.isPending}
            onClick={() => reset.mutate(email)}
          >
            {t('Forgot your password?')}
          </Button>
        )}
      </form>
    </Form>
  );
}

function defaultEmailPasswordValues(): EmailPasswordForm {
  return { email: '', password: '' };
}

function firebaseErrorMessage(error: unknown): string {
  switch (firebaseClient.errorCode(error)) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return t('firebaseAuth.invalidCredentials');
    case 'auth/email-already-in-use':
      return t('firebaseAuth.emailInUse');
    case 'auth/weak-password':
      return t('firebaseAuth.weakPassword');
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return t('firebaseAuth.popupClosed');
    case 'auth/too-many-requests':
      return t('firebaseAuth.tooManyRequests');
    default:
      return t('firebaseAuth.genericError');
  }
}

const EmailPasswordSchema = z.object({
  email: z.string().regex(formatUtils.emailRegex, 'Email is invalid'),
  password: z.string().min(1, 'Password is required'),
});

type EmailPasswordForm = z.infer<typeof EmailPasswordSchema>;

type FirebaseAuthMode = 'signin' | 'signup';

type FirebaseLoginProps = {
  config: FirebaseAuthConfig;
  initialMode: FirebaseAuthMode;
};

type FirebaseEmailFormProps = {
  config: FirebaseAuthConfig;
  mode: FirebaseAuthMode;
  exchangePending: boolean;
  onSignedIn: (user: User) => void;
  onNotice: (notice: string | null) => void;
};
