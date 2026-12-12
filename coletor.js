const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

const LIMITE_POR_CATEGORIA = 45;
const PAGINAS_POR_CATEGORIA = 2;
const MAX_REVALIDACOES_POR_RODADA = 60;

const CATEGORIAS = [
  {
    nome: "Casa & Cozinha",
    keyword: "utensilios cozinha",
    incluir: ["cozinha", "panela", "pote", "talher", "fritadeira", "air fryer", "liquidificador", "copo", "prato", "escorredor"],
    excluir: ["capinha", "pelicula", "maquiagem", "tenis"]
  },
  {
    nome: "Eletrônicos",
    keyword: "fone bluetooth",
    incluir: ["fone", "headset", "caixa de som", "smartwatch", "relogio inteligente", "teclado", "mouse", "microfone"],
    excluir: ["capinha", "pelicula", "adesivo"]
  },
  {
    nome: "Beleza",
    keyword: "maquiagem",
    incluir: ["batom", "base", "rimel", "mascara", "sombra", "blush", "pincel", "serum", "hidratante", "perfume", "gloss"],
    excluir: ["bolsa", "organizador", "maleta vazia"]
  },
  {
    nome: "Moda",
    keyword: "bolsa feminina",
    incluir: ["bolsa", "mochila", "carteira", "vestido", "blusa", "calca", "jaqueta", "camiseta"],
    excluir: ["termica", "ferramenta", "notebook", "maquiagem"]
  },
  {
    nome: "Calçados",
    keyword: "tenis",
    incluir: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha", "sapatilha", "sapato"],
    excluir: ["palmilha", "cadarco", "meia", "limpa"]
  },
  {
    nome: "Celulares & Acessórios",
    keyword: "carregador celular",
    incluir: ["carregador", "cabo usb", "type c", "capinha", "pelicula", "power bank", "suporte celular"],
    excluir: ["mesa", "cadeira"]
  },
  {
    nome: "Fitness & Saúde",
    keyword: "garrafa termica academia",
    incluir: ["garrafa", "squeeze", "elastico", "halter", "tapete yoga", "creatina", "whey", "corda pular"],
    excluir: ["infantil", "bebe"]
  },
  {
    nome: "Papelaria & Escritório",
    keyword: "organizador mesa escritorio",
    incluir: ["organizador", "caneta", "caderno", "agenda", "suporte notebook", "luminaria mesa", "fichario"],
    excluir: ["maquiagem", "cozinha", "geladeira"]
  },
  {
    nome: "Pet Shop",
    keyword: "brinquedo cachorro gato",
    incluir: ["pet", "cachorro", "gato", "coleira", "comedouro", "arranhador", "caminha", "racao"],
    excluir: ["pelucia infantil"]
  },
  {
    nome: "Automotivo",
    keyword: "acessorios carro",
    incluir: ["carro", "automotivo", "aspirador portatil", "suporte veicular", "cera", "microfibra", "led automotivo"],
    excluir: ["brinquedo", "controle remoto"]
  }
];

const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const normalizar = (txt) => (txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function pertenceCategoria(nomeProduto, cat) {
  const titulo = normalizar(nomeProduto);
  const temProibida = (cat.excluir || []).some(p => titulo.includes(normalizar(p)));
  if (temProibida) return false;
  return (cat.incluir || []).some(p => titulo.includes(normalizar(p)));
}

async function chamarGraphQL(query) {
  const timestamp = Math.floor(Date.now() / 1000);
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
  if (!rawText) return null;
  return JSON.parse(rawText);
}

async function verificarDisponibilidade(itemAntigo) {
  const query = `
    query {
      productOfferV2(itemId: ${itemAntigo.itemId}, limit: 1, subIds: ["site-vitrine"]) {
        nodes {
          itemId
          productName
          priceMin
          priceDiscountRate
          imageUrl
          offerLink
          productCatIds
        }
      }
    }
  `;

  const json = await chamarGraphQL(query);
  if (!json || json.errors) {
    // Se houve falha temporária de rede/API, mantém o item para testar na próxima rodada
    return itemAntigo;
  }

  const encontrado = json?.data?.productOfferV2?.nodes?.[0];
  if (!encontrado) {
    return null; // Produto indisponível ou removido do programa de afiliados
  }

  return {
    ...encontrado,
    category: itemAntigo.category,
    lastChecked: Date.now()
  };
}

async function buscarCategoria(cat) {
  const coletados = [];

  for (let page = 1; page <= PAGINAS_POR_CATEGORIA; page++) {
    const query = `
      query {
        productOfferV2(keyword: "${cat.keyword}", listType: 1, sortType: 2, limit: 50, page: ${page}, subIds: ["site-vitrine"]) {
          nodes {
            itemId
            productName
            priceMin
            priceDiscountRate
            imageUrl
            offerLink
            productCatIds
          }
        }
      }
    `;

    const json = await chamarGraphQL(query);
    if (json?.errors) {
      console.log(`${cat.nome} (pág ${page}) ERRO API:`, JSON.stringify(json.errors));
    }

    const nodes = json?.data?.productOfferV2?.nodes || [];
    for (const item of nodes) {
      if (pertenceCategoria(item.productName, cat)) {
        coletados.push({
          ...item,
          category: cat.nome,
          lastChecked: Date.now()
        });
      }
    }

    await esperar(900);
    if (nodes.length < 50) break;
  }

  console.log(`${cat.nome}: ${coletados.length} produtos validados nas buscas`);
  return coletados;
}

function carregarExistentes() {
  try {
    if (!fs.existsSync('./produtos.json')) return [];
    const antigo = JSON.parse(fs.readFileSync('./produtos.json', 'utf8'));
    const lista = Array.isArray(antigo) ? antigo : (antigo.items || []);
    return lista.filter(item => {
      const cat = CATEGORIAS.find(c => c.nome === item.category);
      return cat && pertenceCategoria(item.productName, cat);
    });
  } catch {
    return [];
  }
}

async function main() {
  if (!APP_ID || !SECRET) {
    console.error("ERRO: SHOPEE_APP_ID ou SHOPEE_SECRET vazios!");
    process.exit(1);
  }

  // Ordena pelos mais antigos sem verificação para auditar em fila rotativa
  const existentes = carregarExistentes().sort((a, b) => (a.lastChecked || 0) - (b.lastChecked || 0));
  const mapaPorId = new Map();
  let removidos = 0;

  for (let i = 0; i < existentes.length; i++) {
    const item = existentes[i];
    if (i < MAX_REVALIDACOES_POR_RODADA) {
      const atualizado = await verificarDisponibilidade(item);
      if (atualizado) {
        mapaPorId.set(String(atualizado.itemId), atualizado);
      } else {
        removidos++;
      }
      await esperar(400);
    } else {
      mapaPorId.set(String(item.itemId), item);
    }
  }

  for (const cat of CATEGORIAS) {
    const novos = await buscarCategoria(cat);
    for (const item of novos) {
      mapaPorId.set(String(item.itemId), item);
    }
  }

  const porCategoria = {};
  for (const item of mapaPorId.values()) {
    porCategoria[item.category] = porCategoria[item.category] || [];
    if (porCategoria[item.category].length < LIMITE_POR_CATEGORIA) {
      porCategoria[item.category].push(item);
    }
  }

  const todosProdutos = Object.values(porCategoria).flat();
  const saida = {
    updatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }),
    items: todosProdutos
  };

  fs.writeFileSync('./produtos.json', JSON.stringify(saida, null, 2));
  console.log(`Removidos por indisponibilidade: ${removidos} | Total salvo: ${todosProdutos.length}`);
}

main();
