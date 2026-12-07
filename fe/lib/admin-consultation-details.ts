const pcPartLabels = new Set(["CPU", "Mainboard", "RAM", "SSD", "Case", "Nguồn", "VGA", "Tản nhiệt"]);

export function parsePcQuoteDetails(needs: string) {
  const lines = needs.split(/\r?\n/);
  if (lines[0] !== "Yêu cầu báo giá cấu hình PC") return null;

  const parts = lines.slice(1).flatMap((line) => {
    const separator = line.indexOf(": ");
    if (separator < 0 || !pcPartLabels.has(line.slice(0, separator))) return [];
    const fields = line.slice(separator + 2).split(" | ");
    if (fields.length < 5) return [];
    const [variant, sku, quantity, price] = fields.slice(-4);
    return [{
      part: line.slice(0, separator),
      product: fields.slice(0, -4).join(" | "),
      variant,
      sku: sku.replace(/^SKU\s*/, ""),
      quantity: quantity.replace(/^SL\s*/, ""),
      price,
    }];
  });
  if (!parts.length) return null;

  const notes = lines.slice(1).filter((line) => {
    const separator = line.indexOf(": ");
    return separator < 0 || !pcPartLabels.has(line.slice(0, separator));
  });
  return { parts, notes };
}
