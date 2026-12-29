// A simple table. On a phone each row becomes a block, with the column name
// beside each value (see .table in index.css), so nothing scrolls sideways.
// columns: [{ name: 'Email', show: (row) => row.email }]
export default function Table({ caption, columns, rows }) {
  return (
    <div className="card px-5 py-2 sm:px-8 sm:py-4">
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{columns.map((c) => <th key={c.name} scope="col">{c.name}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>{columns.map((c) => <td key={c.name} data-label={c.name}>{c.show(row)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
