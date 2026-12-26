"use client";

// One filter dropdown on the order list. Choosing a value applies it; without JavaScript the Search button does.
export function FilterSelect({ name, label, value, options }: { name: string; label: string; value: string; options: { key: string; label: string }[] }) {
  return (
    <label className="fd-filter">
      <span className="hc-caption">{label}</span>
      {/* The key makes the select follow the address after a navigation, as a default value alone would not. */}
      <select key={value} name={name} defaultValue={value} className="hc-input" onChange={(event) => event.currentTarget.form?.requestSubmit()}>
        {options.map((option) => (
          <option key={option.key} value={option.key}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}
