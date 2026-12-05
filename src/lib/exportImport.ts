import { jsPDF } from 'jspdf';
import type { MindMapProject, MindNode, NodeAttachment, UserProfile } from '../types';
import { getNodesBounds, getVisibleNodes, sanitizeExternalUrl } from './mindmapLayout';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildMindMapSvgString(project: MindMapProject, darkMode = false): string {
  const visible = getVisibleNodes(project.nodes);
  const bounds = getNodesBounds(visible);
  const pad = 80;
  const vx = bounds.minX - pad;
  const vy = bounds.minY - pad;
  const vw = bounds.width + pad * 2;
  const vh = bounds.height + pad * 2;

  const byId = new Map(visible.map((n) => [n.id, n]));
  const bg = darkMode ? '#0F172A' : '#FFFFFF';
  const textColor = darkMode ? '#F8FAFC' : '#0F172A';
  const cardBg = darkMode ? '#1E293B' : '#FFFFFF';
  const crossStroke = darkMode ? '#94A3B8' : '#64748B';

  const branchPaths = visible
    .filter((n) => n.parentId && byId.has(n.parentId))
    .map((node) => {
      const parent = byId.get(node.parentId!)!;
      const dx = (node.x - parent.x) * 0.5;
      const d = `M ${parent.x} ${parent.y} C ${parent.x + dx} ${parent.y}, ${node.x - dx} ${node.y}, ${node.x} ${node.y}`;
      return `<path d="${d}" fill="none" stroke="${escapeXml(node.color)}" stroke-width="2.5" stroke-opacity="0.75" />`;
    })
    .join('\n');

  const crossPaths = project.crossLinks
    .filter((cl) => byId.has(cl.fromId) && byId.has(cl.toId))
    .map((cl) => {
      const from = byId.get(cl.fromId)!;
      const to = byId.get(cl.toId)!;
      const mx = (from.x + to.x) / 2;
      const my = (from.y + to.y) / 2 - 55;
      return `<path d="M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}" fill="none" stroke="${crossStroke}" stroke-width="1.75" stroke-dasharray="6 5" />`;
    })
    .join('\n');

  const nodeElements = visible
    .map((node) => {
      const isRoot = node.parentId === null;
      const w = isRoot ? 220 : 196;
      const h = isRoot ? 60 : 48;
      const x = node.x - w / 2;
      const y = node.y - h / 2;
      const rx = node.shape === 'pill' ? h / 2 : node.shape === 'rectangle' ? 4 : 12;
      const fill = isRoot ? node.color : cardBg;
      const stroke = node.color;
      const txtFill = isRoot ? '#FFFFFF' : textColor;
      const label = node.text.length > 26 ? `${node.text.slice(0, 24)}…` : node.text;
      const metaBadges = [
        node.links.length > 0 ? `${node.links.length} link` : '',
        node.attachments.length > 0 ? `${node.attachments.length} bijlage` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return `
        <g>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${isRoot ? 0 : 2}" />
          <text x="${node.x}" y="${node.y + (metaBadges && !isRoot ? -2 : 5)}" text-anchor="middle" font-family="Plus Jakarta Sans, Segoe UI, sans-serif" font-size="${isRoot ? 15 : 13}" font-weight="${isRoot ? 700 : 600}" fill="${txtFill}">${escapeXml(label)}</text>
          ${metaBadges && !isRoot ? `<text x="${node.x}" y="${node.y + 15}" text-anchor="middle" font-family="Plus Jakarta Sans, Segoe UI, sans-serif" font-size="10" fill="${escapeXml(node.color)}">${escapeXml(metaBadges)}</text>` : ''}
        </g>
      `;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${Math.round(vw)}" height="${Math.round(vh)}">
  <rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${bg}" />
  ${branchPaths}
  ${crossPaths}
  ${nodeElements}
</svg>`;
}

export function exportAsSvg(project: MindMapProject, darkMode = false): void {
  const svg = buildMindMapSvgString(project, darkMode);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const safeName = project.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'mindmap';
  triggerDownload(blob, `${safeName}.svg`);
}

async function svgToPngDataUrl(svgString: string): Promise<{ dataUrl: string; width: number; height: number }> {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });
    const scale = 2;
    const width = Math.max(800, img.width || 1200);
    const height = Math.max(500, img.height || 800);
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D-context niet beschikbaar');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportAsPng(project: MindMapProject, darkMode = false): Promise<void> {
  const svg = buildMindMapSvgString(project, darkMode);
  const { dataUrl } = await svgToPngDataUrl(svg);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const safeName = project.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'mindmap';
  triggerDownload(blob, `${safeName}.png`);
}

export async function exportAsPdf(project: MindMapProject): Promise<void> {
  const svg = buildMindMapSvgString(project, false);
  const { dataUrl, width, height } = await svgToPngDataUrl(svg);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(project.title, 14, 15);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    `Eigenaar: ${project.ownerName} · Versie ${project.version} · Geëxporteerd op ${new Date().toLocaleString('nl-NL')}`,
    14,
    21
  );

  const maxW = pageW - 28;
  const maxH = pageH - 36;
  const ratio = Math.min(maxW / width, maxH / height);
  const drawW = width * ratio;
  const drawH = height * ratio;
  const offsetX = 14 + (maxW - drawW) / 2;
  const offsetY = 26 + (maxH - drawH) / 2;
  pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, drawW, drawH);

  // Page 2+: Structured outline with notes and clickable website links
  pdf.addPage('a4', 'portrait');
  const pW = pdf.internal.pageSize.getWidth();
  const pH = pdf.internal.pageSize.getHeight();
  let cursorY = 18;

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(`Structuuroverzicht — ${project.title}`, 14, cursorY);
  cursorY += 9;

  const byParent = new Map<string | null, MindNode[]>();
  for (const node of project.nodes) {
    const arr = byParent.get(node.parentId) || [];
    arr.push(node);
    byParent.set(node.parentId, arr);
  }

  const writeLine = (text: string, indent: number, bold = false, linkUrl?: string) => {
    if (cursorY > pH - 18) {
      pdf.addPage('a4', 'portrait');
      cursorY = 18;
    }
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(bold ? 10.5 : 9.5);
    if (linkUrl) {
      pdf.setTextColor(37, 99, 235);
      pdf.textWithLink(text, 14 + indent, cursorY, { url: linkUrl });
      pdf.setTextColor(15, 23, 42);
    } else {
      const wrapped = pdf.splitTextToSize(text, pW - 28 - indent);
      pdf.text(wrapped, 14 + indent, cursorY);
      cursorY += (wrapped.length - 1) * 4.5;
    }
    cursorY += 5.5;
  };

  const walk = (parentId: string | null, depth: number) => {
    const children = byParent.get(parentId) || [];
    for (const node of children) {
      const indent = Math.min(depth * 6, 36);
      writeLine(`${depth === 0 ? '' : '• '}${node.text}`, indent, depth <= 1);
      if (node.notes.trim()) {
        pdf.setTextColor(71, 85, 105);
        writeLine(node.notes.trim(), indent + 4, false);
        pdf.setTextColor(15, 23, 42);
      }
      for (const link of node.links) {
        writeLine(`Link: ${link.title} (${link.url})`, indent + 4, false, link.url);
      }
      walk(node.id, depth + 1);
    }
  };

  walk(null, 0);

  const safeName = project.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'mindmap';
  pdf.save(`${safeName}.pdf`);
}

export function exportAsMarkdown(project: MindMapProject): void {
  const byParent = new Map<string | null, MindNode[]>();
  for (const node of project.nodes) {
    const arr = byParent.get(node.parentId) || [];
    arr.push(node);
    byParent.set(node.parentId, arr);
  }

  const lines: string[] = [`# ${project.title}`, ''];
  const walk = (parentId: string | null, depth: number) => {
    const children = byParent.get(parentId) || [];
    for (const node of children) {
      if (depth > 0) {
        lines.push(`${'  '.repeat(depth - 1)}- **${node.text}**`);
      }
      if (node.notes.trim()) {
        lines.push(`${'  '.repeat(Math.max(0, depth))}${node.notes.trim()}`);
      }
      for (const link of node.links) {
        lines.push(`${'  '.repeat(Math.max(0, depth))}[${link.title}](${link.url})`);
      }
      walk(node.id, depth + 1);
    }
  };
  walk(null, 0);

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const safeName = project.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'mindmap';
  triggerDownload(blob, `${safeName}.md`);
}

export function exportProjectAsJson(project: MindMapProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json;charset=utf-8' });
  const safeName = project.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'mindmap';
  triggerDownload(blob, `${safeName}-denkveld.json`);
}

export function exportAllProjectsBackup(projects: MindMapProject[]): void {
  const bundle = {
    format: 'denkveld-backup-v1',
    exportedAt: new Date().toISOString(),
    projectCount: projects.length,
    projects,
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `denkveld-volledige-backup-${dateStamp}.json`);
}

export async function readAttachmentFile(file: File): Promise<NodeAttachment> {
  const maxBytes = 8 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('Bestand is groter dan 8 MB. Verklein het bestand eerst.');
  }
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isImage && !isPdf) {
    throw new Error('Alleen afbeeldingen (PNG/JPG/WebP/SVG) en PDF-bestanden worden ondersteund.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Kon bestand niet lezen.'));
    reader.readAsDataURL(file);
  });

  return {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: isPdf ? 'pdf' : 'image',
    name: file.name,
    mimeType: file.type || (isPdf ? 'application/pdf' : 'image/png'),
    size: file.size,
    dataUrl,
    addedAt: new Date().toISOString(),
  };
}

