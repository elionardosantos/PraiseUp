import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  ExternalLink,
  Guitar,
  LayoutDashboard,
  Leaf,
  LoaderCircle,
  LogOut,
  Menu,
  Music2,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import type { Attendance, Data, Event, Identity, Member, Ministry, Song } from './types';
import { supabase } from './lib/supabase';
import { needsPasswordSetup } from './lib/auth';
import { randomUUID } from './lib/id';
import { allDayEnd, availabilityPeriods } from './lib/availability';
import PasswordForm from './PasswordForm';
import InstallApp from './InstallApp';
import { demoIdentity, demoProfiles, makeDemo } from './lib/demo';
import { applyDemo, loadData, persistAction, scopeDemoData, type Action } from './lib/data';
import {
  assignmentProblem,
  dateLabel,
  emailSchema,
  initials,
  localInput,
  textSchema,
  timeLabel,
  validatePeriod,
} from './lib/rules';

const demoKey = 'iescala.demo.v1';
const nav = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/equipe', label: 'Equipe', icon: Users },
  { to: '/repertorio', label: 'Repertório', icon: Music2 },
  { to: '/disponibilidade', label: 'Indisponibilidades', icon: Clock3 },
  { to: '/configuracoes', label: 'Configurações', icon: Settings2 },
];
const statusLabels: Record<Attendance, string> = {
  pending: 'Pendente',
  confirmed: 'Confirmado',
  declined: 'Não poderá ir',
};
type ModalState = {
  kind: 'event' | 'song' | 'member' | 'role' | 'availability' | 'assign' | 'eventRole';
  event?: Event;
  song?: Song;
  member?: Member;
  roleId?: string;
};
type Run = (action: Action, message?: string) => Promise<boolean>;
type Context = {
  data: Data;
  ministry: Ministry;
  me: Member | undefined;
  identity: Identity;
  admin: boolean;
  run: Run;
  open: (modal: ModalState) => void;
  busy: boolean;
};

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? 'light' : ''}`}>
      <span className="brand-mark">
        <span />
        <span />
        <span />
      </span>
      PraiseUp<span className="brand-dot">.</span>
    </div>
  );
}
function Avatar({
  name,
  small = false,
  index = 0,
}: {
  name: string;
  small?: boolean;
  index?: number;
}) {
  return (
    <span className={`avatar ${small ? 'small' : ''} tone-${index % 5}`}>{initials(name)}</span>
  );
}
function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Leaf size={28} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
function Badge({ status }: { status: Attendance }) {
  return (
    <span className={`badge ${status}`}>
      <span />
      {statusLabels[status]}
    </span>
  );
}
function Loading() {
  return (
    <div className="loading">
      <LoaderCircle className="spin" />
      <p>Preparando tudo por aqui…</p>
    </div>
  );
}
function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'issues' in error)
    return 'Confira os campos preenchidos. Use nomes com pelo menos 2 caracteres e um e-mail válido.';
  return error instanceof Error
    ? error.message
    : 'Não foi possível concluir a operação. Tente novamente.';
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(
    () =>
      new URLSearchParams(window.location.search).get('auth') === 'recovery' ||
      new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery',
  );
  const [authReady, setAuthReady] = useState(!supabase);
  const [demo, setDemo] = useState(!supabase);
  const [demoProfile, setDemoProfile] = useState(
    () => localStorage.getItem('iescala.demo.profile') ?? demoIdentity.id,
  );
  const [activeId, setActiveId] = useState(() => localStorage.getItem('iescala.active') ?? '');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const identity: Identity = demo
    ? (demoProfiles.find((p) => p.id === demoProfile) ?? demoIdentity)
    : {
        id: session?.user.id ?? '',
        email: session?.user.email ?? '',
        name:
          session?.user.user_metadata.full_name || session?.user.email?.split('@')[0] || 'Membro',
      };
  const queryKey = ['data', demo ? 'demo' : identity.id];
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
      setSession(next);
      setAuthReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    setMobileMenu(false);
  }, [location.pathname]);
  const query = useQuery({
    queryKey,
    enabled: authReady && (demo || !!session),
    queryFn: async () => {
      if (!demo) return loadData();
      const saved = localStorage.getItem(demoKey);
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as Data;
          return {
            ...parsed,
            super_users: parsed.super_users ?? makeDemo().super_users,
            is_super_user: false,
          };
        } catch {
          /* Recover a corrupt local demo. */
        }
      }
      return makeDemo();
    },
  });
  const run: Run = async (action, message = 'Alterações salvas com sucesso.') => {
    if (busy) return false;
    setBusy(true);
    try {
      let warning: string | void = undefined;
      if (demo) {
        const current = queryClient.getQueryData<Data>(queryKey);
        if (!current) throw new Error('Os dados ainda estão carregando.');
        const next = applyDemo(current, action, identity.id);
        localStorage.setItem(demoKey, JSON.stringify(next));
        queryClient.setQueryData(queryKey, next);
      } else {
        warning = await persistAction(action);
        await queryClient.invalidateQueries({ queryKey });
      }
      setToast({ message: warning || message, error: !!warning });
      return true;
    } catch (error) {
      setToast({ message: errorMessage(error), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (!authReady) return <Loading />;
  if (!demo && !session) return <Auth onDemo={() => setDemo(true)} />;
  if (!demo && session && (passwordRecovery || needsPasswordSetup(session.user)))
    return (
      <div className="auth-page">
        <section className="auth-story">
          <Brand light />
        </section>
        <section className="auth-form">
          <div>
            <span className="eyebrow">SUA CONTA</span>
            <h2>{passwordRecovery ? 'Redefinir senha' : 'Quer criar uma senha?'}</h2>
            <p>
              {passwordRecovery
                ? 'Escolha uma nova senha para acessar sua conta.'
                : 'É opcional. Você pode continuar entrando apenas pelo link enviado por e-mail.'}
            </p>
            <PasswordForm
              onComplete={() => {
                setPasswordRecovery(false);
                navigate('/', { replace: true });
              }}
              onSkip={passwordRecovery ? undefined : () => navigate('/', { replace: true })}
            />
            <button className="button ghost full" onClick={() => supabase?.auth.signOut()}>
              Sair da conta
            </button>
          </div>
        </section>
      </div>
    );
  if (query.isPending) return <Loading />;
  if (query.isError || !query.data)
    return (
      <div className="loading">
        <Brand />
        <h2>Não foi possível carregar seus dados</h2>
        <p>{errorMessage(query.error)}</p>
        <button className="button primary" onClick={() => query.refetch()}>
          Tentar novamente
        </button>
        <button className="button ghost" onClick={() => supabase?.auth.signOut()}>
          Sair
        </button>
      </div>
    );
  const data = demo ? scopeDemoData(query.data, identity.id) : query.data;
  const isSuper = data.is_super_user;
  const ministry = data.ministries.find((m) => m.id === activeId) ?? data.ministries[0];
  const me = data.members.find((m) => m.ministry_id === ministry?.id && m.user_id === identity.id);
  const profileName =
    me?.name ||
    data.super_users.find((user) => user.user_id === identity.id)?.name ||
    identity.name;
  const selectMinistry = (id: string) => {
    setActiveId(id);
    localStorage.setItem('iescala.active', id);
    setSwitcher(false);
    navigate('/');
  };
  const signOut = async () => {
    setDemo(!supabase);
    queryClient.clear();
    if (supabase) await supabase.auth.signOut();
  };
  const changeDemoProfile = (id: string) => {
    if (!demoProfiles.some((p) => p.id === id)) return;
    setDemoProfile(id);
    localStorage.setItem('iescala.demo.profile', id);
    setModal(null);
    setToast(null);
    setSwitcher(false);
    navigate('/');
  };
  const demoSelector = demo ? (
    <DemoProfile value={demoProfile} onChange={changeDemoProfile} />
  ) : null;
  if (!ministry || (!me && !isSuper))
    return (
      <div className="onboarding">
        <Brand />
        <InstallApp />
        {demoSelector}
        {isSuper ? (
          <div className="global-onboarding">
            <GlobalAdmin data={data} run={run} busy={busy} selectMinistry={selectMinistry} />
          </div>
        ) : (
          <div className="onboarding-card">
            <span className="eyebrow">UM NOVO COMEÇO</span>
            <h1>Você ainda não participa de nenhum ministério.</h1>
            <p>
              Aguarde um convite. Se você já recebeu um, entre com o mesmo e-mail usado pelo
              administrador.
            </p>
          </div>
        )}
        <button className="button ghost" onClick={signOut}>
          Sair da conta
        </button>
        {toast && <Toast toast={toast} close={() => setToast(null)} />}
      </div>
    );
  const ctx: Context = {
    data,
    ministry,
    me,
    identity,
    admin: isSuper || me?.permission === 'admin',
    run,
    open: setModal,
    busy,
  };
  const page = location.pathname.split('/')[1];
  const selectedEvent =
    page === 'eventos'
      ? data.events.find(
          (e) => e.id === location.pathname.split('/')[2] && e.ministry_id === ministry.id,
        )
      : undefined;
  const menuItems = isSuper
    ? [...nav, { to: '/gestao', label: 'Gestão global', icon: ShieldCheck }]
    : nav;
  const pageTitle =
    menuItems.find((n) => n.to === location.pathname)?.label ??
    (page === 'eventos' ? 'Detalhes do evento' : 'Visão geral');
  return (
    <div className="app-shell">
      {mobileMenu && <div className="sidebar-backdrop" onClick={() => setMobileMenu(false)} />}
      <aside className={`sidebar ${mobileMenu ? 'is-open' : ''}`}>
        <div className="sidebar-top">
          <Brand light />
          <button
            className="icon-button mobile-close"
            aria-label="Fechar menu"
            onClick={() => setMobileMenu(false)}
          >
            <X />
          </button>
        </div>
        <div className="ministry-switch">
          <button
            className="ministry-button"
            onClick={() => setSwitcher(!switcher)}
            aria-expanded={switcher}
          >
            <span className="ministry-symbol">
              <Music2 size={20} />
            </span>
            <span>
              <small>SEU MINISTÉRIO</small>
              <strong>{ministry.name}</strong>
            </span>
            <ChevronDown size={16} />
          </button>
          {switcher && (
            <div className="switcher-menu">
              {data.ministries.map((m) => (
                <button key={m.id} onClick={() => selectMinistry(m.id)}>
                  {m.name}
                  {m.id === ministry.id && <Check size={16} />}
                </button>
              ))}
              {isSuper && (
                <button
                  onClick={() => {
                    setSwitcher(false);
                    navigate('/gestao');
                  }}
                >
                  <Plus size={16} />
                  Gerenciar ministérios
                </button>
              )}
            </div>
          )}
        </div>
        <span className="nav-caption">ESPAÇO DA EQUIPE</span>
        <nav className="main-nav">
          {menuItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                isActive || (to === '/agenda' && page === 'eventos') ? 'active' : ''
              }
            >
              <Icon size={19} />
              <span>{label}</span>
              {to === '/agenda' && (
                <span className="nav-count">
                  {
                    data.events.filter(
                      (e) => e.ministry_id === ministry.id && Date.parse(e.ends_at) >= Date.now(),
                    ).length
                  }
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <InstallApp sidebar />
          <div className="profile">
            <Avatar name={profileName} />
            <span>
              <strong>{profileName}</strong>
              <small>{isSuper ? 'Super Usuário' : ctx.admin ? 'Administrador' : 'Membro'}</small>
            </span>
            <button
              className="icon-button"
              aria-label="Sair da conta"
              title="Sair da conta"
              onClick={signOut}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-toggle"
              aria-label="Abrir menu"
              onClick={() => setMobileMenu(true)}
            >
              <Menu size={22} />
            </button>
            <span>Seu espaço</span>
            <ChevronRight size={13} />
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-right">
            {demoSelector}
            <span className="today-label">
              {dateLabel(new Date().toISOString(), {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
            <Avatar name={identity.name} small />
          </div>
        </header>
        <main className="main-content">
          {page === 'gestao' ? (
            isSuper ? (
              <GlobalAdmin data={data} run={run} busy={busy} selectMinistry={selectMinistry} />
            ) : (
              <Empty
                title="Acesso restrito"
                description="Esta área é exclusiva para Super Usuários."
              />
            )
          ) : page === 'agenda' ? (
            <Agenda ctx={ctx} />
          ) : page === 'equipe' ? (
            <Team ctx={ctx} />
          ) : page === 'repertorio' ? (
            <Repertoire ctx={ctx} />
          ) : page === 'disponibilidade' ? (
            <AvailabilityPage ctx={ctx} />
          ) : page === 'configuracoes' ? (
            <SettingsPage ctx={ctx} demo={demo} />
          ) : page === 'eventos' ? (
            selectedEvent ? (
              <EventDetails ctx={ctx} event={selectedEvent} />
            ) : (
              <Empty
                title="Evento não encontrado"
                description="Ele pode ter sido removido ou pertencer a outro ministério."
                action={
                  <NavLink className="button primary" to="/agenda">
                    Voltar à agenda
                  </NavLink>
                }
              />
            )
          ) : (
            <Dashboard ctx={ctx} profileName={profileName} />
          )}
          <footer className="page-footer">
            <span>Feito para quem serve com o coração.</span>
            <span>
              PraiseUp <Leaf size={12} />
            </span>
          </footer>
        </main>
        <nav className="bottom-nav">
          {nav.slice(0, 4).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon size={20} />
              <span>{label === 'Visão geral' ? 'Início' : label}</span>
            </NavLink>
          ))}
          <button onClick={() => setMobileMenu(true)}>
            <Menu size={20} />
            <span>Mais</span>
          </button>
        </nav>
      </div>
      {modal && (
        <Editor
          key={`${modal.kind}-${modal.event?.id ?? modal.member?.id ?? modal.song?.id ?? ''}`}
          modal={modal}
          ctx={ctx}
          close={() => setModal(null)}
        />
      )}
      {toast && <Toast toast={toast} close={() => setToast(null)} />}
    </div>
  );
}

function DemoProfile({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <select
      className="demo-profile"
      aria-label="Perfil de demonstração"
      title="Modo demonstração: trocar perfil"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {demoProfiles.map((profile) => (
        <option key={profile.id} value={profile.id}>
          {profile.label}
        </option>
      ))}
    </select>
  );
}

function GlobalAdmin({
  data,
  run,
  busy,
  selectMinistry,
}: {
  data: Data;
  run: Run;
  busy: boolean;
  selectMinistry: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Ministry | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [revoking, setRevoking] = useState<Data['super_users'][number] | null>(null);
  const [renaming, setRenaming] = useState<Data['super_users'][number] | null>(null);
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState('');
  if (!data.is_super_user) return null;
  const ministries = data.ministries.filter((m) =>
    m.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  return (
    <>
      <PageHeading
        eyebrow="ACESSO EXCLUSIVO · SUPER USUÁRIO"
        title="Gestão global"
        description="Gerencie todos os ministérios e as permissões globais do aplicativo."
      >
        <button className="button primary" onClick={() => setCreating(true)}>
          <Plus size={18} />
          Criar ministério
        </button>
      </PageHeading>
      <div className="privacy-notice">
        <ShieldCheck size={21} />
        <p>
          Seu acesso é global, mesmo sem vínculo com os ministérios. As regras de integridade e os
          bloqueios de conflito de horário continuam valendo.
        </p>
      </div>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar ministério…" />
        <span className="muted">{ministries.length} ministérios</span>
      </div>
      <div className="members-grid">
        {ministries.map((ministry) => (
          <article key={ministry.id} className="member-card ministry-management-card">
            <h3>{ministry.name}</h3>
            <p>{ministry.description || 'Sem descrição.'}</p>
            <p>
              {data.members.filter((m) => m.ministry_id === ministry.id).length} membros ·{' '}
              {data.events.filter((e) => e.ministry_id === ministry.id).length} eventos
            </p>
            <div className="member-footer">
              <button className="button outlined" onClick={() => selectMinistry(ministry.id)}>
                Acessar <ArrowRight size={16} />
              </button>
              <button
                className="icon-button danger"
                aria-label={`Excluir ministério ${ministry.name}`}
                onClick={() => {
                  setDeleting(ministry);
                  setConfirmation('');
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!ministries.length && (
        <Empty
          title="Nenhum ministério encontrado"
          description="Crie um ministério ou ajuste sua busca."
        />
      )}
      <section className="panel global-users-panel">
        <div className="section-heading">
          <h2>
            Super Usuários <span className="count">{data.super_users.length}</span>
          </h2>
          <ShieldCheck size={20} />
        </div>
        <p className="muted">
          Somente Super Usuários podem conceder ou remover este acesso. A conta precisa existir e
          ter o e-mail confirmado; peça à pessoa que entre no aplicativo antes de adicioná-la.
        </p>
        <form
          className="grant-super-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await run(
                { type: 'grantSuper', email: email.trim().toLowerCase() },
                'Permissão de Super Usuário concedida.',
              )
            )
              setEmail('');
          }}
        >
          <Field label="E-mail do novo Super Usuário">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="pessoa@exemplo.com"
              autoComplete="email"
            />
          </Field>
          <button className="button primary" disabled={busy}>
            <Plus size={17} />
            Adicionar Super Usuário
          </button>
        </form>
        <div className="assignment-list">
          {data.super_users.map((user) => (
            <div className="assignment-row" key={user.user_id}>
              <Avatar name={user.name} />
              <div className="grow">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </div>
              <button
                className="icon-button"
                aria-label={`Renomear Super Usuário ${user.email}`}
                title="Renomear Super Usuário"
                disabled={busy}
                onClick={() => setRenaming(user)}
              >
                <Pencil size={18} />
              </button>
              <button
                className="icon-button danger"
                aria-label={`Remover acesso de ${user.email}`}
                title={
                  data.super_users.length === 1
                    ? 'O último Super Usuário não pode ser removido.'
                    : 'Remover permissão global'
                }
                disabled={busy || data.super_users.length === 1}
                onClick={() => setRevoking(user)}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
        </div>
        {data.super_users.length === 1 && (
          <p className="privacy-note">
            <ShieldCheck size={16} />O último Super Usuário não pode perder sua permissão.
          </p>
        )}
      </section>
      {renaming && (
        <Modal title="Renomear Super Usuário" close={() => setRenaming(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              if (
                await run(
                  {
                    type: 'renameSuper',
                    user_id: renaming.user_id,
                    name: String(form.get('name') ?? '').trim(),
                  },
                  'Nome do Super Usuário atualizado.',
                )
              )
                setRenaming(null);
            }}
          >
            <Field label="Nome do Super Usuário" hint={renaming.email}>
              <input
                name="name"
                defaultValue={renaming.name}
                required
                minLength={2}
                maxLength={200}
              />
            </Field>
            <div className="modal-actions">
              <button type="button" className="button outlined" onClick={() => setRenaming(null)}>
                Cancelar
              </button>
              <button className="button primary" disabled={busy}>
                Salvar
              </button>
            </div>
          </form>
        </Modal>
      )}
      {creating && (
        <Modal title="Criar ministério" close={() => setCreating(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const value = (key: string) => String(f.get(key) ?? '').trim();
              const ministry: Ministry = {
                id: randomUUID(),
                name: value('name'),
                description: value('description'),
                self_availability: true,
              };
              if (
                await run(
                  {
                    type: 'ministry',
                    ministry,
                    admin_name: value('admin_name'),
                    admin_email: value('admin_email').toLowerCase(),
                  },
                  'Ministério criado e administrador vinculado.',
                )
              )
                setCreating(false);
            }}
          >
            <Field label="Nome do ministério">
              <input
                name="name"
                required
                minLength={2}
                maxLength={200}
                placeholder="Ex.: Louvor • Igreja Esperança"
              />
            </Field>
            <Field label="Descrição">
              <textarea name="description" rows={2} maxLength={1000} />
            </Field>
            <div className="notice">
              Indique o administrador inicial. O vínculo será criado sem aceite. Se ainda não tiver
              conta, ele poderá se cadastrar pelo login usando o e-mail informado.
            </div>
            <Field label="Nome do administrador">
              <input name="admin_name" required minLength={2} maxLength={200} />
            </Field>
            <Field label="E-mail do administrador">
              <input name="admin_email" type="email" required />
            </Field>
            <div className="modal-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setCreating(false)}
              >
                Cancelar
              </button>
              <button className="button primary" disabled={busy}>
                <Check size={17} />
                Criar ministério
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal title="Excluir ministério?" close={() => setDeleting(null)}>
          <p className="notice">
            Esta ação é permanente. Membros, funções, músicas, eventos, escalas e indisponibilidades
            deste ministério serão removidos. As contas dos usuários e os demais ministérios serão
            preservados.
          </p>
          <p className="muted">
            Para confirmar, digite: <strong>{deleting.name}</strong>
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run(
                  { type: 'deleteMinistry', id: deleting.id, confirmation },
                  'Ministério e seus dados excluídos.',
                )
              )
                setDeleting(null);
            }}
          >
            <Field label="Nome do ministério para confirmar">
              <input
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                required
                autoComplete="off"
              />
            </Field>
            <div className="modal-actions">
              <button
                className="button outlined"
                type="button"
                disabled={busy}
                onClick={() => setDeleting(null)}
              >
                Cancelar
              </button>
              <button
                className="button danger-button"
                disabled={busy || confirmation !== deleting.name}
              >
                Excluir definitivamente
              </button>
            </div>
          </form>
        </Modal>
      )}
      {revoking && (
        <Modal title="Remover permissão de Super Usuário?" close={() => setRevoking(null)}>
          <p className="muted">
            {revoking.email} perderá o acesso global e continuará com os vínculos e permissões que
            já possui em cada ministério. A conta não será apagada.
          </p>
          <div className="modal-actions">
            <button className="button outlined" disabled={busy} onClick={() => setRevoking(null)}>
              Cancelar
            </button>
            <button
              className="button danger-button"
              disabled={busy}
              onClick={async () => {
                if (
                  await run(
                    { type: 'revokeSuper', user_id: revoking.user_id },
                    'Permissão global removida.',
                  )
                )
                  setRevoking(null);
              }}
            >
              Remover permissão
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Toast({
  toast,
  close,
}: {
  toast: { message: string; error: boolean };
  close: () => void;
}) {
  return (
    <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}>
      {toast.error ? <CircleHelp size={20} /> : <CheckCheck size={20} />}
      <span>{toast.message}</span>
      <button className="icon-button" aria-label="Fechar aviso" onClick={close}>
        <X size={17} />
      </button>
    </div>
  );
}
function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}

function Dashboard({ ctx, profileName }: { ctx: Context; profileName: string }) {
  const { data, ministry, identity } = ctx;
  const events = data.events
    .filter((e) => e.ministry_id === ministry.id && Date.parse(e.ends_at) >= Date.now())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const pending = data.assignments.filter(
    (a) =>
      a.ministry_id === ministry.id &&
      a.user_id === identity.id &&
      a.status === 'pending' &&
      events.some((e) => e.id === a.event_id),
  );
  const next = events[0];
  return (
    <>
      <PageHeading
        eyebrow="CADA VOZ IMPORTA. CADA ENCONTRO TAMBÉM."
        title={`Olá, ${profileName.split(' ')[0]} 👋`}
        description="Tudo em harmonia para o próximo encontro."
      >
        {ctx.admin && (
          <button className="button primary" onClick={() => ctx.open({ kind: 'event' })}>
            <Plus size={18} />
            Novo evento
          </button>
        )}
      </PageHeading>
      <div className="stats-grid">
        {[
          {
            label: 'Próximos eventos',
            value: events.length,
            note: 'Encontros para preparar',
            icon: CalendarDays,
            color: 'green',
          },
          {
            label: 'Membros na equipe',
            value: data.members.filter((m) => m.ministry_id === ministry.id).length,
            note: 'Talentos que se complementam',
            icon: Users,
            color: 'purple',
          },
          {
            label: 'Músicas no repertório',
            value: data.songs.filter((s) => s.ministry_id === ministry.id).length,
            note: 'Uma só voz, muitas canções',
            icon: Music2,
            color: 'orange',
          },
          {
            label: 'Suas confirmações',
            value: pending.length,
            note: pending.length ? 'A equipe espera por você' : 'Tudo certo por aqui',
            icon: CheckCheck,
            color: 'blue',
          },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <div>
              <span className="stat-label">{s.label}</span>
              <strong>{String(s.value).padStart(2, '0')}</strong>
              <small>{s.note}</small>
            </div>
            <span className={`stat-icon ${s.color}`}>
              <s.icon size={21} />
            </span>
          </div>
        ))}
      </div>
      {pending.length > 0 && (
        <div className="confirmation-banner">
          <span className="confirmation-icon">
            <Clock3 size={21} />
          </span>
          <div>
            <strong>Sua presença faz a diferença</strong>
            <p>
              Você tem {pending.length}{' '}
              {pending.length === 1
                ? 'escala aguardando confirmação'
                : 'escalas aguardando confirmação'}
              .
            </p>
          </div>
          <NavLink className="button outlined" to={`/eventos/${pending[0].event_id}`}>
            Ver minha escala <ArrowRight size={16} />
          </NavLink>
        </div>
      )}
      <div className="dashboard-columns">
        <section>
          <div className="section-heading">
            <h2>
              Próximos encontros <span className="count">{events.length}</span>
            </h2>
            <NavLink to="/agenda">
              Ver agenda <ArrowRight size={15} />
            </NavLink>
          </div>
          <div className="event-list">
            {events.slice(0, 3).map((e) => (
              <EventCard event={e} ctx={ctx} key={e.id} />
            ))}
            {!events.length && (
              <Empty
                title="Vamos marcar um encontro?"
                description="Seus próximos eventos aparecerão aqui."
              />
            )}
          </div>
        </section>
        <section className="next-setlist">
          <div className="section-heading">
            <h2>No próximo encontro</h2>
            <Music2 size={18} />
          </div>
          <div className="setlist-panel">
            <span className="eyebrow">PREPARE O CORAÇÃO E O REPERTÓRIO</span>
            <h3>{next?.title ?? 'Uma nova canção'}</h3>
            <p>
              {next
                ? `${dateLabel(next.starts_at)} · ${timeLabel(next.starts_at)}`
                : 'Escolha as músicas do próximo evento.'}
            </p>
            <div className="mini-setlist">
              {next?.song_ids.map((id, i) => {
                const song = data.songs.find((s) => s.id === id);
                return (
                  song && (
                    <div key={id}>
                      <span className="track-number">{String(i + 1).padStart(2, '0')}</span>
                      <span>
                        <strong>{song.title}</strong>
                        <small>{song.artist || 'Artista não informado'}</small>
                      </span>
                      <span className="key-badge">{song.musical_key || '—'}</span>
                    </div>
                  )
                );
              })}
              {!next?.song_ids.length && <p className="muted">Nenhuma música selecionada ainda.</p>}
            </div>
            <NavLink
              to={next ? `/eventos/${next.id}` : '/repertorio'}
              className="button full outlined"
            >
              Ver repertório completo <ArrowRight size={15} />
            </NavLink>
          </div>
        </section>
      </div>
    </>
  );
}

function EventCard({
  event,
  ctx,
  showWeekday = false,
}: {
  event: Event;
  ctx: Context;
  showWeekday?: boolean;
}) {
  const assignments = ctx.data.assignments.filter((a) => a.event_id === event.id);
  const confirmed = assignments.filter((a) => a.status === 'confirmed').length;
  const own = assignments.find((a) => a.user_id === ctx.identity.id);
  return (
    <NavLink to={`/eventos/${event.id}`} className="event-card">
      <div className={`event-date${showWeekday ? ' with-weekday' : ''}`}>
        <span>{dateLabel(event.starts_at, { month: 'short' }).replace('.', '')}</span>
        <strong>{dateLabel(event.starts_at, { day: '2-digit' })}</strong>
        {showWeekday && (
          <span className="event-weekday">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(event.starts_at).getDay()]}
          </span>
        )}
      </div>
      <div className="event-card-body">
        <div className="event-card-heading">
          <h3>{event.title}</h3>
          {event.series_id && <span className="recurrence-tag">Recorrente</span>}
        </div>
        <p>
          <span>
            <Clock3 size={13} />
            {timeLabel(event.starts_at)} – {timeLabel(event.ends_at)}
          </span>
          <span>
            <Music2 size={13} />
            {event.song_ids.length} músicas
          </span>
        </p>
        <div className="event-card-bottom">
          <div className="avatar-stack">
            {assignments.slice(0, 4).map((a, i) => (
              <Avatar
                key={a.id}
                name={ctx.data.members.find((m) => m.id === a.member_id)?.name ?? '?'}
                index={i}
                small
              />
            ))}
            {assignments.length > 4 && (
              <span className="avatar small more">+{assignments.length - 4}</span>
            )}
            <small>
              {assignments.length
                ? `${confirmed}/${assignments.length} confirmados`
                : 'Escala em preparação'}
            </small>
          </div>
          {own && <Badge status={own.status} />}
        </div>
      </div>
      <ChevronRight className="event-arrow" size={18} />
    </NavLink>
  );
}

function Agenda({ ctx }: { ctx: Context }) {
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [month, setMonth] = useState(() => new Date());
  const [filter, setFilter] = useState('upcoming');
  const [search, setSearch] = useState('');
  const all = ctx.data.events
    .filter(
      (e) =>
        e.ministry_id === ctx.ministry.id &&
        e.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    )
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const events = all.filter(
    (e) =>
      filter === 'all' ||
      (filter === 'mine'
        ? ctx.data.assignments.some((a) => a.event_id === e.id && a.user_id === ctx.identity.id)
        : Date.parse(e.ends_at) >= Date.now()),
  );
  const startDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return (
    <>
      <PageHeading
        eyebrow="TEMPO DE ESTAR JUNTOS"
        title="Agenda da equipe"
        description="Cada encontro, um novo momento para servir."
      >
        {ctx.admin && (
          <button className="button primary" onClick={() => ctx.open({ kind: 'event' })}>
            <Plus size={18} />
            Novo evento
          </button>
        )}
      </PageHeading>
      <div className="toolbar">
        <div className="tabs">
          <button
            className={filter === 'upcoming' ? 'active' : ''}
            onClick={() => setFilter('upcoming')}
          >
            Próximos
          </button>
          <button className={filter === 'mine' ? 'active' : ''} onClick={() => setFilter('mine')}>
            Minhas escalas
          </button>
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
            Todos
          </button>
        </div>
        <div className="toolbar-right">
          <SearchBox value={search} onChange={setSearch} placeholder="Buscar evento…" />
          <button
            className="icon-button bordered"
            title={view === 'list' ? 'Ver calendário' : 'Ver lista'}
            aria-label={view === 'list' ? 'Ver calendário' : 'Ver lista'}
            onClick={() => setView(view === 'list' ? 'calendar' : 'list')}
          >
            <CalendarDays size={19} />
          </button>
        </div>
      </div>
      {view === 'list' ? (
        <div className="event-list wide-list">
          {events.map((e) => (
            <EventCard key={e.id} event={e} ctx={ctx} showWeekday />
          ))}
          {!events.length && (
            <Empty
              title="A agenda está livre por aqui"
              description="Nenhum evento encontrado com estes filtros."
            />
          )}
        </div>
      ) : (
        <section className="calendar-panel">
          <div className="section-heading">
            <h2>{month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h2>
            <div className="inline-actions">
              <button
                className="icon-button bordered"
                aria-label="Mês anterior"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              >
                <ChevronLeft size={18} />
              </button>
              <button className="button ghost" onClick={() => setMonth(new Date())}>
                Hoje
              </button>
              <button
                className="icon-button bordered"
                aria-label="Próximo mês"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <div className="calendar-grid">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
              <span className="weekday" key={d}>
                {d}
              </span>
            ))}
            {Array.from({ length: startDay }, (_, i) => (
              <div className="calendar-day blank" key={`blank-${i}`} />
            ))}
            {Array.from({ length: dayCount }, (_, i) => {
              const day = new Date(month.getFullYear(), month.getMonth(), i + 1);
              return (
                <div
                  className={`calendar-day ${day.toDateString() === new Date().toDateString() ? 'is-today' : ''}`}
                  key={i}
                >
                  <strong>{i + 1}</strong>
                  {events
                    .filter((e) => new Date(e.starts_at).toDateString() === day.toDateString())
                    .map((e) => (
                      <NavLink key={e.id} to={`/eventos/${e.id}`}>
                        <time>{timeLabel(e.starts_at)}</time>
                        <span>{e.title}</span>
                      </NavLink>
                    ))}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

function EventDetails({ ctx, event }: { ctx: Context; event: Event }) {
  const navigate = useNavigate();
  const assignments = ctx.data.assignments.filter((a) => a.event_id === event.id);
  const pendingRoles = (event.role_ids ?? [])
    .filter((id) => !assignments.some((a) => a.role_id === id))
    .map((id) => ctx.data.roles.find((r) => r.id === id))
    .filter((role) => role !== undefined);
  const own = assignments.find((a) => a.user_id === ctx.identity.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <>
      <NavLink className="back-link" to="/agenda">
        <ArrowLeft size={16} />
        Voltar à agenda
      </NavLink>
      <PageHeading
        eyebrow={dateLabel(event.starts_at, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        title={event.title}
        description={`${timeLabel(event.starts_at)} – ${timeLabel(event.ends_at)} · ${ctx.ministry.name}`}
      >
        {ctx.admin && (
          <>
            <button className="button outlined" onClick={() => ctx.open({ kind: 'event', event })}>
              Editar evento
            </button>
            <button
              className="icon-button bordered danger"
              aria-label="Excluir evento"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={18} />
            </button>
          </>
        )}
      </PageHeading>
      {own && (
        <div className="attendance-panel">
          <div>
            <span className="eyebrow">SUA PARTICIPAÇÃO</span>
            <h3>Podemos contar com você?</h3>
            <p>
              {ctx.data.roles.find((r) => r.id === own.role_id)?.name} ·{' '}
              <Badge status={own.status} />
            </p>
          </div>
          <div className="inline-actions">
            <button
              className="button outlined"
              disabled={ctx.busy || own.status === 'declined'}
              onClick={() =>
                ctx.run(
                  { type: 'attendance', id: own.id, status: 'declined' },
                  'Resposta registrada. Avise o administrador para organizar a substituição.',
                )
              }
            >
              Não poderei ir
            </button>
            <button
              className="button primary"
              disabled={ctx.busy || own.status === 'confirmed'}
              onClick={() =>
                ctx.run(
                  { type: 'attendance', id: own.id, status: 'confirmed' },
                  'Presença confirmada. A equipe conta com você!',
                )
              }
            >
              <Check size={17} />
              Confirmar presença
            </button>
          </div>
        </div>
      )}
      <div className="details-columns">
        <section className="panel">
          <div className="section-heading">
            <h2>
              Escala da equipe <span className="count">{assignments.length}</span>
            </h2>
            {ctx.admin && (
              <button className="button ghost" onClick={() => ctx.open({ kind: 'assign', event })}>
                <Plus size={16} />
                Escalar
              </button>
            )}
          </div>
          <div className="assignment-list">
            {assignments.map((a, i) => {
              const member = ctx.data.members.find((m) => m.id === a.member_id);
              return (
                <div className="assignment-row" key={a.id}>
                  <Avatar name={member?.name ?? 'Membro'} index={i} />
                  <div className="grow">
                    <strong>{member?.name}</strong>
                    <small>{ctx.data.roles.find((r) => r.id === a.role_id)?.name}</small>
                  </div>
                  {ctx.data.is_super_user ? (
                    <select
                      className="attendance-select"
                      aria-label={`Presença de ${member?.name ?? 'membro'}`}
                      value={a.status}
                      disabled={ctx.busy}
                      onChange={(e) =>
                        ctx.run(
                          { type: 'attendance', id: a.id, status: e.target.value as Attendance },
                          'Presença atualizada pelo Super Usuário.',
                        )
                      }
                    >
                      {Object.entries(statusLabels).map(([status, label]) => (
                        <option key={status} value={status}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge status={a.status} />
                  )}
                  {ctx.admin && (
                    <button
                      className="icon-button"
                      aria-label={`Remover ${member?.name} da escala`}
                      disabled={ctx.busy}
                      onClick={() =>
                        ctx.run({ type: 'unassign', id: a.id }, 'Membro removido da escala.')
                      }
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
            {pendingRoles.map((role) => (
              <div className="assignment-row pending-role" key={role.id}>
                <Guitar size={24} />
                <div className="grow">
                  <strong>{role.name}</strong>
                  <small>Aguardando membro</small>
                </div>
                <span className="badge pending">Pendente</span>
                {ctx.admin && (
                  <button
                    className="button outlined"
                    aria-label={`Escalar ${role.name}`}
                    disabled={ctx.busy}
                    onClick={() => ctx.open({ kind: 'assign', event, roleId: role.id })}
                  >
                    Escalar
                  </button>
                )}
              </div>
            ))}
            {!assignments.length && !pendingRoles.length && (
              <Empty
                title="Vamos reunir a equipe?"
                description="Adicione os membros por função para montar esta escala."
              />
            )}
          </div>
          {ctx.admin && (
            <button
              className="button outlined full"
              onClick={() => ctx.open({ kind: 'eventRole', event })}
            >
              <Plus size={16} />
              Adicionar função ao evento
            </button>
          )}
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>
              Repertório <span className="count">{event.song_ids.length}</span>
            </h2>
            <Music2 size={19} />
          </div>
          <div className="mini-setlist detail-setlist">
            {event.song_ids.map((id, i) => {
              const song = ctx.data.songs.find((s) => s.id === id);
              return (
                song && (
                  <div key={id}>
                    <span className="track-number">{String(i + 1).padStart(2, '0')}</span>
                    <span className="grow">
                      <strong>{song.title}</strong>
                      <small>{song.artist}</small>
                    </span>
                    <span className="key-badge">{song.musical_key || '—'}</span>
                    {safeUrl(song.url) && (
                      <a
                        className="icon-button"
                        href={song.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Ouvir ${song.title}`}
                      >
                        <ExternalLink size={16} />
                      </a>
                    )}
                  </div>
                )
              );
            })}
            {!event.song_ids.length && <p className="muted">Nenhuma música selecionada.</p>}
          </div>
        </section>
      </div>
      <section className="panel notes-panel">
        <div className="section-heading">
          <h2>Observações</h2>
        </div>
        <p>{event.notes || 'Nenhuma observação para este encontro.'}</p>
        {event.series_id && (
          <small className="muted">
            Este evento faz parte de uma série recorrente. As edições se aplicam somente a esta
            ocorrência.
          </small>
        )}
      </section>
      {confirmDelete && (
        <Modal title="Excluir evento?" close={() => setConfirmDelete(false)}>
          <p className="muted">
            A escala deste evento também será removida. Esta ação não pode ser desfeita.
          </p>
          <div className="modal-actions">
            <button className="button outlined" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </button>
            {event.series_id && (
              <button
                className="button danger-button"
                disabled={ctx.busy}
                onClick={async () => {
                  if (
                    await ctx.run(
                      { type: 'deleteEvent', id: event.id, series: true },
                      'Série excluída.',
                    )
                  )
                    navigate('/agenda');
                }}
              >
                Excluir toda a série
              </button>
            )}
            <button
              className="button danger-button"
              disabled={ctx.busy}
              onClick={async () => {
                if (
                  await ctx.run(
                    { type: 'deleteEvent', id: event.id, series: false },
                    'Evento excluído.',
                  )
                )
                  navigate('/agenda');
              }}
            >
              Excluir {event.series_id ? 'esta ocorrência' : 'evento'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Team({ ctx }: { ctx: Context }) {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const roles = ctx.data.roles.filter((r) => r.ministry_id === ctx.ministry.id);
  const members = ctx.data.members.filter(
    (m) =>
      m.ministry_id === ctx.ministry.id &&
      `${m.name} ${m.email}`.toLowerCase().includes(search.toLowerCase()) &&
      (role === 'all' || m.role_ids.includes(role)),
  );
  return (
    <>
      <PageHeading
        eyebrow="DIFERENTES DONS, UM SÓ PROPÓSITO"
        title="Nossa equipe"
        description="Pessoas que fazem cada encontro acontecer."
      >
        {ctx.admin && (
          <>
            <button className="button outlined" onClick={() => ctx.open({ kind: 'role' })}>
              <Guitar size={17} />
              Nova função
            </button>
            <button className="button primary" onClick={() => ctx.open({ kind: 'member' })}>
              <Plus size={18} />
              Convidar membro
            </button>
          </>
        )}
      </PageHeading>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por nome ou e-mail…" />
        <select
          aria-label="Filtrar por função"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="all">Todas as funções</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <ul className="members-list" aria-label="Membros da equipe">
        {members.map((m, i) => (
          <li className="member-row" key={m.id}>
            <Avatar name={m.name} index={i} />
            <div className="member-info">
              <div className="member-name">
                <h3>
                  {m.name}
                  {m.user_id === ctx.identity.id && <small> (você)</small>}
                </h3>
                {ctx.admin && m.permission === 'admin' && (
                  <span className="admin-tag">
                    <ShieldCheck size={12} />
                    Admin
                  </span>
                )}
              </div>
              <p>{m.email}</p>
            </div>
            <div className="role-tags">
              {m.role_ids.map((id) => (
                <span key={id}>{roles.find((r) => r.id === id)?.name}</span>
              ))}
              {!m.role_ids.length && <span className="muted">Sem função atribuída</span>}
            </div>
            <div className="member-actions">
              <span className={`member-status ${m.user_id ? 'joined' : ''}`}>
                <i />
                {m.user_id ? 'Conta vinculada' : 'Aguardando cadastro'}
              </span>
              {ctx.admin && (
                <button
                  className="icon-button"
                  aria-label="Editar membro"
                  title="Editar membro"
                  onClick={() => ctx.open({ kind: 'member', member: m })}
                >
                  <Pencil size={17} />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!members.length && (
        <Empty
          title="Nenhum membro encontrado"
          description="Altere os filtros ou convide alguém para a equipe."
        />
      )}
      <section className="panel roles-panel">
        <div className="section-heading">
          <h2>Funções do ministério</h2>
          <Guitar size={19} />
        </div>
        <div className="role-tags">
          {roles.map((r) => (
            <span key={r.id}>{r.name}</span>
          ))}
          {!roles.length && <p className="muted">Cadastre as funções musicais da sua equipe.</p>}
        </div>
      </section>
    </>
  );
}
function safeUrl(url: string) {
  try {
    const parsed = new URL(url);
    return ['https:', 'http:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}
function Repertoire({ ctx }: { ctx: Context }) {
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<Song | null>(null);
  const songs = ctx.data.songs
    .filter(
      (s) =>
        s.ministry_id === ctx.ministry.id &&
        `${s.title} ${s.artist}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <>
      <PageHeading
        eyebrow="CANÇÕES QUE NOS CONECTAM"
        title="Nosso repertório"
        description="As músicas que acompanham a jornada da equipe."
      >
        {ctx.admin && (
          <button className="button primary" onClick={() => ctx.open({ kind: 'song' })}>
            <Plus size={18} />
            Adicionar música
          </button>
        )}
      </PageHeading>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar música ou artista…" />
        <span className="muted">{songs.length} músicas</span>
      </div>
      <div className="songs-table">
        <div className="song-table-header">
          <span>MÚSICA / ARTISTA</span>
          <span>TOM</span>
          <span>AÇÕES</span>
        </div>
        {songs.map((s, i) => (
          <div className="song-row" key={s.id}>
            <div className="song-name">
              <span className={`song-icon tone-${i % 5}`}>
                <Music2 size={19} />
              </span>
              <div>
                <strong>{s.title}</strong>
                <small>{s.artist || 'Artista não informado'}</small>
              </div>
            </div>
            <span className="key-badge">{s.musical_key || '—'}</span>
            <div className="inline-actions">
              {safeUrl(s.url) && (
                <a
                  className="icon-button"
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Abrir referência de ${s.title}`}
                >
                  <ExternalLink size={17} />
                </a>
              )}
              {ctx.admin && (
                <>
                  <button
                    className="text-button"
                    onClick={() => ctx.open({ kind: 'song', song: s })}
                  >
                    Editar
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Excluir ${s.title}`}
                    onClick={() => setDeleting(s)}
                  >
                    <Trash2 size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {!songs.length && (
          <Empty
            title="Toda equipe tem sua trilha"
            description="Adicione as primeiras músicas ao repertório do ministério."
          />
        )}
      </div>
      {deleting && (
        <Modal title="Excluir música?" close={() => setDeleting(null)}>
          <p>“{deleting.title}” será removida do repertório e dos eventos.</p>
          <div className="modal-actions">
            <button className="button outlined" onClick={() => setDeleting(null)}>
              Cancelar
            </button>
            <button
              className="button danger-button"
              disabled={ctx.busy}
              onClick={async () => {
                if (await ctx.run({ type: 'deleteSong', id: deleting.id }, 'Música excluída.'))
                  setDeleting(null);
              }}
            >
              Excluir música
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function AvailabilityPage({ ctx }: { ctx: Context }) {
  const [onlyMine, setOnlyMine] = useState(!ctx.admin);
  const [deleting, setDeleting] = useState<string | null>(null);
  const entries = ctx.data.availability
    .filter(
      (a) =>
        a.ministry_id === ctx.ministry.id &&
        ((ctx.admin && !onlyMine) || a.member_id === ctx.me?.id),
    )
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const allowed = ctx.admin || ctx.ministry.self_availability;
  return (
    <>
      <PageHeading
        eyebrow="CUIDAR DA AGENDA TAMBÉM É CUIDAR DA EQUIPE"
        title="Indisponibilidades"
        description="Informe os períodos em que não será possível participar."
      >
        {allowed && (
          <button className="button primary" onClick={() => ctx.open({ kind: 'availability' })}>
            <Plus size={18} />
            Registrar período
          </button>
        )}
      </PageHeading>
      <div className="privacy-notice">
        <ShieldCheck size={21} />
        <p>
          <strong>Sua privacidade vem primeiro.</strong> Cada registro é visível apenas para o
          próprio membro e os administradores do ministério.
        </p>
      </div>
      {!allowed && (
        <div className="notice">
          Neste ministério, apenas administradores podem registrar ou remover suas
          indisponibilidades. Entre em contato com a liderança.
        </div>
      )}
      {ctx.admin && (
        <div className="toolbar">
          <div className="tabs">
            <button className={!onlyMine ? 'active' : ''} onClick={() => setOnlyMine(false)}>
              Toda a equipe
            </button>
            <button className={onlyMine ? 'active' : ''} onClick={() => setOnlyMine(true)}>
              Somente minhas
            </button>
          </div>
        </div>
      )}
      <div className="availability-list">
        {entries.map((a) => {
          const member = ctx.data.members.find((m) => m.id === a.member_id);
          const dayEnd = allDayEnd(a.starts_at, a.ends_at);
          return (
            <div className="availability-card" key={a.id}>
              <span className="availability-icon">
                <CalendarDays size={22} />
              </span>
              <div className="grow">
                <strong>{member?.name}</strong>
                <p>
                  {dayEnd ? (
                    <>
                      {dateLabel(a.starts_at)}
                      {dayEnd.getTime() !== new Date(a.starts_at).getTime() && (
                        <>
                          {' '}
                          <ArrowRight size={12} /> {dateLabel(dayEnd.toISOString())}
                        </>
                      )}
                      {' · Dia inteiro'}
                    </>
                  ) : (
                    <>
                      {dateLabel(a.starts_at)} às {timeLabel(a.starts_at)} <ArrowRight size={12} />{' '}
                      {dateLabel(a.ends_at)} às {timeLabel(a.ends_at)}
                    </>
                  )}
                </p>
                {a.reason && <small>{a.reason}</small>}
              </div>
              {allowed && (
                <button
                  className="icon-button"
                  aria-label="Remover indisponibilidade"
                  onClick={() => setDeleting(a.id)}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          );
        })}
        {!entries.length && (
          <Empty
            title="Nenhuma indisponibilidade registrada"
            description="Quando precisar reservar um período, registre aqui para ajudar a equipe a se organizar."
            action={
              allowed && (
                <button
                  className="button outlined"
                  onClick={() => ctx.open({ kind: 'availability' })}
                >
                  <Plus size={17} />
                  Registrar período
                </button>
              )
            }
          />
        )}
      </div>
      {deleting && (
        <Modal title="Remover indisponibilidade?" close={() => setDeleting(null)}>
          <p>O membro voltará a estar disponível para escalas neste período e neste ministério.</p>
          <div className="modal-actions">
            <button className="button outlined" onClick={() => setDeleting(null)}>
              Cancelar
            </button>
            <button
              className="button danger-button"
              disabled={ctx.busy}
              onClick={async () => {
                if (
                  await ctx.run(
                    { type: 'deleteAvailability', id: deleting },
                    'Indisponibilidade removida.',
                  )
                )
                  setDeleting(null);
              }}
            >
              Remover
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function SettingsPage({ ctx, demo }: { ctx: Context; demo: boolean }) {
  const [tab, setTab] = useState<'ministry' | 'account'>('account');
  const [selfAvailability, setSelfAvailability] = useState(ctx.ministry.self_availability);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSaved, setEmailSaved] = useState(false);
  useEffect(() => setSelfAvailability(ctx.ministry.self_availability), [ctx.ministry]);
  return (
    <>
      <PageHeading
        eyebrow="DO JEITO DA SUA EQUIPE"
        title="Configurações"
        description={
          ctx.admin
            ? 'Um espaço independente, com as regras do seu ministério.'
            : 'Gerencie o nome, o e-mail e a senha da sua conta.'
        }
      />
      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="Configurações">
          <button
            id="account-tab"
            role="tab"
            aria-selected={!ctx.admin || tab === 'account'}
            aria-controls="account-settings"
            className={!ctx.admin || tab === 'account' ? 'active' : ''}
            onClick={() => setTab('account')}
          >
            Conta
          </button>
          {ctx.admin && (
            <button
              id="ministry-tab"
              role="tab"
              aria-selected={tab === 'ministry'}
              aria-controls="ministry-settings"
              className={tab === 'ministry' ? 'active' : ''}
              onClick={() => setTab('ministry')}
            >
              Ministério
            </button>
          )}
        </div>
      </div>
      {(!ctx.admin || tab === 'account') && (
        <div id="account-settings" role="tabpanel" aria-labelledby="account-tab">
          {ctx.me && (
            <form
              className="panel settings-form"
              key={ctx.me.id}
              onSubmit={(e) => {
                e.preventDefault();
                void ctx.run(
                  {
                    type: 'ownName',
                    member_id: ctx.me!.id,
                    name: String(new FormData(e.currentTarget).get('name')),
                  },
                  'Nome atualizado com sucesso.',
                );
              }}
            >
              <div className="section-heading">
                <h2>Seu nome</h2>
              </div>
              <Field label="Seu nome" hint="Nome exibido neste ministério.">
                <input
                  name="name"
                  defaultValue={ctx.me.name}
                  required
                  minLength={2}
                  maxLength={200}
                />
              </Field>
              <button className="button primary" disabled={ctx.busy}>
                Salvar nome
              </button>
            </form>
          )}
          <form
            className="panel settings-form"
            key={ctx.identity.email}
            onSubmit={async (e) => {
              e.preventDefault();
              if (demo || emailBusy) return;
              const form = new FormData(e.currentTarget);
              setEmailBusy(true);
              setEmailError('');
              setEmailSaved(false);
              try {
                const email = emailSchema.parse(String(form.get('email')).trim().toLowerCase());
                const { error } = await supabase!.auth.updateUser({ email });
                if (error) throw error;
                setEmailSaved(true);
              } catch (error) {
                setEmailError(errorMessage(error));
              } finally {
                setEmailBusy(false);
              }
            }}
          >
            <div className="section-heading">
              <h2>E-mail da sua conta</h2>
            </div>
            <Field label="E-mail" hint="Endereço usado para entrar na sua conta.">
              <input
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={ctx.identity.email}
                required
                disabled={demo || emailBusy}
              />
            </Field>
            {emailError && (
              <p className="form-error" role="alert">
                {emailError}
              </p>
            )}
            {emailSaved && (
              <p className="notice" role="status">
                Solicitação enviada. Confira seus e-mails para confirmar a alteração.
              </p>
            )}
            {demo ? (
              <p className="muted">A alteração de e-mail não está disponível na demonstração.</p>
            ) : (
              <button className="button primary" disabled={emailBusy}>
                Salvar e-mail
              </button>
            )}
          </form>
          <section className="panel settings-form">
            <div className="section-heading">
              <h2>Senha da sua conta</h2>
              <ShieldCheck size={20} />
            </div>
            <p className="muted">
              Cadastre ou altere sua senha. Você também pode continuar entrando por link.
            </p>
            {passwordSaved && (
              <p className="notice" role="status">
                Senha salva com sucesso.
              </p>
            )}
            {demo ? (
              <p className="muted">A alteração de senha não está disponível na demonstração.</p>
            ) : (
              <PasswordForm onComplete={() => setPasswordSaved(true)} />
            )}
          </section>
        </div>
      )}
      {ctx.admin && tab === 'ministry' && (
        <div id="ministry-settings" role="tabpanel" aria-labelledby="ministry-tab">
          <form
            className="settings-form"
            key={ctx.ministry.id}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void ctx.run({
                type: 'settings',
                ministry: {
                  ...ctx.ministry,
                  name: String(f.get('name')).trim(),
                  description: String(f.get('description')).trim(),
                  self_availability: selfAvailability,
                },
              });
            }}
          >
            <section className="panel">
              <div className="section-heading">
                <h2>Sobre o ministério</h2>
                <Music2 size={20} />
              </div>
              <Field label="Nome do ministério">
                <input
                  name="name"
                  defaultValue={ctx.ministry.name}
                  minLength={2}
                  maxLength={200}
                  required
                  disabled={!ctx.admin}
                />
              </Field>
              <Field label="Descrição">
                <textarea
                  name="description"
                  defaultValue={ctx.ministry.description}
                  maxLength={1000}
                  rows={3}
                  disabled={!ctx.admin}
                />
              </Field>
            </section>
            <section className="panel">
              <div className="section-heading">
                <h2>Registro de indisponibilidades</h2>
                <ShieldCheck size={20} />
              </div>
              <p className="muted">
                Quem pode registrar e remover períodos de indisponibilidade neste ministério?
              </p>
              <label className={`radio-card ${selfAvailability ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="availability-policy"
                  checked={selfAvailability}
                  onChange={() => setSelfAvailability(true)}
                  disabled={!ctx.admin}
                />
                <span>
                  <strong>Membro e administradores</strong>
                  <small>
                    Cada membro cuida da própria agenda. Administradores também podem registrar por
                    ele.
                  </small>
                </span>
              </label>
              <label className={`radio-card ${!selfAvailability ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="availability-policy"
                  checked={!selfAvailability}
                  onChange={() => setSelfAvailability(false)}
                  disabled={!ctx.admin}
                />
                <span>
                  <strong>Somente administradores</strong>
                  <small>A liderança registra e remove os períodos informados pelos membros.</small>
                </span>
              </label>
              <div className="privacy-note">
                <ShieldCheck size={15} />A visualização permanece restrita ao próprio membro e aos
                administradores deste ministério.
              </div>
            </section>
            {ctx.admin ? (
              <button className="button primary" disabled={ctx.busy}>
                <Check size={17} />
                Salvar configurações
              </button>
            ) : (
              <p className="notice">Somente administradores podem alterar estas configurações.</p>
            )}
          </form>
        </div>
      )}
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id: string; 'aria-describedby'?: string }>, {
            id,
            'aria-describedby': hint ? `${id}-hint` : undefined,
          })
        : children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const titleId = 'dialog-title';
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab') {
        const focusable = ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener('keydown', keydown);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">PraiseUp · SUA EQUIPE EM SINTONIA</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button className="icon-button" aria-label="Fechar" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Editor({ modal, ctx, close }: { modal: ModalState; ctx: Context; close: () => void }) {
  const { kind, event, song, member } = modal;
  const [error, setError] = useState('');
  const [roleIds, setRoleIds] = useState(member?.role_ids ?? event?.role_ids ?? ([] as string[]));
  const [songIds, setSongIds] = useState(event?.song_ids ?? ([] as string[]));
  const [ministryIds, setMinistryIds] = useState([ctx.ministry.id]);
  const [targetMember, setTargetMember] = useState(
    ctx.me?.id ?? ctx.data.members.find((m) => m.ministry_id === ctx.ministry.id)?.id ?? '',
  );
  const [selectedRole, setSelectedRole] = useState(modal.roleId ?? '');
  const [memberSearch, setMemberSearch] = useState('');
  const [recurrence, setRecurrence] = useState('none');
  const [allDay, setAllDay] = useState(false);
  const roles = ctx.data.roles.filter((r) => r.ministry_id === ctx.ministry.id);
  const songs = ctx.data.songs.filter((s) => s.ministry_id === ctx.ministry.id);
  const members = ctx.data.members.filter((m) => m.ministry_id === ctx.ministry.id);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(18, 0, 0, 0);
  const end = new Date(tomorrow);
  end.setHours(20);
  const [availabilityStart, setAvailabilityStart] = useState(() => localInput(tomorrow));
  const [availabilityEnd, setAvailabilityEnd] = useState(() => localInput(end));
  const title = {
    event: event ? 'Editar evento' : 'Novo encontro',
    song: song ? 'Editar música' : 'Adicionar música',
    member: member ? 'Editar membro' : 'Convidar para a equipe',
    role: 'Nova função musical',
    availability: 'Registrar indisponibilidade',
    assign: 'Adicionar à escala',
    eventRole: 'Adicionar função ao evento',
  }[kind];
  const toggle = (list: string[], id: string, setter: (v: string[]) => void) =>
    setter(list.includes(id) ? list.filter((v) => v !== id) : [...list, id]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    const value = (key: string) => String(f.get(key) ?? '').trim();
    const id = () => randomUUID();
    try {
      let action: Action;
      switch (kind) {
        case 'eventRole': {
          if (!event) throw new Error('Evento não encontrado.');
          if (!selectedRole || !roles.some((role) => role.id === selectedRole))
            throw new Error('Selecione uma função.');
          const currentRoles = new Set([
            ...(event.role_ids ?? []),
            ...ctx.data.assignments.filter((a) => a.event_id === event.id).map((a) => a.role_id),
          ]);
          if (currentRoles.has(selectedRole)) throw new Error('Esta função já está no evento.');
          action = {
            type: 'event',
            event: { ...event, role_ids: [...currentRoles, selectedRole] },
          };
          break;
        }
        case 'role':
          textSchema.parse(value('name'));
          action = {
            type: 'role',
            role: { id: id(), ministry_id: ctx.ministry.id, name: value('name') },
          };
          break;
        case 'member': {
          const name = textSchema.parse(value('name'));
          emailSchema.parse(value('email'));
          const next: Member = {
            id: member?.id ?? id(),
            ministry_id: ctx.ministry.id,
            user_id: member?.user_id ?? null,
            name,
            email: value('email').toLowerCase(),
            permission: value('permission') === 'admin' ? 'admin' : 'member',
            role_ids: roleIds,
          };
          action = member ? { type: 'member', member: next } : { type: 'invite', member: next };
          break;
        }
        case 'song': {
          textSchema.parse(value('title'));
          if (value('url') && !safeUrl(value('url')))
            throw new Error('Informe um link começando com https:// ou http://.');
          action = {
            type: 'song',
            song: {
              id: song?.id ?? id(),
              ministry_id: ctx.ministry.id,
              title: value('title'),
              artist: value('artist'),
              musical_key: value('musical_key'),
              url: value('url'),
            },
          };
          break;
        }
        case 'event': {
          textSchema.parse(value('title'));
          if (!event && !roleIds.length)
            throw new Error('Selecione pelo menos uma função para o evento.');
          validatePeriod(value('start'), value('end'));
          const base: Event = {
            id: event?.id ?? id(),
            ministry_id: ctx.ministry.id,
            title: value('title'),
            starts_at: new Date(value('start')).toISOString(),
            ends_at: new Date(value('end')).toISOString(),
            notes: value('notes'),
            song_ids: songIds,
            role_ids: roleIds,
            series_id: event?.series_id ?? null,
          };
          if (event) action = { type: 'event', event: base };
          else {
            const count =
              recurrence === 'none' ? 1 : Math.min(52, Math.max(2, Number(value('count')) || 4));
            const seriesId = count > 1 ? id() : null;
            const events = Array.from({ length: count }, (_, i) => {
              const start = new Date(base.starts_at);
              const finish = new Date(base.ends_at);
              const days = recurrence === 'daily' ? i : recurrence === 'biweekly' ? 14 * i : 7 * i;
              start.setDate(start.getDate() + days);
              finish.setDate(finish.getDate() + days);
              return {
                ...base,
                id: i === 0 ? base.id : id(),
                starts_at: start.toISOString(),
                ends_at: finish.toISOString(),
                series_id: seriesId,
              };
            });
            action = { type: 'events', events };
          }
          break;
        }
        case 'assign': {
          if (!event) throw new Error('Evento não encontrado.');
          const m = members.find((m) => m.id === value('member'));
          if (!m || !selectedRole) throw new Error('Selecione uma função e um membro.');
          const problem = assignmentProblem(ctx.data, m.id, event.id, selectedRole);
          if (problem) throw new Error(problem);
          action = {
            type: 'assign',
            assignment: {
              id: id(),
              ministry_id: ctx.ministry.id,
              event_id: event.id,
              member_id: m.id,
              user_id: m.user_id,
              role_id: selectedRole,
              status: 'pending',
            },
          };
          break;
        }
        case 'availability': {
          const periods = availabilityPeriods(
            value('start'),
            value('end'),
            allDay,
            recurrence,
            recurrence === 'none' ? 1 : Number(value('count')),
          );
          const target = members.find((m) => m.id === targetMember);
          if (!target) throw new Error('Selecione o membro.');
          const isSelf = target.user_id === ctx.identity.id;
          const selected = isSelf ? ministryIds : [ctx.ministry.id];
          if (!selected.length) throw new Error('Selecione pelo menos um ministério.');
          if (selected.length * periods.length > 100)
            throw new Error(
              'Registre no máximo 100 períodos por vez, somando os ministérios selecionados.',
            );
          action = {
            type: 'availability',
            entries: selected.flatMap((ministryId) => {
              const m = isSelf
                ? ctx.data.members.find(
                    (m) => m.ministry_id === ministryId && m.user_id === ctx.identity.id,
                  )
                : target;
              if (!m) throw new Error('Vínculo não encontrado.');
              return periods.map((period) => ({
                id: id(),
                ministry_id: ministryId,
                member_id: m.id,
                ...period,
                reason: value('reason'),
              }));
            }),
          };
          break;
        }
      }
      const message =
        kind === 'availability'
          ? 'Indisponibilidade registrada nos ministérios selecionados.'
          : kind === 'member' && !member
            ? 'Membro adicionado à equipe.'
            : 'Tudo pronto! Alterações salvas.';
      if (await ctx.run(action, message)) close();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const canSelectMinistries = !!ctx.me && targetMember === ctx.me.id;
  const matchingMembers = members.filter(
    (m) =>
      m.role_ids.includes(selectedRole) &&
      m.name.toLocaleLowerCase().includes(memberSearch.trim().toLocaleLowerCase()),
  );
  const availableEventRoles = roles.filter(
    (role) =>
      !event?.role_ids?.includes(role.id) &&
      !ctx.data.assignments.some((a) => a.event_id === event?.id && a.role_id === role.id),
  );
  return (
    <Modal title={title} close={close}>
      <form onSubmit={submit}>
        {kind === 'role' && (
          <>
            <Field label="Nome da função">
              <input
                name="name"
                required
                minLength={2}
                maxLength={200}
                placeholder="Ex.: Contrabaixo"
              />
            </Field>
          </>
        )}
        {kind === 'member' && (
          <>
            <p className="form-intro">
              {member
                ? 'Altere o nome, as funções e as permissões deste membro neste ministério.'
                : 'A participação não exige aceite. Quem ainda não tem conta receberá um convite por e-mail para se cadastrar.'}
            </p>
            <Field label="Nome completo">
              <input
                name="name"
                defaultValue={member?.name}
                required
                minLength={2}
                maxLength={200}
                placeholder="Nome do membro"
              />
            </Field>
            <Field
              label="E-mail"
              hint={
                member
                  ? 'O e-mail é a identidade do convite e não pode ser alterado aqui.'
                  : undefined
              }
            >
              <input
                name="email"
                type="email"
                defaultValue={member?.email}
                required
                readOnly={!!member}
                placeholder="nome@exemplo.com"
              />
            </Field>
            <Field label="Permissão no ministério">
              <select name="permission" defaultValue={member?.permission ?? 'member'}>
                <option value="member">Membro</option>
                <option value="admin">Administrador</option>
              </select>
            </Field>
            <div className="field">
              <span>Funções musicais</span>
              <div className="checkbox-options">
                {roles.map((r) => (
                  <label key={r.id}>
                    <input
                      type="checkbox"
                      checked={roleIds.includes(r.id)}
                      onChange={() => toggle(roleIds, r.id, setRoleIds)}
                    />
                    {r.name}
                  </label>
                ))}
                {!roles.length && (
                  <p className="muted">
                    Cadastre as funções na tela Equipe para atribuí-las aos membros.
                  </p>
                )}
              </div>
            </div>
          </>
        )}
        {kind === 'song' && (
          <>
            <Field label="Nome da música">
              <input
                name="title"
                required
                minLength={2}
                maxLength={200}
                defaultValue={song?.title}
                placeholder="Ex.: Bondade de Deus"
              />
            </Field>
            <div className="form-grid">
              <Field label="Artista / Ministério">
                <input
                  name="artist"
                  maxLength={200}
                  defaultValue={song?.artist}
                  placeholder="Ex.: Isaías Saad"
                />
              </Field>
              <Field label="Tom">
                <select name="musical_key" defaultValue={song?.musical_key ?? ''}>
                  <option value="">Não definido</option>
                  {[
                    'C',
                    'C#',
                    'D',
                    'Eb',
                    'E',
                    'F',
                    'F#',
                    'G',
                    'Ab',
                    'A',
                    'Bb',
                    'B',
                    'Am',
                    'Bm',
                    'Cm',
                    'Dm',
                    'Em',
                    'F#m',
                    'Gm',
                  ].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Link de referência (opcional)">
              <input
                name="url"
                type="url"
                defaultValue={song?.url}
                placeholder="https://youtube.com/…"
              />
            </Field>
          </>
        )}
        {(kind === 'event' || kind === 'availability') && (
          <>
            {kind === 'event' && (
              <Field label="Nome do evento">
                <input
                  name="title"
                  required
                  minLength={2}
                  maxLength={200}
                  defaultValue={event?.title}
                  placeholder="Ex.: Culto de celebração"
                />
              </Field>
            )}
            {kind === 'availability' && ctx.admin && (
              <Field label="Registrar para">
                <select
                  value={targetMember}
                  onChange={(e) => {
                    setTargetMember(e.target.value);
                    setMinistryIds([ctx.ministry.id]);
                  }}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.id === ctx.me?.id ? ' (você)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {kind === 'availability' && (
              <div className="field checkbox-options">
                <label>
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => setAllDay(e.target.checked)}
                  />
                  Dia inteiro
                </label>
              </div>
            )}
            <div className="form-grid">
              <Field label="Início">
                <input
                  name="start"
                  type={kind === 'availability' && allDay ? 'date' : 'datetime-local'}
                  required
                  {...(kind === 'availability'
                    ? {
                        value: allDay ? availabilityStart.slice(0, 10) : availabilityStart,
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                          setAvailabilityStart(
                            allDay
                              ? `${e.target.value}T${availabilityStart.slice(11)}`
                              : e.target.value,
                          ),
                      }
                    : {})}
                  defaultValue={
                    kind === 'availability'
                      ? undefined
                      : event
                        ? localInput(new Date(event.starts_at))
                        : localInput(tomorrow)
                  }
                />
              </Field>
              <Field label="Término">
                <input
                  name="end"
                  type={kind === 'availability' && allDay ? 'date' : 'datetime-local'}
                  required
                  {...(kind === 'availability'
                    ? {
                        value: allDay ? availabilityEnd.slice(0, 10) : availabilityEnd,
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                          setAvailabilityEnd(
                            allDay
                              ? `${e.target.value}T${availabilityEnd.slice(11)}`
                              : e.target.value,
                          ),
                      }
                    : {})}
                  defaultValue={
                    kind === 'availability'
                      ? undefined
                      : event
                        ? localInput(new Date(event.ends_at))
                        : localInput(end)
                  }
                />
              </Field>
            </div>
            {(kind === 'event' || kind === 'availability') && !event && (
              <div className="form-grid">
                <Field label="Repetir">
                  <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
                    <option value="none">Não repetir</option>
                    <option value="daily">Diariamente</option>
                    <option value="weekly">Semanalmente</option>
                    <option value="biweekly">A cada duas semanas</option>
                  </select>
                </Field>
                {recurrence !== 'none' && (
                  <Field
                    label={
                      kind === 'availability' ? 'Número de ocorrências' : 'Número de encontros'
                    }
                  >
                    <input name="count" type="number" defaultValue={4} min={2} max={52} required />
                  </Field>
                )}
              </div>
            )}
            {kind === 'event' && (
              <>
                <div className="field">
                  <span>Funções necessárias</span>
                  <small>As funções ficarão pendentes até que um membro seja escalado.</small>
                  <div className="checkbox-options">
                    {roles.map((role) => (
                      <label key={role.id}>
                        <input
                          type="checkbox"
                          checked={roleIds.includes(role.id)}
                          onChange={() => toggle(roleIds, role.id, setRoleIds)}
                        />
                        {role.name}
                      </label>
                    ))}
                    {!roles.length && (
                      <p className="muted">
                        Cadastre as funções na tela Equipe antes de criar o evento.
                      </p>
                    )}
                  </div>
                </div>
                <Field label="Observações">
                  <textarea
                    name="notes"
                    defaultValue={event?.notes}
                    maxLength={5000}
                    rows={3}
                    placeholder="Passagem de som, orientações para a equipe…"
                  />
                </Field>
                <div className="field">
                  <span>Repertório do evento</span>
                  <small>Selecione na ordem desejada. Use as setas para reorganizar.</small>
                  <div className="song-picker">
                    {songIds.map((id, i) => {
                      const s = songs.find((s) => s.id === id);
                      return (
                        s && (
                          <div className="picked-song" key={id}>
                            <span className="track-number">{i + 1}</span>
                            <strong>{s.title}</strong>
                            <button
                              className="icon-button"
                              type="button"
                              aria-label={`Subir ${s.title}`}
                              disabled={i === 0}
                              onClick={() => {
                                const next = [...songIds];
                                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                                setSongIds(next);
                              }}
                            >
                              <ArrowUp size={15} />
                            </button>
                            <button
                              className="icon-button"
                              type="button"
                              aria-label={`Descer ${s.title}`}
                              disabled={i === songIds.length - 1}
                              onClick={() => {
                                const next = [...songIds];
                                [next[i + 1], next[i]] = [next[i], next[i + 1]];
                                setSongIds(next);
                              }}
                            >
                              <ArrowDown size={15} />
                            </button>
                            <button
                              className="icon-button"
                              type="button"
                              aria-label={`Remover ${s.title}`}
                              onClick={() => setSongIds(songIds.filter((v) => v !== id))}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        )
                      );
                    })}
                    {songs
                      .filter((s) => !songIds.includes(s.id))
                      .map((s) => (
                        <button
                          className="song-option"
                          type="button"
                          key={s.id}
                          onClick={() => setSongIds([...songIds, s.id])}
                        >
                          <Plus size={15} />
                          {s.title}
                          <span>{s.musical_key}</span>
                        </button>
                      ))}
                    {!songs.length && (
                      <p className="muted">
                        Cadastre músicas na tela Repertório. Você poderá adicioná-las ao evento
                        depois.
                      </p>
                    )}
                  </div>
                </div>
                {event?.series_id && (
                  <p className="notice">A edição altera somente esta ocorrência da série.</p>
                )}
              </>
            )}
            {kind === 'availability' && (
              <>
                <Field label="Motivo (opcional)">
                  <textarea
                    name="reason"
                    rows={2}
                    maxLength={1000}
                    placeholder="Ex.: Viagem em família"
                  />
                </Field>
                {canSelectMinistries && (
                  <div className="field">
                    <span>Em quais ministérios?</span>
                    <small>
                      Será criado um registro independente em cada ministério selecionado.
                    </small>
                    <div className="checkbox-options vertical">
                      {ctx.data.ministries
                        .filter((m) =>
                          ctx.data.members.some(
                            (member) =>
                              member.ministry_id === m.id && member.user_id === ctx.identity.id,
                          ),
                        )
                        .map((m) => {
                          const admin =
                            ctx.data.is_super_user ||
                            ctx.data.members.some(
                              (member) =>
                                member.ministry_id === m.id &&
                                member.user_id === ctx.identity.id &&
                                member.permission === 'admin',
                            );
                          const allowed = admin || m.self_availability;
                          return (
                            <label key={m.id} className={!allowed ? 'disabled' : ''}>
                              <input
                                type="checkbox"
                                disabled={!allowed}
                                checked={allowed && ministryIds.includes(m.id)}
                                onChange={() => toggle(ministryIds, m.id, setMinistryIds)}
                              />
                              <span>
                                {m.name}
                                {!allowed && (
                                  <small>Somente administradores podem registrar.</small>
                                )}
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
                <p className="privacy-note">
                  <ShieldCheck size={16} />
                  Visível apenas para o membro e os administradores de cada ministério.
                </p>
              </>
            )}
          </>
        )}
        {kind === 'eventRole' && (
          <Field
            label="Função"
            hint={
              !availableEventRoles.length
                ? 'Todas as funções cadastradas já estão no evento. Cadastre novas funções na tela Equipe.'
                : undefined
            }
          >
            <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} required>
              <option value="">Selecione uma função</option>
              {availableEventRoles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {kind === 'assign' && (
          <>
            <p className="form-intro">
              {event?.title} · {event && dateLabel(event.starts_at)}
              <br />O membro confirmará presença após a inclusão na escala.
            </p>
            <Field label="Função">
              <select
                value={selectedRole}
                required
                disabled={!!modal.roleId}
                onChange={(e) => setSelectedRole(e.target.value)}
              >
                <option value="">Selecione uma função</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            {modal.roleId ? (
              <>
                <SearchBox
                  value={memberSearch}
                  onChange={setMemberSearch}
                  placeholder="Buscar membro pelo nome…"
                />
                <div className="assignment-member-list" role="group" aria-label="Membros da função">
                  {matchingMembers.map((m) => {
                    const problem = event
                      ? assignmentProblem(ctx.data, m.id, event.id, selectedRole)
                      : null;
                    return (
                      <label className="assignment-row" key={m.id}>
                        <input
                          type="radio"
                          name="member"
                          value={m.id}
                          required
                          disabled={!!problem}
                        />
                        <Avatar name={m.name} small />
                        <span className="grow">
                          <strong>{m.name}</strong>
                          {problem && <small>Indisponível ou já escalado</small>}
                        </span>
                      </label>
                    );
                  })}
                  {!matchingMembers.length && (
                    <p className="muted">Nenhum membro encontrado para esta função.</p>
                  )}
                </div>
              </>
            ) : (
              <Field label="Membro">
                <select name="member" key={selectedRole} required defaultValue="">
                  <option value="">Selecione um membro</option>
                  {members
                    .filter((m) => m.role_ids.includes(selectedRole))
                    .map((m) => {
                      const problem = event
                        ? assignmentProblem(ctx.data, m.id, event.id, selectedRole)
                        : null;
                      return (
                        <option key={m.id} value={m.id} disabled={!!problem}>
                          {m.name}
                          {problem ? ' — indisponível ou já escalado' : ''}
                        </option>
                      );
                    })}
                </select>
              </Field>
            )}
            <p className="privacy-note">
              <ShieldCheck size={16} />
              Conflitos de horário são verificados em todos os ministérios, sem revelar dados de
              outras equipes.
            </p>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="button outlined" type="button" onClick={close} disabled={ctx.busy}>
            Cancelar
          </button>
          <button className="button primary" disabled={ctx.busy}>
            {ctx.busy ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}
            {kind === 'member' && !member
              ? 'Adicionar e convidar'
              : kind === 'assign'
                ? 'Adicionar à escala'
                : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Auth({ onDemo }: { onDemo: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'link' | 'password' | 'recovery'>('link');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mode !== 'password') return;
    if (emailInput.current?.value.trim()) passwordInput.current?.focus();
    else emailInput.current?.focus();
  }, [mode]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const address = email.trim();
      emailSchema.parse(address);
      const result =
        mode === 'password'
          ? await supabase!.auth.signInWithPassword({ email: address, password })
          : mode === 'recovery'
            ? await supabase!.auth.resetPasswordForEmail(address, {
                redirectTo: `${window.location.origin}/?auth=recovery`,
              })
            : await supabase!.auth.signInWithOtp({
                email: address,
                options: { emailRedirectTo: window.location.origin },
              });
      if (result.error) throw result.error;
      if (mode !== 'password') setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const changeMode = (next: typeof mode) => {
    setMode(next);
    setPassword('');
    setError('');
    setSent(false);
  };
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Brand light />
        <div>
          <p>
            Menos planilhas. Mais conexão.
            <br />
            Um espaço para organizar quem serve junto.
          </p>
        </div>
        <span className="auth-bottom">
          <Leaf size={19} />
          Feito para quem serve com o coração.
        </span>
      </section>
      <section className="auth-form">
        <div>
          <InstallApp />
          <span className="eyebrow">BEM-VINDO AO PraiseUp</span>
          <h2>
            {sent
              ? 'Olhe sua caixa de entrada'
              : mode === 'recovery'
                ? 'Esqueceu sua senha?'
                : 'Entre no PraiseUp'}
          </h2>
          <p>
            {sent
              ? mode === 'recovery'
                ? `Se houver uma conta para ${email}, você receberá um link para redefinir sua senha. Confira também a pasta de spam.`
                : `Enviamos um link de acesso para ${email}. Confira também a pasta de spam.`
              : mode === 'password'
                ? 'Use seu e-mail e sua senha para entrar.'
                : mode === 'recovery'
                  ? 'Informe seu e-mail para receber um link de redefinição.'
                  : 'Entre ou crie sua conta com um link por e-mail. Criar uma senha é opcional.'}
          </p>
          {!sent ? (
            <form onSubmit={submit}>
              <Field label="Seu e-mail">
                <input
                  ref={emailInput}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="voce@exemplo.com"
                  disabled={busy}
                />
              </Field>
              {mode === 'password' && (
                <Field label="Senha">
                  <input
                    ref={passwordInput}
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                  />
                </Field>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="button primary full" disabled={busy}>
                {busy ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  <>
                    {mode === 'password'
                      ? 'Entrar com senha'
                      : mode === 'recovery'
                        ? 'Enviar link de redefinição'
                        : 'Receber link de acesso'}{' '}
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>
          ) : (
            <button
              className="button outlined full"
              onClick={() => {
                setSent(false);
                setError('');
              }}
            >
              Usar outro e-mail
            </button>
          )}
          <button
            className="button ghost full"
            disabled={busy}
            onClick={() => changeMode(mode === 'password' ? 'link' : 'password')}
          >
            {mode === 'password' ? 'Entrar com link por e-mail' : 'Entrar com senha'}
          </button>
          {mode === 'password' && !sent && (
            <button
              className="button ghost full"
              disabled={busy}
              onClick={() => changeMode('recovery')}
            >
              Esqueci minha senha
            </button>
          )}
          {mode === 'recovery' && (
            <button
              className="button ghost full"
              disabled={busy}
              onClick={() => changeMode('link')}
            >
              Entrar com link por e-mail
            </button>
          )}
          <div className="auth-divider">
            <span />
            ou conheça primeiro
            <span />
          </div>
          <button className="button outlined full" onClick={onDemo}>
            <Sparkles size={17} />
            Explorar demonstração
          </button>
          <p className="auth-hint">
            Recebeu um convite? Use o mesmo e-mail informado ao administrador do seu ministério.
          </p>
        </div>
      </section>
    </div>
  );
}
