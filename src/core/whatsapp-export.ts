import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface TranscriptEntry {
  timestamp: number;
  sender_name: string | null;
  body: string;
}

// Mac exports sometimes prefix attachment headers with a direction mark.
// The space before AM/PM can be a narrow non-breaking space.
const header = /^[\ufeff\u200e\u200f]*\[(\d{4})-(\d{2})-(\d{2}),\s*(\d{1,2}):(\d{2}):(\d{2})(?:\s*([ap]m))?\]\s?(.*)$/iu;

export function readWhatsAppExport(file: string): TranscriptEntry[] {
  let text: string;
  if (/\.zip$/i.test(file)) {
    try {
      // Read only the transcript, without extracting any archive paths.
      text = execFileSync("unzip", ["-p", resolve(file), "_chat.txt"], {
        encoding: "utf8",
        maxBuffer: 128 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      throw new Error("Cannot read _chat.txt with unzip. Try importing the extracted transcript.");
    }
  } else {
    text = readFileSync(file, "utf8");
  }

  const entries: TranscriptEntry[] = [];
  for (const [i, line] of text.replace(/\r?\n$/, "").split(/\r\n?|\n/).entries()) {
    const match = header.exec(line);
    if (!match) {
      const previous = entries.at(-1);
      if (previous) previous.body += "\n" + line;
      else if (line.trim()) throw new Error("Expected a WhatsApp transcript with [YYYY-MM-DD, time] headers");
      continue;
    }
    const [, year, month, day, hour, minute, second, period, content] = match;
    const hours = period ? Number(hour) % 12 + (period.toUpperCase() === "PM" ? 12 : 0) : Number(hour);
    const date = new Date(+year, +month - 1, +day, hours, +minute, +second);
    if ((period && (+hour < 1 || +hour > 12)) || hours > 23 || +minute > 59 || +second > 59 ||
        date.getFullYear() !== +year || date.getMonth() !== +month - 1 || date.getDate() !== +day) {
      throw new Error(`Invalid WhatsApp timestamp at line ${i + 1}`);
    }
    const separator = content.indexOf(": ");
    entries.push({
      timestamp: date.getTime() / 1000,
      sender_name: separator > 0 ? content.slice(0, separator) : null,
      body: separator > 0 ? content.slice(separator + 2) : content,
    });
  }
  if (!entries.length) throw new Error("Empty WhatsApp transcript");
  return entries;
}
