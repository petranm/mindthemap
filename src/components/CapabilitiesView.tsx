import React from 'react';
import { Plus, Check, ArrowRight } from 'lucide-react';
import type { MindMapProject, UserProfile } from '../types';
import { computeAutoLayout } from '../lib/mindmapLayout';

interface CapabilitiesViewProps {
  user: UserProfile;
  canEdit: boolean;
  onCreateFromTemplate: (project: MindMapProject) => void;
}

const ONLINE_PROGRAMS = [
  {
    name: 'Miro',
    focus: 'Team-whiteboard & workshops',
    highlights: 'Oneindig canvas, plaknotities, sjablonenbibliotheek, live samenwerking en integraties.',
    limit: 'Beperkt offline gebruik; druk voor enkelvoudige mindmaps.',
  },
  {
    name: 'MindMeister',
    focus: 'Collaboratieve mindmaps',
    highlights: 'Real-time samenwerken, presentatiemodus, taakbeheer en uitgebreide takstijlen.',
    limit: 'Geen volledige offline lokale opslag.',
  },
  {
    name: 'XMind',
    focus: 'Gestructureerd denken & presentatie',
    highlights: 'Meerdere indelingen (Radiaal, Tijdlijn, Boom, Matrix), Zen-modus, sterke lokale bestandsopslag.',
    limit: 'Minder gericht op direct teambeheer.',
  },
  {
    name: 'Coggle',
    focus: 'Snelle visuele mindmaps',
    highlights: 'Kleurgecodeerde takken, Markdown-notities, afbeeldingen uploaden en wijzigingshistorie.',
    limit: 'Minder projectbeheer- en exportopties.',
  },
  {
    name: 'Whimsical',
    focus: 'Snelheid & automatische opmaak',
    highlights: 'Automatisch netjes uitlijnen, snelle toetsenbordsneltoetsen en strakke vormgeving.',
    limit: 'Minder vrijheid in handmatige positionering.',
  },
];

const CORE_CAPABILITIES = [
  {
    title: '01. Meerdere indelingsmodi',
    desc: 'Wisselen tussen radiale mindmap, horizontale boomstructuur, tijdlijn en vrij sleepbaar canvas.',
  },
  {
    title: '02. Aanraking, Apple Pencil & sneltoetsen',
    desc: 'Knijpen-om-te-zoomen en knoppen van 44px+ op iPad Pro; Tab, Enter, Delete en Ctrl+Z/Y op Windows 11.',
  },
  {
    title: '03. Rijke knooppuntinhoud',
    desc: 'Notities, kleurcodering, vormkeuze, dwarsverbindingen, in- en uitklapbare subtakken en direct zoeken.',
  },
  {
    title: '04. Media & weblinks',
    desc: 'Afbeeldingen en PDF-bijlagen direct in knooppunten opslaan plus klikbare, gevalideerde website-links.',
  },
  {
    title: '05. Export & import',
    desc: 'Exporteren naar PDF (diagram + klikbaar structuuroverzicht), PNG, SVG, Markdown en JSON; importeren vanaf apparaat.',
  },
  {
    title: '06. Lokale opslag & automatische back-up',
    desc: 'Gegevens blijven lokaal in IndexedDB op het eigen apparaat met instelbare automatische momentopnamen.',
  },
];

interface TemplateSpec {
  id: string;
  title: string;
  description: string;
  layout: MindMapProject['layout'];
  rootText: string;
  branches: Array<{ text: string; color: string; children: string[] }>;
}

