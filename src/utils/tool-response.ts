type ToolContent = { type: "text"; text: string };
type ToolResponse = { content: ToolContent[]; isError?: true };

export function toolJson(data: unknown): ToolResponse {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

export function toolText(text: string): ToolResponse {
  return { content: [{ type: "text", text }] };
}

export function toolError(text: string): ToolResponse {
  return { content: [{ type: "text", text }], isError: true };
}

export function catchToolError(prefix: string, error: unknown): ToolResponse {
  const message = error instanceof Error ? error.message : String(error);
  return toolError(`${prefix}: ${message}`);
}
