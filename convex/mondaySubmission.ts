type MondayColumnValue = {
  text?: unknown;
  value?: unknown;
  column?: { title?: unknown };
};

type MondayItem = {
  id?: unknown;
  name?: unknown;
  created_at?: unknown;
  column_values?: MondayColumnValue[];
  columnValues?: Record<string, unknown>;
};

function parseRawValue(raw: unknown) {
  if (typeof raw !== "string" || !raw.trim()) return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function answerForColumn(column: MondayColumnValue) {
  const text = String(column.text ?? "").trim();
  const parsed = parseRawValue(column.value);
  const rawUrl = typeof parsed === "string"
    ? (/^https?:\/\//i.test(parsed) ? parsed : "")
    : parsed && typeof parsed === "object"
      ? String(parsed.url ?? parsed.href ?? "")
      : "";
  if (rawUrl && /^https?:\/\//i.test(rawUrl)) {
    return { text: text || rawUrl, url: rawUrl };
  }
  if (text) return text;
  if (parsed && typeof parsed === "object") return JSON.stringify(parsed);
  return parsed == null ? "" : String(parsed);
}

export function mondaySubmissionData(item: MondayItem, itemUrl?: string) {
  const columns = Array.isArray(item.column_values)
    ? item.column_values
    : Object.entries(item.columnValues ?? {}).map(([title, raw]) => {
      const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
      const nested = value.value && typeof value.value === "object"
        ? value.value as Record<string, unknown>
        : {};
      return {
        column: { title },
        text: value.text ?? nested.text ?? (typeof value.value === "string" ? value.value : raw),
        value: value.value ?? raw,
      };
    });
  const entries = columns.map((column, index) => ({
    question: String(column?.column?.title ?? "").trim() || `Column ${index + 1}`,
    answer: answerForColumn(column ?? {}),
  }));
  if (item.name != null && String(item.name).trim()) {
    entries.unshift({ question: "Idea name", answer: String(item.name).trim() });
  }
  if (item.created_at != null && String(item.created_at).trim()) {
    entries.push({ question: "Submitted at", answer: String(item.created_at).trim() });
  }
  if (itemUrl) entries.push({ question: "Monday item", answer: { text: "Open in Monday.com", url: itemUrl } });
  return entries;
}
