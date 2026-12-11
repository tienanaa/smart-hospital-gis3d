// Tỉ lệ quy đổi từ đơn vị tọa độ sang mét thực tế.
export const METERS_PER_UNIT = 1;

// Đổi khoảng cách theo đơn vị tọa độ sang mét.
export function unitsToMeters(units: number) {
  return units * METERS_PER_UNIT;
}
