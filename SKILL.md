---
name: bungi-sale-vitrine-conteudo
description: Gerencia a vitrine de afiliados Bungi Sale, analisa o produtos.json, cria posts estáticos, roteiros e vídeos UGC sem fala, e evolui esta própria skill conforme aprende o que gera mais engajamento.
---

# Manual Operacional — Vitrine Bungi Sale

## 1. Contexto do Projeto
- **Repositório GitHub:** `bungi-sale/Bugi-Sale`
- **URL Pública da Vitrine:** `https://bungi-sale.github.io/Bugi-Sale/`
- **Modo Administrador (botões de postagem):** `https://bungi-sale.github.io/Bugi-Sale/?admin=1`
- **Catálogo Vivo (JSON):** `produtos.json` (atualizado a cada 3 horas pelo `coletor.js` via GitHub Actions, com até 550 ofertas em 10 categorias).
- **Instagram Oficial:** `@bungi_sale`
- **Canal de Divulgação Automática:** Telegram (`telegram.js` + `postados.json`).
- **Agente de conteúdo:** Muse cura os produtos, cria as peças, confere cada vídeo quadro a quadro e entrega tudo para revisão. **Nunca publica em nenhum canal sem a aprovação do BUNGI.**

## 2. Estrutura do `produtos.json`
Cada item dentro de `items` contém:
- `itemId`: ID único do anúncio na Shopee
- `productName`: Título do produto
- `priceMin`: Preço mínimo atual (número)
- `priceDiscountRate`: Percentual de desconto (`% OFF`)
- `imageUrl`: URL da imagem principal do produto
- `offerLink`: Link curto rastreado de afiliado Shopee
- `category`: Categoria na vitrine
- `lastChecked`: Última conferência do item (timestamp)

Evolução planejada do coletor: buscar também `sales`, `ratingStar` e
`commissionRate` (como o app desktop já faz) e **revalidar preço/desconto dos
itens existentes** a cada rodada — item com `lastChecked` mais velho que 7 dias
sai do catálogo ou é reconferido antes de qualquer postagem.

## 3. Regras que não mudam
- Foto real do produto sempre; nunca inventar formato, cor, logo ou característica.
- Nunca inventar preço, desconto, depoimento ou benefício que o anúncio não mostra.
- Credenciais (Shopee, Telegram, Gemini) vivem só nos Secrets do GitHub Actions:
  nunca no chat, nunca commitadas no repositório.
- Antes de gerar qualquer cena, escrever uma linha de **como o produto funciona
  de verdade** (ex.: o celular vai no bolso do short interno, não no de cima) e
  filmar exatamente essa ação.
- Conferir duplicidade antes de criar: `postados.json` + `midia-gerados.json` +
  pasta `revisao/` formam um registro único de dedupe.

## 4. Curadoria (score, não só desconto)
Priorizar produto inédito, com `priceDiscountRate >= 25`, imagem limpa e uso
demonstrável. Score de 0 a 100: desconto (30) + vendidos (25) + avaliação (15) +
comissão (15) + preço na faixa de R$ 15 a R$ 90 (15). No máximo 1 item por
categoria por lote, para não repetir o mesmo nicho em sequência.

## 5. Dois modos de preço
- **Modo oferta** (vitrine, Telegram, WhatsApp, post estático): preço e `% OFF`
  em destaque, sempre com a data da conferência ("preço conferido em DD/MM,
  pode mudar").
- **Modo descoberta** (Reels/TikTok orgânico): sem preço e sem logo da Shopee no
  vídeo; dor na tela + demonstração em uso real + "Comenta PALAVRA". O aviso de
  afiliado e o `#publi` vão na legenda.

## 6. Fluxo de Criação de Conteúdo (Sempre com Revisão Humana)
1. **Seleção:** pelo score da seção 4, conferindo o registro de dedupe.
2. **Gancho de atenção:** dor do dia a dia em pergunta, no máximo 7 palavras na
   tela — nunca genérico. Ex.: "Quem nunca ficou sem bateria dirigindo?",
   "Sua mesa vive uma bagunça dessas?", "Chuva te pegou de surpresa de novo?".
3. **Post Estático (`1080x1350`):** arte limpa com a `imageUrl` sem distorcer
   (crop central ou fundo desfocado), preço em Real, selo de `% OFF` e
   identidade laranja/branca da Bungi Sale.
4. **Vídeo Estilo UGC sem Fala (`1080x1920` / 9:16):** prompt visual padrão —
   pessoa comum em luz natural usando o produto real da foto na ação exata de
   uso, câmera na mão estilo POV, produto a distância normal, sem falar para a
   câmera, sem cena de montar/encaixar, sem logo de marketplace e sem preço na
   tela; texto na tela só o gancho e o CTA final.
   - Ritmo de cortes: 0,0–1,5s gancho com o produto já em uso; 1,5–4,0s
     demonstração (2 cortes); 4,0–6,0s detalhe ou antes→depois; 6,0–7,5s CTA
     "Comenta PALAVRA" com o produto parado no fim.
   - Texto entre 15% e 78% da altura (fora da interface do Reels/TikTok);
     zoom máximo de 1,10; trilha embutida no arquivo, com crédito na legenda
     quando a licença exigir. Foto única com Ken Burns é só fallback declarado.
   - Conferência quadro a quadro antes de entregar: coerência física, tela do
     celular visível quando houver celular, nada plugado arrastando, olhar no
     produto, texto legível do primeiro ao último quadro. Defeito encontrado é
     nomeado na entrega ou o vídeo é refeito.
5. **Legendas Prontas:**
   - **WhatsApp/Telegram (enxuta):**
     `💡 [Nome direto do produto]`
     `✅ R$ [Preço] ([Desconto]% OFF)`
     `[offerLink]`
     `👉 Siga @bungi_sale no Instagram.`
   - **Instagram/TikTok:** gancho de dor, benefício direto, chamada para
     comentar a palavra do produto (QUERO só como genérico) ou acessar o link
     na bio (`@bungi_sale`), `#publi`, aviso de afiliado e 4 a 5 hashtags do nicho.
6. **Entrega para Revisão:** `revisao/YYYY-MM-DD/<itemId>-<slug>/` com
   `post.png`, `video.mp4`, `legenda-whatsapp.txt`, `legenda-instagram.txt`,
   `produto.json` (snapshot com preço e data da conferência) e `checklist.md`
   (dedupe ok, preço conferido, defeitos nomeados, aprovação). Nada sai da
   revisão sem o "sim" do BUNGI; aprovado e publicado, entra no registro com
   data, canal, CTA e link usados.

## 7. Auto-Evolução da Skill (Iniciativa do Agente)
- Muse tem autonomia para propor melhorias nos prompts visuais de vídeo UGC,
  novos ganchos de conversão, ajustes no FFmpeg e regras de curadoria.
- Antes de sobrescrever regras existentes, registrar a proposta em
  `## Histórico de Evolução` e pedir confirmação ao BUNGI.

## Histórico de Evolução
- **16/12/2026 — v2 (aprovada pelo BUNGI):** handle oficial confirmado como
  `@bungi_sale` (corrigido também em `index.html` e `gerador-midia.py`); URLs da
  vitrine e do admin corrigidas; identidade do agente Muse; regras fixas de foto
  real e credenciais; curadoria por score; dois modos de preço (oferta x
  descoberta); banco de ganchos por dor; prompt UGC padrão e ritmo de cortes no
  FFmpeg; pasta de revisão organizada com checklist; registro único de dedupe;
  revalidação de preço antigo no coletor como evolução planejada.
