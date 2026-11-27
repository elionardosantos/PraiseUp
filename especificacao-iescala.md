# PraiseUp — Especificação do aplicativo

## Visão geral

Aplicativo web mobile first para gestão de escalas de equipes de louvor. Permite organizar ministérios independentes, membros, funções musicais, repertórios, eventos e disponibilidade.

Um usuário possui uma única conta e pode participar de vários ministérios, alternando entre eles no aplicativo.

## Stack

### Tecnologias definidas

- **Frontend:** React + TypeScript.
- **Backend:** Supabase.
- **Autenticação:** Supabase Auth.
- **Banco de dados:** PostgreSQL do Supabase.
- **Controle de acesso aos dados:** Row Level Security (RLS).

### Bibliotecas propostas

- **Vite:** criação e build do frontend.
- **React Router:** navegação entre telas.
- **TanStack Query:** consultas, cache e sincronização de dados remotos.
- **React Hook Form + Zod:** formulários e validação de dados.

## Funcionalidades

### 1. Conta e autenticação

- Cadastro e login de usuários.
- Identificação dos membros por e-mail para vincular convites à conta correta.
- Acesso aos ministérios dos quais o usuário participa.
- Alternância entre ministérios sem necessidade de outra conta.

### 2. Ministérios independentes

- Cadastro e exclusão de ministérios exclusivamente por Super Usuários.
- Cada ministério possui seus próprios membros, funções, configurações, repertório e agenda.
- Administradores e membros só acessam os ministérios aos quais estão vinculados. Super Usuários possuem acesso global, mesmo sem vínculo.

### 3. Permissões

- **Super Usuário:** possui acesso global a todos os ministérios e operações implementadas. Somente ele pode criar/excluir ministérios e conceder/remover a permissão de outros Super Usuários.
- **Administrador:** gerencia configurações, membros, convites, funções, repertório, eventos, escalas e indisponibilidades do ministério.
- **Membro:** consulta a agenda e suas escalas, confirma presença e registra indisponibilidades quando autorizado.
- As permissões administrativas são independentes das funções musicais.
- Um usuário pode ser administrador em um ministério e membro em outro.
- A permissão de Super Usuário é global, separada das permissões locais e não pode ser obtida por autopromoção ou edição de metadados.
- O primeiro Super Usuário é cadastrado manualmente no banco, usando uma conta com e-mail confirmado. Os demais são gerenciados pelo aplicativo, somente por Super Usuários.
- O último Super Usuário não pode perder essa permissão.
- Controles de criação/exclusão de ministérios e de gestão global não aparecem para administradores e membros; as operações também são protegidas no backend.
- Na criação de um ministério, o Super Usuário indica seu administrador inicial por nome e e-mail.
- A exclusão exige confirmação pelo nome exato e remove os dados daquele ministério, sem apagar contas, outros ministérios ou permissões globais.
- Contas sem vínculo aguardam convite e não podem criar ministérios.
- O acesso global inclui as indisponibilidades e a gestão de confirmações de presença de outros membros, mas não ignora conflitos de horário ou outras regras de integridade.

### 4. Convites e entrada no ministério

- A entrada ocorre por inclusão de um administrador do ministério ou de um Super Usuário.
- O administrador adiciona o membro usando seu e-mail.
- Não há etapa de aceite ou recusa da participação no ministério.
- Caso já tenha conta, o usuário passa a acessar o ministério após a inclusão.
- Caso ainda não tenha conta, recebe um convite para se cadastrar e acessar sua participação.
- A vinculação à conta deve usar um e-mail verificado, evitando acesso indevido por terceiros.

### 5. Funções musicais

- Cadastro de funções por ministério, como contrabaixista, guitarrista, baterista, tecladista e vocalista.
- Atribuição de uma ou mais funções a cada membro.
- Seleção de membros nos eventos de acordo com as funções que podem exercer naquele ministério.

### 6. Repertório

- Cadastro do repertório próprio de cada ministério.
- Seleção das músicas que serão utilizadas em cada evento.
- Organização da ordem das músicas no repertório do evento.

### 7. Eventos e agenda

- Cadastro de eventos individuais, semanais ou com outras recorrências.
- Visualização da agenda e dos detalhes dos eventos.
- Cada evento deve conter:
  - Título.
  - Data e horário de início.
  - Data e horário de término, para permitir validação de conflitos.
  - Repertório ordenado.
  - Campo de observações.
  - Escala de membros organizada por função.
- Eventos recorrentes devem permitir alterar ou cancelar uma ocorrência sem modificar toda a série.
- A verificação de disponibilidade deve considerar cada ocorrência de uma série recorrente.

