import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Mail } from 'lucide-react'
import { AuthShell } from '../components/AuthShell'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Fields'
import { describeResetError } from '../lib/authErrors'
import { supabase } from '../lib/supabaseClient'

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address.')
    .pipe(z.email('Enter a valid email address, like name@school.com.')),
})

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState(null)
  const [submitError, setSubmitError] = useState(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  async function onSubmit({ email }) {
    setSubmitError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/set-password`,
    })
    if (error) {
      setSubmitError(describeResetError(error))
      return
    }
    setSentTo(email)
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email address and we will send you a link to choose a new password."
      footer={
        <Link to="/login" className="inline-flex items-center gap-1 font-semibold text-brand-700 underline underline-offset-4">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to sign in
        </Link>
      }
    >
      {sentTo ? (
        // The same message is shown whether or not the address has an account, so nobody can use this form to find out who works at the school.
        <Alert tone="success" title="Check your email">
          If an account exists for {sentTo}, a link to reset the password is on its way. It can take a few
          minutes to arrive. Check your spam folder too.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          {submitError && <Alert tone="error">{submitError}</Alert>}
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            inputMode="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" icon={Mail} loading={isSubmitting} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
