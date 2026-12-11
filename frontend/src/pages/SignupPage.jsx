import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { School } from 'lucide-react'
import { AuthShell } from '../components/AuthShell'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { PasswordField, TextField } from '../components/ui/Fields'
import { useAuth } from '../context/authContext'
import { api } from '../lib/api'

const schema = z
  .object({
    school_name: z.string().trim().min(2, 'Enter the school name.').max(120),
    school_code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{2,30}$/, 'Use 2 to 30 letters, numbers, - or _. For example GVS-LHR.'),
    full_name: z.string().trim().min(2, 'Enter your full name.').max(120),
    email: z.string().trim().min(1, 'Enter your email address.').pipe(z.email('Enter a valid email address.')),
    password: z.string().min(12, 'Use at least 12 characters.').max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match.' })

export default function SignupPage() {
  const { signIn } = useAuth()
  const [submitError, setSubmitError] = useState(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { school_name: '', school_code: '', full_name: '', email: '', password: '', confirm: '' },
  })

  async function onSubmit({ confirm: _confirm, ...body }) {
    setSubmitError(null)
    try {
      await api.post('/auth/register-school', body)
    } catch (error) {
      setSubmitError(error.message || 'Could not create the school. Try again.')
      return
    }
    try {
      // The new admin signs straight in; the public-only route then sends them to /admin.
      await signIn(body.email, body.password)
    } catch {
      setSubmitError('Your school was created. Sign in with your new email and password.')
    }
  }

  return (
    <AuthShell
      title="Register your school"
      subtitle="You become the school's administrator, then add your teachers."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-700 underline underline-offset-4">
            Sign in
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {submitError && <Alert tone="error">{submitError}</Alert>}
        <TextField label="School name" autoComplete="organization" error={errors.school_name?.message} {...register('school_name')} />
        <TextField
          label="School code"
          hint="A short unique code for your school, like GVS-LHR."
          error={errors.school_code?.message}
          {...register('school_code')}
        />
        <TextField label="Your full name" autoComplete="name" error={errors.full_name?.message} {...register('full_name')} />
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
          hint="At least 12 characters."
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <Button type="submit" icon={School} loading={isSubmitting} className="w-full">
          Create school account
        </Button>
      </form>
    </AuthShell>
  )
}
