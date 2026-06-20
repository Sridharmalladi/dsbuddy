"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { cn } from "@/lib/utils";
import { UploadCloudIcon, FileIcon, XCircleIcon } from "lucide-react";

const ACCEPTED_TYPES: Record<string, string[]> = {
  "text/csv": [".csv"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.ms-excel": [".xls"],
  "application/octet-stream": [".parquet"],
};

const MAX_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

interface DropZoneProps {
  file: File | null;
  onFileSelect: (file: File) => void;
  onFileClear: () => void;
  disabled?: boolean;
}

export function DropZone({
  file,
  onFileSelect,
  onFileClear,
  disabled = false,
}: DropZoneProps) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted[0]) onFileSelect(accepted[0]);
    },
    [onFileSelect]
  );

  const { getRootProps, getInputProps, isDragActive, fileRejections } =
    useDropzone({
      onDrop,
      accept: ACCEPTED_TYPES,
      maxFiles: 1,
      maxSize: MAX_SIZE_BYTES,
      disabled,
    });

  const rejectionMessage = fileRejections[0]?.errors[0]?.message;

  if (file) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <FileIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              {(file.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={onFileClear}
            className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
            aria-label="Remove file"
          >
            <XCircleIcon className="h-5 w-5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div
        {...getRootProps()}
        className={cn(
          "flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center cursor-pointer transition-colors",
          isDragActive
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-muted/20",
          disabled && "opacity-50 cursor-not-allowed"
        )}
      >
        <input {...getInputProps()} />
        <UploadCloudIcon className="h-10 w-10 text-muted-foreground mb-3" />
        {isDragActive ? (
          <p className="text-sm font-medium">Drop it here …</p>
        ) : (
          <>
            <p className="text-sm font-medium">
              Drag & drop a dataset, or{" "}
              <span className="text-primary underline">browse</span>
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              CSV, XLSX, Parquet · max 100 MB
            </p>
          </>
        )}
      </div>
      {rejectionMessage && (
        <p className="text-xs text-destructive">{rejectionMessage}</p>
      )}
    </div>
  );
}
