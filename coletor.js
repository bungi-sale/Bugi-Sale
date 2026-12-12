const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

const LIMITE_POR_CATEGORIA = 45;
const PAGINAS_POR_CATEGORIA = 3;
const MAX_REVALIDACOES_POR_RODADA = 40;
const FALHAS_PARA_REMOVER = 3;

const CATEGORIAS = [
  {
    nome: "Casa & Cozinha",
    keyword: "cozinha",
    incluir: ["cozinha", "panela", "pote", "talher", "fritadeira", "air fryer", "liquidificador", "copo", "prato", "escorredor", "utensilio", "forma", "jarra", "garrafa", "organizador"],
    excluir: ["capinha", "pelicula", "maquiagem", "tenis"]
  },
  {
    nome: "Eletrônicos",
    keyword: "bluetooth",
    incluir: ["fone", "headset", "caixa de som", "smartwatch", "relogio", "teclado", "mouse", "microfone", "bluetooth", "tws", "lampada", "camera", "adaptador"],
    excluir: ["capinha", "pelicula", "adesivo"]
  },
  {
    nome: "Beleza",
    keyword: "maquiagem",
    incluir: ["batom", "base", "rimel", "mascara", "sombra", "blush", "pincel", "serum", "hidratante", "perfume", "gloss", "maquiagem", "skincare", "protetor", "oleo", "esponja"],
    excluir: ["maleta vazia"]
  },
  {
    nome: "Moda",
    keyword: "bolsa feminina",
    incluir: ["bolsa", "mochila", "carteira", "vestido", "blusa", "calca", "jaqueta", "camiseta", "short", "saia", "conjunto", "feminina", "masculina"],
    excluir: ["ferramenta", "maquiagem"]
  },
  {
    nome: "Calçados",
    keyword: "tenis",
    incluir: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha", "sapatilha", "sapato", "papete", "tamanco", "calcado"],
    excluir: ["palmilha", "cadarco"]
  },
  {
    nome: "Celulares & Acessórios",
    keyword: "carregador celular",
    incluir: ["carregador", "cabo", "usb", "type c", "tipo c", "capinha", "capa", "pelicula", "power bank", "suporte", "celular", "iphone", "samsung", "xiaomi"],
    excluir: ["cadeira"]
  },
  {
    nome: "Fitness & Saúde",
    keyword: "academia",
    incluir: ["garrafa", "squeeze", "elastico", "halter", "tapete", "yoga", "creatina", "whey", "corda", "academia", "treino", "faixa", "massageador", "termica"],
    excluir: ["bebe"]
  },
  {
    nome: "Papelaria & Escritório",
    keyword: "papelaria",
    incluir: ["organizador", "caneta", "caderno", "agenda", "suporte", "notebook", "luminaria", "mesa", "fichario", "marca texto", "lapis", "adesivo", "planner", "escritorio"],
    excluir: ["geladeira"]
  },
  {
    nome: "Pet Shop",
    keyword: "pet cachorro gato",
    incluir: ["pet", "cachorro", "gato", "caes", "coleira", "guia", "comedouro", "bebedouro", "arranhador", "caminha", "racao", "tapete higienico", "brinquedo"],
    excluir: []
  },
  {
    nome: "Automotivo",
    keyword: "automotivo carro",
    incluir: ["carro", "automotivo", "moto", "aspirador", "suporte veicular", "veicular", "cera", "microfibra", "led", "limpeza", "painel", "pneu"],
    excluir: ["controle remoto"]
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
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

async function verificarDisponibilidade(itemAntigo) {
  const idLimpo = String(itemAntigo.itemId).replace(/[^0-9]/g, '');
  if (!idLimpo) return itemAntigo;

  const query = `
    query {
      productOfferV2(itemId: ${idLimpo}, limit: 1, subIds: ["site-vitrine"]) {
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
    return { ...itemAntigo, lastChecked: Date.now() };
  }

  const encontrado = json?.data?.productOfferV2?.nodes?.[0];
  if (!encontrado) {
    const falhas = (itemAntigo.falhasVerificacao || 0) + 1;
    if (falhas >= FALHAS_PARA_REMOVER) {
      return null;
    }
    return {
      ...itemAntigo,
      falhasVerificacao: falhas,
      lastChecked: Date.now()
    };
  }

  return {
    ...encontrado,
    category: itemAntigo.category,
    falhasVerificacao: 0,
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
      break;
    }

    const nodes = json?.data?.productOfferV2?.nodes || [];
    for (const item of nodes) {
      if (pertenceCategoria(item.productName, cat)) {
        coletados.push({
          ...item,
          category: cat.nome,
          falhasVerificacao: 0,
          lastChecked: Date.now()
        });
      }
    }

    await esperar(1000);
    if (nodes.length < 50) break;
  }

  console.log(`${cat.nome}: ${coletados.length} produtos validados nas buscas`);
  return coletados;
}

function carregarExistentes() {
  try {
    if (!fs.existsSync('./produtos.json')) return [];
    const antigo = JSON.parse(fs.readFileSync('./produtos.json', 'utf8'));
    return Array.isArray(antigo) ? antigo : (antigo.items || []);
  } catch {
    return [];
  }
}

async function main() {
  if (!APP_ID || !SECRET) {
    console.error("ERRO: SHOPEE_APP_ID ou SHOPEE_SECRET vazios!");
    process.exit(1);
  }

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
      await esperar(500);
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

  // Trava de segurança: impede queda brusca se a API oscilar
  if (existentes.length >= 20 && mapaPorId.size < existentes.length * 0.5) {
    console.log("Aviso: queda brusca detectada, preservando itens anteriores.");
    for (const item of existentes) {
      if (!mapaPorId.has(String(item.itemId))) {
        mapaPorId.set(String(item.itemId), item);
      }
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
  console.log(`Anteriores: ${existentes.length} | Removidos (3 falhas): ${removidos} | Total salvo: ${todosProdutos.length}`);
}

main();
