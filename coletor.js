const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

const CATEGORIAS = [
  { nome: "Casa & Cozinha", keyword: "cozinha organizador" },
  { nome: "Eletrônicos", keyword: "fone bluetooth carregador" },
  { nome: "Beleza", keyword: "skincare maquiagem" },
  { nome: "Moda", keyword: "bolsa tenis feminino" }
];

async function buscarCategoria(cat) {
  const timestamp = Math.floor(Date.now() / 1000);
  const query = `
    query {
      productOfferV2(keyword: "${cat.keyword}", listType: 1, sortType: 2, limit: 12) {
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
    console.error(`Resposta vazia (${res.status}) na categoria ${cat.nome}`);
    return [];
  }

  const json = JSON.parse(rawText);
  if (json.errors) {
    console.error(`Erro na categoria ${cat.nome}:`, JSON.stringify(json.errors));
  }
  const nodes = json?.data?.productOfferV2?.nodes || [];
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
  console.log(`Sucesso! ${todosProdutos.length} produtos salvos.`);
}

main();
