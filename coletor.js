const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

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

const esperar = (ms) => new Promise(r => setTimeout(r, ms));

async function buscarCategoria(cat) {
  const timestamp = Math.floor(Date.now() / 1000);
  const query = `
    query {
      productOfferV2(keyword: "${cat.keyword}", listType: 1, sortType: 2, limit: 15) {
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
  if (!rawText) {
    console.log(`${cat.nome}: Resposta vazia (HTTP ${res.status})`);
    return [];
  }

  const json = JSON.parse(rawText);
  if (json.errors) {
    console.log(`${cat.nome} ERRO API:`, JSON.stringify(json.errors));
  }
  const nodes = json?.data?.productOfferV2?.nodes || [];
  console.log(`${cat.nome}: ${nodes.length} produtos encontrados`);
  return nodes.map(item => ({ ...item, category: cat.nome }));
}

async function main() {
  if (!APP_ID || !SECRET) {
    console.error("ERRO: SHOPEE_APP_ID ou SHOPEE_SECRET vazios!");
    process.exit(1);
  }

  let todosProdutos = [];
  for (const cat of CATEGORIAS) {
    const itens = await buscarCategoria(cat);
    todosProdutos = todosProdutos.concat(itens);
    await esperar(1200);
  }

  const saida = {
    updatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }),
    items: todosProdutos
  };

  fs.writeFileSync('./produtos.json', JSON.stringify(saida, null, 2));
  console.log(`Total: ${todosProdutos.length} produtos salvos.`);
}

main();