export function parseImportedMarkdown(markdown: string, fileName: string, user: UserProfile): MindMapProject {
  const lines = markdown.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const now = new Date().toISOString();
  const rootTitle =
    lines[0]?.replace(/^#+\s*/, '').trim() || fileName.replace(/\.(md|txt)$/i, '') || 'Geïmporteerde mindmap';

  const rootId = `node_root_${Date.now()}`;
  const nodes: MindNode[] = [
    {
      id: rootId,
      parentId: null,
      text: rootTitle,
      notes: '',
      x: 0,
      y: 0,
      color: '#2563EB',
      shape: 'rounded',
      links: [],
      attachments: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const palette = ['#0D9488', '#D97706', '#4F46E5', '#E11D48', '#0284C7'];
  const stack: Array<{ depth: number; id: string; color: string }> = [{ depth: 0, id: rootId, color: '#2563EB' }];

  lines.slice(1).forEach((rawLine, idx) => {
    const headingMatch = rawLine.match(/^(#{1,6})\s+(.*)$/);
    const bulletMatch = rawLine.match(/^(\s*)[-*+]\s+(.*)$/);
    let depth = 1;
    let text = rawLine.trim();

    if (headingMatch) {
      depth = Math.max(1, headingMatch[1].length - 1);
      text = headingMatch[2].trim();
    } else if (bulletMatch) {
      depth = Math.floor(bulletMatch[1].length / 2) + 1;
      text = bulletMatch[2].trim();
    } else if (nodes.length > 0) {
      // Check for markdown links or plain URLs inside prose lines
      const mdLink = text.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
      if (mdLink) {
        const safe = sanitizeExternalUrl(mdLink[2]);
        if (safe) {
          nodes[nodes.length - 1].links.push({
            id: `lnk_${Date.now()}_${idx}`,
            title: mdLink[1],
            url: safe,
          });
        }
        return;
      }
      nodes[nodes.length - 1].notes = [nodes[nodes.length - 1].notes, text].filter(Boolean).join('\n');
      return;
    }

    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    const color = parent.id === rootId ? palette[idx % palette.length] : parent.color;

    const extractedLinks: MindNode['links'] = [];
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, title, url) => {
      const safe = sanitizeExternalUrl(url);
      if (safe) {
        extractedLinks.push({ id: `lnk_${Date.now()}_${idx}`, title, url: safe });
      }
      return title;
    });

    const nodeId = `node_${Date.now()}_${idx}`;
    nodes.push({
      id: nodeId,
      parentId: parent.id,
      text: text.replace(/\*\*/g, '').slice(0, 120) || 'Onderdeel',
      notes: '',
      x: 0,
      y: 0,
      color,
      shape: 'rounded',
      links: extractedLinks,
      attachments: [],
      createdAt: now,
      updatedAt: now,
    });
    stack.push({ depth, id: nodeId, color });
  });

  return {
    id: `proj_${Date.now()}`,
    title: rootTitle,
    description: `Geïmporteerd uit ${fileName}`,
    layout: 'radial',
    nodes,
    crossLinks: [],
    ownerId: user.id,
    ownerName: user.username,
    sharedWithWorkspace: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    lastBackupAt: null,
  };
}

export function sanitizeImportedProjects(raw: unknown, user: UserProfile): MindMapProject[] {
  const list: unknown[] = Array.isArray((raw as { projects?: unknown[] })?.projects)
    ? (raw as { projects: unknown[] }).projects
    : Array.isArray(raw)
      ? raw
      : [raw];

  const now = new Date().toISOString();
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && Array.isArray((item as MindMapProject).nodes)))
    .map((proj, idx) => {
      const nodes = (proj.nodes as MindNode[]).map((n) => ({
        ...n,
        links: Array.isArray(n.links)
          ? n.links
              .map((l) => {
                const safe = sanitizeExternalUrl(l.url);
                return safe ? { ...l, url: safe } : null;
              })
              .filter((x): x is NonNullable<typeof x> => x !== null)
          : [],
        attachments: Array.isArray(n.attachments) ? n.attachments : [],
      }));

      return {
        id: typeof proj.id === 'string' ? `${proj.id}_imp_${Date.now()}_${idx}` : `proj_imp_${Date.now()}_${idx}`,
        title: typeof proj.title === 'string' ? proj.title : 'Geïmporteerde mindmap',
        description: typeof proj.description === 'string' ? proj.description : '',
        layout: (['radial', 'tree', 'timeline', 'free'].includes(String(proj.layout)) ? proj.layout : 'radial') as MindMapProject['layout'],
        nodes,
        crossLinks: Array.isArray(proj.crossLinks) ? (proj.crossLinks as MindMapProject['crossLinks']) : [],
        ownerId: user.id,
        ownerName: user.username,
        sharedWithWorkspace: false,
        version: typeof proj.version === 'number' ? proj.version : 1,
        createdAt: typeof proj.createdAt === 'string' ? proj.createdAt : now,
        updatedAt: now,
        lastBackupAt: null,
      };
    });
}
