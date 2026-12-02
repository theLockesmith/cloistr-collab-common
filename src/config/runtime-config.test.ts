import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getRuntimeConfig,
  getServiceConfig,
  useServiceConfig,
  _resetServiceConfig,
  RUNTIME_CONFIG_GLOBAL,
  RuntimeConfigError,
  type RuntimeConfig,
} from './index.js';

/**
 * These tests run in the node environment, where there is no window. Each test
 * that needs one installs a minimal stand-in, because the only thing the reader
 * touches is the single global the container writes.
 */
function setRuntimeConfig(value: unknown): void {
  (globalThis as any).window = { [RUNTIME_CONFIG_GLOBAL]: value };
}

/** A complete staging config, so a test can change just the field it is about. */
const FULL: RuntimeConfig = {
  relayUrl: 'wss://relay.staging.test',
  blossomUrl: 'https://files.staging.test',
  discoveryUrl: 'https://discover.staging.test',
  signerUrl: 'https://signer.staging.test',
  environment: 'staging',
};
function full(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...FULL, ...overrides };
}

function setWindowWithoutConfig(): void {
  (globalThis as any).window = {};
}

beforeEach(() => {
  _resetServiceConfig();
  delete (globalThis as any).window;
  vi.restoreAllMocks();
});

afterEach(() => {
  delete (globalThis as any).window;
});

describe('the global name', () => {
  it('is the exact name the container template writes', () => {
    // Pinned deliberately. The nginx template emits this literal, and the two
    // cannot be kept in agreement by reading one of them.
    expect(RUNTIME_CONFIG_GLOBAL).toBe('__CLOISTR_CONFIG__');
  });
});

describe('getRuntimeConfig', () => {
  it('is empty when there is no window at all', () => {
    expect(getRuntimeConfig()).toEqual({});
  });

  it('is empty when the container wrote nothing', () => {
    setWindowWithoutConfig();
    expect(getRuntimeConfig()).toEqual({});
  });

  it('ignores a global that is not an object', () => {
    setRuntimeConfig('wss://relay.example.test');
    expect(getRuntimeConfig()).toEqual({});
  });

  it('ignores a null global', () => {
    setRuntimeConfig(null);
    expect(getRuntimeConfig()).toEqual({});
  });

  it('returns what the container wrote', () => {
    setRuntimeConfig({ relayUrl: 'wss://relay.staging.test' });
    expect(getRuntimeConfig()).toEqual({ relayUrl: 'wss://relay.staging.test' });
  });
});

