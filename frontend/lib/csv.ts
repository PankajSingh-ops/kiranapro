/**
 * Small CSV reader for product imports. Handles quoted fields, commas and
 * new lines inside quotes, "" escapes, CRLF, and a UTF-8 BOM from Excel.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** Column headings accepted in an import file, and the field each fills. */
const HEADERS: Record<string, string> = {
  name: "name",
  productname: "name",
  item: "name",
  itemname: "name",
  category: "category",
  barcode: "barcode",
  ean: "barcode",
  hsn: "hsn",
  hsncode: "hsn",
  unit: "unit",
  mrp: "mrp",
  costprice: "costPrice",
  cost: "costPrice",
  purchaseprice: "costPrice",
  sellprice: "sellPrice",
  sellingprice: "sellPrice",
  saleprice: "sellPrice",
  price: "sellPrice",
  rate: "sellPrice",
  gst: "gstRate",
  gstrate: "gstRate",
  gstpercent: "gstRate",
  tax: "gstRate",
  openingstock: "openingStock",
  stock: "openingStock",
  qty: "openingStock",
  quantity: "openingStock",
  lowstocklevel: "lowStockLevel",
  lowstock: "lowStockLevel",
  reorderlevel: "lowStockLevel",
};

const UNITS: Record<string, string> = {
  pcs: "PCS", pc: "PCS", piece: "PCS", pieces: "PCS", nos: "PCS", no: "PCS", packet: "PCS", "": "PCS",
  kg: "KG", kgs: "KG", kilo: "KG", kilogram: "KG",
  l: "LITRE", ltr: "LITRE", litre: "LITRE", liter: "LITRE", lit: "LITRE",
};

export const IMPORT_TEMPLATE =
  "name,category,barcode,hsn,unit,mrp,cost_price,sell_price,gst_rate,opening_stock,low_stock_level\n" +
  "Tata Salt 1kg,Grocery,8904043901015,2501,pcs,30,26,28,5,40,10\n" +
  "Sugar (loose),Grocery,,1701,kg,,40,46,5,50,10\n" +
  "Parle-G 100g,Biscuits,8901719110016,1905,pcs,10,8.5,10,18,48,12\n";

export type ImportRow = Record<string, string>;

export function csvToProducts(text: string): { rows: ImportRow[]; errors: string[]; unknownColumns: string[] } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], errors: ["The file has no product rows."], unknownColumns: [] };

  const keys = table[0].map((h) => HEADERS[h.toLowerCase().replace(/[^a-z]/g, "")]);
  const unknownColumns = table[0].filter((_, i) => !keys[i]).map((h) => h.trim()).filter(Boolean);
  if (!keys.includes("name")) return { rows: [], errors: ['There is no "name" column.'], unknownColumns };
  if (!keys.includes("sellPrice")) {
    return { rows: [], errors: ['There is no "sell_price" column.'], unknownColumns };
  }

  const rows: ImportRow[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((cells, i) => {
    const row: ImportRow = {};
    keys.forEach((k, j) => {
      const v = (cells[j] ?? "").trim().replace(/^₹/, "");
      if (k && v !== "") row[k] = v;
    });
    const line = i + 2;
    if (!row.name) return errors.push(`Line ${line}: no name`);
    if (!row.sellPrice || Number.isNaN(Number(row.sellPrice.replace(/,/g, "")))) {
      return errors.push(`Line ${line} (${row.name}): selling price missing or not a number`);
    }
    const unit = UNITS[(row.unit ?? "").toLowerCase()];
    if (!unit) return errors.push(`Line ${line} (${row.name}): unit "${row.unit}" should be pcs, kg or litre`);
    row.unit = unit;
    if (row.gstRate) row.gstRate = row.gstRate.replace("%", "").trim();
    rows.push(row);
  });
  return { rows, errors, unknownColumns };
}
