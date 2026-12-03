import { redirect } from 'next/navigation';

import { SunBot } from '@/components/assistant/SunBot';
import type { CreateItem } from '@/components/panel/CreateMenu';
import { PanelShell } from '@/components/panel/PanelShell';
import { InstallBanner } from '@/components/pwa/InstallGuide';
import { TaskGate } from '@/components/tasks/TaskGate';
import { can, canUsePanel, requireStaff } from '@/lib/auth';
import { loadMyChats, unreadTotal } from '@/lib/chat';
import { navigationFor } from '@/lib/navigation';
import { isSmmOwner } from '@/lib/neosmm/server';
import { loadGate } from '@/lib/tasks/gate';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const context = await requireStaff();
  // An admin-issued password is replaced before anything else opens.
  if (context.temporary_password) redirect('/parol');
  // Web panel = management (system owner, admins, Rahbar); other staff have their own cabinet.
  if (!canUsePanel(context)) redirect('/xodim');
  // Unread chat messages on the sidebar's Chat entry; today's KELDIM and new tasks to accept (TaskGate).
  const [chats, gate, smmOwner] = await Promise.all([
    loadMyChats().catch(() => []),
    loadGate(context.userId, (context.profile?.full_name ?? '').split(' ')[0] || undefined),
    isSmmOwner(),
  ]);
  const unread = unreadTotal(chats);
  const sections = [
    ...navigationFor(context).map((s) => (s.key === 'chat' ? { ...s, badge: unread } : s)),
    // "Smm Api": only the one configured owner account ever sees it (lib/neosmm/server).
    ...(smmOwner ? [{ key: 'smm', label: 'Smm Api', icon: 'trendingUp' as const, href: '/smm-api', pages: [{ href: '/smm-api', label: 'Smm Api' }] }] : []),
  ];
  const create: CreateItem[] = [
    can(context, 'tasks.manage') ? { href: '/work/kun-rejasi', label: 'Kun rejasiga qo‘shish', icon: 'calendar' as const, hint: 'Soat, mijoz, nima — bir qatorda' } : null,
    // "+ Vazifa yaratish" is the main action: content, script, equipment, shooting, montaj and post in one task.
    can(context, 'tasks.manage') ? { href: '/work/tasks/yaratish', label: 'Vazifa yaratish', icon: 'checkSquare' as const, hint: 'Kontent, ssenariy, syomka, montaj, post' } : null,
    can(context, 'tasks.manage') ? { href: '/work/tasks/new', label: 'Oddiy vazifa', icon: 'checkSquare' as const, hint: 'Bitta ish: kimga va qachongacha' } : null,
    can(context, 'content.manage') ? { href: '/work/content/new', label: 'Yangi kontent', icon: 'film' as const, hint: 'Reels, post, stories…' } : null,
    can(context, 'clients.create') ? { href: '/clients?new=1', label: 'Yangi mijoz', icon: 'briefcase' as const, hint: 'Kompaniya va login' } : null,
    can(context, 'employees.create') ? { href: '/team/new', label: 'Yangi xodim', icon: 'users' as const, hint: 'Lavozim, login va parol' } : null,
  ].filter((i) => i !== null);

  return (
    <PanelShell
      sections={sections}
      create={create}
      user={{
        id: context.userId,
        name: context.profile?.full_name || context.profile?.email || '—',
        role: context.roles.map((r) => r.name).join(', '),
        initials: initials(context.profile?.full_name ?? context.profile?.email ?? ''),
      }}
    >
      {children}
      <SunBot audience="member" />
      <InstallBanner />
      <TaskGate userId={context.userId} gate={gate} area="panel" serverNow={new Date().toISOString()} />
    </PanelShell>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '·') + (parts[1]?.[0] ?? '')).toUpperCase();
}
