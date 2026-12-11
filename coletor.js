const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;
// Você pode adicionar ou editar quantas categorias quiser aqui (use 1 palavra simples)
const CATEGORIAS = [
  { nome: "Casa & Cozinha", keyword: "cozinha" },
  { nome: "Eletrônicos", keyword: "bluetooth" },
  { nome: "Beleza", keyword: "maquiagem" },
  { nome: "Moda", keyword: "bolsa" },
  { nome: "Calçados", keyword: "tenis" },
  { nome: "Celulares & Acessórios", keyword: "capinha" },
  { nome: "Fitness & Saúde", keyword: "garrafa" },
  { nome: "Papelaria & Escritório", keyword: "organizador" }
];

async function buscarCategoria(cat) {
  const timestamp = Math.floor(Date.now() / 1000);
  const query = `
    query {
      productOfferV2(keyword: "${cat.keyword}", listType: 1, sortType: 2, limit: 15, subIds: ["site-vitrine"]) {
        nodes {
          itemId
          productName
          priceMin
          priceDiscountRate
          imageUrl
          offerLink
        }
      }
    }
  `;

  const payload = JSON.stringify({ query });
  const signature = crypto
    .createHash('sha256')
    .update(`${APP_ID}${timestamp}${payload}${SECRET}`)
    .digest('hex');

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `SHA256 Credential=${APP_ID}, Timestamp=${timestamp}, Signature=${signature}`
    },
    body: payload
  });

  const rawText = await res.text();
  if (!rawText) return [];

  const json = JSON.parse(rawText);
  const nodes = json?.data?.productOfferV2?.nodes || [];
  console.log(`${cat.nome}: ${nodes.length} produtos encontrados`);
  return nodes.map(item => ({ ...item, category: cat.nome }));
}

async function main() {
  let todosProdutos = [];
  for (const cat of CATEGORIAS) {
    const itens = await buscarCategoria(cat);
    todosProdutos = todosProdutos.concat(itens);
  }

  const saida = {
    updatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }),
    items: todosProdutos
  };

  fs.writeFileSync('./produtos.json', JSON.stringify(saida, null, 2));
  console.log(`Total: ${todosProdutos.length} produtos salvos.`);
}

main();
