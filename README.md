# PraiseUp

Aplicativo web **mobile first** para gestão de equipes de louvor, feito com **React + TypeScript + Supabase**.

## Executar agora

Requisitos: Node.js 22.12+ e npm.

```sh
npm install
npm run dev
```

Abra **http://localhost:5173**.

**Sem variáveis de ambiente, o aplicativo inicia em modo de demonstração.** Inclui dois ministérios, membros, músicas e eventos de exemplo. As alterações são salvas no `localStorage` deste navegador. Não envia e-mails nem conecta ao banco nesse modo. Para reiniciar os exemplos, remova a chave `iescala.demo.v1` no armazenamento do navegador.

Use o seletor **Perfil de demonstração**, no topo da tela, para alternar entre Administrador, Super Usuário, Membro e uma conta sem ministério. O perfil padrão continua sendo Administrador. O seletor existe **somente na demonstração**, nunca no ambiente autenticado real.

## Funcionalidades implementadas

- Conta única com acesso por link enviado por e-mail, usando Supabase Auth.
- Criação e exclusão de ministérios exclusivamente por Super Usuários, com confirmação pelo nome na exclusão.
- Alternância entre ministérios vinculados; Super Usuários podem acessar todos.
- Gestão global de Super Usuários, com proteção contra a remoção do último.
- Administradores e membros com permissões por ministério.
- Convites por e-mail, sem aceite separado de participação.
- Cadastro de funções musicais e atribuição de várias funções por membro.
- Repertório com artista, tom e link de referência.
- Agenda em lista e calendário, busca e filtro de escalas do usuário.
- Eventos individuais ou séries diárias, semanais e quinzenais, com até 52 ocorrências por criação.
- Início, término, observações e repertório ordenado em cada evento.
- Edição de uma ocorrência e exclusão de uma ocorrência ou da série inteira.
- Escala manual por função, com confirmação individual de presença.
- Indisponibilidades independentes por ministério; o membro seleciona os ministérios ao registrar.
- Configuração de registro de indisponibilidade pelo membro ou apenas por administradores.
- Visualização de indisponibilidade restrita ao titular, aos administradores daquele ministério e aos Super Usuários.
- Bloqueio de escalas simultâneas entre ministérios, também para convidados ainda sem conta.
- RLS, validação de vínculos e reserva de horários no PostgreSQL.

## Instalar no celular

O PraiseUp pode ser instalado como PWA, sem loja de aplicativos. Use **Instalar aplicativo** no menu lateral (no celular, em **Mais**) ou na tela de login. No Android, navegadores compatíveis oferecem a instalação diretamente; no iPhone/iPad, as instruções orientam a usar **Safari → Compartilhar → Adicionar à Tela de Início**.

A instalação requer o site publicado em **HTTPS** (ou `localhost` para testes). O service worker é registrado somente no build de produção: execute `npm run build` e `npm run preview` para testar. Manifesto, ícones e página sem conexão estão em `public/`; as rotas desses arquivos são preservadas em `vercel.json`.

O aplicativo instalado abre em janela própria, mas continua precisando de internet para acessar os dados. O service worker armazena apenas a página de aviso sem conexão, não dados de usuários nem respostas do Supabase.

## Conectar ao Supabase

### 1. Banco de dados

Crie um projeto Supabase e execute `supabase/migrations/202611270001_initial.sql` no SQL Editor. Como alternativa, use a CLI:

```sh
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push
```

O script cria tabelas, políticas RLS, triggers e funções transacionais. Não inclui dados de demonstração no banco real.

### 2. Variáveis do frontend

Copie `.env.example` para `.env.local` e preencha:

```dotenv
SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
```

A chave pública pode ser a chave `anon` ou a chave publicável do projeto. **Nunca coloque `service_role` ou uma chave secreta no frontend.** Reinicie o Vite após alterar as variáveis.

### 3. Autenticação e e-mails

No painel do Supabase:

