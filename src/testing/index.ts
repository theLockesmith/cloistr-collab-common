/**
 * @fileoverview Test helpers for the fail-closed runtime config.
 *
 * Since 0.9.0 getServiceConfig() throws RuntimeConfigError when
 * window.__CLOISTR_CONFIG__ is missing a URL, and so does @cloistr/ui's
 * getSignerUrl() (0.51.0). In an app's test suite there is no /config.js, so
 * any module that reads the config at import time, and any component that
 * renders sign-in, throws. These helpers install a complete config so a suite
 * only has to say what it is about.
 *
 * Every host is under .invalid (RFC 6761: guaranteed never to resolve), so a
 * test that forgets to mock the network fails to connect instead of reaching a
 * real staging or production server.
 *
 * Most apps need one line in vitest config:
 *
 *   test: { setupFiles: ['@cloistr/collab-common/testing/setup'] }
 *
 * and a test that proves the app refuses to run unconfigured calls
 * clearTestRuntimeConfig() first.
 */

import {
  RUNTIME_CONFIG_GLOBAL,
  _resetServiceConfig,
  type RuntimeConfig,
} from '../config/index.js'

/**
 * Everything a Cloistr app reads from /config.js. `baseDomain` is read by
 * @cloistr/ui only (cookie domain and nav links); collab-common ignores it.
 */
export interface TestRuntimeConfig extends RuntimeConfig {
  baseDomain?: string
}

/**
 * A full staging-shaped config. Every key either library requires is set:
 * relayUrl, blossomUrl, discoveryUrl, signerUrl, environment (collab-common)
 * and signerUrl, baseDomain, environment (@cloistr/ui).
 */
export const TEST_RUNTIME_CONFIG: Readonly<TestRuntimeConfig> = Object.freeze({
  relayUrl: 'wss://relay.cloistr.invalid',
  blossomUrl: 'https://files.cloistr.invalid',
  discoveryUrl: 'https://discover.cloistr.invalid',
  signerUrl: 'https://signer.cloistr.invalid',
  appUrl: 'https://app.cloistr.invalid',
  baseDomain: 'cloistr.invalid',
  environment: 'staging',
})

const BANNER_ID = 'cloistr-config-error'

type Overrides = { [K in keyof TestRuntimeConfig]?: TestRuntimeConfig[K] | undefined }

function windowObject(): Record<string, unknown> {
  const g = globalThis as Record<string, unknown>
  // jsdom and happy-dom provide window. Under the node environment there is
  // none, and both readers return early on `typeof window === 'undefined'`,
  // so install a bare one to hold the config.
  if (typeof g.window !== 'object' || g.window === null) g.window = {}
  return g.window as Record<string, unknown>
}

/**
 * Install TEST_RUNTIME_CONFIG with `overrides` laid over it, and return what
 * was installed. An override of `undefined` removes that key, so a test can
 * say exactly which value is missing:
 *
 *   setTestRuntimeConfig({ signerUrl: undefined })
 *
 * Also drops collab-common's memoized config and any error banner left by a
 * previous test, so each call starts clean.
 */
export function setTestRuntimeConfig(overrides: Overrides = {}): TestRuntimeConfig {
  const config: Record<string, unknown> = { ...TEST_RUNTIME_CONFIG }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete config[key]
    else config[key] = value
  }
  windowObject()[RUNTIME_CONFIG_GLOBAL] = config
  resetState()
  return config as TestRuntimeConfig
}

/**
 * Remove the runtime config entirely, as on a page whose /config.js did not
 * load. Use it in the test that proves the app refuses to run unconfigured.
 */
export function clearTestRuntimeConfig(): void {
  const g = globalThis as Record<string, unknown>
  if (typeof g.window === 'object' && g.window !== null) {
    delete (g.window as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
  }
  resetState()
}

function resetState(): void {
  _resetServiceConfig()
  if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    document.getElementById(BANNER_ID)?.remove()
  }
}
