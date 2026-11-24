// بيحدد الاعتراف المطلوب بمصدر البيانات. OpenStreetMap لازم يتذكر (ODbL).
export function dataCredit(source: string): 'openstreetmap' | null {
  return /openstreetmap/i.test(source) ? 'openstreetmap' : null;
}
