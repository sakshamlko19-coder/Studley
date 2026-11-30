export type StudyMaterial = {
  id: string;
  name: string;
  createdAt: string;
};

export async function getMaterials(): Promise<StudyMaterial[]> {
  return [];
}
