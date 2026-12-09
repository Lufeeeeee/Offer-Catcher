import { ChevronDown } from 'lucide-react'

export default function ResumeSelect({ label, value, onChange, options, placeholder, disabled, className = '' }) {
  return (
    <label className={`oc-resume-select ${className}`}>
      <span>{label}</span>
      <span className="oc-resume-select-wrap">
        <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <ChevronDown className="oc-resume-select-arrow" aria-hidden="true" size={16} />
      </span>
    </label>
  )
}
