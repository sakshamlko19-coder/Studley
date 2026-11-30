import type { ChangeEvent } from "react";

type FileUploaderProps = {
  onFilesSelected?: (files: FileList) => void;
};

export default function FileUploader({ onFilesSelected }: FileUploaderProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.currentTarget.files) onFilesSelected?.(event.currentTarget.files);
  };

  return (
    <label className="upload-dropzone">
      <input type="file" multiple onChange={handleChange} />
      <strong>Choose files to upload</strong>
      <span className="muted">PDF, documents, and images</span>
    </label>
  );
}
