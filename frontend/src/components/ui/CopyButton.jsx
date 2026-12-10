import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from './Button'

/** Copies text to the clipboard and confirms it (also to screen readers). */
export function CopyButton({ text, label = 'Copy' }) {
  const [state, setState] = useState('idle') // idle | copied | failed
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 3000)
  }

  return (
    <>
      <Button variant="secondary" icon={state === 'copied' ? Check : Copy} onClick={copy}>
        {state === 'copied' ? 'Copied' : label}
      </Button>
      <span className="sr-only" role="status">
        {state === 'copied' && 'Copied to clipboard'}
        {state === 'failed' && 'Could not copy. Select the text and copy it manually.'}
      </span>
    </>
  )
}
