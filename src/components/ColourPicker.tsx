"use client";

interface Props {
  value: string;
  onChange: (color: string) => void;
}

const PRESETS = [
  { color: "#0D6E4B", label: "Forest Green" },
  { color: "#1E40AF", label: "Royal Blue" },
  { color: "#7C3AED", label: "Purple" },
  { color: "#DC2626", label: "Red" },
  { color: "#C8952A", label: "Gold" },
  { color: "#0891B2", label: "Cyan" },
  { color: "#BE185D", label: "Pink" },
  { color: "#1A1714", label: "Black" },
];

export default function ColourPicker({ value, onChange }: Props) {
  return (
    <div className="space-y-3">
      {/* Preset swatches */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map(({ color, label }) => (
          <button
            key={color}
            type="button"
            title={label}
            onClick={() => onChange(color)}
            className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${
              value === color ? "border-text scale-110 shadow-md" : "border-transparent"
            }`}
            style={{ backgroundColor: color }}
          />
        ))}
        {/* Custom colour input */}
        <label className="w-8 h-8 rounded-full border-2 border-dashed border-border flex items-center justify-center cursor-pointer hover:border-text-muted transition-colors overflow-hidden" title="Custom colour">
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="opacity-0 absolute w-1 h-1"
          />
          <span className="text-xs text-text-muted">+</span>
        </label>
      </div>

      {/* Preview */}
      <div className="flex items-center gap-3">
        <div className="w-5 h-5 rounded-full border border-border shrink-0" style={{ backgroundColor: value }} />
        <span className="text-sm text-text-muted font-mono">{value}</span>
        <div
          className="flex-1 h-8 rounded-lg flex items-center justify-center text-white text-xs font-medium"
          style={{ backgroundColor: value }}
        >
          Preview button
        </div>
      </div>
    </div>
  );
}
