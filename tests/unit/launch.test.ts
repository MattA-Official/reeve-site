import { describe, expect, it } from 'vitest'
import { dashboardSwitches } from '../../launch'

describe('dashboardSwitches', () => {
  it('runs the dashboard on staging, closed to anyone off the allowlist, launched or not', () => {
    for (const isLaunched of [false, true]) {
      expect(dashboardSwitches('staging', isLaunched)).toEqual({ NUXT_DASHBOARD_ENABLED: 'true', NUXT_DASHBOARD_OPEN_SIGN_UP: 'false' })
    }
  })

  it('keeps production off until launch, then runs it with sign-up open', () => {
    expect(dashboardSwitches('production', false)).toEqual({ NUXT_DASHBOARD_ENABLED: 'false', NUXT_DASHBOARD_OPEN_SIGN_UP: 'false' })
    expect(dashboardSwitches('production', true)).toEqual({ NUXT_DASHBOARD_ENABLED: 'true', NUXT_DASHBOARD_OPEN_SIGN_UP: 'true' })
  })

  it('keeps local and CI builds off', () => {
    for (const isLaunched of [false, true]) {
      expect(dashboardSwitches('', isLaunched)).toEqual({ NUXT_DASHBOARD_ENABLED: 'false', NUXT_DASHBOARD_OPEN_SIGN_UP: 'false' })
    }
  })
})
