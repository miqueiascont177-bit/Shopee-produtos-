# Garimpo Shopee

Painel para encontrar oportunidades de afiliados na Shopee usando a API oficial.

## Como funciona
- **Peneira automática:** consulta seis termos dos segmentos Eletrônicos (Smart TV, câmera de segurança e TV) e Móveis (cantoneira, suporte para prateleira e acessórios para móveis).
- Consolida os resultados, remove produtos repetidos e mostra até 20 oportunidades.
- Não filtra por quantidade de vendas: o campo `sales` de `productOfferV2` ainda não foi validado como equivalente ao total de vendas exibido na página pública do anúncio.
- Exibe o valor bruto retornado pela API apenas como referência não confirmada, sem tratá-lo como vendas totais.
- Ordena por comissão e avaliação.
- **Busca manual:** continua disponível para pesquisar uma categoria ou palavra-chave escolhida pelo usuário.
- A varredura só começa quando o usuário toca no botão; não há rotina em segundo plano.

## Dados que a API pode não fornecer
Data de publicação, quantidade de afiliados concorrentes e comissão extra podem não estar disponíveis. Quando ausentes, o painel informa isso e não inventa valores. O número de vídeos de criadores não é usado como filtro.

## Configuração da hospedagem
Na Vercel, cadastrar em **Settings → Environment Variables**, com escopo **Production**:
- `SHOPEE_APP_ID`
- `SHOPEE_APP_SECRET`

Depois de cadastrar ou alterar variáveis, fazer um novo deploy. Nunca colocar o App Secret no HTML, no GitHub ou em mensagens.

## Limites atuais
A varredura automática usa seis termos predefinidos e consulta até 20 ofertas por termo, na primeira página da API. Não representa uma busca exaustiva de todo o catálogo Shopee. A execução real depende de credenciais válidas e acesso liberado pela Shopee.


## Validação da quantidade de vendas
Foi identificado um caso em que o campo `sales` retornado pela API indicava 3, enquanto a página do anúncio mostrava 190. Até que a Shopee confirme a semântica desse campo ou seja possível validar uma fonte equivalente, o Garimpo suspende o filtro de 1 a 10 vendas e sinaliza o valor bruto como não confirmado. Isso evita descartar ou recomendar produtos com base em uma contagem potencialmente diferente.
