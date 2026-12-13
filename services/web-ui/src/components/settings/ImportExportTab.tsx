import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { SettingsSection } from './index';
import Select from '../Select';
import { Download, Upload } from 'lucide-react';
import Checkbox from '../Checkbox';

interface ImportExportTabProps {
  importPreview: any;
  handleImportFileSelect: (e: any) => void;
  importOptions: any;
  setImportOptions: (v: any) => void;
  performImport: () => void;
  importing: boolean;
  cancelImport: () => void;
  exportFilter: string;
  setExportFilter: (v: string) => void;
  exportValue: string;
  setExportValue: (v: string) => void;
  locations: any[];
  categories: any[];
  exportToCSV: () => void;
  exporting: boolean;
}

export function ImportExportTab({
  importPreview,
  handleImportFileSelect,
  importOptions,
  setImportOptions,
  performImport,
  importing,
  cancelImport,
  exportFilter,
  setExportFilter,
  exportValue,
  setExportValue,
  locations,
  categories,
  exportToCSV,
  exporting,
}: ImportExportTabProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <>
      <SettingsSection icon={Upload} title="Import from CSV" description="Import items in bulk from a CSV file.">

        {!importPreview ? (
          <div>
            <input
              type="file"
              accept=".csv"
              onChange={handleImportFileSelect}
              style={{ display: 'none' }}
              id="csv-upload"
            />
            <label
              htmlFor="csv-upload"
              style={{
                display: 'inline-block',
                padding: spacing.lg,
                borderRadius: borderRadius.lg,
                border: `2px dashed ${colors.border}`,
                background: colors.background,
                color: colors.textPrimary,
                fontWeight: 'bold',
                cursor: 'pointer',
                textAlign: 'center',
                width: '100%',
                marginTop: spacing.md,
              }}
            >
              Choose a CSV file
            </label>

            <div style={{ marginTop: spacing.lg }}>
              <Checkbox
                checked={importOptions.skipDuplicates}
                onChange={(v) => setImportOptions({ ...importOptions, skipDuplicates: v })}
                label="Skip duplicate barcodes"
                description="Rows whose barcode already exists in this pantry are ignored rather than added again."
              />
            </div>
          </div>
        ) : (
          <div style={{ marginTop: spacing.lg }}>
            <h3 style={{ color: colors.textPrimary }}>{(importPreview.totalRows === 1 ? `Preview (${importPreview.totalRows} item)` : `Preview (${importPreview.totalRows} items)`)}</h3>
            <div style={{
              overflowX: 'auto',
              marginTop: spacing.md,
              marginBottom: spacing.lg,
            }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '14px',
              }}>
                <thead>
                  <tr style={{ background: colors.background }}>
                    {importPreview.headers.map((header, i) => (
                      <th key={i} style={{
                        padding: spacing.sm,
                        textAlign: 'left',
                        borderBottom: `2px solid ${colors.border}`,
                        fontWeight: 'bold',
                      }}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {importPreview.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j} style={{
                          padding: spacing.sm,
                          borderBottom: `1px solid ${colors.border}`,
                        }}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: spacing.md }}>
              <button
                onClick={performImport}
                disabled={importing}
                style={{
                  flex: 1,
                  padding: spacing.lg,
                  borderRadius: borderRadius.lg,
                  border: 'none',
                  background: colors.primary,
                  color: colors.onPrimary,
                  fontWeight: 'bold',
                  cursor: importing ? 'not-allowed' : 'pointer',
                  opacity: importing ? 0.6 : 1,
                }}
              >
                {importing ? "Importing…" : ` ${(importPreview.totalRows === 1 ? `Import ${importPreview.totalRows} item` : `Import ${importPreview.totalRows} items`)}`}
              </button>
              <button
                onClick={cancelImport}
                disabled={importing}
                style={{
                  padding: spacing.lg,
                  borderRadius: borderRadius.lg,
                  border: 'none',
                  background: colors.textSecondary,
                  color: colors.card,
                  fontWeight: 'bold',
                  cursor: importing ? 'not-allowed' : 'pointer',
                  opacity: importing ? 0.6 : 1,
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </SettingsSection>

      <SettingsSection icon={Download} title="Export to CSV" description="Export your pantry inventory to a CSV file.">

        <div style={{ marginTop: spacing.lg }}>
          <label style={{
            display: 'block',
            marginBottom: spacing.sm,
            fontWeight: '600',
            color: colors.textPrimary,
            fontSize: '16px',
          }}>
            Export filter
          </label>
          <Select
            aria-label="What to export"
            value={exportFilter}
            onChange={(e) => {
              setExportFilter(e.target.value);
              setExportValue('');
            }}
            style={{
              width: '100%',
              padding: spacing.md,
              borderRadius: borderRadius.md,
              border: `2px solid ${colors.border}`,
              fontSize: '16px',
              marginBottom: spacing.md,
              backgroundColor: colors.background,
            }}
          >
            <option value="all">All items</option>
            <option value="location">Filter by location</option>
            <option value="category">Filter by category</option>
          </Select>

          {exportFilter === 'location' && (
            <Select
              aria-label="Export filter value"
              value={exportValue}
              onChange={(e) => setExportValue(e.target.value)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: `2px solid ${colors.border}`,
                fontSize: '16px',
                marginBottom: spacing.md,
                backgroundColor: colors.background,
              }}
            >
              <option value="">Select location</option>
              {locations.map(loc => (
                <option key={loc.name} value={loc.name}>{loc.name}</option>
              ))}
            </Select>
          )}

          {exportFilter === 'category' && (
            <Select
              aria-label="Export filter value"
              value={exportValue}
              onChange={(e) => setExportValue(e.target.value)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: `2px solid ${colors.border}`,
                fontSize: '16px',
                marginBottom: spacing.md,
                backgroundColor: colors.background,
              }}
            >
              <option value="">Select category</option>
              {categories.map(cat => (
                <option key={cat.name} value={cat.name}>{cat.name}</option>
              ))}
            </Select>
          )}

          <button
            onClick={exportToCSV}
            disabled={exporting || (exportFilter !== 'all' && !exportValue)}
            style={{
              width: '100%',
              padding: spacing.lg,
              borderRadius: borderRadius.lg,
              border: 'none',
              background: exportFilter !== 'all' && !exportValue ? colors.border : colors.primary,
              color: exportFilter !== 'all' && !exportValue ? colors.textSecondary : colors.onPrimary,
              fontWeight: 'bold',
              cursor: exportFilter !== 'all' && !exportValue ? 'not-allowed' : 'pointer',
              fontSize: '18px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
              opacity: exportFilter !== 'all' && !exportValue ? 0.5 : 1,
            }}
          >
            {exporting ? "Exporting…" : "Export to CSV"}
          </button>
        </div>
      </SettingsSection>
    </>
  );
}
