export async function extractKnowledgeText(input: {
  buffer: Buffer;
  contentType: string;
  fileName: string;
}): Promise<string> {
  const type = input.contentType.toLowerCase();
  const name = input.fileName.toLowerCase();

  if (type.startsWith("text/") || name.endsWith(".txt") || name.endsWith(".md")) {
    return input.buffer.toString("utf8");
  }

  if (type === "application/pdf" || name.endsWith(".pdf")) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: input.buffer });
    try {
      const result = await parser.getText();
      return result.text ?? "";
    } finally {
      await parser.destroy();
    }
  }

  if (
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: input.buffer });
    return result.value ?? "";
  }

  if (type === "application/msword" || name.endsWith(".doc")) {
    return "";
  }

  return input.buffer.toString("utf8");
}
