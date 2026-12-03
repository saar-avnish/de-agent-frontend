import { useState, useCallback, useEffect } from 'react';
import { apiClient } from '../../../../config/api';
import { ExecutionReport, WorkspaceFile } from '../../../../types';

export function useProjectArtifacts(executionReport: ExecutionReport | null) {
  const [artifacts, setArtifacts] = useState<WorkspaceFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchArtifacts = useCallback(async (execId?: string) => {
    setLoading(true);
    setError(null);
    try {
      let files: WorkspaceFile[] = [];

      if (execId) {
        const byExec = await apiClient.getExecutionArtifacts(execId).catch(() => null);
        if (byExec && Array.isArray(byExec.artifacts) && byExec.artifacts.length > 0) {
          files = byExec.artifacts;
        }
      }

      if (files.length === 0) {
        const res = await apiClient.getWorkspaceFiles().catch(() => null);
        if (res && Array.isArray(res.files)) {
          files = res.files;
        }
      }

      setArtifacts(files);
    } catch (err: any) {
      setError(err.message || 'Failed to load generated artifacts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchArtifacts(executionReport?.execution_id);
  }, [executionReport?.execution_id, fetchArtifacts]);

  return {
    artifacts,
    loading,
    error,
    refreshArtifacts: () => fetchArtifacts(executionReport?.execution_id),
  };
}
