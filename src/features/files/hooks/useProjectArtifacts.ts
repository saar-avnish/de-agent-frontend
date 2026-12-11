import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../../api/client';
import { ExecutionReport, WorkspaceFile } from '../../../types';
import { errorMessage } from '../../../utils/errors';

/** Artifacts of an execution, falling back to the shared workspace listing when it has none. */
async function loadArtifacts(execId: string | undefined): Promise<WorkspaceFile[]> {
  if (execId) {
    const byExec = await apiClient.getExecutionArtifacts(execId).catch(() => null);
    if (byExec && Array.isArray(byExec.artifacts) && byExec.artifacts.length > 0) {
      return byExec.artifacts;
    }
  }
  const res = await apiClient.getWorkspaceFiles().catch(() => null);
  return res && Array.isArray(res.files) ? res.files : [];
}

export function useProjectArtifacts(executionReport: ExecutionReport | null) {
  const execId = executionReport?.execution_id;
  const [refreshNonce, setRefreshNonce] = useState(0);
  const requestKey = `${execId ?? ''}#${refreshNonce}`;

  const [artifacts, setArtifacts] = useState<WorkspaceFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);

  useEffect(() => {
    // A newer request (execution switch or manual refresh) supersedes this one: its late
    // response must never overwrite fresher artifacts.
    let cancelled = false;
    loadArtifacts(execId)
      .then((files) => {
        if (cancelled) return;
        setArtifacts(files);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err, 'Failed to load generated artifacts'));
      })
      .finally(() => {
        if (!cancelled) setSettledKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [execId, requestKey]);

  const refreshArtifacts = useCallback(() => setRefreshNonce((n) => n + 1), []);

  return {
    artifacts,
    loading: settledKey !== requestKey,
    error,
    refreshArtifacts,
  };
}
