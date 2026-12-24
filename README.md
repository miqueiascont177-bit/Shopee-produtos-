# Garimpo Shopee

Painel para encontrar oportunidades de afiliados na Shopee usando a API oficial.

## Como funciona
- **Peneira automática:** consulta seis termos dos segmentos Eletrônicos (Smart TV, câmera de segurança e TV) e Móveis (cantoneira, suporte para prateleira e acessórios para móveis).
- Consolida os resultados, remove produtos repetidos e mostra até 20 oportunidades.
- Não filtra por quantidade de vendas: o campo `sales` de `productOfferV2` ainda não foi validado como equivalente ao total de vendas exibido na página pública do anúncio.
- Exibe o valor bruto retornado pela API apenas como referência não confirmada, sem tratá-lo como vendas totais.
- Ordena por comissão e avaliação.
- **Busca manual por oportunidade:** primeiro consulta o termo com `sortType: 2` para encontrar um produto de referência com maior volume informado pela API; depois pesquisa alternativas relacionadas com ordenação por relevância (`sortType: 1`) e seleciona anúncios com até 10 vendas segundo o campo `sales` da API.
- A busca por eletrodomésticos permite escolher um tipo específico: TV, geladeira, freezer, fogão, cooktop, forno elétrico, micro-ondas, air fryer, liquidificador, batedeira, cafeteira, sanduicheira, panela elétrica, máquina de lavar, secadora, ventilador, ar-condicionado, purificador de água e aspirador de pó.
- O produto de referência e as alternativas exibem os valores brutos da API como não confirmados; o número precisa ser conferido na página pública do anúncio antes de ser tratado como venda real.
- A varredura só começa quando o usuário toca no botão; não há rotina em segundo plano.

## Dados que a API pode não fornecer
Data de publicação, quantidade de afiliados concorrentes e comissão extra podem não estar disponíveis. Quando ausentes, o painel informa isso e não inventa valores. O número de vídeos de criadores não é usado como filtro.

## Configuração da hospedagem
Na Vercel, cadastrar em **Settings → Environment Variables**, com escopo **Production**:
- `SHOPEE_APP_ID`
- `SHOPEE_APP_SECRET`

Depois de cadastrar ou alterar variáveis, fazer um novo deploy. Nunca colocar o App Secret no HTML, no GitHub ou em mensagens.

## Limites atuais
A varredura automática usa seis termos predefinidos e consulta até 20 ofertas por termo, na primeira página da API. A busca manual de oportunidades faz até três consultas de até 20 ofertas cada (produto de referência, busca ampla e busca pela frase do título). Nenhuma dessas rotinas representa uma busca exaustiva de todo o catálogo Shopee. A execução real depende de credenciais válidas e acesso liberado pela Shopee.


## Validação da quantidade de vendas
Foi identificado um caso em que o campo `sales` retornado pela API indicava 3, enquanto a página do anúncio mostrava 190. Até que a Shopee confirme a semântica desse campo ou seja possível validar uma fonte equivalente, o Garimpo não apresenta o valor como venda confirmada. A nova busca usa o campo apenas para ordenar o produto de referência e separar candidatos de até 10 vendas segundo a API, sempre identificando a contagem como não confirmada. Isso não garante que a página pública mostre o mesmo total.

## Aba de avaliações recentes
- A aba **Avaliações recentes** consulta comentários públicos de um anúncio Shopee Brasil e mostra texto, nota, nome mascarado e data, do mais novo para o mais antigo.
- Também há um botão **Ver comentários** em cada produto listado; ele abre a aba e inicia a consulta daquele anúncio.
- A consulta usa o serviço externo não oficial Apify Actor `scraplify/shopee-reviews-scraper`, pois a API oficial de afiliados não oferece uma operação pública para ler comentários de produtos.
- Para habilitar, crie uma conta Apify, gere um API token e cadastre `APIFY_API_TOKEN` em **Vercel → Settings → Environment Variables** no escopo Production. Depois faça um novo deploy. Não compartilhe o token no chat nem o coloque no HTML/GitHub.
- Cada consulta solicita no máximo 20 avaliações por produto. O serviço cobra por resultados: a página do ator informa US$ 0,99 por 1.000 resultados em planos pagos; no plano gratuito, US$ 20 por 1.000 resultados, com crédito mensal indicado pelo fornecedor, além de eventual uso de plataforma. Confira os preços atuais antes de usar.
- As avaliações são dados públicos coletados por um terceiro, não uma API oficial da Shopee. A Shopee pode limitar o histórico acessível, bloquear consultas ou mudar o formato da página. A data da avaliação é um sinal de atividade recente, não uma prova exata de vendas: nem toda compra gera comentário.
