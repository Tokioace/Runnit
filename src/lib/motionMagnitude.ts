/** Existing validity bounds for acceleration magnitude in m/s². */
export function isValidAccelerationMagnitude(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value < 200;
}
