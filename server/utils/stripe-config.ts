// The Stripe client for this deploy, or null while billing isn't set up here (no key, or a live key
// outside production).
import type { StripeCall } from './stripe'
import { keyAllowed, stripeClient } from './stripe'

interface StripeConfig {
  secretKey?: string
  webhookSecret?: string
  portalConfiguration?: string
  environment?: string
}

export function stripeConfig(): StripeConfig {
  return (useRuntimeConfig().stripe ?? {}) as StripeConfig
}

export function billingStripe(): StripeCall | null {
  const config = stripeConfig()
  const key = String(config.secretKey ?? '')
  if (!key) return null
  if (!keyAllowed(key, String(config.environment ?? ''))) {
    console.warn('billing: the Stripe key is refused in this environment')
    return null
  }
  return stripeClient(key)
}
