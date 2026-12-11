import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_DOMAINS,
  apiClient,
  getCallerContext,
  normalizeAllowedDomains,
  setCallerContext,
} from './client';

describe('normalizeAllowedDomains', () => {
  it('lower-cases, trims and de-duplicates domains', () => {
    expect(normalizeAllowedDomains(' Sales, finance ,sales')).toBe('sales,finance');
  });

  it('collapses empty input or any wildcard to all domains', () => {
    expect(normalizeAllowedDomains('')).toBe(ALL_DOMAINS);
    expect(normalizeAllowedDomains('sales,*')).toBe(ALL_DOMAINS);
  });
});

describe('upstream context headers', () => {
  const original = getCallerContext();
  afterEach(() => {
    setCallerContext(original);
  });

  it('sends the active role and domains on every request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    setCallerContext({ role: 'maintainer', allowedDomains: 'sales' });

    await apiClient.getHealth().catch(() => undefined);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const headers = new Headers(init?.headers);
    expect(headers.get('X-User-Role')).toBe('maintainer');
    expect(headers.get('X-Allowed-Domains')).toBe('sales');
    expect(headers.get('X-Upstream-Chain')).toBeTruthy();
  });
});

describe('HITL requests', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends hitl_mode on run and the decision body to the stage route', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ execution_id: 'e1' }), { status: 200 }))
      );
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.runPipeline(
      { project_name: 'p', warehouse: 'duckdb', domain: 'd', sources: [], models: [] },
      true
    );
    const [runUrl, runInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(runUrl).toMatch(/\/stages\/run$/);
    expect(JSON.parse(String(runInit.body)).hitl_mode).toBe(true);

    await apiClient.decideStage('e1', 2, 'approve', { note: ' looks good ', targetBranch: '' });
    const [decisionUrl, decisionInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(decisionUrl).toMatch(/\/stages\/executions\/e1\/stages\/2\/decision$/);
    expect(JSON.parse(String(decisionInit.body))).toEqual({
      decision: 'approve',
      note: 'looks good',
      target_branch: null,
    });
  });

  it('surfaces the backend 409 detail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Stage 3 is not awaiting approval' }), {
          status: 409,
        })
      )
    );
    await expect(apiClient.decideStage('e1', 3, 'approve')).rejects.toThrow(
      'Stage 3 is not awaiting approval'
    );
  });
});
