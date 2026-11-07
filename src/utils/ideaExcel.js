import * as XLSX from "xlsx";

function cellText(cell, fallback = "") {
  const value = cell?.w ?? cell?.v ?? fallback;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? "" : String(value).trim();
}

function timestampFromCell(cell, fallbackValue) {
  const value = cell?.v ?? fallbackValue;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && cell?.z && XLSX.SSF.is_date(cell.z)) {
    const parts = XLSX.SSF.parse_date_code(value);
    if (parts) return Date.UTC(parts.y, parts.m - 1, parts.d, parts.H, parts.M, Math.floor(parts.S));
  }
  if (typeof value !== "string" || !value.trim()) return undefined;
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return Date.parse(`${raw}T12:00:00Z`);
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const timestamp = dmy
    ? Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 12)
    : Date.parse(raw);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

function parseWorkbook(buffer) {
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!worksheet) throw new Error("The workbook does not contain a worksheet.");
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
  let headerRow = -1;
  for (let index = 0; index < Math.min(10, rows.length); index++) {
    if (rows[index].filter((value) => String(value ?? "").trim()).length > 3) {
      headerRow = index;
      break;
    }
  }
  if (headerRow < 0) throw new Error("Could not detect the header row in the uploaded workbook.");

  const bounds = worksheet["!ref"] ? XLSX.utils.decode_range(worksheet["!ref"]) : null;
  const columnCount = rows.reduce(
    (largest, row) => Math.max(largest, row.length),
    bounds ? bounds.e.c + 1 : 0,
  );
  const headers = Array.from({ length: columnCount }, (_, column) => {
    const address = XLSX.utils.encode_cell({ r: headerRow, c: column });
    const value = cellText(worksheet[address], rows[headerRow][column]);
    return value || `Column ${column + 1}`;
  });
  const normalizedHeaders = headers.map((header) => header.toLowerCase());
  const column = (patterns) => normalizedHeaders.findIndex((header) =>
    patterns.some((pattern) => header.includes(pattern))
  );
  const fields = {
    name: column(["name of idea", "idea name", "title of idea"]),
    submitter: column(["submitted by", "submitter", "your name", "full name"]),
    ideaNode: column(["idea node", "originating node", "business node"]),
    sector: column(["sector", "theme", "industry", "categorize"]),
    description: column(["what is your idea", "description", "idea description"]),
    problem: column(["problem", "what problem"]),
    solution: column(["solution", "proposed solution", "what is your solution"]),
    similarSolutions: column(["similar solution", "competitor", "does a similar"]),
    targetCustomer: column(["target customer", "who is the solution", "target user"]),
    goToMarket: column(["go to market", "go-to-market", "how will we go to market"]),
    monetization: column(["monetiz", "revenue model", "how will we monetize"]),
    additional: column(["additional", "any additional", "other"]),
    submittedAt: column(["submitted at", "submission date", "date submitted", "submitted on", "timestamp", "created at"]),
  };
  const rowsOut = [];

  for (let rowIndex = headerRow + 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const readField = (field) => {
      const index = fields[field];
      if (index < 0) return "";
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: index });
      return cellText(worksheet[address], row[index]);
    };
    const name = readField("name");
    if (name.length < 2 || !["description", "problem", "solution"].some((key) => readField(key))) continue;

    const submissionData = headers.map((question, index) => {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: index });
      const cell = worksheet[address];
      const text = cellText(cell, row[index]);
      const answer = cell?.l?.Target
        ? { text: text || cell.l.Target, url: String(cell.l.Target) }
        : text;
      return { column: index, question, answer };
    });
    const attachmentUrls = [...new Set(submissionData.flatMap(({ answer }) => {
      if (answer && typeof answer === "object" && /^https?:\/\//i.test(String(answer.url || ""))) {
        return [String(answer.url)];
      }
      return typeof answer === "string" && /^https?:\/\//i.test(answer) ? [answer] : [];
    }))];
    const phaseGateLink = submissionData.find(({ question, answer }) =>
      /phase gate|evidence link/i.test(question)
      && answer && typeof answer === "object" && /^https?:\/\//i.test(String(answer.url || ""))
    )?.answer.url || "";
    const dateColumn = fields.submittedAt;
    const dateCell = dateColumn >= 0
      ? worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: dateColumn })]
      : undefined;

    rowsOut.push({
      name,
      submitter: readField("submitter"),
      ideaNode: readField("ideaNode"),
      sector: readField("sector"),
      description: readField("description"),
      problem: readField("problem"),
      solution: readField("solution"),
      similarSolutions: readField("similarSolutions"),
      targetCustomer: readField("targetCustomer"),
      goToMarket: readField("goToMarket"),
      monetization: readField("monetization"),
      additional: readField("additional"),
      submittedAt: timestampFromCell(dateCell, dateColumn >= 0 ? row[dateColumn] : undefined),
      submissionData,
      attachmentUrls,
      phaseGateLink,
      assessmentStatus: "not_assessed",
    });
  }

  return rowsOut;
}

export function parseIdeaExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        resolve(parseWorkbook(event.target.result));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error("Could not read the uploaded workbook."));
    reader.readAsArrayBuffer(file);
  });
}

export function parseIdeaExcelBuffer(buffer) {
  return parseWorkbook(buffer);
}