1. Ative o provedor de e-mail, o cadastro de usuários e a confirmação de e-mail.
2. Configure a **Site URL** com o endereço público principal do aplicativo, não com `localhost`. Em **Redirect URLs**, autorize cada origem usada para acessar o aplicativo (incluindo homologação e, somente para desenvolvimento, `http://localhost:5173` e `http://localhost:4173`). O login retorna à origem em que o usuário informou o e-mail. Se essa origem não estiver autorizada, o Supabase pode retornar à **Site URL** em vez dela.
3. Configure um serviço SMTP para uso real. O envio padrão do Supabase tem restrições e não substitui um serviço de e-mail de produção.
4. Em **Authentication → Email Templates**, copie o conteúdo dos arquivos de `supabase/templates/` para os respectivos modelos e os assuntos definidos em `[auth.email.template.*]` de `supabase/config.toml`. Inclua confirmação de cadastro, link de acesso, convite, recuperação, alteração de e-mail e reautenticação. Preserve `{{ .ConfirmationURL }}` nos links: ele valida o token no Supabase e depois retorna ao endereço solicitado. Não o substitua por `{{ .SiteURL }}` nem por um endereço fixo. A reautenticação usa `{{ .Token }}`.

Os modelos em português de `supabase/config.toml` são usados pelo ambiente local. Alterar esses arquivos não atualiza automaticamente os modelos nem a configuração de URLs de um projeto hospedado: aplique também as configurações acima no painel antes de testar um novo envio.

O login usa link de acesso por e-mail, sem senha. A participação é vinculada somente a um e-mail verificado. Um membro já cadastrado passa a ter acesso ao ministério na próxima atualização dos dados; quem ainda não tem conta recebe o convite para concluir o cadastro.

### 4. Função de convites

```sh
npx supabase functions deploy invite-member
npx supabase secrets set APP_URL=https://SEU_DOMINIO
```

Substitua `APP_URL` pelo domínio público do aplicativo. Os convites usam a origem da solicitação do navegador, preservando o endereço de onde o administrador preencheu o formulário; `APP_URL` é apenas uma alternativa para chamadas sem o cabeçalho `Origin`. Essas origens também precisam estar nas **Redirect URLs** do Supabase. Republique a função ao atualizar seu código. A função usa as variáveis padrão `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`, disponíveis no ambiente das Edge Functions hospedadas.

A função valida o JWT com `auth.getUser()` e verifica a permissão administrativa no banco antes de usar a chave de serviço. `verify_jwt = false` em `supabase/config.toml` evita depender do verificador legado; **a autenticação continua obrigatória dentro da função**.

Se o envio falhar depois de registrar o membro, a interface informa que ele foi adicionado, mas que o e-mail não foi enviado. Ele pode acessar pelo login usando o e-mail registrado. No modo de demonstração, convites são apenas simulados.

### 5. Primeiro Super Usuário

1. Aplique as duas migrações e configure o frontend e a autenticação.
2. Entre no aplicativo com o e-mail que será o primeiro Super Usuário e confirme o link recebido. Inicialmente será exibida a mensagem para aguardar um convite — isso é esperado.
3. Abra `supabase/bootstrap_super_user.sql`, substitua `SEU_EMAIL_AQUI` por esse e-mail e execute o script no **SQL Editor do Supabase**, com a conta responsável pelo projeto.
4. Recarregue o aplicativo. A área **Gestão global** ficará disponível, mesmo que ainda não exista nenhum ministério.

O script aceita somente uma conta já cadastrada e com e-mail confirmado e só funciona enquanto ainda não existir nenhum Super Usuário. Não há e-mail fixo, senha padrão ou mecanismo de autopromoção na aplicação.

### Gestão global e permissões

- **Super Usuário:** acesso a todos os ministérios e a todas as operações implementadas, inclusive indisponibilidades e confirmação de presença de outros membros. Não precisa possuir vínculo local. Somente ele pode criar/excluir ministérios e conceder/remover permissões de outros Super Usuários.
- **Administrador:** acesso apenas aos ministérios em que possui vínculo. Administra os dados somente onde tem a permissão local de administrador. Não vê botões de criação/exclusão de ministérios nem a Gestão global.
- **Membro:** mantém as permissões locais da equipe e não vê a Gestão global.
- **Conta sem ministério:** aguarda convite e não pode criar ministérios.

Para adicionar outro Super Usuário, a pessoa deve primeiro entrar pelo login e confirmar seu e-mail. Depois, um Super Usuário informa esse e-mail em **Gestão global → Super Usuários**. Remover a permissão global não apaga a conta nem seus vínculos locais. O último Super Usuário não pode perder essa permissão.

