"use client";
export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="btn-primary text-sm py-2 px-4 flex items-center gap-2"
    >
      🖨️ Print / Save PDF
    </button>
  );
}
