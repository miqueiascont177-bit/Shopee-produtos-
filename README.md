# Garimpo Shopee

Painel para encontrar oportunidades de afiliados na Shopee usando a API oficial.

## Como funciona
- **Peneira automática:** consulta seis termos dos segmentos Eletrônicos (Smart TV, câmera de segurança e TV) e Móveis (cantoneira, suporte para prateleira e acessórios para móveis).
- Consolida os resultados, remove produtos repetidos e mostra até 20 oportunidades.
- Filtra produtos com 1 a 10 vendas.
- Ordena por comissão, avaliação e menor quantidade de vendas.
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
