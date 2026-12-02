export function flightBaseline(width: number, height: number) {
  return width < 620 && height > width ? 0.485 : 0.55;
}
