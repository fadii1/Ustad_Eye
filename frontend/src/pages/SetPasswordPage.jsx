import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Check } from 'lucide-react'
import { AuthShell } from '../components/AuthShell'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { PasswordField } from '../components/ui/Fields'
import { homePathFor } from '../config/navigation'
import { useAuth } from '../context/authContext'
import { describePasswordError } from '../lib/authErrors'
import { MIN_PASSWORD_LENGTH, newPasswordSchema } from '../lib/passwordRules'

const schema = z
  .object({
    password: newPasswordSchema,
    confirm: z.string().min(1, 'Type the password again to confirm it.'),
  })
  .refine((values) => values.password === values.confirm, {
    path: ['confirm'],
    message: 'The two passwords do not match.',
  })

/**
 * One page for every "choose a password" situation: first sign-in after an invite or
 * temporary password, a reset link from email, and voluntary changes.
 */
export default function SetPasswordPage() {
  const { profile, mustSetPassword, completePasswordChange, signOut } = useAuth()
  const navigate = useNavigate()
  const [submitError, setSubmitError] = useState(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } })

  async function onSubmit({ password }) {
    setSubmitError(null)
    try {
      await completePasswordChange(password)
      navigate(homePathFor(profile.role), { replace: true })
    } catch (error) {
      setSubmitError(describePasswordError(error))
    }
  }

  return (
    <AuthShell
      title={mustSetPassword ? 'Choose your password' : 'Change your password'}
      subtitle={
        mustSetPassword
          ? `Welcome, ${profile.full_name}. Please choose a password that only you know before you continue.`
          : 'Choose a new password for your account.'
      }
      footer={
        mustSetPassword ? (
          <button type="button" onClick={signOut} className="font-semibold text-brand-700 underline underline-offset-4">
            Sign out instead
          </button>
        ) : (
          <Link
            to={homePathFor(profile.role)}
            className="inline-flex items-center gap-1 font-semibold text-brand-700 underline underline-offset-4"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to the app
          </Link>
        )
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {submitError && <Alert tone="error">{submitError}</Alert>}
        <PasswordField
          label="New password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters, with letters and numbers.`}
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <PasswordField
          label="Type it again"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <Button type="submit" icon={Check} loading={isSubmitting} className="w-full">
          Save password
        </Button>
      </form>
    </AuthShell>
  )
}
