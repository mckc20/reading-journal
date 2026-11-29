import { useId } from "react";
import "./form-radio-options.css";

export function FormRadioOptions<Value extends string>({ legend, value, options, onChange, disabled, compact }: {
  legend: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={compact ? "rj-form-radio-options rj-form-radio-options--compact" : "rj-form-radio-options"} disabled={disabled}>
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} value={option.value} checked={value === option.value}
            onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
