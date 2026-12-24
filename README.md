# Garimpo Shopee

Buscador manual de anúncios de produtos disponíveis na API oficial de afiliados da Shopee.

## Como funciona
- O usuário digita livremente o nome do produto.
- A busca usa `productOfferV2` com ordenação por relevância, sem classificar por vendas.
- Cada anúncio retornado é exibido individualmente, com nome do produto, loja (quando informada), preço e link.
- A busca usa páginas de 50 resultados e o botão **Carregar mais anúncios** consulta a próxima página quando a Shopee informa que existem mais resultados.
- Anúncios de lojas diferentes são mantidos separados. Repetições da mesma combinação de produto e loja são evitadas ao carregar páginas adicionais.
- Não há filtro de vendas, comissão, afiliados, categoria ou data de publicação.

## Limite importante
A `productOfferV2` é uma lista de ofertas da API de afiliados. Ela não garante acesso a todos os anúncios publicados no marketplace Shopee. O número e a variedade de resultados dependem do que a API disponibiliza para a conta e para o termo pesquisado. O sistema apresenta todos os resultados disponibilizados nas páginas retornadas pela API, não uma promessa de varredura integral de todo o marketplace.

## Configuração da hospedagem
Na Vercel, cadastrar em **Settings → Environment Variables**, com escopo **Production**:
- `SHOPEE_APP_ID`
- `SHOPEE_APP_SECRET`

Depois de cadastrar ou alterar variáveis, fazer um novo deploy. Nunca colocar o App Secret no HTML, no GitHub ou em mensagens.

## Observações
- A busca é iniciada manualmente pelo usuário; não há rotina em segundo plano.
- O campo de loja depende de a API retornar `shopName` e `shopId`.
- A API pode limitar chamadas ou retornar erros temporários. Nesse caso, aguarde e tente novamente.
- A integração utiliza o endpoint GraphQL oficial de afiliados: `https://open-api.affiliate.shopee.com.br/graphql`.
