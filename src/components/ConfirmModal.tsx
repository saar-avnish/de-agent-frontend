import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import './ConfirmModal.css';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="ide-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="ide-modal-dialog confirm-modal-dialog">
        <div className="ide-modal-header">
          <div className="ide-modal-title" id="confirm-modal-title">
            <AlertTriangle
              size={16}
              className={danger ? 'confirm-icon--danger' : 'confirm-icon--info'}
            />
            <span>{title}</span>
          </div>
          <button
            type="button"
            className="ide-btn ide-btn-ghost"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
          >
            <X size={15} />
          </button>
        </div>

        <div className="ide-modal-body">
          <p className="confirm-modal-message">{message}</p>
        </div>

        <div className="ide-modal-footer">
          <button type="button" className="ide-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ide-btn ${danger ? 'ide-btn-danger' : 'ide-btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
