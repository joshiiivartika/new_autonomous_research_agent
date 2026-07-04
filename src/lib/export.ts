import type { ResearchSession } from "./supabase";

export function exportMarkdown(session: ResearchSession): void {
  const s = session.summary;
  let md = `# Research Summary: ${session.query}\n\n`;
  md += `*Generated on ${new Date(session.created_at).toLocaleString()}*\n\n`;
  md += `---\n\n`;

  md += `## Overview\n\n${s.overview}\n\n`;

  md += `## Key Points\n\n`;
  s.keyPoints.forEach((p, i) => {
    md += `${i + 1}. ${p}\n`;
  });
  md += `\n`;

  md += `## Important Findings\n\n`;
  s.findings.forEach((f, i) => {
    md += `${i + 1}. ${f}\n`;
  });
  md += `\n`;

  md += `## Actionable Insights\n\n`;
  s.insights.forEach((ins, i) => {
    md += `${i + 1}. ${ins}\n`;
  });
  md += `\n`;

  md += `## References / Sources\n\n`;
  s.references.forEach((r, i) => {
    md += `${i + 1}. **${r.title}** — [${r.url}](${r.url}) *(${r.source})*\n`;
  });

  downloadFile(`${sanitizeFilename(session.query)}.md`, md, "text/markdown");
}

export function exportPDF(session: ResearchSession): void {
  const s = session.summary;
  const dateStr = new Date(session.created_at).toLocaleString();

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Research Summary: ${escapeHtml(session.query)}</title>
<style>
  @page { margin: 2cm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #1a1a1a; line-height: 1.6; max-width: 700px; margin: 0 auto; }
  h1 { font-size: 24px; border-bottom: 2px solid #0f766e; padding-bottom: 8px; color: #0f766e; }
  h2 { font-size: 18px; color: #134e4a; margin-top: 28px; border-left: 4px solid #14b8a6; padding-left: 10px; }
  .meta { color: #666; font-size: 13px; font-style: italic; margin-bottom: 24px; }
  ol { padding-left: 22px; }
  li { margin-bottom: 8px; }
  .ref a { color: #0f766e; text-decoration: none; word-break: break-all; }
  .ref .src { color: #888; font-size: 12px; }
  .insight { background: #f0fdfa; border-left: 4px solid #14b8a6; padding: 10px 14px; margin: 8px 0; border-radius: 4px; }
</style>
</head>
<body>
  <h1>Research Summary</h1>
  <p class="meta"><strong>Query:</strong> ${escapeHtml(session.query)}<br>Generated on ${escapeHtml(dateStr)}</p>

  <h2>Overview</h2>
  <p>${escapeHtml(s.overview)}</p>

  <h2>Key Points</h2>
  <ol>${s.keyPoints.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ol>

  <h2>Important Findings</h2>
  <ol>${s.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ol>

  <h2>Actionable Insights</h2>
  ${s.insights.map((i) => `<div class="insight">${escapeHtml(i)}</div>`).join("")}

  <h2>References / Sources</h2>
  <ol class="ref">${s.references.map((r) => `<li><strong>${escapeHtml(r.title)}</strong><br><a href="${escapeHtml(r.url)}">${escapeHtml(r.url)}</a> <span class="src">(${escapeHtml(r.source)})</span></li>`).join("")}</ol>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (win) {
    win.onload = () => {
      setTimeout(() => win.print(), 500);
    };
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 60);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
