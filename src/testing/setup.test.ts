/**
 * Proves the setup file does what apps list it for. Importing it here stands
 * in for listing it in setupFiles: its top-level call and beforeEach register
 * against this file exactly as they would against an app's test file.
 *
 * The tests below run in order and depend on it: the second proves the first
 * one's damage was repaired.
 */
import './setup.js'
import { describe, it, expect } from 'vitest'
import { getServiceConfig, RuntimeConfigError, RUNTIME_CONFIG_GLOBAL } from '../config/index.js'
import { TEST_RUNTIME_CONFIG, clearTestRuntimeConfig } from './index.js'

// Read at import time, the way an app module calling getServiceConfig() at
// top level does. Without the setup file this line throws and the file fails
// to load.
const atImport = getServiceConfig()

describe('testing/setup', () => {
  it('installs the config before the test file is imported', () => {
    expect(atImport.signerUrl).toBe(TEST_RUNTIME_CONFIG.signerUrl)
  })

  it('lets a test remove the config to prove the refusal', () => {
    clearTestRuntimeConfig()
    expect(() => getServiceConfig()).toThrow(RuntimeConfigError)
  })

  it('puts the full config back before the next test', () => {
    expect((globalThis as any).window[RUNTIME_CONFIG_GLOBAL]).toEqual(TEST_RUNTIME_CONFIG)
    expect(() => getServiceConfig()).not.toThrow()
  })
})
