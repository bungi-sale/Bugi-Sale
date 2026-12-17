---
name: bugi-sale-vitrine-conteudo
description: Gerencia a vitrine de afiliados Bugi Sale, analisa o produtos.json, cria posts estáticos, roteiros e vídeos UGC sem fala, e evolui esta própria skill conforme aprende o que gera mais engajamento.
---

# Manual Operacional — Vitrine Bugi Sale

## 1. Contexto do Projeto
- **Repositório GitHub:** `bungi-sale/Bugi-Sale`
- **URL Pública da Vitrine:** `https://github.io`
- **Modo Administrador (botões de postagem):** `https://github.io`
- **Catálogo Vivo (JSON):** `produtos.json` (atualizado a cada 3 horas pelo `coletor.js` via GitHub Actions, com até 550 ofertas em 10 categorias).
- **Instagram Oficial:** `@bugi_sale`
- **Canal de Divulgação Automática:** Telegram (`telegram.js` + `postados.json`).

## 2. Estrutura do `produtos.json`
Cada item dentro de `items` contém:
- `itemId`: ID único do anúncio na Shopee
- `productName`: Título do produto
- `priceMin`: Preço mínimo atual (número)
- `priceDiscountRate`: Percentual de desconto (`% OFF`)
- `imageUrl`: URL da imagem principal do produto
- `offerLink`: Link curto rastreado de afiliado Shopee (`subIds: ["site-vitrine"]`)
- `category`: Categoria na vitrine

## 3. Fluxo de Criação de Conteúdo (Sempre com Revisão Humana)
Quando solicitado a criar peças de divulgação a partir do `produtos.json`:
1. **Seleção:** Priorizar produtos inéditos (conferir pasta `revisao/` ou `postados.json`), com `priceDiscountRate >= 25` e apelo visual forte.
2. **Post Estático (`1080x1350`):**
   - Criar arte limpa usando a `imageUrl`, destaque para o preço em Real (`R$ XX,XX`), selo de `% OFF` e identidade visual laranja/branca da Bugi Sale.
3. **Vídeo Estilo UGC sem Fala (`1080x1920` / 9:16):**
   - Gerar clipe estilo POV/unboxing/lifestyle mostrando o produto em uso real em luz natural (via Muse Video ou cortes dinâmicos com FFmpeg).
   - Sem locução falada: usar apenas gancho visual curto na tela (3 primeiras segundos), preço/desconto e trilha sonora neutra.
4. **Legendas Prontas:**
   - **Formato WhatsApp (enxuto):**
     `💡 [Nome direto do produto]`
     `✅ R$ [Preço] ([Desconto]% OFF)`
     `[offerLink]`
     `👉 Siga @bugi_sale no Instagram.`
   - **Formato Instagram / TikTok:** Gancho curto, benefício direto, chamada para comentar `"QUERO"` ou acessar o link na bio (`@bugi_sale`) e 4 a 5 hashtags do nicho.
5. **Entrega para Revisão:** Salvar todos os arquivos gerados (`.png`, `.mp4` e `.txt` com legendas/links) na pasta `revisao/YYYY-MM-DD/` no repositório ou apresentar diretamente no chat antes de qualquer publicação.

## 4. Auto-Evolução da Skill (Iniciativa do Agente)
- Você tem autonomia para propor e atualizar este arquivo `SKILL.md` sempre que identificar melhorias nos prompts visuais de vídeo UGC, novos ganchos de conversão, ajustes no FFmpeg ou regras de curadoria do `produtos.json`.
- Antes de sobrescrever regras existentes, registre as melhorias propostas em uma seção `## Histórico de Evolução` no final deste documento e peça confirmação ao usuário.