const TEMPLATES: TemplateSpec[] = [
  {
    id: 'tpl_project',
    title: 'Projectplanning & Mijlpalen',
    description: 'Structuur voor doelen, fasen, risico’s en benodigde bronnen.',
    layout: 'tree',
    rootText: 'Projectplanning',
    branches: [
      { text: 'Doelstellingen', color: '#2563EB', children: ['Hoofddoel', 'Succescriteria', 'Scope'] },
      { text: 'Planning & Fasen', color: '#0D9488', children: ['Voorbereiding', 'Uitvoering', 'Oplevering'] },
      { text: 'Middelen & Team', color: '#D97706', children: ['Verantwoordelijken', 'Budget', 'Externe partners'] },
      { text: 'Risico’s', color: '#E11D48', children: ['Knelpunten', 'Maatregelen'] },
    ],
  },
  {
    id: 'tpl_swot',
    title: 'SWOT-Analyse',
    description: 'Breng sterktes, zwaktes, kansen en bedreigingen overzichtelijk in kaart.',
    layout: 'radial',
    rootText: 'SWOT-Analyse',
    branches: [
      { text: 'Sterktes (Intern)', color: '#16A34A', children: ['Unieke kennis', 'Sterk netwerk'] },
      { text: 'Zwaktes (Intern)', color: '#D97706', children: ['Beperkte capaciteit', 'Afhankelijkheden'] },
      { text: 'Kansen (Extern)', color: '#2563EB', children: ['Nieuwe markt', 'Automatisering'] },
      { text: 'Bedreigingen (Extern)', color: '#E11D48', children: ['Concurrentie', 'Regelgeving'] },
    ],
  },
  {
    id: 'tpl_roadmap',
    title: 'Jaarroadmap & Tijdlijn',
    description: 'Kwartaaloverzicht in tijdlijnindeling voor strategische stappen.',
    layout: 'timeline',
    rootText: 'Jaarroadmap 2026',
    branches: [
      { text: 'Q1 · Fundament', color: '#2563EB', children: ['Architectuur', 'Basisfunctionaliteit'] },
      { text: 'Q2 · Groei', color: '#0D9488', children: ['Gebruikerstesten', 'Optimalisatie'] },
      { text: 'Q3 · Opschaling', color: '#4F46E5', children: ['Uitbreiding', 'Koppelingen'] },
      { text: 'Q4 · Evaluatie', color: '#D97706', children: ['Jaaroverzicht', 'Nieuwe doelen'] },
    ],
  },
];

export const CapabilitiesView: React.FC<CapabilitiesViewProps> = ({
  user,
  canEdit,
  onCreateFromTemplate,
}) => {
  const launchTemplate = (tpl: TemplateSpec) => {
    const now = new Date().toISOString();
    const rootId = `node_root_${Date.now()}`;
    const nodes: MindMapProject['nodes'] = [
      {
        id: rootId,
        parentId: null,
        text: tpl.rootText,
        notes: tpl.description,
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

    tpl.branches.forEach((b, bIdx) => {
      const bId = `node_b_${Date.now()}_${bIdx}`;
      nodes.push({
        id: bId,
        parentId: rootId,
        text: b.text,
        notes: '',
        x: 0,
        y: 0,
        color: b.color,
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      });

      b.children.forEach((childText, cIdx) => {
        nodes.push({
          id: `node_c_${Date.now()}_${bIdx}_${cIdx}`,
          parentId: bId,
          text: childText,
          notes: '',
          x: 0,
          y: 0,
          color: b.color,
          shape: 'rounded',
          links: [],
          attachments: [],
          createdAt: now,
          updatedAt: now,
        });
      });
    });

    const laidOut = computeAutoLayout(nodes, tpl.layout);
    onCreateFromTemplate({
      id: `proj_${Date.now()}`,
      title: tpl.title,
      description: tpl.description,
      layout: tpl.layout,
      nodes: laidOut,
      crossLinks: [],
      ownerId: user.id,
      ownerName: user.username,
      sharedWithWorkspace: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      lastBackupAt: null,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6 sm:p-8 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Belangrijkste mogelijkheden van mindmap-programma’s
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-3xl">
            Vergelijking van toonaangevende online mindmap-pakketten en de functies die direct in DenkVeld zijn ingebouwd voor iPad Pro en Windows 11.
          </p>
        </div>

        {/* Core Capabilities Grid */}
        <section>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Kernmogelijkheden in deze applicatie
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {CORE_CAPABILITIES.map((cap) => (
              <div
                key={cap.title}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{cap.title}</h3>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{cap.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Online Tools Benchmark Table */}
        <section>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Vergelijking van bekende online programma’s
          </h2>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3.5 px-5">Programma</th>
                    <th className="py-3.5 px-5">Focus</th>
                    <th className="py-3.5 px-5">Sterke punten</th>
                    <th className="py-3.5 px-5">Aandachtspunt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {ONLINE_PROGRAMS.map((prog) => (
                    <tr key={prog.name} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {prog.name}
                      </td>
                      <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300">{prog.focus}</td>
                      <td className="py-3.5 px-5 text-slate-600 dark:text-slate-400">{prog.highlights}</td>
                      <td className="py-3.5 px-5 text-slate-500 dark:text-slate-400">{prog.limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Ready Templates */}
        {canEdit && (
          <section>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Snel starten vanuit een sjabloon
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Sjabloon · Indeling: {tpl.layout}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.title}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{tpl.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchTemplate(tpl)}
                    className="mt-5 min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nieuwe mindmap openen</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
