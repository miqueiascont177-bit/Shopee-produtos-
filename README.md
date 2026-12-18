# Garimpo Shopee

Painel e backend em construção para garimpar produtos manualmente por categoria, conforme os critérios definidos pelo usuário.

## Critérios de garimpagem
- Produtos com **1 a 10 vendas**; 6 é a referência intermediária, não o mínimo.
- Priorizar anúncios recentes quando a data real estiver disponível.
- Priorizar boas comissões e identificar comissão extra quando fornecida.
- Priorizar poucos afiliados divulgando quando a contagem estiver disponível.
- **A quantidade de vídeos de criadores não é requisito e não é usada como filtro.**
- Mostrar no máximo 10 oportunidades.
- Não favorecer produtos com vendas altas.
- Nunca inventar dados ausentes: exibir "não disponível".

## Estrutura criada
- `api/health.js`: verifica o estado do backend e das configurações.
- `api/opportunities.js`: consulta as oportunidades qualificadas no banco.
- `api/cron/scan.js`: endpoint legado protegido, sem execução agendada.
- `lib/database.js`: acesso ao Supabase usando segredo apenas no servidor.
- `lib/shopee.js`: adaptador reservado à integração oficial. Não usa endpoints ou assinaturas inventadas.
- `supabase/schema.sql`: estrutura das tabelas de oportunidades e histórico de execuções.
- `vercel.json`: não agenda tarefas automáticas.
- `.env.example`: nomes das variáveis necessárias, sem credenciais reais.

## Como o aplicativo deve funcionar
1. A pessoa escolhe uma categoria (por exemplo, Eletrônicos, Móveis, Ferramentas ou Beleza).
2. Toca em “Buscar produtos desta categoria” para iniciar a consulta manualmente.
3. O sistema deve retornar até 10 produtos da categoria, aplicando vendas de 1 a 10 e os filtros opcionais de comissão, afiliados e data quando os campos existirem.
4. A pessoa escolhe qual produto deseja divulgar.

Não executar varreduras agendadas, nem buscas em segundo plano. A consulta real ainda depende da API oficial da Shopee; no momento a interface e o filtro por categoria estão preparados, mas a integração de busca ao vivo não está concluída.

## O que ainda impede a busca real
1. Aprovação da Shopee Affiliate Open API e acesso à documentação oficial da conta.
2. Implementar o adaptador de acordo com os endpoints, assinatura e campos efetivamente documentados.
3. Criar/configurar um projeto Supabase e executar `supabase/schema.sql`.
4. Implantar o repositório em uma hospedagem compatível com funções serverless (a configuração atual usa Vercel).
5. Cadastrar as variáveis de ambiente na hospedagem: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. Depois da aprovação, também `SHOPEE_APP_ID` e `SHOPEE_APP_SECRET`.

**Importante:** os arquivos do backend foram adicionados ao GitHub, mas isso não significa que o servidor já esteja publicado ou executando. Nenhuma rotina agendada será executada. A consulta manual permanece dependente da integração oficial ser implementada.

## Segurança
- Nunca coloque `SHOPEE_APP_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` ou `CRON_SECRET` no `index.html`, no repositório público ou em mensagens.
- Configure segredos somente no painel de variáveis de ambiente da hospedagem.
- O acesso à API deve respeitar a autorização e os limites da Shopee.

## Limites dos dados
A disponibilidade de data do anúncio, comissão extra e número de afiliados concorrentes precisa ser confirmada na documentação/API liberada para a conta. Se algum campo não for fornecido por uma fonte autorizada, o sistema deve exibir "não disponível" e não aplicar um filtro que dependa desse dado.