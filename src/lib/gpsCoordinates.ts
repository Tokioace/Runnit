export function hasValidGpsCoordinates(point: Readonly<{ latitude: number; longitude: number }>): boolean {
  return Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90 &&
    Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}