### 8. Montagem de escalas

- Administradores selecionam os membros de cada evento por função.
- A seleção considera as funções exercidas pelo membro, suas indisponibilidades no ministério e seus compromissos em outros ministérios.
- A inclusão na escala não depende de aceite prévio do membro.
- Cada membro deve confirmar sua presença na escala do evento.
- Estados propostos para a resposta: **pendente**, **confirmado** e **não poderá comparecer**.
- A primeira versão terá montagem manual das escalas com apoio das validações de disponibilidade, sem distribuição automática de membros.

### 9. Indisponibilidades por ministério

- As indisponibilidades são registradas por ministério, e não globalmente.
- Ao preencher um período de indisponibilidade, o usuário pode selecionar um ou mais ministérios dos quais participa.
- Cada ministério selecionado recebe um registro independente para aquele período.
- O membro só pode selecionar ministérios que autorizem o registro pelo próprio membro.
- Nos ministérios que não permitem esse registro, um administrador deve cadastrar a indisponibilidade por ele.
- O administrador registra e gerencia indisponibilidades apenas no ministério em que possui essa permissão.
- Uma indisponibilidade em um ministério não impede a escala em outro, salvo se também houver registro naquele outro ministério ou conflito com um evento já escalado.
- Cada registro é visível apenas para o próprio membro, os administradores do respectivo ministério e os Super Usuários.
- Outros membros não podem consultar essas informações.

### 10. Conflitos entre escalas

- Um usuário não pode ser escalado em eventos com horários sobrepostos, mesmo que pertençam a ministérios diferentes.
- A restrição é global para a conta do usuário e independe do registro de indisponibilidade por ministério.
- O bloqueio deve ocorrer já na atribuição à escala, sem depender da confirmação de presença.
- A validação deve acontecer no backend e no banco de dados, protegendo também contra atribuições simultâneas feitas por administradores diferentes.
- O administrador pode receber um aviso de conflito, mas não pode acessar detalhes de eventos de outros ministérios sem ter permissão para isso.

### 11. Configurações do ministério

- Gerenciamento dos dados e das permissões do ministério.
- Configuração de quem pode registrar indisponibilidades:
  - **Membro e administradores:** o membro registra suas próprias indisponibilidades, e os administradores também podem registrá-las por ele.
  - **Somente administradores:** apenas os administradores podem registrar indisponibilidades dos membros.
- Super Usuários podem registrar e gerenciar indisponibilidades em qualquer ministério, independentemente dessa configuração.
- A configuração de um ministério não altera as permissões dos demais.

## Telas principais

1. Login e cadastro.
2. Seleção e criação de ministério.
3. Início com próximos eventos e escalas do usuário.
4. Agenda e detalhes dos eventos.
5. Montagem da escala por função.
6. Membros, convites e funções musicais.
7. Repertório do ministério.
8. Minhas indisponibilidades, com seleção de ministérios autorizados.
9. Configurações do ministério.

## Segurança e privacidade

- Aplicar isolamento de dados por ministério com RLS no Supabase, sem depender apenas de filtros da interface.
- Validar permissões em todas as operações de leitura e escrita.
- Restringir o acesso às indisponibilidades ao titular, aos administradores do ministério correspondente e aos Super Usuários.
- Fazer a validação global de conflitos sem expor dados privados de outros ministérios.
- Validar que o membro escalado pertence ao ministério e está habilitado para a função selecionada.
- Manter credenciais administrativas do Supabase fora do frontend.

## Experiência de uso

- Interface responsiva com prioridade para celulares.
- Navegação simples entre ministérios, agenda e escalas.
- Indicação clara do ministério ativo.
- Destaque para confirmações de presença pendentes.
- Mensagens claras para indisponibilidades, falta de permissão e conflitos de horário.

## Etapas sugeridas de implementação

1. Autenticação, ministérios, vínculos e permissões.
2. Convites, membros e funções musicais.
3. Eventos individuais e indisponibilidades por ministério.
4. Escalas, confirmação de presença e bloqueio global de conflitos.
5. Repertório e recorrência de eventos.
6. Revisão de segurança, testes das regras de acesso e ajustes da experiência mobile.

## Pontos para detalhamento posterior

- Dados adicionais de cada música, como tom, artista e links de referência.
- Canais de notificação de novas escalas e alterações.
- Efeito da resposta “não poderá comparecer” sobre a reserva do horário e o processo de substituição.
- Regras para edição e exclusão de indisponibilidades já cadastradas e para registros que conflitem com escalas existentes.
- Comportamento de alterações de séries recorrentes e tratamento de fusos horários.
- Instalação como PWA, caso desejada em uma etapa posterior.
