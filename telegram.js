const fs = require('fs');

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();
const POSTS_POR_RODADA = 3;
const DESCONTO_MINIMO = 25;

const esperar = (ms) => new Promise(r => setTimeout(r, ms));

function escaparHTML(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function enviarOfertaTelegram(produto) {
  const preco = Number(produto.priceMin || 0).toFixed(2).replace('.', ',');
  const desconto = Number(produto.priceDiscountRate || 0);
  const nome = escaparHTML(produto.productName);
  const categoria = escaparHTML(produto.category || 'Achadinho');

  const legenda =
    `🔥 <b>ACHADINHO IMPERDÍVEL (${categoria})</b>\n\n` +
    `🛍️ ${nome}\n\n` +
    (desconto > 0 ? `📉 <b>${desconto}% DE DESCONTO!</b>\n` : '') +
    `💰 <b>Por apenas R$ ${preco}</b>\n\n` +
    `👉 <a href="${produto.offerLink}">CLIQUE AQUI PARA COMPRAR NA SHOPEE</a>\n\n` +
    `⚠️ <i>Promoção por tempo limitado, sujeita a alteração de preço.</i>`;

  const host = ['api', 'telegram', 'org'].join('.');
  const url = `https://${host}/bot${BOT_TOKEN}/sendPhoto`;
  const body = {
    chat_id: CHAT_ID,
    photo: produto.imageUrl,
    caption: legenda,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: `🛒 Pegar Oferta (R$ ${preco})`, url: produto.offerLink }
      ]]
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const json = await res.json();
  if (!json.ok) {
    console.error(`Erro ao postar item ${produto.itemId}:`, json.description);
    return false;
  }
  return true;
}

async function main() {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.log('TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID nao configurados. Pulando envio.');
    return;
  }

  const dados = JSON.parse(fs.readFileSync('./produtos.json', 'utf8'));
  const produtos = Array.isArray(dados) ? dados : (dados.items || []);

  let postados = [];
  try {
    postados = JSON.parse(fs.readFileSync('./postados.json', 'utf8'));
  } catch {
    postados = [];
  }

  const jaEnviados = new Set(postados.map(String));
  const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // Sem duplicados: mesmo itemId, mesmo link ou mesmo nome so entra uma vez.
  const vistos = new Set();
  const unicos = produtos.filter(p => {
    if (!p.imageUrl || !p.offerLink) return false;
    if (jaEnviados.has(String(p.itemId))) return false;
    const chaves = [String(p.itemId), String(p.offerLink), normalizar(p.productName)];
    if (chaves.some(c => vistos.has(c))) return false;
    chaves.forEach(c => vistos.add(c));
    return true;
  });

  let candidatos = unicos
    .filter(p => Number(p.priceDiscountRate || 0) >= DESCONTO_MINIMO)
    .sort((a, b) => Number(b.priceDiscountRate || 0) - Number(a.priceDiscountRate || 0));

  if (candidatos.length === 0) candidatos = unicos;

  // Nunca zerar o historico: isso fazia os mesmos produtos voltarem.
  if (candidatos.length === 0) {
    console.log('Sem produtos novos para postar. Nada enviado nesta rodada.');
    return;
  }

  // No maximo 1 por categoria na mesma rodada.
  const escolhidos = [];
  const categoriasUsadas = new Set();
  for (const item of candidatos) {
    if (escolhidos.length >= POSTS_POR_RODADA) break;
    if (categoriasUsadas.has(item.category)) continue;
    categoriasUsadas.add(item.category);
    escolhidos.push(item);
  }
  for (const item of candidatos) {
    if (escolhidos.length >= POSTS_POR_RODADA) break;
    if (!escolhidos.includes(item)) escolhidos.push(item);
  }
  let enviadosAgora = 0;

  for (const item of escolhidos) {
    const ok = await enviarOfertaTelegram(item);
    if (ok) {
      postados.push(String(item.itemId));
      fs.writeFileSync('./postados.json', JSON.stringify(postados.slice(-1000), null, 2));
      enviadosAgora++;
      console.log(`Postado no Telegram: ${item.productName}`);
    }
    await esperar(2500);
  }

  fs.writeFileSync('./postados.json', JSON.stringify(postados.slice(-1000), null, 2));
  console.log(`Concluido: ${enviadosAgora} oferta(s) enviada(s) ao Telegram.`);
}

main();
