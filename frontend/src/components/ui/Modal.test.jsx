import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { ConfirmDialog, Modal } from './Modal'

function Harness({ dismissible = true, onClose = () => {} }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Modal
        open={open}
        dismissible={dismissible}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        title="Example dialog"
        footer={<button>Second</button>}
      >
        <input aria-label="First field" />
      </Modal>
    </>
  )
}

describe('Modal', () => {
  it('is a labelled, modal dialog', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /open it/i }))
    const dialog = screen.getByRole('dialog', { name: 'Example dialog' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('moves focus into the dialog and back to the opener when closed', async () => {
    render(<Harness />)
    const opener = screen.getByRole('button', { name: /open it/i })
    await userEvent.click(opener)
    expect(screen.getByRole('button', { name: /close/i })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('keeps Tab inside the dialog in both directions', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /open it/i }))
    const close = screen.getByRole('button', { name: /close/i })
    const second = screen.getByRole('button', { name: 'Second' })
    second.focus()
    await userEvent.tab()
    expect(close).toHaveFocus() // wrapped from last to first
    await userEvent.tab({ shift: true })
    expect(second).toHaveFocus() // wrapped from first to last
  })

  it('closes on Escape and from the close button', async () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: /open it/i }))
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ignores Escape and hides the close button when it cannot be dismissed', async () => {
    const onClose = vi.fn()
    render(<Harness dismissible={false} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: /open it/i }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^close$/i })).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stops the page behind from scrolling and restores it afterwards', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /open it/i }))
    expect(document.body.style.overflow).toBe('hidden')
    await userEvent.keyboard('{Escape}')
    expect(document.body.style.overflow).not.toBe('hidden')
  })
})

describe('ConfirmDialog', () => {
  it('focuses Cancel first so a stray Enter cannot confirm a risky action', () => {
    render(
      <ConfirmDialog open title="Delete?" confirmLabel="Delete" tone="danger" onConfirm={() => {}} onCancel={() => {}}>
        Are you sure?
      </ConfirmDialog>,
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('disables both buttons while working', () => {
    render(
      <ConfirmDialog open loading title="Working" onConfirm={() => {}} onCancel={() => {}}>
        Please wait
      </ConfirmDialog>,
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /please wait/i })).toBeDisabled()
  })
})
