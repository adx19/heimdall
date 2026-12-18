/** 24-hour time of day, such as 14:05:09. */
export function timeOfDay(at: Date | string): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}
