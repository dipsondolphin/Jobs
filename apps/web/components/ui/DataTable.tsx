interface Column { key: string; label: string; numeric?: boolean }
interface DataTableProps { caption: string; columns: Column[]; rows: Array<Record<string, unknown>>; empty?: string }

export function DataTable({ caption, columns, rows, empty = "No data." }: DataTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="table-base">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={column.key} scope="col" aria-sort="none">{column.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.id ?? index)}>
              {columns.map((column) => <td key={column.key} className={column.numeric ? "tabular-nums" : undefined}>{String(row[column.key] ?? "—")}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="p-4 text-sm" style={{ color: "var(--text-muted)" }}>{empty}</p> : null}
    </div>
  );
}
