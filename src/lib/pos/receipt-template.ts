/** `lines`: dashed lines, like a cash register slip. `table`: bordered item table. */
export const RECEIPT_TEMPLATES = ["lines", "table"] as const;

export type ReceiptTemplate = (typeof RECEIPT_TEMPLATES)[number];

export const RECEIPT_TEMPLATE_SETTING = "receipt_template";
export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplate = "lines";

export function isReceiptTemplate(value: string | undefined): value is ReceiptTemplate {
  return RECEIPT_TEMPLATES.some((template) => template === value);
}

export function parseReceiptTemplate(value: string | undefined): ReceiptTemplate {
  return isReceiptTemplate(value) ? value : DEFAULT_RECEIPT_TEMPLATE;
}
