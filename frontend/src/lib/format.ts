/** Display helpers. Data stays UTC/decimal-string on the wire; formatting happens here. */

export function formatDateTime(
  iso: string | null | undefined,
  timeZone: string,
  locale = "vi-VN",
): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(iso));
}

/** Short zone label (e.g. "GMT+7") so displayed times are never ambiguous. */
export function timeZoneLabel(timeZone: string, locale = "vi-VN"): string {
  const part = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" })
    .formatToParts(new Date())
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

/** Format a decimal string without converting through float for storage. */
export function formatMoney(value: string, locale = "vi-VN"): string {
  const [whole = "0", fraction = ""] = value.split(".");
  const grouped = new Intl.NumberFormat(locale).format(BigInt(whole.replace("-", "")));
  const sign = whole.startsWith("-") ? "-" : "";
  const separator = new Intl.NumberFormat(locale).format(1.1).charAt(1);
  return fraction ? `${sign}${grouped}${separator}${fraction.padEnd(2, "0")}` : `${sign}${grouped}`;
}
