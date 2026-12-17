import fs from "node:fs/promises";
import { Workbook, SpreadsheetFile, FileBlob } from "@oai/artifact-tool";

const out = "D:/Aria/Work/SIIWII/outputs/order-import-20261217";
const workbook = Workbook.create();
const sheet = workbook.worksheets.add("Purchase Order");
sheet.showGridLines = false;
sheet.getRange("A1").values = [["PURCHASE ORDER"]];
sheet.getRange("A2:B5").values = [
  ["Order number", "PO-DEMO-1001"],
  ["Order date", "2026-12-17"],
  ["Buyer", "Demo Retail Company"],
  ["Seller", "Siiwii Supplier"]
];
sheet.getRange("D2:E2").values = [["Currency", "USD"]];
sheet.getRange("A7:E7").values = [["Item code", "Description", "Quantity", "Unit price", "Amount"]];
sheet.getRange("A8:D12").values = [
  ["RD2-202145", "Dress", 2, 352],
  ["RD2-28", "Top", 5, 60],
  ["TEST4", "TEST4", 3, 200],
  ["INVALID-SKU-9001", "Sample unknown product", 1, 25],
  ["INVALID-SKU-9002", "Sample unknown accessory", 4, 12]
];
sheet.getRange("E8").formulas = [["=C8*D8"]];
sheet.getRange("E8:E12").fillDown();
sheet.getRange("D14").values = [["Order total (USD)"]];
sheet.getRange("E14").formulas = [["=SUM(E8:E12)"]];
sheet.getRange("A1:E14").format.font = { name: "Arial", size: 11, color: "#222D3A" };
sheet.getRange("A1:E1").format = { fill: "#3B1D43", font: { bold: true, color: "#FFFFFF", size: 15 } };
sheet.getRange("A7:E7").format = { fill: "#E9DFEC", font: { bold: true, color: "#35203B" } };
sheet.getRange("A2:A5").format.font.bold = true;
sheet.getRange("D2").format.font.bold = true;
sheet.getRange("D14:E14").format = { fill: "#E9DFEC", font: { bold: true, color: "#35203B" } };
sheet.getRange("D8:E14").setNumberFormat("0.00");
sheet.getRange("A:A").format.columnWidth = 23;
sheet.getRange("B:B").format.columnWidth = 30;
sheet.getRange("C:C").format.columnWidth = 13;
sheet.getRange("D:D").format.columnWidth = 20;
sheet.getRange("E:E").format.columnWidth = 16;
sheet.getRange("A1:E1").format.rowHeight = 26;
sheet.getRange("A7:E7").format.rowHeight = 22;
workbook.recalculate();
await fs.mkdir(out, { recursive: true });
const file = await SpreadsheetFile.exportXlsx(workbook);
await file.save(out + "/sample-purchase-order.xlsx");
const reopened = await SpreadsheetFile.importXlsx(await FileBlob.load(out + "/sample-purchase-order.xlsx"));
const check = reopened.worksheets.getItem("Purchase Order");
console.log(JSON.stringify({ lines: check.getRange("A8:E12").values, total: check.getRange("E14").values }));
const preview = await reopened.render({ sheetName: "Purchase Order", autoCrop: "all", scale: 1, format: "png" });
await fs.writeFile("D:/Aria/Work/SIIWII/tmp/order-import-excel/preview.png", new Uint8Array(await preview.arrayBuffer()));
