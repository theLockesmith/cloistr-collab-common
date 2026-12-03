/**
 * @fileoverview Vitest setup file: every test starts with a full runtime config.
 *
 *   // vite.config.ts / vitest.config.ts
 *   test: { setupFiles: ['@cloistr/collab-common/testing/setup'] }
 *
 * The top-level call runs before each test file is imported, so modules that
 * read the config at import time load. The beforeEach puts it back before
 * every test, so a test that clears or changes it cannot leak into the next.
 * A test's own beforeEach runs after this one and can still override it.
 */

import { beforeEach } from 'vitest'
import { setTestRuntimeConfig } from './index.js'

setTestRuntimeConfig()

beforeEach(() => {
  setTestRuntimeConfig()
})
