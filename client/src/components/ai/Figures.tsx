export const Figures = ({ items }: { items: { label: string; value: string }[] }) => (
  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
    {items.map(({ label, value }) => (
      <div key={label}>
        <dt className="text-[13px] text-fg-muted">{label}</dt>
        <dd className="tabular text-lg font-semibold">{value}</dd>
      </div>
    ))}
  </dl>
)
