import { describe, expect, it } from 'vitest';
import { makeReport, makeStage } from '../test/fixtures';
import { getStage4Eligibility, getStage4PullRequest, isStage3Verified } from './stage4';

describe('isStage3Verified', () => {
  it('requires a successful run with all three gates passed', () => {
    expect(isStage3Verified(makeReport())).toBe(true);
    expect(isStage3Verified(makeReport({ short_circuited: true }))).toBe(false);
    expect(
      isStage3Verified(makeReport({ gate_3: makeStage('Stage 3: SQL', { status: 'FAILED' }) }))
    ).toBe(false);
  });
});

describe('getStage4Eligibility', () => {
  it('blocks a request before any run', () => {
    expect(getStage4Eligibility(null)).toMatchObject({
      canRequest: false,
      requestBlockedReason: 'Run the pipeline first',
    });
  });

  it('allows a request after a verified run, but not approval yet', () => {
    expect(getStage4Eligibility(makeReport())).toMatchObject({
      status: 'NOT_REQUESTED',
      canRequest: true,
      canApprove: false,
    });
  });

  it('allows approval only while a request is pending', () => {
    const pending = getStage4Eligibility(makeReport({ promotion_status: 'PENDING_APPROVAL' }));
    expect(pending).toMatchObject({ canRequest: false, canApprove: true });
  });
});

describe('getStage4PullRequest', () => {
  it('reads the release PR from gate_4 details', () => {
    expect(getStage4PullRequest(makeReport())).toBeNull();
    const pr = {
      branch_name: 'release/x',
      base_branch: 'main',
      pr_title: 't',
      pr_body: 'body',
      commit_sha: 'abc',
      files_changed: [],
    };
    const report = makeReport({
      gate_4: makeStage('Stage 4: Release', { details: { pull_request: pr } }),
    });
    expect(getStage4PullRequest(report)?.branch_name).toBe('release/x');
  });
});
