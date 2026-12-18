# Garimpo Shopee

Painel de garimpagem de produtos para afiliados, configurado de acordo com a estratégia definida pelo usuário.

## Estratégia configurada
- Produtos com **1 a 10 vendas**; 6 vendas é apenas a referência intermediária.
- Prioridade para anúncios recentes.
- Comissão boa, com possibilidade de verificar comissão extra.
- Poucos afiliados divulgando.
- Preferência por produtos com até 3 vídeos de criadores na página do produto/vendedor.
- Retornar no máximo 10 produtos.
- Não priorizar produtos com volume alto de vendas.
- Não inventar dados: campos ausentes devem aparecer como "não disponível".

## Estado da integração
A interface está preparada, mas a API ainda não está conectada. O acesso à Shopee Affiliate Open API foi solicitado pelo usuário e depende de aprovação, credenciais e documentação/permissões disponíveis para a conta.

A página estática do GitHub Pages não pode guardar App Secret com segurança nem fazer uma integração privada de forma segura. A próxima etapa exige um backend/serverless autorizado e configuração de credenciais em variáveis de ambiente (por exemplo, `SHOPEE_APP_ID` e `SHOPEE_APP_SECRET`). Nunca inserir o App Secret no `index.html`, no repositório público ou em mensagens.

## Limites dos dados
A disponibilidade de data de publicação, número de afiliados concorrentes e quantidade de vídeos de criadores precisa ser confirmada na API/documentação liberada para a conta. Se esses campos não forem fornecidos por uma fonte autorizada, devem ser exibidos como "não disponível", sem scraping não autorizado nem estimativas.

## Publicação
Abra `index.html` ou publique a branch `main` pela opção GitHub Pages nas configurações do repositório.
