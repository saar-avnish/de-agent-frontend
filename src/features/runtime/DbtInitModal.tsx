import React, { useEffect, useState } from 'react';
import { Cpu, Database, HardDrive, Play, Terminal, X } from 'lucide-react';
import { apiClient } from '../../api/client';
import { RuntimeConfig } from '../../types';
import './DbtInitModal.css';
import { errorMessage } from '../../utils/errors';

interface DbtInitModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialProjectName?: string;
  initialWarehouse?: string;
  onRuntimeUpdated?: (config: RuntimeConfig) => void;
  onOpenLogs?: () => void;
}

export const DbtInitModal: React.FC<DbtInitModalProps> = ({
  isOpen,
  onClose,
  initialProjectName = 'enterprise_dw',
  initialWarehouse = 'duckdb',
  onRuntimeUpdated,
  onOpenLogs,
}) => {
  const [warehouse, setWarehouse] = useState<'duckdb' | 'bigquery' | 'snowflake'>(
    initialWarehouse === 'bigquery' || initialWarehouse === 'snowflake'
      ? initialWarehouse
      : 'duckdb'
  );
  const [projectName, setProjectName] = useState(initialProjectName || 'enterprise_dw');
  const [storageBackend, setStorageBackend] = useState<'memory' | 's3' | 'gcs'>('memory');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Re-seed the form from the current project each time the modal opens (or its defaults change
  // while open). Adjusted during render so the first open frame already shows the right values.
  const seedKey = isOpen ? `${initialProjectName}|${initialWarehouse}` : null;
  const [appliedSeedKey, setAppliedSeedKey] = useState<string | null>(null);
  if (seedKey !== appliedSeedKey) {
    setAppliedSeedKey(seedKey);
    if (isOpen) {
      if (initialProjectName) setProjectName(initialProjectName);
      if (
        initialWarehouse === 'duckdb' ||
        initialWarehouse === 'bigquery' ||
        initialWarehouse === 'snowflake'
      ) {
        setWarehouse(initialWarehouse);
      }
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleInitialize = async () => {
    try {
      setLoading(true);
      setStatusMsg(null);
      const res = await apiClient.initDbtWorkspace(projectName.trim(), warehouse);
      setStatusMsg({
        type: 'success',
        text: res.message || `Verified ${warehouse} runtime in ephemeral :memory: sandbox.`,
      });

      const updatedConfig: RuntimeConfig = {
        project_name: projectName.trim(),
        warehouse,
        dialect_path: warehouse === 'duckdb' ? ':memory:' : warehouse,
        artifact_backend: storageBackend,
        status: res.status || 'INITIALIZED',
        message: res.message,
      };

      if (onRuntimeUpdated) {
        onRuntimeUpdated(updatedConfig);
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: errorMessage(err, 'Runtime verification failed'),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="ide-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dbt-init-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ide-modal-dialog dbt-modal-dialog">
        <div className="ide-modal-header">
          <div className="ide-modal-title" id="dbt-init-modal-title">
            <Cpu size={16} className="dbt-modal-icon" />
            <span>Runtime</span>
          </div>
          <button
            type="button"
            className="ide-btn ide-btn-ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        <div className="ide-modal-body dbt-modal-body">
          <p className="dbt-modal-desc">
            Choose the target warehouse and verify the dbt runtime. DuckDB runs a live{' '}
            <code>dbt debug</code> in a temporary sandbox. BigQuery and Snowflake are verified
            offline when their dbt adapter or credentials are not installed locally, and local
            DuckDB tests stay enabled.
          </p>

          <div className="dbt-form-field">
            <label className="dbt-form-label" htmlFor="dbt-project-name">
              dbt Project Identifier
            </label>
            <input
              id="dbt-project-name"
              type="text"
              className="dbt-form-control"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="enterprise_dw"
            />
          </div>

          <div className="dbt-form-field">
            <label className="dbt-form-label">
              <Database size={12} /> Target Warehouse Dialect
            </label>
            <div className="dbt-option-grid">
              {(
                [
                  { id: 'duckdb', title: 'DuckDB', sub: 'Local sandbox' },
                  { id: 'bigquery', title: 'BigQuery', sub: 'Google Cloud' },
                  { id: 'snowflake', title: 'Snowflake', sub: 'Snowflake cloud' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`dbt-option-card ${warehouse === opt.id ? 'selected' : ''}`}
                  onClick={() => setWarehouse(opt.id)}
                >
                  <strong>{opt.title}</strong>
                  <span>{opt.sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dbt-form-field">
            <label className="dbt-form-label" htmlFor="dbt-storage-backend">
              <HardDrive size={12} /> Server Artifact Storage Adapter
            </label>
            <select
              id="dbt-storage-backend"
              className="dbt-form-control"
              value={storageBackend}
              onChange={(e) => setStorageBackend(e.target.value as 'memory' | 's3' | 'gcs')}
            >
              <option value="memory">In-Memory Server Store (memory • ephemeral RAM)</option>
              <option value="s3">AWS S3 Object Store Adapter (s3)</option>
              <option value="gcs">Google Cloud Storage Adapter (gcs)</option>
            </select>
          </div>

          {statusMsg && (
            <div
              className={`dbt-status-banner ${
                statusMsg.type === 'success' ? 'dbt-status-banner--ok' : 'dbt-status-banner--err'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>

        <div className="ide-modal-footer dbt-modal-footer">
          {onOpenLogs && (
            <button
              type="button"
              className="ide-btn"
              onClick={() => {
                onClose();
                onOpenLogs();
              }}
            >
              <Terminal size={13} />
              <span>View Logs</span>
            </button>
          )}
          <div className="dbt-footer-right">
            <button type="button" className="ide-btn" onClick={onClose} disabled={loading}>
              Close
            </button>
            <button
              type="button"
              className="ide-btn ide-btn-primary"
              onClick={handleInitialize}
              disabled={loading || !projectName.trim()}
            >
              <Play size={13} />
              <span>{loading ? 'Verifying Runtime...' : 'Initialize & Verify dbt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
