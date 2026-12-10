import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DataBadge, RiskBadge } from './RiskBadge'
import { RiskExplanation } from './RiskExplanation'
import { RiskModelNotice } from './RiskModelNotice'

describe('RiskBadge', () => {
  it('always includes words, not only colours', () => {
    render(<><RiskBadge level="low" /><RiskBadge level="medium" /><RiskBadge level="high" /><RiskBadge level={null} /></>)
    expect(screen.getByText('Low risk')).toBeInTheDocument()
    expect(screen.getByText('Medium risk')).toBeInTheDocument()
    expect(screen.getByText('High risk')).toBeInTheDocument()
    expect(screen.getByText('Not analysed')).toBeInTheDocument()
  })

  it('does not present a low baseline with missing records as a confident low risk', () => {
    render(<RiskBadge level="low" sufficiency="limited" />)
    expect(screen.getByText('Not enough data')).toBeInTheDocument()
    expect(screen.queryByText('Low risk')).not.toBeInTheDocument()
  })

  it('distinguishes limited data badges', () => {
    render(<><DataBadge sufficiency="limited" /><DataBadge sufficiency="ok" /></>)
    expect(screen.getByText('Limited data')).toBeInTheDocument()
    expect(screen.getByText('All 3 indicators')).toBeInTheDocument()
  })
})

describe('RiskExplanation', () => {
  it('renders plain language reasons and limits the list when asked', () => {
    const factors = [
      { indicator: 'attendance', code: 'a', message: 'Attendance is low.', severity: 'high' },
      { indicator: 'fees', code: 'f', message: 'Fees are overdue.', severity: 'warning' },
    ]
    render(<RiskExplanation factors={factors} limit={1} />)
    expect(screen.getByText('Attendance is low.')).toBeInTheDocument()
    expect(screen.queryByText('Fees are overdue.')).not.toBeInTheDocument()
  })
})

describe('RiskModelNotice', () => {
  it('states that the baseline has no accuracy', () => {
    render(<RiskModelNotice model={{ version: 'baseline-v1', model_type: 'baseline_rules', trained_on: 'none' }} />)
    expect(screen.getByText(/not a trained model/i)).toBeInTheDocument()
    expect(screen.getByText(/no accuracy is claimed/i)).toBeInTheDocument()
  })

  it('describes a trained model honestly', () => {
    render(<RiskModelNotice model={{ version: 'real-v1', model_type: 'sklearn', trained_on: 'real' }} />)
    expect(screen.getByText(/trained on real outcomes/i)).toBeInTheDocument()
    expect(screen.getByText(/not a promise of future performance/i)).toBeInTheDocument()
  })
})
