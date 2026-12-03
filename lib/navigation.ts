import { can, isSystemOwner } from '@/lib/auth';
import type { IconName } from '@/components/ui/Icon';
import type { StaffContext } from '@/types/app';
import type { VisibleSection } from './nav';

type Gate = { permission?: string; anyOf?: string[]; systemOwner?: boolean };
export type NavPage = { href: string; label: string } & Gate;
export type NavSection = { key: string; label: string; icon: IconName; pages: NavPage[] } & Gate;

/**
 * Sections for admins ("Sayt" runs the public website; "Mijoz tahlili" interviews new clients), one more ("Tizim boshqaruvi") only for the Tizim egasi. Everything else is a tab
 * inside its section, so the sidebar never grows. Each page is gated by the same rule its page enforces.
 * Daily work (attendance, shootings, tasks) happens in the mobile app; chat (team and clients) is here too.
 */
const SECTIONS: NavSection[] = [
  { key: 'home', label: 'Bosh sahifa', icon: 'home', pages: [{ href: '/panel', label: 'Bugun' }] },
  {
    key: 'chat',
    label: 'Chat',
    icon: 'message',
    pages: [
      { href: '/chat', label: 'Jamoa' },
      { href: '/chat/mijozlar', label: 'Mijozlar' },
    ],
  },
  {
    key: 'work',
    label: 'Ish jarayoni',
    icon: 'layers',
    pages: [
      { href: '/work/kun-rejasi', label: 'Kun rejasi' },
      { href: '/work/content', label: 'Kontent', anyOf: ['content.manage', 'clients.read_all', 'approvals.manage'] },
      { href: '/work/calendar', label: 'Kalendar', anyOf: ['content.manage', 'shootings.manage', 'clients.read_all'] },
      { href: '/work/shootings', label: 'Syomkalar', anyOf: ['shootings.manage', 'clients.read_all'] },
      { href: '/work/jihozlar', label: 'Syomka jihozlari', anyOf: ['shootings.manage', 'tasks.manage'] },
      { href: '/work/tasks', label: 'Vazifalar', anyOf: ['tasks.manage', 'tasks.read_all'] },
      { href: '/work/files', label: 'Fayllar', anyOf: ['files.manage', 'clients.read_all'] },
    ],
  },
  {
    key: 'clients',
    label: 'Mijozlar',
    icon: 'briefcase',
    pages: [
      { href: '/clients', label: 'Barcha mijozlar', anyOf: ['clients.read_all', 'clients.manage'] },
      { href: '/clients/narxlar', label: 'Narxlar va to‘lovlar', anyOf: ['finance.read', 'subscriptions.manage'] },
      { href: '/clients/projects', label: 'Loyihalar', anyOf: ['projects.manage', 'clients.read_all'] },
      { href: '/plans', label: 'Tariflar', anyOf: ['plans.manage', 'subscriptions.read', 'subscriptions.manage'] },
      { href: '/clients/contracts', label: 'Shartnomalar', permission: 'contracts.manage' },
      { href: '/clients/accounts', label: 'Mijoz akkauntlari', permission: 'clients.manage' },
      { href: '/clients/integrations', label: 'Integratsiyalar', permission: 'integrations.manage' },
      { href: '/clients/promo', label: 'Promo kodlar', permission: 'promo.manage' },
      { href: '/clients/games', label: 'Game Center', permission: 'promo.manage' },
    ],
  },
  {
    key: 'prospects',
    label: 'Mijoz tahlili',
    icon: 'sparkles',
    permission: 'prospects.manage',
    pages: [
      { href: '/tahlil', label: 'Tahlillar', permission: 'prospects.manage' },
      { href: '/tahlil/savollar', label: 'Savollar banki', permission: 'prospects.manage' },
    ],
  },
  {
    key: 'agents',
    label: 'AI kontent agent',
    icon: 'sparkles',
    permission: 'agents.manage',
    pages: [
      { href: '/agents', label: 'Umumiy', permission: 'agents.manage' },
      { href: '/agents/profillar', label: 'Mijozlar', permission: 'agents.manage' },
      { href: '/agents/taqvim', label: 'Kontent reja', permission: 'agents.manage' },
      { href: '/agents/generatsiya', label: 'Generatsiya', permission: 'agents.manage' },
      { href: '/agents/tasdiqlash', label: 'Tasdiqlash', permission: 'agents.manage' },
      { href: '/agents/tayyor', label: 'Tayyor kontent', permission: 'agents.manage' },
      { href: '/agents/trendlar', label: 'Trend Radar', permission: 'agents.manage' },
      { href: '/agents/tahlil', label: 'Tahlil', permission: 'agents.manage' },
      { href: '/agents/sozlamalar', label: 'Sozlamalar', permission: 'agents.manage' },
    ],
  },
  {
    key: 'team',
    label: 'Jamoa',
    icon: 'users',
    pages: [
      { href: '/team', label: 'Xodimlar', anyOf: ['employees.read', 'employees.manage'] },
      { href: '/team/new', label: 'Xodim qo‘shish', permission: 'employees.create' },
      { href: '/team/skills', label: 'Skilllar', systemOwner: true },
      { href: '/team/accounts', label: 'Akkauntlar', permission: 'employees.manage' },
      { href: '/team/attendance', label: 'Davomat', permission: 'attendance.manage' },
      { href: '/team/performance', label: 'Ish samaradorligi', permission: 'performance.read' },
      { href: '/roles', label: 'Rollar va ruxsatlar', anyOf: ['roles.manage', 'employees.manage'] },
      { href: '/workspace', label: 'E’lonlar', permission: 'workspace.manage' },
    ],
  },
  {
    key: 'crm',
    label: 'CRM',
    icon: 'target',
    pages: [
      { href: '/crm', label: 'Lidlar', permission: 'crm.read' },
      { href: '/crm/reports', label: 'CRM hisobotlari', permission: 'crm.read' },
    ],
  },
  {
    key: 'site',
    label: 'Sayt',
    icon: 'globe',
    permission: 'site.manage',
    pages: [
      { href: '/site', label: 'Umumiy', permission: 'site.manage' },
      { href: '/site/applications', label: 'Arizalar', permission: 'site.manage' },
      { href: '/site/pages', label: 'Sahifalar', permission: 'site.manage' },
      { href: '/site/texts', label: 'Matnlar', permission: 'site.manage' },
      { href: '/site/services', label: 'Xizmatlar', permission: 'site.manage' },
      { href: '/site/cases', label: 'Keyslar', permission: 'site.manage' },
      { href: '/site/partners', label: 'Hamkorlar', permission: 'site.manage' },
      { href: '/site/plans', label: 'Tariflar', permission: 'site.manage' },
      { href: '/site/testimonials', label: 'Fikrlar', permission: 'site.manage' },
      { href: '/site/highlights', label: 'Raqamlar', permission: 'site.manage' },
      { href: '/site/process', label: 'Jarayon, FAQ', permission: 'site.manage' },
    ],
  },
  {
    key: 'reports',
    label: 'Hisobotlar',
    icon: 'barChart',
    pages: [
      { href: '/reports', label: 'Mijozlar hisoboti', anyOf: ['reports.read', 'reports.manage'] },
      { href: '/reports/monthly', label: 'Oylik natijalar', anyOf: ['reports.read', 'reports.manage'] },
      { href: '/reports/team', label: 'Xodimlar KPI', permission: 'performance.read' },
      { href: '/reports/agency', label: 'Agentlik statistikasi', permission: 'dashboard.view' },
    ],
  },
  {
    key: 'settings',
    label: 'Sozlamalar',
    icon: 'settings',
    pages: [{ href: '/settings', label: 'Ish jadvali va eslatmalar', anyOf: ['settings.manage', 'notifications.manage'] }],
  },
  {
    key: 'system',
    label: 'Tizim boshqaruvi',
    icon: 'shield',
    systemOwner: true,
    pages: [
      { href: '/system/admins', label: 'Adminlar', systemOwner: true },
      { href: '/system/accounts', label: 'Barcha akkauntlar', systemOwner: true },
      { href: '/system/permissions', label: 'Global ruxsatlar', systemOwner: true },
      { href: '/system/sessions', label: 'Sessiyalar', systemOwner: true },
      { href: '/system/locks', label: 'Bloklangan akkauntlar', systemOwner: true },
      { href: '/audit', label: 'Audit log', systemOwner: true },
      { href: '/system/security', label: 'Xavfsizlik', systemOwner: true },
      { href: '/system/integrations', label: 'Integratsiyalar', systemOwner: true },
      { href: '/system/subscriptions', label: 'Obunalar (Pro)', systemOwner: true },
      { href: '/system/settings', label: 'Tizim sozlamalari', systemOwner: true },
    ],
  },
];

const allowed = (context: StaffContext, gate: Gate) =>
  (!gate.systemOwner || isSystemOwner(context)) && (!gate.permission || can(context, gate.permission)) && (!gate.anyOf || gate.anyOf.some((p) => can(context, p)));

export function navigationFor(context: StaffContext): VisibleSection[] {
  return SECTIONS.filter((s) => allowed(context, s))
    .map((section) => {
      const pages = section.pages.filter((p) => allowed(context, p)).map(({ href, label }) => ({ href, label }));
      return { key: section.key, label: section.label, icon: section.icon, href: pages[0]?.href ?? '/', pages };
    })
    .filter((s) => s.pages.length > 0);
}
