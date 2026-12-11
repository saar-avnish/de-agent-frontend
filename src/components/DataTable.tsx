import React from 'react';
import './DataTable.css';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  width?: string;
  render: (row: T, index: number) => React.ReactNode;
}

interface DataTableProps<T> {
  title?: string;
  badge?: React.ReactNode;
  columns: DataTableColumn<T>[];
  rows: T[];
  emptyMessage?: string;
  maxHeight?: string;
}

export function DataTable<T>({
  title,
  badge,
  columns,
  rows,
  emptyMessage = 'No records available.',
  maxHeight,
}: DataTableProps<T>) {
  return (
    <div className="data-table-card">
      {(title || badge) && (
        <div className="data-table-header">
          {title && <h3 className="data-table-title">{title}</h3>}
          {badge}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="data-table-empty">{emptyMessage}</div>
      ) : (
        <div className="data-table-scroll" style={maxHeight ? { maxHeight } : undefined}>
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col.key} style={col.width ? { width: col.width } : undefined}>
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {columns.map((col) => (
                    <td key={col.key}>{col.render(row, rIdx)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
