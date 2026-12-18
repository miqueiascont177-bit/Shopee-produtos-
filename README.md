# Peneira Shopee

Painel web inicial para filtrar oportunidades de produtos de afiliados.

## O que já funciona
- Busca por nome/palavra-chave.
- Filtros de vendas, preço, comissão, quantidade de afiliados e dias desde a publicação.
- Filtro por categoria e ordenação.
- Importação de planilha CSV.
- Dados demonstrativos claramente identificados como fictícios.

## Como executar
Abra `index.html` no navegador. Para publicar gratuitamente, ative GitHub Pages nas configurações do repositório, selecionando a branch principal e a pasta raiz.

## Formato CSV
Cabeçalhos esperados: `nome,preco,vendas,comissao,afiliados,dias_publicado,categoria,url`.

Exemplo:
```csv
nome,preco,vendas,comissao,afiliados,dias_publicado,categoria,url
Produto exemplo,49.90,1200,10,80,14,Casa,https://...
```

## Integração real com a Shopee
Esta versão ainda não consulta a Shopee automaticamente. Os números demonstrativos são fictícios e a importação CSV depende de dados fornecidos pelo usuário. A próxima etapa é integrar uma API oficial/autorizada de afiliados, respeitando os campos e limites disponibilizados. Credenciais devem ficar no servidor, em variáveis de ambiente, nunca no JavaScript público do navegador.

Campos como número de afiliados divulgando o produto e data original de publicação só poderão ser filtrados quando a fonte autorizada fornecer esses dados.
