import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { resolveServiceAddresses } from './serviceAddresses.js'
import { RuntimeConfigError } from '@cloistr/collab-common/config'

/**
 * Why this test exists.
 *
 * This app used to decide its relay from a literal in App.tsx and its file host
 * from a literal in Sheet.tsx. Both were frozen into the bundle at build time,
 * so a staging deployment of this image would have talked to the production
 * relay and the production file host, and a staging signup would have created a
 * real production account.
 *
 * resolveServiceAddresses is the single place that decision now happens, which
 * is what makes it testable at all. The assertions below are the app's half of
 * the done criteria: production unchanged, and a staging environment reaching
 * no production host.
 */
const GLOBAL = '__CLOISTR_CONFIG__'


function setRuntimeConfig(value: unknown): void {
  ;(globalThis as any).window = { [GLOBAL]: value }
}

beforeEach(() => {
  delete (globalThis as any).window
})

afterEach(() => {
  delete (globalThis as any).window
})

describe('with no runtime configuration', () => {
  // Fail closed (@cloistr/collab-common 0.9): no /config.js means no address
  // at all, never a silent fallback to production.
  it('refuses to resolve any address instead of using production', () => {
    expect(() => resolveServiceAddresses()).toThrow(RuntimeConfigError)
  })

  it('names every value that is missing', () => {
    let error: unknown
    try {
      resolveServiceAddresses()
    } catch (e) {
      error = e
    }
    expect((error as RuntimeConfigError).keys).toEqual([
      'relayUrl',
      'blossomUrl',
      'discoveryUrl',
      'signerUrl',
      'environment',
    ])
  })
})

describe('with a staging runtime configuration', () => {
  const staging = {
    relayUrl: 'wss://relay.staging.cloistr.xyz',
    blossomUrl: 'https://files.staging.cloistr.xyz',
    signerUrl: 'https://signer.staging.cloistr.xyz',
    discoveryUrl: 'https://discover.staging.cloistr.xyz',
    environment: 'staging',
  }

  it('follows the relay it was given', () => {
    setRuntimeConfig(staging)
    expect(resolveServiceAddresses().relayUrl).toBe(staging.relayUrl)
  })

  it('follows the file host it was given', () => {
    setRuntimeConfig(staging)
    expect(resolveServiceAddresses().blossomUrl).toBe(staging.blossomUrl)
  })

  it('follows the signer it was given', () => {
    setRuntimeConfig(staging)
    expect(resolveServiceAddresses().signerUrl).toBe(staging.signerUrl)
  })

  it('reaches NO production host at all', () => {
    // The assertion that catches a half-converted app. Overriding the relay but
    // leaving the file host or signer on a literal would pass every test above
    // and still send a staging deployment to production.
    setRuntimeConfig(staging)
    const resolved = resolveServiceAddresses()

    const values = [
      resolved.relayUrl,
      resolved.blossomUrl,
      resolved.signerUrl,
      resolved.discoveryUrl,
    ]

    for (const value of values) {
      // "Production" means a cloistr.xyz host that is NOT under the staging
      // subdomain. Parse the host rather than matching a substring: the staging
      // hosts legitimately end with cloistr.xyz, which is precisely why the
      // session cookie scoped to that parent domain reaches both environments.
      // A substring test is the wrong instrument, and it failed this assertion
      // on correct values the first time it ran.
      const host = new URL(value).hostname
      const isProductionHost =
        host.endsWith('cloistr.xyz') && !host.endsWith('.staging.cloistr.xyz')
      expect(isProductionHost, `${value} resolves to a production host`).toBe(false)
    }
  })

  it('reports staging as the environment', () => {
    setRuntimeConfig(staging)
    expect(resolveServiceAddresses().environment).toBe('staging')
  })
})

describe('partial configuration', () => {
  it('refuses a partial configuration, naming what is missing, instead of filling the rest from production', () => {
    setRuntimeConfig({ relayUrl: 'wss://relay.staging.cloistr.xyz' })
    expect(() => resolveServiceAddresses()).toThrow(
      /blossomUrl, discoveryUrl, signerUrl, environment/,
    )
  })

  it('treats an empty value as missing, because unset variables substitute to empty strings', () => {
    setRuntimeConfig({
      relayUrl: '',
      blossomUrl: 'https://files.staging.cloistr.xyz',
      discoveryUrl: 'https://discover.staging.cloistr.xyz',
      signerUrl: '',
      environment: 'staging',
    })
    expect(() => resolveServiceAddresses()).toThrow(/relayUrl, signerUrl/)
  })
})
