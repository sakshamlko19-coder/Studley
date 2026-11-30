export async function uploadFile(_file: File): Promise<never> {
  throw new Error("Storage service is not configured yet.");
}