describe('fails closed: no production default anywhere', () => {
  const ALL = ['relayUrl', 'blossomUrl', 'discoveryUrl', 'signerUrl', 'environment'];

  it('throws, naming every missing value, when the container wrote nothing', () => {
    setWindowWithoutConfig();
    let err: unknown;
    try { getServiceConfig(); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(RuntimeConfigError);
    expect((err as RuntimeConfigError).keys).toEqual(ALL);
  });

  it('throws outside a browser too', () => {
    expect(() => getServiceConfig()).toThrow(RuntimeConfigError);
  });

  it('never returns a cloistr.xyz URL it was not given', () => {
    setRuntimeConfig({ relayUrl: 'wss://relay.staging.test' });
    expect(() => getServiceConfig()).toThrow(/signerUrl/);
  });

  it('puts the error on the page', () => {
    const appended: any[] = [];
    const byId = new Map<string, any>();
    (globalThis as any).document = {
      body: { appendChild: (el: any) => { appended.push(el); byId.set(el.id, el); } },
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: () => ({ dataset: {}, attrs: {} as Record<string, string>,
        setAttribute(k: string, v: string) { this.attrs[k] = v; } }),
    };
    try {
      setRuntimeConfig(full({ signerUrl: '' }));
      expect(() => getServiceConfig()).toThrow();
      expect(appended).toHaveLength(1);
      expect(appended[0].attrs.role).toBe('alert');
      expect(appended[0].textContent).toContain('signerUrl');
    } finally {
      delete (globalThis as any).document;
    }
  });

  it('takes the environment from the page own Cloistr hostname when not configured', () => {
    (globalThis as any).window = {
      location: { hostname: 'docs.staging.cloistr.xyz' },
      [RUNTIME_CONFIG_GLOBAL]: full({ environment: undefined }),
    };
    expect(getServiceConfig().environment).toBe('staging');
  });

  it('has no service overrides or app URL unless configured', () => {
    setRuntimeConfig(full());
    expect(getServiceConfig().services).toEqual({});
    expect(getServiceConfig().appUrl).toBeUndefined();
  });
});

describe('getServiceConfig with runtime config', () => {
  it('takes the relay from the container over the default', () => {
    setRuntimeConfig(full({ relayUrl: 'wss://relay.staging.test' }));
    expect(getServiceConfig().relayUrl).toBe('wss://relay.staging.test');
  });

  it('takes every service from the container', () => {
    const runtime: RuntimeConfig = {
      relayUrl: 'wss://relay.staging.test',
      blossomUrl: 'https://files.staging.test',
      discoveryUrl: 'https://discover.staging.test',
      signerUrl: 'https://signer.staging.test',
      appUrl: 'https://sheets.staging.test',
      environment: 'staging',
    };
    setRuntimeConfig(runtime);

    const config = getServiceConfig();
    expect(config).toMatchObject({
      relayUrl: 'wss://relay.staging.test',
      blossomUrl: 'https://files.staging.test',
      discoveryUrl: 'https://discover.staging.test',
      signerUrl: 'https://signer.staging.test',
      appUrl: 'https://sheets.staging.test',
      environment: 'staging',
    });
  });

  it('passes service overrides through for cross-app navigation', () => {
    setRuntimeConfig(full({
      services: { docs: 'https://docs.staging.test', sheets: 'https://sheets.staging.test' },
    }));
    expect(getServiceConfig().services).toEqual({
      docs: 'https://docs.staging.test',
      sheets: 'https://sheets.staging.test',
    });
  });

  it('treats an empty string as missing, not as a value', () => {
    setRuntimeConfig(full({ relayUrl: '', signerUrl: '' }));
    expect(() => getServiceConfig()).toThrow(/relayUrl, signerUrl/);
  });

  it('treats a non-string value as missing rather than coercing it', () => {
    setRuntimeConfig(full({ relayUrl: 42 }));
    expect(() => getServiceConfig()).toThrow(/relayUrl/);
  });

  it('ignores a services value that is not an object', () => {
    setRuntimeConfig(full({ services: 'docs=https://docs.staging.test' }));
    expect(getServiceConfig().services).toEqual({});
  });
});

describe('a malformed runtime value', () => {
  it('is USED, not replaced by the production default', () => {
    // The point of this test: falling back here would mean one typo in a
    // staging deployment silently sends traffic to production. A relay that
    // cannot connect is the lesser failure, and it is visible.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({ relayUrl: 'https://relay.staging.test' }));

    const config = getServiceConfig();
    expect(config.relayUrl).toBe('https://relay.staging.test');
    expect(config.relayUrl).not.toContain('cloistr.xyz');
    expect(spy).toHaveBeenCalled();
  });

  it('says which field was wrong and what was expected', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({ relayUrl: 'https://relay.staging.test' }));
    getServiceConfig();

    const message = spy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(message).toContain('relayUrl');
    expect(message).toContain('wss:');
  });

  it('complains about an unparseable URL and still uses it', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({ signerUrl: 'not a url at all' }));

    expect(getServiceConfig().signerUrl).toBe('not a url at all');
    expect(spy).toHaveBeenCalled();
  });

  it('complains once per field, not once per read', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({ relayUrl: 'https://relay.staging.test' }));

    getServiceConfig();
    getServiceConfig();
    getServiceConfig();

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not complain about a well-formed value', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({
      relayUrl: 'wss://relay.staging.test',
      signerUrl: 'https://signer.staging.test',
    }));

    getServiceConfig();
    expect(spy).not.toHaveBeenCalled();
  });

  it('accepts plain ws for a local relay', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig(full({ relayUrl: 'ws://localhost:7777' }));

    expect(getServiceConfig().relayUrl).toBe('ws://localhost:7777');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('useServiceConfig', () => {
  it('returns the same object on repeat calls', () => {
    setRuntimeConfig(full({ relayUrl: 'wss://relay.staging.test' }));
    expect(useServiceConfig()).toBe(useServiceConfig());
  });

  it('reads the config once, so a later global change is not picked up', () => {
    setRuntimeConfig(full({ relayUrl: 'wss://relay.staging.test' }));
    expect(useServiceConfig().relayUrl).toBe('wss://relay.staging.test');

    setRuntimeConfig(full({ relayUrl: 'wss://relay.other.test' }));
    expect(useServiceConfig().relayUrl).toBe('wss://relay.staging.test');
  });

  it('picks up a new config after a reset', () => {
    setRuntimeConfig(full({ relayUrl: 'wss://relay.staging.test' }));
    expect(useServiceConfig().relayUrl).toBe('wss://relay.staging.test');

    _resetServiceConfig();
    setRuntimeConfig(full({ relayUrl: 'wss://relay.other.test' }));
    expect(useServiceConfig().relayUrl).toBe('wss://relay.other.test');
  });
});
