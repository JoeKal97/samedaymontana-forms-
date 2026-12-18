// Forces Claude to return extracted fields as structured tool input instead of
// free text, so prose like "I'll analyze..." can never break JSON parsing.

const STRING_FIELDS = [
  "applicant_name", "applicant_id", "applicant_jurisdiction",
  "mailing_address", "mailing_city", "mailing_state", "mailing_zip", "mailing_county",
  "phone", "email",
  "year", "make", "model", "vin", "color", "fuel_type", "style", "msrp", "sale_date",
  "seller_name", "seller_address", "seller_city", "seller_state", "seller_zip", "seller_id",
  "odometer_reading", "odometer_date", "dealer_license", "sale_price", "license_plate",
  "business_name", "applicant_signing_date",
];

const properties = {};
for (const k of STRING_FIELDS) properties[k] = { type: "string" };
properties.sold_new = { type: "boolean", description: "true = new vehicle, false = used" };
properties.has_lien = { type: "boolean" };
properties.vehicle_leased = { type: "boolean" };
properties.odometer_digits = { type: "integer", description: "5 or 6" };

const EXTRACT_TOOL = {
  name: "record_fields",
  description: "Record the vehicle and applicant fields extracted from the documents. Leave out or leave empty any field not found.",
  input_schema: { type: "object", properties },
};

const TOOL_INSTRUCTION =
  "\n\nAlways respond by calling the record_fields tool with the extracted fields. Do not write any other text.";

async function extractFields(client, { system, userContent }) {
  const message = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 2048,
    system: system + TOOL_INSTRUCTION,
    tools: [EXTRACT_TOOL],
    tool_choice: { type: "tool", name: EXTRACT_TOOL.name },
    messages: [{ role: "user", content: userContent }],
  });

  const toolBlock = (message.content || []).find(
    (b) => b.type === "tool_use" && b.name === EXTRACT_TOOL.name
  );
  if (toolBlock && toolBlock.input && typeof toolBlock.input === "object") {
    return toolBlock.input;
  }

  // Fallback: should not happen with forced tool_choice, but parse text if it does.
  const raw = (message.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return parseJsonFromText(raw, message.stop_reason);
}

function parseJsonFromText(raw, stopReason) {
  const text = raw.replace(/```json|```/g, "").trim();
  try { return JSON.parse(text); } catch (_) {}
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch (_) {}
  }
  throw new Error(
    `AI did not return fields (stop: ${stopReason || "unknown"}). Response began: ${text.slice(0, 120) || "(empty)"}`
  );
}

module.exports = { extractFields, parseJsonFromText, EXTRACT_TOOL };