Ao criar um ministério, o Super Usuário informa o nome e o e-mail do administrador inicial. O vínculo é registrado imediatamente, sem exigir aceite. Esse cadastro inicial **não envia um e-mail de convite automaticamente**: o administrador pode entrar pelo login com o e-mail informado. Os demais convites continuam usando a Edge Function `invite-member`.

Ao excluir um ministério, todos os seus vínculos, funções, músicas, eventos, escalas e indisponibilidades são excluídos de forma transacional. **Contas de usuários, permissões globais e outros ministérios são preservados.** A ação exige digitar o nome exato e é irreversível.

As permissões globais ficam em `private.super_users`, sem leitura ou escrita direta pelo frontend. As APIs autenticadas fazem a autorização no banco; alterar a interface ou os metadados de uma conta não concede privilégios. Concessões e remoções de acesso são serializadas no banco. Valide também os cenários de concorrência em homologação antes do uso real.

## Regras de negócio adotadas

- **Intervalos:** início inclusivo e término exclusivo; um evento pode começar exatamente quando outro termina.
- **Conflito global:** uma atribuição reserva o horário imediatamente, ainda que a confirmação esteja pendente.
- **Resposta negativa:** o horário continua reservado até o administrador remover o membro da escala e organizar a substituição.
- **Uma função por evento:** cada membro possui uma única atribuição naquele evento, embora possa exercer várias funções no ministério.
- **Privacidade:** o backend informa apenas a existência de um conflito, sem revelar dados de eventos de outros ministérios.
- **Indisponibilidade:** não pode ser registrada sobre uma escala existente naquele ministério. É necessário remover a atribuição primeiro. O registro em múltiplos ministérios é transacional: se algum falhar, nenhum é criado.
- **Alteração de horário:** revalida todas as atribuições e volta as confirmações para pendente. Um conflito reverte a edição inteira.
- **Política de indisponibilidade:** administradores podem registrar por qualquer membro do seu ministério; a configuração controla o registro e a remoção pelo próprio membro.
- **Último administrador:** não pode perder a permissão administrativa.
- **Super Usuário:** acesso global não ignora regras de integridade, indisponibilidades, vínculos de funções ou conflitos de horário.
- **Identidade dos convites:** o e-mail do vínculo não é editável pela interface. Alterações de e-mail de conta e transferências de vínculo exigem um fluxo adicional de administração, não implementado nesta versão.
- **Recorrência:** as ocorrências são geradas no momento do cadastro, usando o horário local do navegador, e armazenadas como instantes com fuso no banco. Não é uma série infinita.

## Testes e build

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- **Vitest:** testes das regras de negócio e da migração real com PostgreSQL embutido (PGlite), incluindo RLS e conflitos. Não exige Docker nem um projeto Supabase.
- **Playwright:** fluxos completos no modo de demonstração em desktop e celular.
- **Build:** checagem TypeScript e geração da pasta `dist`.

Os testes locais não substituem a validação do envio real de e-mails, do Supabase Auth ou de concorrência em um projeto Supabase de homologação.

## Estrutura

```text
src/
  App.tsx                   Interface, navegação e formulários
  styles.css                Design responsivo
  theme.css                 Paleta e estilos de tema
  types.ts                  Tipos de domínio
  lib/
    data.ts                 Acesso ao Supabase e operações do modo demo
    demo.ts                 Dados demonstrativos
    rules.ts                Validações de domínio
    supabase.ts             Cliente Supabase
supabase/
  migrations/               Banco, políticas e funções
  bootstrap_super_user.sql  Cadastro manual do primeiro Super Usuário
  functions/invite-member/  Envio autenticado de convites
tests/
  database.test.ts          Testes PostgreSQL/RLS
  e2e/                      Testes de interface
```

## Publicação

Execute `npm run build` e publique `dist` em uma hospedagem estática com HTTPS. Configure o fallback de todas as rotas para `index.html` (SPA) e as variáveis públicas do Supabase durante o build. Arquivos de exemplo para Netlify e Vercel estão incluídos.

## Fora desta versão

Escala automática, notificações de alterações e lembretes, PWA/offline, recorrência mensal ou infinita, perfil pessoal editável, remoção/saída de membros, saída voluntária de ministérios, edição de toda uma série e transferências de e-mail não estão implementados. Antes do uso real, configure o Supabase, valide o SMTP e revise as políticas no ambiente de homologação.

Veja também `especificacao-iescala.md` para a especificação funcional.
