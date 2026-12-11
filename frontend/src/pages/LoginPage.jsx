import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { LogIn } from 'lucide-react'
import { AuthShell } from '../components/AuthShell'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { PasswordField, TextField } from '../components/ui/Fields'
import { useAuth } from '../context/authContext'
import { describeSignInError } from '../lib/authErrors'

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address.')
    .pipe(z.email('Enter a valid email address, like name@school.com.')),
  password: z.string().min(1, 'Enter your password.'),
})

export default function LoginPage() {
  const { signIn, accessError, linkError, clearLinkError } = useAuth()
  const [submitError, setSubmitError] = useState(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  async function onSubmit({ email, password }) {
    setSubmitError(null)
    clearLinkError()
    try {
      await signIn(email, password)
    } catch (error) {
      setSubmitError(describeSignInError(error))
    }
  }

  const message = submitError ?? accessError ?? linkError

  return (
    <AuthShell
      title="Sign in"
      subtitle="Use the email and password given to you by your school."
      footer={
        <span className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link to="/forgot-password" className="font-semibold text-brand-700 underline underline-offset-4">
            Forgot your password?
          </Link>
          <Link to="/signup" className="font-semibold text-brand-700 underline underline-offset-4">
            Register a new school
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {message && <Alert tone="error">{message}</Alert>}
        <TextField
          label="Email address"
          type="email"
          autoComplete="username"
          inputMode="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" icon={LogIn} loading={isSubmitting} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthShell>
  )
}
