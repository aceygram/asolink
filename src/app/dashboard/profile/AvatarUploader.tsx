"use client";

import { useState, useRef } from "react";
import { Camera, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";

interface Props { currentUrl?: string | null; initial: string; }

export default function AvatarUploader({ currentUrl, initial }: Props) {
  const [preview, setPreview] = useState<string | null>(currentUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) { toast.error("Please select an image file"); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error("Image must be under 2MB"); return; }

    // Show instant local preview
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setUploading(true);

    try {
      const form = new FormData();
      form.append("avatar", file);

      const res = await fetch("/api/upload-avatar", { method: "POST", body: form });
      const data = await res.json();

      if (!res.ok) { toast.error(data.error || "Upload failed"); setPreview(currentUrl ?? null); return; }

      setPreview(data.avatar_url);
      toast.success("Profile photo updated!");
      router.refresh();
    } catch {
      toast.error("Upload failed. Try again.");
      setPreview(currentUrl ?? null);
    } finally {
      setUploading(false);
      URL.revokeObjectURL(objectUrl);
    }
  };

  return (
    <div className="relative shrink-0">
      {/* Avatar circle */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="w-20 h-20 rounded-full overflow-hidden bg-brand-green/10 flex items-center justify-center group relative hover:ring-4 hover:ring-brand-green/20 transition-all"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Profile" className="w-full h-full object-cover" />
        ) : (
          <span className="font-display text-3xl font-bold text-brand-green">{initial}</span>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
          {uploading
            ? <Loader2 size={20} className="text-white animate-spin" />
            : <Camera size={20} className="text-white" />}
        </div>
      </button>

      {/* Small camera badge */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="absolute -bottom-0.5 -right-0.5 w-7 h-7 bg-brand-green rounded-full flex items-center justify-center border-2 border-white shadow hover:bg-brand-green-light transition-colors"
      >
        {uploading
          ? <Loader2 size={12} className="text-white animate-spin" />
          : <Camera size={12} className="text-white" />}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
      />
    </div>
  );
}
