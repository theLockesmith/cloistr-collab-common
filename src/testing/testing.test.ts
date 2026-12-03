import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  getServiceConfig,
  useServiceConfig,
  RuntimeConfigError,
  RUNTIME_CONFIG_GLOBAL,
} from '../config/index.js'
import {
  TEST_RUNTIME_CONFIG,
  setTestRuntimeConfig,
  clearTestRuntimeConfig,
} from './index.js'

const COLLAB_REQUIRED = ['relayUrl', 'blossomUrl', 'discoveryUrl', 'signerUrl', 'environment']
const UI_REQUIRED = ['signerUrl', 'baseDomain', 'environment']

beforeEach(() => {
  delete (globalThis as any).window
  delete (globalThis as any).document
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  delete (globalThis as any).window
  delete (globalThis as any).document
  vi.restoreAllMocks()
})

describe('TEST_RUNTIME_CONFIG', () => {
  it('sets every key collab-common and @cloistr/ui require', () => {
    for (const key of [...COLLAB_REQUIRED, ...UI_REQUIRED]) {
      expect(TEST_RUNTIME_CONFIG, key).toHaveProperty(key)
      expect((TEST_RUNTIME_CONFIG as any)[key], key).not.toBe('')
    }
  })

  it('points every URL at a host that can never resolve', () => {
    for (const [key, value] of Object.entries(TEST_RUNTIME_CONFIG)) {
      if (!key.endsWith('Url')) continue
      expect(new URL(value as string).hostname, key).toMatch(/\.invalid$/)
    }
    expect(TEST_RUNTIME_CONFIG.baseDomain).toMatch(/\.invalid$/)
  })

  it('cannot be changed by a test', () => {
    expect(Object.isFrozen(TEST_RUNTIME_CONFIG)).toBe(true)
  })
})

describe('setTestRuntimeConfig', () => {
  it('makes getServiceConfig resolve where it would otherwise refuse', () => {
    ;(globalThis as any).window = {}
    expect(() => getServiceConfig()).toThrow(RuntimeConfigError)

    setTestRuntimeConfig()
    expect(getServiceConfig()).toMatchObject({
      relayUrl: TEST_RUNTIME_CONFIG.relayUrl,
      blossomUrl: TEST_RUNTIME_CONFIG.blossomUrl,
      discoveryUrl: TEST_RUNTIME_CONFIG.discoveryUrl,
      signerUrl: TEST_RUNTIME_CONFIG.signerUrl,
      environment: 'staging',
    })
  })

  it('installs a window under the node environment, where there is none', () => {
    expect((globalThis as any).window).toBeUndefined()
    setTestRuntimeConfig()
    expect((globalThis as any).window[RUNTIME_CONFIG_GLOBAL]).toEqual(TEST_RUNTIME_CONFIG)
  })

  it('keeps an existing window and only sets the config on it', () => {
    const existing = { location: { hostname: 'localhost' } }
    ;(globalThis as any).window = existing
    setTestRuntimeConfig()
    expect((globalThis as any).window).toBe(existing)
    expect((existing as any)[RUNTIME_CONFIG_GLOBAL].signerUrl).toBe(TEST_RUNTIME_CONFIG.signerUrl)
  })

  it('lays overrides over the full config and returns what it installed', () => {
    const installed = setTestRuntimeConfig({ relayUrl: 'wss://other.invalid' })
    expect(installed.relayUrl).toBe('wss://other.invalid')
    expect(installed.signerUrl).toBe(TEST_RUNTIME_CONFIG.signerUrl)
    expect(getServiceConfig().relayUrl).toBe('wss://other.invalid')
  })

  it('removes a key whose override is undefined, so a test can name what is missing', () => {
    setTestRuntimeConfig({ signerUrl: undefined })
    let thrown: unknown
    try {
      getServiceConfig()
    } catch (e) {
      thrown = e
    }
    expect(thrown).toBeInstanceOf(RuntimeConfigError)
    expect((thrown as RuntimeConfigError).keys).toEqual(['signerUrl'])
  })

  it('drops the memoized config, so a second call takes effect', () => {
    setTestRuntimeConfig({ relayUrl: 'wss://first.invalid' })
    expect(useServiceConfig().relayUrl).toBe('wss://first.invalid')
    setTestRuntimeConfig({ relayUrl: 'wss://second.invalid' })
    expect(useServiceConfig().relayUrl).toBe('wss://second.invalid')
  })

  it('removes an error banner left by an earlier refusal', () => {
    const banner = { remove: vi.fn() }
    ;(globalThis as any).document = { getElementById: (id: string) => (id === 'cloistr-config-error' ? banner : null) }
    setTestRuntimeConfig()
    expect(banner.remove).toHaveBeenCalled()
  })
})

describe('clearTestRuntimeConfig', () => {
  it('leaves the page unconfigured, so getServiceConfig refuses and names every key', () => {
    setTestRuntimeConfig()
    expect(() => useServiceConfig()).not.toThrow()
    clearTestRuntimeConfig()
    expect((globalThis as any).window[RUNTIME_CONFIG_GLOBAL]).toBeUndefined()
    let thrown: unknown
    try {
      useServiceConfig()
    } catch (e) {
      thrown = e
    }
    expect(thrown).toBeInstanceOf(RuntimeConfigError)
    expect((thrown as RuntimeConfigError).keys).toEqual(COLLAB_REQUIRED)
  })

  it('does nothing harmful when there is no window', () => {
    expect(() => clearTestRuntimeConfig()).not.toThrow()
  })
})
